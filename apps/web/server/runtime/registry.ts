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
  logs?: string[];
  setBackground?: (value: boolean) => void;
  close: (message: string) => void;
  call: (call: NodeCall) => Promise<NodeResponse>;
};
type Slot = {
  started: number;
  background: boolean;
  detached?: boolean;
  target: RuntimeTarget;
  instance?: Instance;
  stopping: boolean;
};
const keyOf = (t: RuntimeTarget) =>
  JSON.stringify([t.userId, t.sessionId, t.appId, t.version, t.windowId]);

// 在异步查询安装记录、检查容器引擎之前占位。关窗或退出可以取消尚未启动的窗口。
export class RuntimeRegistry {
  private slots = new Map<string, Slot>();

  list(userId: string, sessionId: string) {
    return [...this.slots.values()]
      .filter((s) => s.target.userId === userId && s.target.sessionId === sessionId)
      .map((s) => ({
        id: s.target.appId,
        version: s.target.version,
        session: s.target.windowId,
        background: s.background,
        started: s.started,
        logs: s.instance?.logs ?? [],
        state: s.stopping
          ? "正在退出"
          : !s.instance
            ? "启动中"
            : s.background
              ? "后台运行"
              : "运行中",
      }));
  }
  background(target: RuntimeTarget) {
    const slot = this.slots.get(keyOf(target));
    if (!slot?.instance || slot.stopping) throw new AppError("该服务已停止", 410);
    slot.background = !slot.background;
    slot.instance.setBackground?.(slot.background);
    return slot.background;
  }
  detach(target: RuntimeTarget) {
    const slot = this.slots.get(keyOf(target));
    if (slot?.background) slot.detached = true;
    else this.stop(target);
  }
  private paused(target: RuntimeTarget) {
    return [...this.slots.values()].find(
      (s) =>
        s.detached &&
        s.background &&
        !s.stopping &&
        s.target.userId === target.userId &&
        s.target.sessionId === target.sessionId &&
        s.target.version === target.version &&
        s.target.appId === target.appId,
    );
  }
  canReconnect(target: RuntimeTarget) {
    return !!this.paused(target);
  }
  reconnect(target: RuntimeTarget) {
    const slot = this.paused(target);
    if (!slot?.instance) return;
    const key = keyOf(target);
    if (this.slots.has(key)) throw new AppError("窗口已启动", 409);
    this.slots.delete(keyOf(slot.target));
    slot.detached = false;
    slot.target = target;
    this.slots.set(key, slot);
    return slot.instance.call({ path: "/", method: "GET", body: "", contentType: "text/plain" });
  }
  reserve(target: RuntimeTarget) {
    const key = keyOf(target);
    if (this.slots.has(key)) throw new AppError("此窗口已启动", 409);
    if (
      this.slots.size >= 8 ||
      Array.from(this.slots.values()).filter((s) => s.target.userId === target.userId).length >= 2
    )
      throw new AppError("运行窗口已满，请先关闭其他 Node.js 应用", 429);
    const slot: Slot = { started: Date.now(), background: false, target, stopping: false };
    this.slots.set(key, slot);
    const release = () => {
      const current = keyOf(slot.target);
      if (this.slots.get(current) === slot) this.slots.delete(current);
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
