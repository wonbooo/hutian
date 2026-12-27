import "server-only";
import { z } from "zod";
import { maxReply, type ResponseEvent } from "@/lib/validation/freellm";
import { AppError } from "@/server/errors";

const messagePart = z.object({ content: z.string().nullish() });
const event = z.object({
  error: z.unknown().optional(),
  choices: z
    .array(
      z.object({
        delta: messagePart.optional(),
        message: messagePart.optional(),
        finish_reason: z.string().nullish(),
        index: z.number().optional(),
      }),
    )
    .optional(),
});

async function* decoded(response: Response, limit: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new AppError("网关没有返回内容", 502);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new AppError("网关响应过大，请缩短问题", 502);
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
export async function readJson(response: Response): Promise<unknown> {
  let body = "";
  for await (const chunk of decoded(response, 1024 * 1024)) body += chunk;
  return JSON.parse(body);
}
// SSE 的网络分块可能落在 UTF-8 字符、CRLF 或 JSON 内部。仅在完整事件上解析。
async function* packets(response: Response) {
  if (response.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    yield await readJson(response);
    yield null;
    return;
  }
  let buffer = "",
    lines: string[] = [];
  for await (const chunk of decoded(response, 4 * 1024 * 1024)) {
    buffer += chunk;
    let end = buffer.indexOf("\n");
    while (end >= 0) {
      const line = buffer.slice(0, end).replace(/\r$/, "");
      buffer = buffer.slice(end + 1);
      if (line.startsWith("data:")) lines.push(line.slice(5).replace(/^ /, ""));
      if (!line && lines.length) {
        const data = lines.join("\n").trim();
        lines = [];
        if (data === "[DONE]") {
          yield null;
          return;
        }
        if (data) yield JSON.parse(data);
      }
      end = buffer.indexOf("\n");
    }
    if (buffer.length > 131072 || lines.length > 256) throw new AppError("模型响应格式无效", 502);
  }
  if (buffer.trim().startsWith("data:")) lines.push(buffer.trim().slice(5).trim());
  const tail = lines.join("\n").trim();
  if (tail) yield tail === "[DONE]" ? null : JSON.parse(tail);
}

export async function* modelOutput(response: Response): AsyncGenerator<ResponseEvent> {
  let count = 0,
    finished = false,
    limited = false,
    content = false;
  for await (const payload of packets(response)) {
    if (payload === null) {
      finished = true;
      break;
    }
    const part = event.parse(payload);
    if (part.error) throw new AppError("模型未能完成本次回答，请稍后重试", 502);
    const choice = part.choices?.find((c) => c.index === 0 || c.index === undefined);
    if (!choice) continue;
    if (choice.finish_reason) {
      if (!["stop", "length", "max_tokens"].includes(choice.finish_reason))
        throw new AppError("模型未能完成本次回答，请调整提问后重试", 502);
      limited = choice.finish_reason !== "stop";
      finished = true;
    }
    // 仅传递正文。忽略上游推理字段、工具调用、响应头、调试信息与计费明细。
    const text = choice.delta?.content ?? choice.message?.content;
    if (!text) continue;
    if (text.trim()) content = true;
    count += text.length;
    if (count > maxReply) throw new AppError("回答超过显示上限，请精简问题后重试", 502);
    yield { type: "delta", text };
  }
  if (!finished) throw new AppError("连接提前中断，回答可能不完整", 502);
  if (!content) throw new AppError("模型未返回正文，请重新提问或切换模型", 502);
  yield { type: "end", limited };
}
