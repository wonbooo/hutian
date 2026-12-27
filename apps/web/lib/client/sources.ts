import { z } from "zod";
import { serviceUrl } from "@/lib/validation/market";
import { parsePackage } from "@/lib/validation/package";

export const subscriptions = z
  .array(z.object({ name: z.string().max(48), url: serviceUrl, publicKey: z.string().max(80) }))
  .max(32);
export const proof = z.object({
  publicKey: z.string().base64().length(60),
  signature: z.string().base64().length(88),
});
const decode = (v: string) => Uint8Array.from(atob(v), (c) => c.charCodeAt(0));
export async function verifySource(raw: string, expected?: string) {
  if (raw.length > 16777216) throw Error("应用源过大");
  const { publicKey, signature, payload } = proof
    .extend({ payload: z.string() })
    .parse(JSON.parse(raw));
  if (expected && publicKey !== expected) throw Error("来源公钥发生变化，已停止加载");
  const key = await crypto.subtle.importKey("spki", decode(publicKey), "Ed25519", false, [
    "verify",
  ]);
  if (
    !(await crypto.subtle.verify(
      "Ed25519",
      key,
      decode(signature),
      new TextEncoder().encode(payload),
    ))
  )
    throw Error("目录签名无效");
  const { name, apps } = z
    .object({
      name: z.string().trim().min(1).max(48),
      format: z.literal("hutian-source/1"),
      apps: z.array(z.string()).min(1).max(50),
    })
    .parse(JSON.parse(payload));
  return { name, publicKey, apps: apps.map(parsePackage) };
}
export async function fetchSource(url: string, key?: string) {
  const res = await fetch(serviceUrl.parse(url), {
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  if (!res.ok || !res.body) throw Error("无法读取订阅，请检查地址或跨域配置");
  const reader = res.body.getReader();
  let length = 0;
  const decoder = new TextDecoder();
  let raw = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 16777216) {
      await reader.cancel();
      throw Error("应用源超过 16 MiB");
    }
    raw += decoder.decode(value, { stream: true });
  }
  return verifySource(raw + decoder.decode(), key);
}
