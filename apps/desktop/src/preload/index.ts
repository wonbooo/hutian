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
