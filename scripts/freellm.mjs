// 可选的本机推理环境，既有网关只需配置 apps/web/.env.local。
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const project = createHash("sha256").update(root).digest("hex").slice(0, 10);
const pod = `hutian-freellm-${project}`;
const network = `${pod}-private`;
const label = `io.hutian.freellm=${project}`;
const base = "http://127.0.0.1:3911/v1";
const model = "qwen3:0.6b";
const modelId = `ollama/${model}`;
const gatewayImage =
  "ghcr.io/devansh-365/freellm@sha256:83acc6b191dfd3cb09c15d66a8b9078c1af088dd55fdd0754c6141ba2c291209";
const engineImage =
  "ghcr.io/ggml-org/llama.cpp@sha256:06ab82a1ffa758a72854582ea978cab6449c55f4e543ce6db85347c67800b237";
const digest = "7f4030143c1c477224c5434f8272c662a8b042079a0a584f0a27a1684fe2e1fa";
const directory = join(root, ".hutian", "freellm");
const file = join(directory, "qwen3-0.6b.gguf");
const web = join(root, "apps", "web");
const local = join(web, ".env.local");
const text = existsSync(local) ? readFileSync(local, "utf8") : "";
const config = {
  ...(existsSync(join(web, ".env")) ? parseEnv(readFileSync(join(web, ".env"), "utf8")) : {}),
  ...parseEnv(text),
};
const connection =
  process.argv.find((s) => s.startsWith("--connection="))?.slice(13) ??
  config.HUTIAN_PODMAN_CONNECTION ??
  (process.platform === "win32" ? "podman-machine-default" : "");
