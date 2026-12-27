import { z } from "zod";
import { appId, version } from "./market";

export const nodeCall = z
  .object({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    path: z
      .string()
      .max(2048)
      .regex(/^\/(?!\/)[\x21-\x7e]*$/)
      .refine((value) => !value.includes("\\") && !value.includes("#")),
    body: z.string().max(64 * 1024),
    contentType: z.enum(["application/json", "text/plain", "application/x-www-form-urlencoded"]),
  })
  .strict();

const target = { id: appId, version, session: z.uuid() };
export const runtimeCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({ ...target, action: z.literal("background") }),
  z.object({ ...target, action: z.literal("detach") }),
  z.object({ ...target, action: z.literal("open") }),
  z.object({ ...target, action: z.literal("request"), call: nodeCall }),
  z.object({ ...target, action: z.literal("close") }),
]);

export const nodeResponse = z.object({
  record: z.string().max(65536).optional(),
  status: z.int().min(200).max(599),
  body: z.string().max(512 * 1024),
  contentType: z.enum(["application/json", "text/plain", "text/html"]),
});

export type NodeCall = z.infer<typeof nodeCall>;
export type NodeResponse = z.infer<typeof nodeResponse>;
export type RuntimeCommand = z.infer<typeof runtimeCommand>;
