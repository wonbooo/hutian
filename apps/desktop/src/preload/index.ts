/// <reference lib="dom" />
import { contextBridge, ipcRenderer } from "electron";

// 连接界面只能调用下列有限动作。主进程再次验证实际发送方及 URL。
if (location.protocol === "file:" && window.top === window) {
  contextBridge.exposeInMainWorld("welcome", {
    action: (action: string, value: string) => ipcRenderer.invoke("welcome", action, value),
  });
}
if (window.top === window)
  ipcRenderer.on("hutian-open", (_event, target: string) => {
    window.dispatchEvent(new CustomEvent("hutian-open", { detail: target }));
  });
if (window.top === window && location.protocol === "http:" && location.hostname === "127.0.0.1") {
  const invoke = (method: string, ...args: unknown[]) =>
    ipcRenderer.invoke("local-desktop", method, ...args);
  contextBridge.exposeInMainWorld("hutianDesktop", {
    detach: (id: string) => invoke("detach", id),
    stats: () => invoke("stats"),
    configuration: () => invoke("configuration"),
    provider: (profile: unknown, key: string, op: string) => invoke("provider", profile, key, op),
    engine: (enable: boolean) => invoke("engine", enable),
    updates: () => invoke("updates"),
  });
}
