import { beforeEach, expect, test } from "vitest";
import { calculate } from "@/components/apps/calculator";
import { reorder } from "./shortcuts";
import { defaultBounds, fitBounds, foreground, useWindows } from "./windows";

beforeEach(() => useWindows.getState().clear());

test("同一应用只打开一个实例，前后切换不重载页面", () => {
  const { open, focus, maximize, minimize, reveal, close } = useWindows.getState();
  const current = () => foreground(useWindows.getState().windows);
  open("notes");
  open("market", { detail: "notes" });
  open("notes");
  expect(useWindows.getState().windows.map((w) => w.id)).toEqual(["notes", "market"]);
  expect(current()?.id).toBe("notes");
  maximize("market");
  expect(current()?.full).toBe(true);
  minimize("market");
  expect(current()?.id).toBe("notes");
  focus("market");
  expect(current()?.intent.detail).toBe("notes");
  expect(current()?.revision).toBe(0);
  reveal();
  expect(current()).toBeUndefined();
  open("market", { section: "installed" });
  expect(current()?.revision).toBe(1);
  close("market");
  expect(current()).toBeUndefined();
});

test("拖拽、缩放与视口变化都保留可操作的标题栏", () => {
  expect(fitBounds({ x: 950, y: -2, width: 800, height: 800 }, 480, 350)).toEqual({
    x: 0,
    y: 0,
    width: 480,
    height: 350,
  });
  expect(fitBounds({ x: 820, y: 710, width: 10, height: 5 }, 1000, 700)).toEqual({
    x: 660,
    y: 420,
    width: 340,
    height: 280,
  });
  for (const [w, h] of [
    [320, 400],
    [1366, 720],
    [760, 540],
  ] as const) {
    const r = defaultBounds("market", w, h, 9);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(w);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.height).toBeLessThanOrEqual(h);
  }
});
test("向前和向后移动图标不丢失项目", () => {
  const original = ["a", "b", "c"];
  expect(reorder(original, "c", "a")).toEqual(["c", "a", "b"]);
  expect(reorder(original, "a", "c")).toEqual(["b", "c", "a"]);
  expect(reorder(original, "missing", "a")).toEqual(original);
  expect(original).toEqual(["a", "b", "c"]);
});
test("计算器支持小数和除零后重新输入", () => {
  const results = (keys: string[]) =>
    keys.reduce(calculate, { display: "0", replace: false }).display;
  expect(results(["0", ".", "1", "+", "0", ".", "2", "="])).toBe("0.3");
  expect(results(["1", "÷", "0", "="])).toBe("无法计算");
  expect(results(["1", "÷", "0", "=", "9", "×", "2", "="])).toBe("18");
});

test("循环切换按打开顺序进行，保留窗口实例并跳过已经最小化的窗口", () => {
  const { open, cycle, minimize, reveal } = useWindows.getState();
  const current = () => foreground(useWindows.getState().windows);
  open("freellm", { assistantDraft: { source: "结果", question: "保留草稿" } });
  open("notes");
  open("calculator");
  open("files");
  minimize("notes");
  cycle(1);
  expect(current()?.id).toBe("freellm");
  expect(current()?.intent.assistantDraft?.question).toBe("保留草稿");
  expect(current()?.revision).toBe(0);
  cycle(1);
  expect(current()?.id).toBe("calculator");
  cycle(1);
  expect(current()?.id).toBe("files");
  cycle(-1);
  expect(current()?.id).toBe("calculator");
  expect(useWindows.getState().windows.map((w) => w.id)).toEqual([
    "freellm",
    "notes",
    "calculator",
    "files",
  ]);
  reveal();
  cycle(1);
  expect(current()).toBeUndefined();
});

test("桌面来回切换恢复原层级、分区、置顶与最小化状态，打开新窗口后丢弃旧快照", () => {
  const { open, pin, place, minimize, reveal, close, clear } = useWindows.getState();
  const before = () => useWindows.getState().windows;
  open("notes");
  open("calculator");
  open("files");
  minimize("files");
  place("notes", "left");
  pin("calculator");
  const previous = before();
  reveal();
  expect(foreground(before())).toBeUndefined();
  reveal();
  expect(before()).toEqual(previous);
  reveal();
  close("calculator");
  reveal();
  expect(foreground(before())?.id).toBe("notes");
  reveal();
  open("market");
  minimize("market");
  reveal();
  expect(foreground(before())).toBeUndefined();
  open("notes");
  reveal();
  clear();
  expect(useWindows.getState().desktopSnapshot).toEqual([]);
});
