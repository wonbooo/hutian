import { beforeEach, expect, test } from "vitest";
import { arrangements, snapEdge, snapshot, workspaceSchema, zoneBounds } from "./layout";
import { foreground, useWindows } from "./windows";

beforeEach(() => useWindows.getState().clear());
test("所有分区都在可用桌面内且互不覆盖", () => {
  for (const width of [630, 1280, 1857]) {
    for (const { cells } of arrangements) {
      const rects = cells.map((zone) => zoneBounds(zone, width, 759));
      for (const a of rects) {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x + a.width).toBeLessThanOrEqual(width);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.y + a.height).toBeLessThanOrEqual(759);
        for (const b of rects)
          if (a !== b)
            expect(
              a.x + a.width <= b.x ||
                b.x + b.width <= a.x ||
                a.y + a.height <= b.y ||
                b.y + b.height <= a.y,
            ).toBe(true);
      }
    }
  }
  expect(snapEdge(15, 380, 1500, 800)).toBe("left");
  expect(snapEdge(1499, 719, 1500, 800)).toBe("bottomRight");
  expect(snapEdge(1400, 45, 1500, 800)).toBeUndefined();
});
test("贴靠、手动移动和置顶独立于应用栏固定", () => {
  const { open, pin, focus, place, remember, maximize } = useWindows.getState();
  const get = () => useWindows.getState().windows;
  open("devtoys", { section: "json" });
  open("notes");
  pin("devtoys");
  focus("notes");
  expect(foreground(get())?.id).toBe("notes");
  expect(get()[0]?.pinned).toBe(true);
  maximize("notes");
  place("notes", "right");
  expect(get()[1]).toMatchObject({ full: false, zone: "right" });
  remember("notes", { x: 30, y: 50, width: 800, height: 500 });
  expect(get()[1]?.zone).toBeUndefined();
  expect(get()[0]?.revision).toBe(0);
});
test("恢复工作区不关闭其他窗口、不重新排列已运行应用的节点、不保存输入", () => {
  const { open, arrange, restore, close, pin } = useWindows.getState();
  const get = () => useWindows.getState().windows;
  open("notes");
  open("devtoys", { section: "json", search: "隐私文本" });
  open("powertoys");
  pin("notes");
  arrange(["devtoys", "notes"], ["left", "right"]);
  const layout = snapshot(get());
  expect(layout.map((w) => w.id)).toEqual(["devtoys", "notes"]);
  expect(JSON.stringify(layout)).not.toContain("隐私文本");
  expect(layout[0]?.section).toBe("json");
  expect(layout[1]?.pinned).toBe(true);
  close("devtoys");
  open("focus");
  open("powertoys");
  restore(layout);
  expect(get().map((w) => w.id)).toEqual(["notes", "powertoys", "focus", "devtoys"]);
  expect(get()[1]?.hidden && get()[2]?.hidden).toBe(true);
  expect(get()[3]?.intent.section).toBe("json");
  expect(get()[0]?.zone).toBe("right");
  expect(
    workspaceSchema.safeParse([{ name: "工作", windows: [...layout, ...layout] }]).success,
  ).toBe(false);
  expect(workspaceSchema.safeParse([{ name: "工作", windows: layout }]).success).toBe(true);
});
test("关闭效率工具箱和切换账号都清理指针效果", () => {
  const { setPointer, open, close, clear } = useWindows.getState();
  open("powertoys");
  setPointer("crosshair");
  close("powertoys");
  expect(useWindows.getState().pointer).toBe("off");
  setPointer("click");
  clear();
  expect(useWindows.getState().pointer).toBe("off");
});
