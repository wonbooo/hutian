import { expect, test } from "vitest";
import { shortcutKey, starKey, transferToolPreferences, workspaceKey } from "./preferences";

test("访客升级只迁移对应的快捷键、收藏和工作区，不改写已有偏好和无关账号", () => {
  const before = "visitor-1",
    after = "new-user";
  localStorage.setItem(starKey(before, "devtoys"), '["json"]');
  localStorage.setItem(shortcutKey(before), '{"search":"Alt+Shift+KeyK"}');
  localStorage.setItem(workspaceKey(before), "[]");
  localStorage.setItem(starKey(before, "powertoys"), '["ocr"]');
  localStorage.setItem(starKey(after, "powertoys"), '["zones"]');
  localStorage.setItem(workspaceKey("visitor-2"), "existing");
  transferToolPreferences(before, after);
  expect(localStorage.getItem(starKey(after, "devtoys"))).toBe('["json"]');
  expect(localStorage.getItem(shortcutKey(after))).toBe('{"search":"Alt+Shift+KeyK"}');
  expect(localStorage.getItem(shortcutKey(before))).toBeNull();
  expect(localStorage.getItem(workspaceKey(after))).toBe("[]");
  expect(localStorage.getItem(starKey(before, "devtoys"))).toBeNull();
  expect(localStorage.getItem(starKey(after, "powertoys"))).toBe('["zones"]');
  expect(localStorage.getItem(workspaceKey("visitor-2"))).toBe("existing");
  localStorage.clear();
});
