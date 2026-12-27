import "server-only";
import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

import { env } from "@/lib/env";
import { type NodeCall, type NodeResponse, nodeResponse } from "@/lib/validation/runtime";
import { AppError } from "@/server/errors";
import { containerBridge } from "./bridge";
import { type RuntimeTarget, runtime } from "./registry";

const connection = env.HUTIAN_PODMAN_CONNECTION
  ? ["--connection", env.HUTIAN_PODMAN_CONNECTION]
  : [];
const exec = promisify(execFile);

export async function checkEngine() {
  try {
    const { stdout } = await exec(
      "podman",
      [...connection, "info", "--format", "{{.Host.Security.Rootless}}"],
      { windowsHide: true, timeout: 6000 },
    );
    if (stdout.trim() !== "true") throw new Error();
  } catch {
    throw new AppError("无法连接非特权 Podman，请检查运行环境", 503);
  }
}

export function containerArgs(image: string, name: string) {
  return [
    ...connection,
    "run",
    "--rm",
    "-i",
    "--pull=never",
    "--name",
    name,
    "--network=none",
    "--http-proxy=false",
    "--user=1000:1000",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--read-only",
    "--read-only-tmpfs=false",
    "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m",
    "--pids-limit=32",
    "--cpus=0.5",
    "--memory=160m",
    "--memory-swap=160m",
    "--log-driver=none",
    "--timeout=1800",
    "--env=PORT=3000",
    "--entrypoint=node",
    image,
    "--max-old-space-size=80",
    "-e",
    containerBridge,
  ];
}

type Reply = { resolve: (response: NodeResponse) => void; reject: (error: Error) => void };
type Program = { initial?: string; source: string; format: "cjs" | "mjs" };

class NodeWindow {
  private child: ChildProcessWithoutNullStreams;
  private readonly name = `hutian-${crypto.randomUUID()}`;
  private pending?: Reply;
  private timer?: NodeJS.Timeout;
  private closed = false;
  readonly logs: string[] = [];
  private background = false;
  setBackground(enabled: boolean) {
    this.background = enabled;
    if (!this.pending) this.idle();
  }
  private idle() {
    clearTimeout(this.timer);
    if (!this.background) {
      this.timer = setTimeout(() => this.close("应用已休眠"), 5 * 60000);
      this.timer.unref();
    }
  }
  private output = "";
  constructor(
    private readonly onExit: () => void,
    image: string,
    private saveRecord: (value: string) => Promise<void>,
  ) {
    this.child = spawn("podman", containerArgs(image, this.name), {
      windowsHide: true,
      shell: false,
    });
    this.child.on("error", () => this.close("Node 运行环境启动失败"));
    this.child.once("close", () => this.close("应用已退出，请检查入口是否在 3000 端口提供网页"));
    this.child.stdin.on("error", () => this.close("应用连接已中断"));
    this.child.stderr.setEncoding("utf8");
    this.child.stderr.on("data", (line: string) => {
      this.logs.push(line.slice(0, 1000));
      if (this.logs.length > 30) this.logs.shift();
    });
    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk: string) => this.consume(chunk));
  }

  private consume(chunk: string) {
    if (this.closed) return;
    this.output += chunk;
    if (!this.pending || this.output.length > 2 * 1024 * 1024)
      return this.close("应用响应超出限制");
    const end = this.output.indexOf("\n");
    if (end === -1) return;
    const line = this.output.slice(0, end);
    this.output = this.output.slice(end + 1);
    try {
      if (!line.startsWith("@hutian ")) throw new Error();
      const reply = nodeResponse.parse(JSON.parse(line.slice(8)));
      const current = this.pending;
      const { record, ...response } = reply;
      const resolve = () => {
        if (this.pending !== current) return;
        this.pending = undefined;
        this.idle();
        current.resolve(response);
      };
      if (record === undefined) resolve();
      else
        void this.saveRecord(record).then(resolve, () => this.close("持久化冲突，请重新打开应用"));
    } catch {
      this.close("应用返回了无效响应");
    }
  }

  call(call: NodeCall, program?: Program): Promise<NodeResponse> {
    if (this.pending) throw new AppError("请等待上一个请求完成", 429);
    if (this.closed) throw new AppError("应用已关闭，请重新打开", 410);
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => this.close("启动或响应超时，请检查应用入口"),
      program ? 15000 : 8000,
    );
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.child.stdin.write(`${JSON.stringify({ ...program, call })}\n`);
    });
  }

  close(message: string) {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.pending?.reject(new AppError(message, 502));
    this.pending = undefined;
    this.child.stdin.end();
    // 名字始终由宿主随机分配，参数不来自上传者。即便应用占着事件循环也回收容器。
    void exec("podman", [...connection, "rm", "--force", "--ignore", "--time=0", this.name], {
      windowsHide: true,
      timeout: 8000,
    })
      .catch(() => undefined)
      .finally(() => {
        this.child.kill();
        this.onExit();
      });
  }
}

export async function openNode(
  target: RuntimeTarget,
  getProgram: () => Promise<Program>,
  saveRecord: (value: string) => Promise<void> = async () => {},
) {
  const image = env.HUTIAN_NODE_IMAGE;
  if (!image) throw new AppError("管理员未启用 Node.js", 403);
  const slot = runtime.reserve(target);
  try {
    const program = await getProgram();
    // 连接可能在两次启动之间改变，不能长期缓存上一次检查结果。
    await checkEngine();
    const window = slot.start((onExit) => new NodeWindow(onExit, image, saveRecord));
    const page = await window.call(
      { path: "/", method: "GET", body: "", contentType: "text/plain" },
      program,
    );
    if (page.status < 200 || page.status >= 300 || page.contentType !== "text/html")
      throw new AppError("入口 GET / 应返回成功的 text/html 页面", 422);
    return page;
  } catch (error) {
    slot.cancel();
    throw error;
  }
}
