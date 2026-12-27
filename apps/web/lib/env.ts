import { z } from "zod";
import { modelId } from "@/lib/validation/freellm";
import { serviceUrl } from "@/lib/validation/market";

const freeLlmBase = serviceUrl
  .refine((s) => !/[?#]/.test(s), "FreeLLM 地址不能带查询参数或片段")
  .transform((value) => {
    const url = new URL(value);
    const path = url.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
    return url.origin + (path || "/v1");
  });

/**
 * 环境变量的唯一入口。业务代码从这里导入，不直接读 process.env。
 * 校验失败时抛出，让进程在启动阶段就停下来，而不是带着空配置运行。
 */
const envSchema = z.object({
  HUTIAN_DATA_DIR: z.string().min(1).optional(),
  HUTIAN_LOCAL_GATE: z.string().min(32).optional(),
  HUTIAN_ADMINS: z.string().default(""),
  DATABASE_URL: z.union([
    z.url({ protocol: /^postgres(ql)?$/ }),
    z.string().regex(/^pglite:\/\/[a-z0-9_-]{1,40}$/),
  ]),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32)
    .refine(
      (value) => value !== "replace-with-a-random-32-byte-secret",
      "请用 pnpm setup:local 生成本机密钥或显式配置独立密钥",
    ),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin),
  HUTIAN_NODE_IMAGE: z
    .string()
    .regex(/^[a-z0-9./_-]+@sha256:[a-f0-9]{64}$/)
    .optional(),
  HUTIAN_PODMAN_CONNECTION: z
    .string()
    .regex(/^[\w.-]{1,80}$/)
    .optional(),
  HUTIAN_NODE_USERS: z.string().default(""),
  HUTIAN_PUBLISHERS: z.string().optional(),
  FREELLM_BASE_URL: z.preprocess((s) => (s === "" ? undefined : s), freeLlmBase.optional()),
  FREELLM_API_KEY: z
    .string()
    .trim()
    .regex(/^[\x21-\x7e]{0,2048}$/, "FreeLLM 密钥格式无效")
    .optional(),
  FREELLM_MODELS: z
    .string()
    .default("free-fast,free-smart,free")
    .transform((s) =>
      Array.from(
        new Set(
          s
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean),
        ),
      ),
    )
    .pipe(z.array(modelId).min(1).max(64)),
  HUTIAN_FREELLM_USERS: z.string().default("local"),
});

export const env = envSchema.parse({
  HUTIAN_DATA_DIR: process.env.HUTIAN_DATA_DIR,
  HUTIAN_LOCAL_GATE: process.env.HUTIAN_LOCAL_GATE,
  HUTIAN_ADMINS: process.env.HUTIAN_ADMINS,
  DATABASE_URL: process.env.DATABASE_URL,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  HUTIAN_NODE_IMAGE: process.env.HUTIAN_NODE_IMAGE,
  HUTIAN_PODMAN_CONNECTION: process.env.HUTIAN_PODMAN_CONNECTION,
  HUTIAN_NODE_USERS: process.env.HUTIAN_NODE_USERS,
  HUTIAN_PUBLISHERS: process.env.HUTIAN_PUBLISHERS,
  FREELLM_BASE_URL: process.env.FREELLM_BASE_URL,
  FREELLM_API_KEY: process.env.FREELLM_API_KEY,
  FREELLM_MODELS: process.env.FREELLM_MODELS,
  HUTIAN_FREELLM_USERS: process.env.HUTIAN_FREELLM_USERS,
});
