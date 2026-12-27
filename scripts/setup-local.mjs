import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const web = fileURLToPath(new URL("../apps/web/", import.meta.url));
const local = `${web}.env.local`;
const existing = existsSync(local) ? readFileSync(local, "utf8") : "";
const env = existsSync(`${web}.env`) ? parseEnv(readFileSync(`${web}.env`, "utf8")) : {};
const overrides = parseEnv(existing);
const config = { ...env, ...overrides };
const lines = [];

// 只补缺少的配置。旧版 .env 的三个默认示例值都未改动时，启用独立的本机开发库。
const example = "replace-with-a-random-32-byte-secret";
if (overrides.BETTER_AUTH_SECRET === example)
  throw new Error("请先移除 .env.local 中的示例密钥，或自行配置随机密钥");
const oldExample =
  !existing &&
  env.BETTER_AUTH_SECRET === example &&
  env.DATABASE_URL === "postgres://hutian:hutian@localhost:5432/hutian" &&
  env.BETTER_AUTH_URL === "http://localhost:3000";
if (!config.DATABASE_URL || oldExample) lines.push("DATABASE_URL=pglite://local");
if (!config.BETTER_AUTH_URL) lines.push("BETTER_AUTH_URL=http://localhost:3000");
if (!config.BETTER_AUTH_SECRET || config.BETTER_AUTH_SECRET === example)
  lines.push(`BETTER_AUTH_SECRET=${randomBytes(36).toString("base64url")}`);

if (process.argv.includes("--node")) {
  const connection =
    process.argv.find((arg) => arg.startsWith("--connection="))?.slice("--connection=".length) ??
    config.HUTIAN_PODMAN_CONNECTION ??
    (process.platform === "win32" ? "podman-machine-default" : undefined);
  if (connection && !/^[\w.-]{1,80}$/.test(connection)) throw new Error("无效的 Podman 连接名");
  function podman(args) {
    return execFileSync("podman", [...(connection ? ["--connection", connection] : []), ...args], {
      windowsHide: true,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    }).trim();
  }
  if (config.HUTIAN_NODE_IMAGE === undefined && config.HUTIAN_NODE_USERS === undefined) {
    const host = new URL(config.BETTER_AUTH_URL || "http://localhost:3000").hostname;
    if (!["localhost", "127.0.0.1", "[::1]"].includes(host))
      throw new Error("非本机地址请手动配置镜像及用户 ID 白名单，参阅 docs/platform.md");
    if (config.HUTIAN_PODMAN_CONNECTION && config.HUTIAN_PODMAN_CONNECTION !== connection)
      throw new Error("请先检查已有的 HUTIAN_PODMAN_CONNECTION 配置");
    if (podman(["info", "--format", "{{.Host.Security.Rootless}}"]) !== "true") {
      throw new Error("请选择非特权 Podman 连接，可通过 --connection=名称 指定");
    }
    const image = "docker.io/library/node:24-alpine";
    podman(["pull", "--policy=missing", image]);
    const digest = podman(["image", "inspect", image, "--format", "{{index .RepoDigests 0}}"]);
    if (!/^docker\.io\/library\/node@sha256:[a-f0-9]{64}$/.test(digest))
      throw new Error("无法固定 Node 官方镜像摘要");
    lines.push(`HUTIAN_NODE_IMAGE=${digest}`, "HUTIAN_NODE_USERS=local");
    if (connection && !config.HUTIAN_PODMAN_CONNECTION)
      lines.push(`HUTIAN_PODMAN_CONNECTION=${connection}`);
  } else if (!config.HUTIAN_NODE_USERS || !config.HUTIAN_NODE_IMAGE) {
    throw new Error("检测到已有的 Node.js 配置，请手动检查 HUTIAN_NODE_IMAGE 和 HUTIAN_NODE_USERS");
  }
}
if (lines.length) {
  writeFileSync(
    local,
    `${(existing && !existing.endsWith("\n") ? "\n" : "") + lines.join("\n")}\n`,
    { flag: "a", mode: 0o600 },
  );
  console.log("已写入 apps/web/.env.local，请使用 pnpm dev:web 启动或重启本机服务。");
} else {
  console.log("已有配置，未修改。请使用 pnpm dev:web 启动本机服务。");
}
