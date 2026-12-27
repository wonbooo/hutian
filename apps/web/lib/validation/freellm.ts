import { z } from "zod";

export const maxQuestion = 4000;
export const maxReply = 16384;
export const contextSize = 6000;
export const contextCount = 21;
export const modelId = z
  .string()
  .trim()
  .regex(/^[\w][\w.:/@+-]{0,139}$/, "模型名称无效");
const content = z
  .string()
  .trim()
  .min(1, "请输入问题")
  .refine((s) => s.isWellFormed() && !s.includes("\0"), "请使用有效的文本");
export const questionSchema = z.object({
  question: content.max(maxQuestion, "问题最多 4,000 个字符"),
});
const chatMessage = z.discriminatedUnion("role", [
  z.object({ role: z.literal("user"), content: content.max(maxQuestion) }).strict(),
  z.object({ role: z.literal("assistant"), content: content.max(maxReply) }).strict(),
]);
export const chatInput = z
  .object({
    model: modelId,
    messages: z
      .array(chatMessage)
      .min(1)
      .max(contextCount)
      .refine(
        (messages) =>
          messages.length % 2 === 1 &&
          messages.every((m, i) => m.role === (i % 2 ? "assistant" : "user")) &&
          messages.reduce((sum, m) => sum + m.content.length, 0) <= contextSize,
        "对话上下文无效或过长，请新建对话",
      ),
  })
  .strict();
export type ChatInput = z.infer<typeof chatInput>;
export type ChatMessage = z.infer<typeof chatMessage>;
export const responseEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("delta"), text: z.string().max(maxReply) }),
  z.object({ type: z.literal("end"), limited: z.boolean() }),
  z.object({ type: z.literal("error"), message: z.string().max(160) }),
]);
export type ResponseEvent = z.infer<typeof responseEvent>;
export type FreeLlmInfo =
  | { state: "missing" | "restricted" }
  | { state: "configured"; models: string[]; loopback: boolean };
export type ModelStatus = { listed: string[] };
export type Turn = {
  question: string;
  answer: string;
  status: "generating" | "done" | "limited" | "stopped" | "error";
  model: string;
  error?: string;
};
export function contextFor(turns: readonly Turn[], question: string): ChatMessage[] {
  const messages: ChatMessage[] = [{ role: "user", content: question.trim() }];
  let size = messages[0]?.content.length ?? 0;
  for (let i = turns.length - 1; i >= 0 && messages.length + 2 <= contextCount; i--) {
    const turn = turns[i];
    if (!turn || !["done", "limited"].includes(turn.status) || !turn.answer.trim()) continue;
    size += turn.question.length + turn.answer.length;
    if (size > contextSize) break;
    messages.unshift(
      { role: "user", content: turn.question },
      { role: "assistant", content: turn.answer },
    );
  }
  return messages;
}
