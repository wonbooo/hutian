import { randomBytes, randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { app, type UtilityProcess, utilityProcess } from "electron";
import { runtimeEnvironment } from "./environment";
import { stageDatabase } from "./upgrade";

const state = () => join(app.getPath("userData"), "local-service.json");
const entry = () => join(process.resourcesPath, "local-service/apps/web/server.js");
export const canStartLocal = () => existsSync(entry());
export const localGate = randomBytes(32).toString("hex");
let child: UtilityProcess | undefined;
let starting: Promise<string> | undefined;
let interrupted: (() => void) | undefined;
export function onLocalExit(handler: () => void) {
  interrupted = handler;
}
export function stopLocal() {
  child?.kill();
  child = undefined;
  starting = undefined;
}
export function startLocal() {
  starting ??= launch().catch((error) => {
    stopLocal();
    throw error;
  });
  return starting;
}
export async function testServer(origin: string, local = false) {
  const response = await fetch(`${origin}/api/health`, {
    redirect: "error",
    signal: AbortSignal.timeout(local ? 2400 : 8000),
    headers: local ? { "x-hutian-local": localGate } : {},
  });
  if (!response.ok || (await response.json()).name !== "hutian") throw Error("服务未就绪");
}
async function launch() {
  if (!canStartLocal()) throw Error("未找到本机服务，请安装完整桌面包。");
  if (!existsSync(state()))
    writeFileSync(
      state(),
      JSON.stringify({ secret: randomBytes(42).toString("hex"), port: randomInt(23500, 47000) }),
      { mode: 0o600, flag: "wx" },
    );
  const { secret, port } = JSON.parse(readFileSync(state(), "utf8"));
  if (
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    typeof secret !== "string" ||
    secret.length < 32
  )
    throw Error("本机配置无效");
  const origin = `http://127.0.0.1:${port}`;
  const markReady = await stageDatabase(app.getPath("userData"), app.getVersion());
  const service = utilityProcess.fork(entry(), [], {
    serviceName: "壶天本机服务",
    cwd: join(process.resourcesPath, "local-service/apps/web"),
    env: {
      ...process.env,
      ...runtimeEnvironment(),
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      HUTIAN_LOCAL_GATE: localGate,
      HUTIAN_DATA_DIR: join(app.getPath("userData"), "workspace"),
      DATABASE_URL: "pglite://desktop",
      BETTER_AUTH_SECRET: secret,
      BETTER_AUTH_URL: origin,
    },
    stdio: "pipe",
  });
  child = service;
  service.stdout?.resume();
  service.stderr?.resume();
  service.once("exit", () => {
    if (child === service) {
      child = undefined;
      starting = undefined;
      interrupted?.();
    }
  });
  for (let attempt = 0; attempt < 50 && child === service; attempt++) {
    await wait(300);
    try {
      await testServer(origin, true);
      if (child !== service) break;
    } catch {
      continue;
    }
    await markReady();
    if (child === service) return origin;
  }
  throw Error("本机服务未能启动。请检查磁盘空间、服务端口和数据目录权限后重试。");
}
