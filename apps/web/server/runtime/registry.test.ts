// @vitest-environment node
import { expect, test, vi } from "vitest";
import { RuntimeRegistry, type RuntimeTarget } from "./registry";

vi.mock("server-only", () => ({}));

const target: RuntimeTarget = {
  userId: "a",
  sessionId: "browser",
  appId: "notes",
  version: "1.0.0",
  windowId: "one",
};
function processStub(onExit: () => void) {
  return { close: vi.fn(onExit), call: vi.fn() };
}
test("同一窗口重复打开不替换旧进程，退出只关闭当前登录会话", () => {
  const registry = new RuntimeRegistry();
  const first = registry.reserve(target).start(processStub);
  expect(() => registry.reserve(target)).toThrow("已启动");
  const second = registry.reserve({ ...target, sessionId: "another" }).start(processStub);
  registry.stopSession(target.sessionId);
  expect(first.close).toHaveBeenCalledTimes(1);
  expect(second.close).not.toHaveBeenCalled();
});
test("启动中关窗取消预约，过期回调无法关掉新窗口", () => {
  const registry = new RuntimeRegistry();
  const pending = registry.reserve(target);
  registry.stop(target);
  const fresh = registry.reserve(target).start(processStub);
  expect(() => pending.start(processStub)).toThrow("已关闭");
  pending.cancel();
  expect(fresh.close).not.toHaveBeenCalled();
});
test("更新与卸载只回收指定用户的旧版本", () => {
  const registry = new RuntimeRegistry();
  const old = registry.reserve(target).start(processStub);
  const next = registry.reserve({ ...target, version: "1.0.1" }).start(processStub);
  const other = registry
    .reserve({ ...target, userId: "another", sessionId: "sessionB" })
    .start(processStub);
  registry.stopApp(target.userId, target.appId, "1.0.1");
  expect(old.close).toHaveBeenCalledTimes(1);
  expect(next.close).not.toHaveBeenCalled();
  registry.stopApp(target.userId, target.appId);
  expect(next.close).toHaveBeenCalledTimes(1);
  expect(other.close).not.toHaveBeenCalled();
});
test("待启动和正在关闭的窗口都计算入并发限额", () => {
  const registry = new RuntimeRegistry();
  const third = { ...target, windowId: "three" };
  let release: () => void = () => {};
  registry.reserve(target).start((onExit) => {
    release = onExit;
    return { call: vi.fn(), close: vi.fn() };
  });
  registry.reserve({ ...target, windowId: "two" });
  registry.stop(target);
  expect(() => registry.reserve(third)).toThrow("窗口已满");
  release();
  const slot = registry.reserve(third);
  for (let i = 0; i < 6; i++) registry.reserve({ ...target, userId: String(i) });
  expect(() => registry.reserve({ ...target, userId: "more" })).toThrow("窗口已满");
  slot.cancel();
  registry.reserve({ ...target, userId: "more" });
});

test("后台服务在原窗口关闭后才能重连，旧窗口的退出请求不影响新窗口", () => {
  const registry = new RuntimeRegistry();
  const first = registry.reserve(target).start(processStub);
  registry.background(target);
  const next = { ...target, windowId: "detached" };
  expect(registry.canReconnect(next)).toBe(false);
  registry.detach(target);
  expect(registry.canReconnect({ ...next, sessionId: "another" })).toBe(false);
  expect(registry.canReconnect(next)).toBe(true);
  registry.reconnect(next);
  expect(first.call).toHaveBeenCalledOnce();
  registry.stop(target);
  expect(first.close).not.toHaveBeenCalled();
  registry.stop(next);
  expect(first.close).toHaveBeenCalledOnce();
  expect(registry.list(target.userId, target.sessionId)).toHaveLength(0);
});
