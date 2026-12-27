/** 开发时未配置地址就连本地的 Next.js 开发服务器。 */
export const DEV_WEB_URL = "http://localhost:3000";

/**
 * 窗口允许停留的源。生产环境只有部署地址一个；开发环境额外放开 localhost，
 * 方便页面在本地服务之间跳转。
 */
export function allowedOrigins(webUrl: string, isDev: boolean): string[] {
  const origins = [new URL(webUrl).origin];

  if (isDev) {
    origins.push(new URL(DEV_WEB_URL).origin);
  }

  return origins;
}

/**
 * 判断一次主框架导航是否应该留在窗口内。
 * DevTools 和窗口内部的源始终放行，其余一律交给系统浏览器。
 */
export function isAllowedNavigation(targetUrl: string, allowed: readonly string[]): boolean {
  let parsed: URL;

  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }

  if (parsed.protocol === "devtools:") {
    return true;
  }

  return (
    (parsed.protocol === "http:" || parsed.protocol === "https:") && allowed.includes(parsed.origin)
  );
}

/** 外部打开只交给网页协议，避免第三方服务唤起系统上的任意协议处理程序。 */
export function isExternalWebLink(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const target = new URL(value);
  return (
    (target.protocol === "http:" || target.protocol === "https:") &&
    !target.username &&
    !target.password
  );
}
