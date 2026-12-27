import "server-only";

import { ZodError, type ZodType } from "zod";
import { env } from "@/lib/env";
import type { DesktopState } from "@/lib/market";
import { isLoopback } from "@/lib/validation/market";
import { getAuth } from "@/server/auth";
import { AppError } from "@/server/errors";

export type Viewer = DesktopState["viewer"];

export async function withUser(
  request: Request,
  handler: (viewer: Viewer, sessionId: string) => Promise<Response>,
) {
  try {
    if (request.method !== "GET") {
      if (request.headers.get("origin") !== env.BETTER_AUTH_URL)
        throw new AppError("请求来源无效，请从壶天桌面操作", 403);
      if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
        throw new AppError("需要 JSON 请求", 415);
    }
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) throw new AppError("请重新登录", 401);
    const { id, name, isAnonymous } = session.user;
    const expected = request.headers.get("x-hutian-viewer");
    if (expected && expected !== id) throw new AppError("账号已切换，请刷新桌面", 409);
    const guest = !!isAnonymous;
    const local = isLoopback(new URL(env.BETTER_AUTH_URL).hostname);
    const publishers =
      env.HUTIAN_PUBLISHERS ??
      (local && env.DATABASE_URL.startsWith("pglite://") ? "registered" : "");
    const canPublish =
      !guest && (publishers === "registered" || publishers.split(",").includes(id));
    const canRunNode =
      !!env.HUTIAN_NODE_IMAGE &&
      ((local && env.HUTIAN_NODE_USERS === "local") ||
        (!guest && env.HUTIAN_NODE_USERS.split(",").includes(id)));
    const admins = (env.HUTIAN_ADMINS ?? "")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    const admin = !guest && admins.includes(id);
    const response = await handler(
      {
        id,
        name,
        guest,
        canPublish: canPublish || admin,
        canRunNode,
        admin,
        moderated: admins.length > 0,
      },
      session.session.id,
    );
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    if (error instanceof ZodError)
      return Response.json({ error: error.issues[0]?.message ?? "参数无效" }, { status: 400 });
    if (error instanceof AppError)
      return Response.json({ error: error.message }, { status: error.status });
    // 禁止把包含查询参数、用户文件、连接串的异常直接返回或写进日志。
    console.error(
      "壶天请求失败",
      new URL(request.url).pathname,
      error instanceof Error ? error.name : "unknown",
    );
    return Response.json({ error: "服务暂时不可用，请稍后重试" }, { status: 500 });
  }
}

// 不能只依赖 Content-Length，分块或缺少长度的请求也要限流。
export async function readInput<T>(
  request: Request,
  schema: ZodType<T>,
  maxBytes = 128 * 1024,
): Promise<T> {
  const reader = request.body?.getReader();
  if (!reader) throw new AppError("缺少请求内容");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new AppError("请求内容过大", 413);
    }
    chunks.push(value);
  }
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new AppError("请求内容格式无效");
  }
  return schema.parse(input);
}
