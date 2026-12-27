import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins/anonymous";
import { eq } from "drizzle-orm";

import { env } from "@/lib/env";
import { getDb } from "@/server/db";
import * as schema from "@/server/db/schema";
import { runtime } from "@/server/runtime/registry";

async function createAuth() {
  const db = await getDb();
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true },
    session: { expiresIn: 60 * 60 * 24 * 30 },
    databaseHooks: {
      session: { delete: { after: async (session) => runtime.stopSession(session.id) } },
    },
    plugins: [
      anonymous({
        generateName: () => "访客",
        async onLinkAccount({ anonymousUser, newUser, ctx }) {
          runtime.stopSession(anonymousUser.session.id);
          // 只迁移到新注册的账号。登录已有账号绝不覆盖原桌面。
          if (ctx.path !== "/sign-up/email") return;
          const oldId = anonymousUser.user.id;
          const userId = newUser.user.id;
          await db.transaction(async (tx) => {
            await tx
              .update(schema.apps)
              .set({ ownerId: userId })
              .where(eq(schema.apps.ownerId, oldId));
            // 安装与文档通过外键级联迁移。
            await tx
              .update(schema.desktops)
              .set({ userId })
              .where(eq(schema.desktops.userId, oldId));
          });
        },
      }),
      nextCookies(),
    ],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  instance ??= createAuth().catch((error: unknown) => {
    instance = undefined;
    throw error;
  });
  return instance;
}
