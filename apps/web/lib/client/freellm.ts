import { z } from "zod";
import { conversationKey } from "@/lib/tools/preferences";
import {
  type ChatInput,
  maxQuestion,
  maxReply,
  modelId,
  responseEvent,
  type Turn,
} from "@/lib/validation/freellm";
import { ServiceError } from "./api";

const savedTurn = z.object({
  question: z.string().min(1).max(maxQuestion),
  answer: z.string().max(maxReply),
  model: modelId,
  status: z.enum(["done", "limited", "stopped", "error"]),
  error: z.string().max(200).optional(),
});
const savedSession = z.object({
  id: z.uuid(),
  updated: z.number().int().nonnegative(),
  turns: z.array(savedTurn).min(1).max(50),
});
const stored = z.array(savedSession).max(24);
export type ChatSession = {
  id: string;
  updated: number;
  turns: Turn[];
  saved?: number;
  draft?: string;
};
export function newChat(): ChatSession {
  return { id: crypto.randomUUID(), updated: Date.now(), turns: [] };
}
export function historyFor(viewer: string): ChatSession[] {
  const raw = localStorage.getItem(conversationKey(viewer));
  if (!raw) return [];
  return stored.parse(JSON.parse(raw)).map((s) => ({ ...s, saved: s.updated }));
}
export function storeChat(viewer: string, chat: ChatSession, remove = false) {
  const sessions = historyFor(viewer);
  const existing = sessions.find((s) => s.id === chat.id);
  if (existing?.updated !== chat.saved)
    throw new Error("另一页已更改这段对话，请导出副本后重新打开");
  const others = sessions.filter((s) => s.id !== chat.id);
  if (!remove && others.length >= 24) throw new Error("本机最多保存 24 段对话，请先删除旧记录");
  const next = stored.parse(remove ? others : [chat, ...others]);
  try {
    if (next.length) localStorage.setItem(conversationKey(viewer), JSON.stringify(next));
    else localStorage.removeItem(conversationKey(viewer));
  } catch {
    throw new Error("本机存储受限或已满，请下载副本");
  }
}
export function titleOf(chat: ChatSession) {
  if (!chat.turns.length && chat.draft?.trim())
    return `草稿 · ${chat.draft.trim().replace(/\s+/g, " ").slice(0, 32)}`;
  return chat.turns[0]?.question.trim().replace(/\s+/g, " ").slice(0, 40) || "新对话";
}
export function transcript(chat: ChatSession) {
  return chat.turns
    .map(
      (t) =>
        `## 我\n\n${t.question}\n\n## FreeLLM · ${t.model}\n\n${t.answer || "（未生成回答）"}${t.status !== "done" ? "\n\n> 此次回答未完成。" : ""}`,
    )
    .join("\n\n---\n\n");
}
export async function streamChat(
  viewer: string,
  input: ChatInput,
  signal: AbortSignal,
  delta: (text: string) => void,
) {
  const response = await fetch("/api/freellm", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Hutian-Viewer": viewer },
    cache: "no-store",
    body: JSON.stringify(input),
    signal,
  });
  if (!response.ok) {
    const result = z
      .object({ error: z.string().max(200) })
      .safeParse(await response.json().catch(() => null));
    throw new ServiceError(
      result.success ? result.data.error : "暂时无法请求 FreeLLM",
      response.status,
    );
  }
  if (!response.body) throw new Error("没有收到回答");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let end = buffer.indexOf("\n");
      while (end >= 0) {
        const item = responseEvent.parse(JSON.parse(buffer.slice(0, end)));
        buffer = buffer.slice(end + 1);
        if (item.type === "error") throw new ServiceError(item.message, 502);
        if (item.type === "end") return item.limited;
        delta(item.text);
        end = buffer.indexOf("\n");
      }
      if (buffer.length > 131072) throw new Error("模型响应格式无效");
    }
    throw new Error("连接提前中断，请重试");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
