import { afterEach, expect, test } from "vitest";
import { conversationKey, transferToolPreferences } from "@/lib/tools/preferences";
import { type ChatSession, historyFor, newChat, storeChat, titleOf, transcript } from "./freellm";

afterEach(() => localStorage.clear());
function sample(): ChatSession {
  return {
    ...newChat(),
    turns: [{ question: "请帮我\n整理", answer: "结果", status: "done", model: "free-fast" }],
  };
}
test("临时会话没有持久化，手动保存后按账号隔离，注册转移只影响访客本人", () => {
  const chat = sample();
  expect(historyFor("guest")).toEqual([]);
  expect(titleOf(chat)).toBe("请帮我 整理");
  storeChat("guest", chat);
  expect(historyFor("other")).toEqual([]);
  expect(historyFor("guest")[0]?.turns).toEqual(chat.turns);
  transferToolPreferences("guest", "registered");
  expect(historyFor("guest")).toHaveLength(0);
  expect(historyFor("registered")[0]?.turns).toEqual(chat.turns);
  expect(transcript(chat)).toContain("## FreeLLM · free-fast");
});
test("另一页更新后拒绝过时覆盖和删除，删除最后一条清除存储键", () => {
  const chat = sample();
  storeChat("w", chat);
  const previous = historyFor("w")[0];
  if (!previous) throw new Error("没有写入");
  const revised = { ...previous, updated: previous.updated + 1 };
  storeChat("w", revised);
  expect(() => storeChat("w", previous, true)).toThrow("另一页");
  expect(() => storeChat("w", previous)).toThrow("另一页");
  storeChat("w", { ...revised, saved: revised.updated }, true);
  expect(localStorage.getItem(conversationKey("w"))).toBeNull();
});
test("损坏的本机记录不会被静默覆盖，未完成的生成请求不能保存", () => {
  const chat = sample();
  localStorage.setItem(conversationKey("x"), "corrupt");
  expect(() => storeChat("x", chat)).toThrow();
  expect(localStorage.getItem(conversationKey("x"))).toBe("corrupt");
  expect(() =>
    storeChat("y", { ...chat, turns: chat.turns.map((t) => ({ ...t, status: "generating" })) }),
  ).toThrow();
});
