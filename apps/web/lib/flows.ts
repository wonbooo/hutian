import { z } from "zod";
import { flowKey } from "./tools/preferences";
export const operators = {
  trim: "去掉首尾空白",
  lines: "移除空行",
  unique: "逐行去重",
  sort: "逐行排序",
  upper: "转大写",
  lower: "转小写",
  json: "格式化 JSON",
  min: "压缩 JSON",
  url: "网址编码",
  decode: "网址解码",
  ask: "交给 FreeLLM",
  tool: "交给开发工具箱",
  save: "保存到收纳",
} as const;

export type Step = keyof typeof operators;
const op = z.enum(Object.keys(operators) as [Step, ...Step[]]);
export const flowSchema = z
  .object({
    format: z.literal("hutian-flow/1"),
    name: z.string().trim().min(1).max(36),
    steps: z.array(op).min(1).max(20),
  })
  .strict()
  .refine(
    (f) => !f.steps.slice(0, -1).some((id) => ["ask", "tool", "save"].includes(id)),
    "发送或保存必须为最后一步",
  );
export type Flow = z.infer<typeof flowSchema>;
export const librarySchema = z.array(flowSchema).max(40);
export function library(viewer: string) {
  try {
    return librarySchema.parse(JSON.parse(localStorage.getItem(flowKey(viewer)) ?? "[]"));
  } catch {
    return [];
  }
}
export function transform(input: string, steps: Step[]) {
  let text = input;
  if (input.length > 150000) throw Error("输入最多 15 万字");
  for (const id of steps) {
    switch (id) {
      case "trim":
        text = text.trim();
        break;
      case "lines":
        text = text
          .split(/\r?\n/)
          .filter((s) => s.trim())
          .join("\n");
        break;
      case "unique":
        text = Array.from(new Set(text.split(/\r?\n/))).join("\n");
        break;
      case "sort":
        text = text.split(/\r?\n/).sort().join("\n");
        break;
      case "upper":
        text = text.toUpperCase();
        break;
      case "lower":
        text = text.toLowerCase();
        break;
      case "json":
      case "min": {
        const data: unknown = JSON.parse(text);
        if (id === "json") {
          const stack: [unknown, number][] = [[data, 0]];
          while (stack.length) {
            const next = stack.pop();
            if (!next) break;
            const [v, d] = next;
            if (d > 64) throw Error("JSON 层级太深");
            if (v && typeof v === "object")
              for (const child of Object.values(v)) stack.push([child, d + 1]);
          }
        }
        text = JSON.stringify(data, null, id === "json" ? 2 : 0);
        break;
      }
      case "url":
        text = encodeURIComponent(text);
        break;
      case "decode":
        text = decodeURIComponent(text);
        break;
    }
    if (text.length > 300000) throw Error("输出过长，已停止");
  }
  return text;
}
