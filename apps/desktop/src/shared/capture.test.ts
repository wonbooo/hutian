import { expect, test } from "vitest";
import { canAskToCapture, chosenSource } from "./capture";

const allowed = ["https://hutian.example.org"];
const request = {
  topLevel: true,
  securityOrigin: "https://hutian.example.org/",
  page: "https://hutian.example.org/",
  audioRequested: false,
  videoRequested: true,
  userGesture: true,
};
test("只有用户在受信主页面主动请求无音频共享才能触发选屏", () => {
  expect(canAskToCapture(request, allowed)).toBe(true);
  for (const patch of [
    { topLevel: false },
    { securityOrigin: "null" },
    { securityOrigin: "https://example.com" },
    { page: "https://hutian.example.org/services/world.html" },
    { page: "https://elsewhere.example.com" },
    { page: "data:text/html,sample" },
    { page: "devtools://devtools/bundled" },
    { userGesture: false },
    { audioRequested: true },
    { videoRequested: false },
  ])
    expect(canAskToCapture({ ...request, ...patch }, allowed)).toBe(false);
});
test("显示器按稳定标识选择，多屏或来源不明确时拒绝", () => {
  const displays = [{ display_id: "3" }, { display_id: "5" }];
  expect(chosenSource(displays, 5, 2)).toBe(displays[1]);
  expect(chosenSource(displays, 1, 2)).toBeUndefined();
  expect(chosenSource([{ display_id: "" }], 1, 2)).toBeUndefined();
  expect(chosenSource([{ display_id: "3" }], 1, 1)).toBeUndefined();
  expect(chosenSource([{ display_id: "" }], 1, 1)).toBeDefined();
  expect(chosenSource([], 1, 1)).toBeUndefined();
});
