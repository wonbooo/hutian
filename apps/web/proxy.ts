import { NextResponse } from "next/server";
import { env } from "@/lib/env";

// 仅独立客户端的本机服务启用。阻止其他进程或网站直接访问回环端口。
export function proxy(request: Request) {
  if (
    env.HUTIAN_LOCAL_GATE &&
    (request.headers.get("x-hutian-local") !== env.HUTIAN_LOCAL_GATE ||
      request.headers.get("host") !== new URL(env.BETTER_AUTH_URL).host)
  ) {
    return new Response(null, { status: 403 });
  }
  return NextResponse.next();
}