const select = connection ? ["--connection", connection] : [];
function podman(args, env = {}) {
  return execFileSync("podman", [...select, ...args], {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ...env },
  }).trim();
}
function present(kind, name) {
  const result = spawnSync("podman", [...select, kind, "exists", name], { windowsHide: true });
  if (result.status !== 0 && result.status !== 1)
    throw new Error(`无法检查 Podman ${kind}，请确认虚拟机和连接可用。`);
  return result.status === 0;
}
async function check(path) {
  const hash = createHash("sha256");
  for await (const part of createReadStream(path)) hash.update(part);
  if (hash.digest("hex") !== digest)
    throw new Error("Qwen3 文件校验未通过，请检查 .hutian/freellm 中的模型文件。");
}
async function prepareModel() {
  if (existsSync(file)) return check(file);
  mkdirSync(directory, { recursive: true });
  console.log("正在从 Ollama 模型库下载 Qwen3 0.6B，约 523 MB。");
  const partial = `${file}.part`;
  execFileSync(
    process.platform === "win32" ? "curl.exe" : "curl",
    [
      "--fail",
      "--silent",
      "--show-error",
      "--location",
      "--proto",
      "=https",
      "--proto-redir",
      "=https",
      "--retry",
      "2",
      "--connect-timeout",
      "20",
      "--max-time",
      "900",
      "--output",
      partial,
      `https://registry.ollama.ai/v2/library/qwen3/blobs/sha256:${digest}`,
    ],
    { windowsHide: true, stdio: "inherit" },
  );
  await check(partial);
  renameSync(partial, file);
}
function owned(kind, name) {
  if (!present(kind, name)) return false;
  const [info] = JSON.parse(podman([kind, "inspect", name]));
  const labels = info?.Labels ?? info?.labels ?? info?.Config?.Labels;
  if (labels?.["io.hutian.freellm"] !== project)
    throw new Error(`${name} 已被其他服务使用，已保留原配置。`);
  if (kind === "network" && !(info.internal ?? info.Internal))
    throw new Error("网关专用网络必须为内部网络。");
  return true;
}
async function run() {
  if (connection && !/^[\w.-]{1,80}$/.test(connection)) throw new Error("无效的 Podman 连接名");
  if (podman(["info", "--format", "{{.Host.Security.Rootless}}"]) !== "true")
    throw new Error("请通过 --connection=名称 选择无特权 Podman 连接。");
  if (process.argv[2] === "stop") {
    if (owned("pod", pod)) podman(["pod", "stop", "--time", "5", pod]);
    console.log("已停止本项目的 FreeLLM 网关和推理服务，模型与配置已保留。");
    return;
  }
  if (process.argv[2] !== "up") throw new Error("请选择 pnpm freellm:up 或 pnpm freellm:stop");
  if (podman(["info", "--format", "{{.Host.Arch}}"]) !== "amd64")
    throw new Error("一键本地推理适用于 x86-64。其他架构可使用已有网关。");
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(
      new URL(config.BETTER_AUTH_URL || "http://localhost:3000").hostname,
    )
  )
    throw new Error("本机启动脚本只适用于本地壶天，部署环境请手动配置网关和用户范围。");
  const existing = [
    "FREELLM_BASE_URL",
    "FREELLM_API_KEY",
    "FREELLM_MODELS",
    "HUTIAN_FREELLM_USERS",
  ].some((key) => config[key] !== undefined);
  if (
    existing &&
    (config.FREELLM_BASE_URL !== base ||
      !config.FREELLM_API_KEY ||
      config.FREELLM_MODELS !== modelId ||
      config.HUTIAN_FREELLM_USERS !== "local" ||
      !text.includes("# Hutian local FreeLLM"))
  )
    throw new Error("检测到自定义 FreeLLM 配置，已原样保留。使用现有网关无需运行本机启动脚本。");
  const exists = owned("pod", pod);
  if (exists && !existing) throw new Error("本机已有同名服务，请先恢复原来的 .env.local 配置。");
  const key = config.FREELLM_API_KEY ?? randomBytes(36).toString("base64url");
  await prepareModel();
  for (const image of [engineImage, gatewayImage])
    if (!present("image", image)) podman(["pull", image]);
  if (!owned("network", network))
    podman(["network", "create", "--label", label, "--internal", network]);
  if (!existing) {
    writeFileSync(
      local,
      `\n# Hutian local FreeLLM\nFREELLM_BASE_URL=${base}\nFREELLM_API_KEY=${key}\nFREELLM_MODELS=${modelId}\nHUTIAN_FREELLM_USERS=local\n`,
      { flag: "a", mode: 0o600 },
    );
  }
  if (!exists)
    podman([
      "pod",
      "create",
      "--label",
      label,
      "--name",
      pod,
      "--network",
      network,
      "--publish",
      "127.0.0.1:3911:3000",
    ]);
  const common = [
    "create",
    "--label",
    label,
    "--pod",
    pod,
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--pids-limit=128",
    "--http-proxy=false",
    "--log-driver=none",
  ];
  // 两个进程共用 Pod 的回环接口，外部只映射需令牌的网关。推理进程仅挂载单个只读模型。
  if (!owned("container", `${pod}-model`))
    podman([
      ...common,
      "--name",
      `${pod}-model`,
      "--user=65534:65534",
      "--memory=1600m",
      "--cpus=3",
      "--volume",
      `${file}:/model.gguf:ro`,
      engineImage,
      "-m",
      "/model.gguf",
      "--host",
      "127.0.0.1",
      "--port",
      "8080",
      "--alias",
      model,
      "--ctx-size",
      "8192",
      "--threads",
      "3",
      "--threads-batch",
      "3",
      "--parallel",
      "1",
      "--no-webui",
      "--reasoning",
      "off",
      "--log-disable",
    ]);
  if (!owned("container", `${pod}-gateway`))
    podman(
      [
        ...common,
        "--name",
        `${pod}-gateway`,
        "--memory=384m",
        "--cpus=1",
        "--env",
        "FREELLM_API_KEY",
        "--env",
        "FREELLM_ADMIN_KEY",
        "--env",
        "OLLAMA_BASE_URL=http://127.0.0.1:8080",
        "--env",
        `OLLAMA_MODELS=${model}`,
        "--env",
        "KILO_ENABLED=false",
        "--env",
        "ROUTE_TIMEOUT_MS=90000",
        "--env",
        "PORT=3000",
        gatewayImage,
      ],
      { FREELLM_API_KEY: key, FREELLM_ADMIN_KEY: randomBytes(36).toString("base64url") },
    );
  podman(["pod", "start", pod]);
  // 模型首次映射权重需要时间。先等模型就绪，避免连续的 503 触发网关熔断。
  const expires = Date.now() + 120000;
  for (;;) {
    const ready = spawnSync(
      "podman",
      [
        ...select,
        "exec",
        `${pod}-model`,
        "curl",
        "-sf",
        "--max-time",
        "2",
        "-o",
        "/dev/null",
        "http://127.0.0.1:8080/health",
      ],
      { windowsHide: true },
    );
    if (ready.status === 0) break;
    if (Date.now() >= expires) throw new Error("模型启动超时，请检查模型挂载及可用内存。");
    await delay(1000);
  }
  for (let i = 0; i < 12; i++) {
    const response = await fetch(`${base}/models`, {
      headers: { authorization: `Bearer ${key}` },
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    }).catch(() => null);
    if (response?.ok && (await response.json()).data?.some((item) => item.id === modelId)) {
      const probe = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: "user", content: "请只回答数字，1+1等于几？" }],
          max_tokens: 12,
          stream: false,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(60000),
      }).catch(() => null);
      if (probe?.ok && (await probe.json()).choices?.[0]?.message?.content?.trim()) {
        console.log(
          `本机 FreeLLM 已就绪 · ${modelId} · ${base}。在壶天桌面搜索 FreeLLM 即可打开。`,
        );
        return;
      }
      throw new Error("本机模型未能完成推理，请检查模型挂载和内存。");
    }
    await delay(750);
  }
  throw new Error("FreeLLM 未就绪，请检查 Podman 状态、3911 端口与本机网关配置。");
}
run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
