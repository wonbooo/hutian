import { createPublicKey, verify } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { developerKeys as keys, user } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { readInput, withUser } from "@/server/http";

const publicKey = z.string().base64().length(60);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({ action: z.literal("register"), publicKey, signature: z.string().base64().length(88) }),
  z.object({
    action: z.literal("review"),
    id: z.string().max(180),
    publicKey,
    verified: z.boolean(),
  }),
]);
export function POST(request: Request) {
  return withUser(request, async (viewer) => {
    const input = await readInput(request, command);
    const db = await getDb();
    if (input.action === "list")
      return Response.json(
        await db
          .select({
            id: keys.userId,
            name: user.name,
            publicKey: keys.publicKey,
            verified: keys.verified,
          })
          .from(keys)
          .innerJoin(user, eq(user.id, keys.userId))
          .where(viewer.admin ? undefined : eq(keys.verified, true))
          .limit(500),
      );
    if (viewer.guest) throw new AppError("请先注册", 403);
    if (input.action === "review") {
      if (!viewer.admin || input.id === viewer.id) throw new AppError("需要其他管理员审核", 403);
      const result = await db
        .update(keys)
        .set({ verified: input.verified })
        .where(and(eq(keys.userId, input.id), eq(keys.publicKey, input.publicKey)))
        .returning({ id: keys.userId });
      if (!result.length) throw new AppError("公钥已变更，请刷新", 409);
    } else {
      let ok = false;
      try {
        const key = createPublicKey({
          key: Buffer.from(input.publicKey, "base64"),
          format: "der",
          type: "spki",
        });
        ok =
          key.asymmetricKeyType === "ed25519" &&
          verify(
            null,
            Buffer.from(`hutian-developer/1\n${viewer.id}`),
            key,
            Buffer.from(input.signature, "base64"),
          );
      } catch {
        ok = false;
      }
      if (!ok) throw new AppError("公钥证明与当前账号不符", 400);
      await db
        .insert(keys)
        .values({ userId: viewer.id, publicKey: input.publicKey })
        .onConflictDoUpdate({
          target: keys.userId,
          set: { publicKey: input.publicKey, verified: false },
        });
    }
    return Response.json({ ok: true });
  });
}
