import { z } from "zod";

import { categories, permissions, publishIcons, wallpapers } from "@/lib/market";

export const maxPackageBytes = 1024 * 1024;

const safeText = z
  .string()
  .refine((s) => !s.includes("\0") && s.isWellFormed(), "请使用有效的 UTF-8 文本");
const label = (max: number) =>
  z.string().trim().min(1, "请填写此项").max(max, `最多 ${max} 个字符`).pipe(safeText);
export const appId = z.string().regex(/^[a-z0-9-]{1,64}$/);
export const version = z
  .string()
  .regex(/^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/, "请使用三段版本号，例如 1.0.0");

export function compareVersions(left: string, right: string) {
  const toNumber = (v: string) => v.split(".").reduce((sum, part) => sum * 10000 + Number(part), 0);
  return toNumber(left) - toNumber(right);
}

export function isLoopback(hostname: string) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}

export const serviceUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    if (!/^https?:\/\//i.test(value) || /[\s\\]/.test(value) || !URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      !url.username && !url.password && (url.protocol === "https:" || isLoopback(url.hostname))
    );
  }, "请填写 HTTPS 网址或本机 HTTP 地址，不要包含账号密码");

export const publishSchema = z
  .object({
    id: appId.optional(),
    name: label(16),
    description: label(100),
    kind: z.enum(["service", "html", "node"]),
    icon: z.enum(publishIcons),
    category: z.enum(categories),
    version,
    isPublic: z.boolean(),
    url: z.string(),
    filename: z.string().max(255),
    content: safeText,
    permissions: z.array(z.enum(permissions)).max(3).optional(),
  })
  .strict()
  .superRefine((input, ctx) => {
    const issue = (field: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [field], message });
    if (input.kind !== "html" && input.permissions?.length)
      issue("permissions", "仅 HTML 应用支持 SDK 权限");
    if (input.kind === "service") {
      const parsed = serviceUrl.safeParse(input.url);
      if (!parsed.success) issue("url", parsed.error.issues[0]?.message ?? "网址无效");
      else if (input.isPublic && isLoopback(new URL(parsed.data).hostname))
        issue("url", "本机服务只能发布到个人坊市");
      if (input.content || input.filename) issue("content", "服务无需上传文件");
      return;
    }
    if (input.url) issue("url", "软件包不能指定外部网址");
    if (!input.content.trim()) return issue("content", "请先选择应用文件");
    if (new TextEncoder().encode(input.content).length > maxPackageBytes)
      return issue("content", "文件不能超过 1 MB");
    if (input.kind === "html") {
      if (
        !/\.html?$/i.test(input.filename) ||
        !/<(?:!doctype\s+html|html|body|head|div|main|script|h[1-6]|p|button)\b/i.test(
          input.content,
        )
      ) {
        issue("content", "请选择有效的单文件 HTML 应用");
      }
    } else if (!/\.(mjs|cjs|js)$/i.test(input.filename))
      issue("content", "请选择 .cjs、.mjs 或 .js 入口文件");
  });

const target = { id: appId };
export const desktopAction = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("install"),
    rollback: z.boolean().optional(),
    ...target,
    version,
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.object({ action: z.literal("remove"), ...target }),
  z.object({ action: z.literal("restore"), ...target }),
  z.object({ action: z.literal("purge"), ...target }),
  z.object({ action: z.literal("pin"), ...target, pinned: z.boolean() }),
  z.object({ action: z.literal("order"), ids: z.array(appId).max(256) }),
  z.object({ action: z.literal("wallpaper"), wallpaper: z.enum(wallpapers) }),
  z.object({ action: z.literal("listing"), ...target, listed: z.boolean() }),
]);

export type PublishInput = z.infer<typeof publishSchema>;
export type DesktopAction = z.infer<typeof desktopAction>;

export const loginSchema = z
  .object({
    mode: z.enum(["sign-in", "sign-up"]),
    name: z.string().trim().max(24, "昵称最多 24 个字符"),
    email: z.email("请输入有效邮箱"),
    password: z.string().min(8, "密码至少 8 位").max(128, "密码最多 128 位"),
  })
  .refine((input) => input.mode !== "sign-up" || !!input.name, {
    path: ["name"],
    message: "请输入昵称",
  });

export const taskLabel = label(120);
export const documentSchema = z.discriminatedUnion("appId", [
  z.object({
    appId: z.literal("notes"),
    data: z.array(z.object({ id: z.uuid(), text: safeText })).max(100),
  }),
  z.object({
    appId: z.literal("tasks"),
    data: z.array(z.object({ id: z.uuid(), text: taskLabel, done: z.boolean() })).max(300),
  }),
  z.object({
    appId: z.literal("calendar"),
    data: z.record(z.iso.date(), z.string().max(300).pipe(safeText)),
  }),
]);
export type AppDocument = z.infer<typeof documentSchema>;
