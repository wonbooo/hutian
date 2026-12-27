import "server-only";
import { createHash } from "node:crypto";
import type { FreeLlmInfo } from "@/lib/validation/freellm";
import { isLoopback } from "@/lib/validation/market";
import { AppError } from "@/server/errors";
import type { Viewer } from "@/server/http";

export type Configuration = {
  BETTER_AUTH_URL: string;
  FREELLM_BASE_URL?: string;
  FREELLM_API_KEY?: string;
  FREELLM_MODELS: string[];
  HUTIAN_FREELLM_USERS: string;
};
export function infoFor(env: Configuration, viewer: Pick<Viewer, "id" | "guest">): FreeLlmInfo {
  if (!env.FREELLM_BASE_URL) return { state: "missing" };
  const scope = env.HUTIAN_FREELLM_USERS.trim();
  const local = scope === "local" && isLoopback(new URL(env.BETTER_AUTH_URL).hostname);
  const member =
    !viewer.guest &&
    (scope === "registered" || scope.split(",").some((s) => s.trim() === viewer.id));
  if (!local && !member) return { state: "restricted" };
  return {
    state: "configured",
    models: env.FREELLM_MODELS,
    loopback: isLoopback(new URL(env.FREELLM_BASE_URL).hostname),
  };
}
export function gateway(env: Configuration, viewer: Pick<Viewer, "id" | "guest">, model?: string) {
  const info = infoFor(env, viewer);
  if (info.state === "restricted") throw new AppError("当前账号没有使用 FreeLLM 的权限", 403);
  if (info.state !== "configured" || !env.FREELLM_BASE_URL)
    throw new AppError("请先为壶天配置 FreeLLM 网关", 503);
  if (model && !info.models.includes(model))
    throw new AppError("该模型未开放，请刷新后重新选择", 403);
  const headers = new Headers({
    "Content-Type": "application/json",
    "X-FreeLLM-Identifier": createHash("sha256").update(viewer.id).digest("hex"),
  });
  if (env.FREELLM_API_KEY) headers.set("Authorization", `Bearer ${env.FREELLM_API_KEY}`);
  return { base: env.FREELLM_BASE_URL, headers, models: info.models };
}
export type Gateway = ReturnType<typeof gateway>;
