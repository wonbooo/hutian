import type { HubInput } from "@/lib/hub";
export function hub<T>(viewer: string, input: HubInput) {
  return api<T>("hub", input, viewer);
}

import type { DesktopState } from "@/lib/market";
import type { DesktopAction, PublishInput } from "@/lib/validation/market";

export class ServiceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  body?: unknown,
  viewer?: string,
  keepalive = false,
): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Hutian-Scope": "desktop",
      ...(viewer ? { "X-Hutian-Viewer": viewer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    keepalive,
  });
  if (response.status === 429 && path.startsWith("auth/")) {
    const seconds = Number(
      response.headers.get("retry-after") ?? response.headers.get("x-retry-after"),
    );
    const delay = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 10;
    throw new ServiceError(`操作频繁，请在 ${delay} 秒后重试`, response.status, delay);
  }
  const data = await response.json().catch(() => undefined);
  if (!response.ok)
    throw new ServiceError(
      typeof data?.error === "string" ? data.error : "请求未完成，请重试",
      response.status,
    );
  if (data === undefined) throw new ServiceError("服务器返回无效，请刷新后重试", 502);
  return data;
}

export const desktopKey = ["desktop"] as const;
export async function loadDesktop(): Promise<DesktopState> {
  const load = async () => {
    const current = await api<{ user: { id: string } } | null>("auth/get-session");
    if (!current) await api("auth/sign-in/anonymous", {});
    return api<DesktopState>("desktop");
  };
  // 首次同时开多个标签时只创建一个访客身份。
  return navigator.locks ? navigator.locks.request("hutian-session", load) : load();
}

export function changeDesktop(state: DesktopState, command: DesktopAction) {
  return api<DesktopState>(
    "desktop",
    { userId: state.viewer.id, revision: state.revision, command },
    state.viewer.id,
  );
}

export function publishApp(viewer: string, input: PublishInput) {
  return api<{ id: string; desktop: DesktopState }>("market", input, viewer);
}

export function message(error: unknown) {
  if (error instanceof ServiceError) return error.message;
  if (error instanceof TypeError) return "连接失败，请确认服务已启动";
  return error instanceof Error ? error.message : "操作失败，请重试";
}
