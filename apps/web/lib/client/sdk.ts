import { z } from "zod";
import type { Permission, Release } from "@/lib/market";
export const labels: Record<Permission, string> = {
  storage: "本机独立存储",
  notify: "发送桌面通知",
  transfer: "传递文本",
};
export const namespace = (viewer: string, id: string) => `hutian:sdk:${viewer}:${id}`;
export const grants = (viewer: string, id: string, release: Release) =>
  `${namespace(viewer, id)}:${release.version}:${release.digest}`;
export const commandKey = (viewer: string, id: string) => `hutian:command:${viewer}:${id}`;
export const callSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("register"), value: z.string().trim().min(1).max(32) }),
  z.object({ method: z.literal("get"), key: z.string().min(1).max(80) }),
  z.object({
    method: z.literal("set"),
    key: z.string().min(1).max(80),
    value: z.string().max(65536).nullable(),
  }),
  z.object({ method: z.literal("notify"), value: z.string().trim().min(1).max(180) }),
  z.object({
    method: z.literal("send"),
    target: z.enum(["flows", "freellm", "devtoys"]),
    value: z.string().max(30000),
  }),
]);
export function granted(key: string, permission: Permission) {
  try {
    return z
      .array(z.string())
      .parse(JSON.parse(localStorage.getItem(key) ?? "[]"))
      .includes(permission);
  } catch {
    return false;
  }
}
export function invokeStorage(space: string, key: string, value?: string | null) {
  const stored = z
    .record(z.string(), z.string())
    .parse(JSON.parse(localStorage.getItem(space) ?? "{}"));
  const values = new Map(Object.entries(stored));
  if (value === undefined) return values.get(key) ?? null;
  if (value === null) values.delete(key);
  else values.set(key, value);
  const text = JSON.stringify(Object.fromEntries(values));
  if (text.length > 131072) throw Error("应用存储空间不足");
  localStorage.setItem(space, text);
  return true;
}
export function clearApp(viewer: string, id: string) {
  localStorage.removeItem(commandKey(viewer, id));
  const prefix = namespace(viewer, id);
  for (const key of Object.keys(localStorage))
    if (key === prefix || key.startsWith(`${prefix}:`)) localStorage.removeItem(key);
}
export function injectSdk(token: string, command?: string) {
  return `<script>(()=>{const call=(method,args)=>new Promise((resolve,reject)=>{
 const {port1,port2}=new MessageChannel();
 const timer=setTimeout(()=>{port1.close();reject(Error("桌面请求超时"))},30000);
 port1.onmessage=({data})=>{clearTimeout(timer);port1.close();if(data.error)reject(Error(data.error));else resolve(data.value)};
 parent.postMessage({channel:"hutian-sdk",token:${JSON.stringify(token)},call:{method,...args}},"*",[port2])
 });
 window.hutian=Object.freeze({version:2,command:${JSON.stringify(command ?? "").replaceAll("<", "\\u003c")},register:value=>call("register",{value}),get:key=>call("get",{key}),set:(key,value)=>call("set",{key,value}),notify:value=>call("notify",{value}),send:(target,value)=>call("send",{target,value})});
 })()</script>`;
}
