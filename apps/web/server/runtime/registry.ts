import "server-only";
import type { NodeCall, NodeResponse } from "@/lib/validation/runtime";
import { AppError } from "@/server/errors";

export type RuntimeTarget = {
  userId: string;
  sessionId: string;
  appId: string;
  version: string;
  windowId: string;
};

type Instance = {
  close: (message: string) => void;
  call: (call: NodeCall) => Promise<NodeResponse>;
};
type Slot = { target: RuntimeTarget; instance?: Instance; stopping: boolean };
const keyOf = (t: RuntimeTarget) =>
  JSON.stringify([t.userId, t.sessionId, t.appId, t.version, t.windowId]);

// 在异步查询安装记录、检查容器引擎之前占位。关窗或退出可以取消尚未启动的窗口。
export class RuntimeRegistry {
  private slots = new Map<string, Slot>();

  reserve(target: RuntimeTarget) {
    const key = keyOf(target);
    if (this.slots.has(key)) throw new AppError("此窗口已启动", 409);
    if (
      this.slots.size >= 8 ||
      Array.from(this.slots.values()).filter((s) => s.target.userId === target.userId).length >= 2
    )
      throw new AppError("运行窗口已满，请先关闭其他 Node.js 应用", 429);
    const slot: Slot = { target, stopping: false };
    this.slots.set(key, slot);
    const release = () => {
      if (this.slots.get(key) === slot) this.slots.delete(key);
    };
    return {
      start: <T extends Instance>(create: (onExit: () => void) => T) => {
        if (this.slots.get(key) !== slot || slot.stopping) throw new AppError("应用已关闭", 410);
        const instance = create(release);
        slot.instance = instance;
        return instance;
      },
      cancel: () => {
        if (this.slots.get(key) === slot) this.stop(target);
      },
    };
  }

  request(target: RuntimeTarget, call: NodeCall) {
    const slot = this.slots.get(keyOf(target));
    if (!slot?.instance || slot.stopping) throw new AppError("运行环境已休眠，请重新打开", 410);
    return slot.instance.call(call);
  }
  stop(target: RuntimeTarget) {
    const key = keyOf(target);
    const slot = this.slots.get(key);
    if (!slot || slot.stopping) return;
    slot.stopping = true;
    // 容器退出前保留配额，避免快速关闭和重启造成并发失控。
    if (slot.instance) slot.instance.close("应用已关闭");
    else this.slots.delete(key);
  }
  stopSession(sessionId: string) {
    for (const { target } of this.slots.values())
      if (target.sessionId === sessionId) this.stop(target);
  }
  stopApp(userId: string, appId: string, keepVersion?: string) {
    for (const { target } of this.slots.values()) {
      if (target.userId === userId && target.appId === appId && target.version !== keepVersion)
        this.stop(target);
    }
  }
}

const shared: typeof globalThis & { hutianRuntime?: RuntimeRegistry } = globalThis;
shared.hutianRuntime ??= new RuntimeRegistry();
export const runtime = shared.hutianRuntime;
