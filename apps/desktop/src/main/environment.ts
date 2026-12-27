import { execFile } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { freemem, totalmem } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { app, type BrowserWindow, dialog, safeStorage } from "electron";
import type { LocalProfile } from "../shared/native";
import { updateStatus } from "./updates";

type Provider = LocalProfile & { credential: string };
type Config = { connection?: string; providers: Provider[]; active: string; image: string };
const file = () => join(app.getPath("userData"), "environment.json");
function read(): Config {
  return existsSync(file())
    ? JSON.parse(readFileSync(file(), "utf8"))
    : { providers: [], active: "", image: "" };
}
function save(config: Config) {
  writeFileSync(`${file()}.tmp`, JSON.stringify(config), { mode: 0o600 });
  renameSync(`${file()}.tmp`, file());
}
function unlock(secret: string) {
  return secret ? safeStorage.decryptString(Buffer.from(secret, "base64")) : "";
}
export function runtimeEnvironment(): NodeJS.ProcessEnv {
  const config = read();
  const env: NodeJS.ProcessEnv = {};
  const provider = config.providers.find((p) => p.name === config.active);
  if (provider) {
    try {
      const key = unlock(provider.credential);
      Object.assign(env, {
        FREELLM_BASE_URL: provider.url,
        FREELLM_API_KEY: key,
        FREELLM_MODELS: provider.models,
        HUTIAN_FREELLM_USERS: "local",
      });
    } catch {
      console.warn("无法解锁本机 AI 凭据");
    }
  }
  if (config.image) {
    env.HUTIAN_NODE_IMAGE = config.image;
    if (config.connection) env.HUTIAN_PODMAN_CONNECTION = config.connection;
    env.HUTIAN_NODE_USERS = "local";
  }
  return env;
}
export function configuration() {
  const current = read();
  return {
    ...current,
    providers: current.providers.map(({ name, url, models }) => ({ name, url, models })),
  };
}
export function stats() {
  const metrics = app.getAppMetrics();
  return {
    version: app.getVersion(),
    update: updateStatus(),
    platform: `${process.platform} · ${process.arch}`,
    processes: metrics.length,
    ram: Math.round(100 * (1 - freemem() / totalmem())),
    cpu: Math.round(metrics.reduce((n, m) => n + m.cpu.percentCPUUsage, 0)),
    memory: Math.round(metrics.reduce((n, m) => n + m.memory.workingSetSize, 0) / 1024),
  };
}
async function approve(win: BrowserWindow, message: string, detail: string) {
  const answer = await dialog.showMessageBox(win, {
    message,
    detail,
    buttons: ["取消", "允许"],
    defaultId: 0,
    cancelId: 0,
  });
  if (answer.response !== 1 || win.isDestroyed()) throw Error("已取消");
}
export async function provider(
  win: BrowserWindow,
  profile: LocalProfile,
  key: string,
  operation: string,
) {
  if (
    !profile ||
    typeof profile.name !== "string" ||
    !/^[\p{L}\d ._-]{1,40}$/u.test(profile.name) ||
    !profile.name.trim()
  )
    throw Error("服务名称无效");
  const current = read();
  const found = current.providers.find((p) => p.name === profile.name);
  if (operation === "activate" || operation === "remove") {
    if (!found) throw Error("服务已不存在");
    await approve(
      win,
      operation === "activate" ? "切换本机模型网关？" : "移除本机模型网关？",
      found.url,
    );
    if (operation === "activate") current.active = found.name;
    else {
      current.providers = current.providers.filter((p) => p !== found);
      if (current.active === found.name) current.active = "";
    }
  } else {
    if (
      !["test", "save"].includes(operation) ||
      typeof profile.url !== "string" ||
      profile.url.length > 2000 ||
      /[?#\\\s]/.test(profile.url)
    )
      throw Error("请填写兼容接口根地址，如 http://localhost:11434/v1");
    const url = new URL(profile.url);
    if (
      url.username ||
      url.password ||
      !(
        url.protocol === "https:" ||
        (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
      )
    )
      throw Error("请使用 HTTPS 或本机服务地址");
    if (
      typeof profile.models !== "string" ||
      profile.models.split(",").length > 64 ||
      !profile.models.split(",").every((s) => /^[\w][\w.:/@+-]{0,139}$/.test(s.trim())) ||
      typeof key !== "string" ||
      !/^[\x21-\x7e]{0,2048}$/.test(key)
    )
      throw Error("模型名称或密钥格式不正确");
    const base =
      url.origin + (url.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "") || "/v1");
    await approve(
      win,
      operation === "test" ? "读取此网关的模型列表？" : "保存并启用此网关？",
      `${base}\n请确认该服务可信。`,
    );
    if (operation === "test") {
      const res = await fetch(`${base}/models`, {
        headers: key ? { Authorization: `Bearer ${key}` } : {},
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw Error(`网关返回 ${res.status}`);
      const data = (await res.json()) as { data?: { id?: string }[] };
      return (
        "可用模型 · " +
        (data.data
          ?.slice(0, 24)
          .map((m) => m.id)
          .join("、") || "没有可用模型")
      );
    }
    if (
      key &&
      (!safeStorage.isEncryptionAvailable() ||
        (process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text"))
    )
      throw Error("系统凭据存储不可用，未保存密钥");
    current.providers = current.providers.filter((p) => p !== found);
    current.providers.push({
      name: profile.name,
      url: base,
      models: profile.models,
      credential: key ? safeStorage.encryptString(key).toString("base64") : "",
    });
    current.active = profile.name;
  }
  save(current);
  return "已保存，退出并重新启动壶天后生效";
}
const run = promisify(execFile);
let working = false;
export async function engine(win: BrowserWindow, enable: boolean) {
  if (typeof enable !== "boolean" || working) throw Error("环境任务正在执行");
  working = true;
  try {
    await approve(
      win,
      enable ? "启用本机 Node.js 容器？" : "停用本机 Node.js 容器？",
      enable
        ? "将由非特权 Podman 下载 Node 24 Alpine 镜像，允许此本机桌面上的访客启动受限容器。"
        : "现有应用将在重启客户端后停止。",
    );
    let image = "";
    let connection = "";
    if (enable) {
      const podman = async (args: string[]) =>
        (
          await run("podman", connection ? ["--connection", connection, ...args] : args, {
            windowsHide: true,
            timeout: 180000,
            maxBuffer: 4194304,
          })
        ).stdout.trim();
      try {
        const check = async () =>
          (await podman(["info", "--format", "{{.Host.Security.Rootless}}"]).catch(() => "")) ===
          "true";
        if (!(await check())) {
          connection = "podman-machine-default";
          if (!(await check())) throw Error();
        }
        const tag = "docker.io/library/node:24-alpine";
        await podman(["pull", tag]);
        image = await podman(["image", "inspect", tag, "--format", "{{index .RepoDigests 0}}"]);
        if (!/^docker\.io\/library\/node@sha256:[a-f0-9]{64}$/.test(image)) throw Error();
      } catch {
        throw Error("请先安装并启动非特权 Podman，检查镜像网络后重试");
      }
    }
    save({ ...read(), image, connection });
    return "已保存，退出并重新启动壶天后生效";
  } finally {
    working = false;
  }
}
