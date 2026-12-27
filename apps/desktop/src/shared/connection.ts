export function serverAddress(value: string) {
  const raw = value.trim();
  if (!URL.canParse(raw) || /[\\\s?#]/.test(raw))
    throw Error("请填写完整的网址，不要包含账号、参数或片段。");
  const u = new URL(raw);
  if (
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    !(
      u.protocol === "https:" ||
      (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
    )
  )
    throw Error("仅支持 HTTPS 站点根地址或本机 HTTP 地址。");
  return u.origin;
}
