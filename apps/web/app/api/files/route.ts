import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { sharedFiles as files, user } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { readInput, withUser } from "@/server/http";

const name = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine((v) => v !== "." && v !== ".." && !/[\\/\0]/.test(v));
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({ action: z.literal("get"), id: z.uuid() }),
  z.object({ action: z.literal("delete"), id: z.uuid(), revision: z.number().int().positive() }),
  z.object({
    action: z.literal("put"),
    id: z.uuid(),
    name,
    type: z.string().max(255),
    path: z.array(name).max(128),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    content: z.string().max(28 * 1024 * 1024),
    revision: z.number().int().min(0),
  }),
]);
export function POST(request: Request) {
  return withUser(request, async (viewer) => {
    if (viewer.guest) throw new AppError("注册后可传输文件", 403);
    const input = await readInput(request, command, 29 * 1024 * 1024);
    const db = await getDb(),
      own = eq(files.userId, viewer.id);
    if (input.action === "list")
      return Response.json(
        await db
          .select({
            id: files.fileId,
            name: files.name,
            size: files.size,
            digest: files.digest,
            folder: files.folder,
            revision: files.revision,
            updated: files.updatedAt,
          })
          .from(files)
          .where(own),
      );
    const key = and(own, eq(files.fileId, input.id));
    if (input.action === "get") {
      const [row] = await db.select().from(files).where(key);
      if (!row) throw new AppError("文件不存在", 404);
      return Response.json({ ...row, path: JSON.parse(row.folder) });
    }
    return db.transaction(async (tx) => {
      await tx.select({ id: user.id }).from(user).where(eq(user.id, viewer.id)).for("update");
      const [prev] = await tx
        .select({ size: files.size, revision: files.revision })
        .from(files)
        .where(key);
      if ((prev?.revision ?? 0) !== input.revision)
        throw new AppError("云端文件已更改，请刷新并选择保留副本", 409);
      if (input.action === "delete") {
        await tx.delete(files).where(key);
        return Response.json({ deleted: true });
      }
      const data = Buffer.from(input.content, "base64");
      if (
        data.length > 20 * 1024 * 1024 ||
        data.toString("base64") !== input.content ||
        createHash("sha256").update(data).digest("hex") !== input.digest
      )
        throw new AppError("文件校验失败或大于 20 MiB", 422);
      const [total] = await tx
        .select({
          count: sql<number>`count(*)::int`,
          used: sql<number>`coalesce(sum(${files.size}),0)::int`,
        })
        .from(files)
        .where(own);
      if (
        !total ||
        (!prev && total.count >= 4000) ||
        total.used - (prev?.size ?? 0) + data.length > 256 * 1024 * 1024
      )
        throw new AppError("超出 256 MiB 或 4000 个文件的账号配额", 413);
      const value = {
        name: input.name,
        type: input.type,
        folder: JSON.stringify(input.path),
        size: data.length,
        content: input.content,
        digest: input.digest,
        revision: input.revision + 1,
        updatedAt: new Date(),
      };
      await tx
        .insert(files)
        .values({ ...value, fileId: input.id, userId: viewer.id })
        .onConflictDoUpdate({ target: [files.userId, files.fileId], set: value });
      return Response.json({ revision: value.revision });
    });
  });
}
