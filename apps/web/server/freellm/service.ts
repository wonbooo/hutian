import "server-only";
import { z } from "zod";
import type { ChatInput, ModelStatus, ResponseEvent } from "@/lib/validation/freellm";
import { AppError } from "@/server/errors";
import type { Gateway } from "./config";
import { modelOutput, readJson } from "./stream";

// 进程内限额针对单机部署，网关端仍可独立限制不同用户的配额。
export class RequestSlots {
  private readonly active = new Set<string>();
  private readonly history = new Map<string, number[]>();
  take(id: string, now = Date.now()) {
    if (this.active.has(id)) throw new AppError("已有回答正在生成，请先停止或稍后重试", 429);
    if (this.active.size >= 6) throw new AppError("当前服务繁忙，请稍后重试", 429);
    for (const [key, times] of this.history)
      if ((times.at(-1) ?? 0) <= now - 60000) this.history.delete(key);
    const recent = (this.history.get(id) ?? []).filter((t) => t > now - 60000);
    if (recent.length >= 15 || this.history.size >= 1024)
      throw new AppError("请求较频繁，请稍后重试", 429);
    this.history.set(id, [...recent, now]);
    this.active.add(id);
    let released = false;
    return () => {
      if (!released) this.active.delete(id);
      released = true;
    };
  }
}
const limits = new RequestSlots();
function failure(status: number) {
  if (status === 401 || status === 403)
    return new AppError("FreeLLM 网关拒绝访问，请检查服务端密钥和模型权限", 502);
  if (status === 429) return new AppError("模型暂时繁忙或额度不足，请稍后重试或切换模型", 429);
  if (status === 404) return new AppError("未找到模型或网关接口，请检查服务端地址和模型名", 502);
  if (status === 400 || status === 413 || status === 422)
    return new AppError("网关未接受请求，请缩短上下文或切换模型", 422);
  return new AppError("FreeLLM 网关暂时不可用，请稍后重试", 502);
}
function asError(e: unknown, signal: AbortSignal) {
  if (signal.aborted) return new AppError("请求已停止或超时，请稍后重试", 504);
  if (e instanceof AppError) return e;
  return new AppError("无法读取 FreeLLM 回答，请检查服务连接后重试", 502);
}
async function upstream(connection: Gateway, signal: AbortSignal, input?: ChatInput) {
  const url = connection.base + (input ? "/chat/completions" : "/models");
  const response = await fetch(url, {
    method: input ? "POST" : "GET",
    headers: connection.headers,
    cache: "no-store",
    redirect: "error",
    signal,
    body: input
      ? JSON.stringify({
          model: input.model,
          stream: true,
          max_tokens: 1024,
          messages: [
            {
              role: "system",
              content:
                "你是壶天桌面的智能助手。请使用用户提问的语言，准确、简洁地回答。不确定时如实说明。你只能读取用户发送的文字，没有操作桌面、文件或联网的权限。",
            },
            ...input.messages,
          ],
        })
      : undefined,
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw failure(response.status);
  }
  return response;
}
const listing = z.object({ data: z.array(z.object({ id: z.string() })) });
export async function checkModels(
  connection: Gateway,
  id: string,
  source: AbortSignal,
): Promise<ModelStatus> {
  const release = limits.take(id);
  const signal = AbortSignal.any([source, AbortSignal.timeout(12000)]);
  try {
    const response = await upstream(connection, signal);
    const models = listing.parse(await readJson(response));
    const available = new Set(models.data.map((m) => m.id));
    return { listed: connection.models.filter((m) => available.has(m)) };
  } catch (error) {
    throw asError(error, signal);
  } finally {
    release();
  }
}
export async function reply(
  connection: Gateway,
  id: string,
  source: AbortSignal,
  input: ChatInput,
) {
  const release = limits.take(id);
  const stop = new AbortController();
  const signal = AbortSignal.any([source, stop.signal, AbortSignal.timeout(120000)]);
  try {
    const response = await upstream(connection, signal, input);
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        function send(event: ResponseEvent) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
        try {
          for await (const event of modelOutput(response)) {
            if (source.aborted || stop.signal.aborted) break;
            send(event);
          }
        } catch (error) {
          if (!source.aborted && !stop.signal.aborted)
            send({ type: "error", message: asError(error, signal).message });
        } finally {
          release();
          if (!stop.signal.aborted) controller.close();
        }
      },
      cancel() {
        stop.abort();
        release();
      },
    });
    return new Response(body, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    release();
    if (error instanceof AppError || signal.aborted) throw asError(error, signal);
    throw new AppError("连接不到 FreeLLM 网关，请确认服务已启动", 502);
  }
}
