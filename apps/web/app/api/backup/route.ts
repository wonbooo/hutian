import { and, eq, isNull } from "drizzle-orm";
import { documentsBackup, mergeDocuments } from "@/lib/validation/backup";
import { documentSchema } from "@/lib/validation/market";
import { getDb } from "@/server/db";
import { documents, installations } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { readInput, withUser } from "@/server/http";
import { installKey } from "@/server/market/catalog";

export function GET(request: Request) {
  return withUser(request, async (viewer) => {
    const db = await getDb();
    const rows = await db
      .select({ appId: documents.appId, data: documents.data })
      .from(documents)
      .innerJoin(
        installations,
        and(eq(documents.userId, installations.userId), eq(documents.appId, installations.appId)),
      )
      .where(and(eq(documents.userId, viewer.id), isNull(installations.removedAt)));
    return Response.json(documentsBackup.parse(rows));
  });
}
export function POST(request: Request) {
  return withUser(request, async (viewer) => {
    const incoming = await readInput(request, documentsBackup, 1600 * 1024);
    const db = await getDb();
    const userId = viewer.id;
    await db.transaction(async (tx) => {
      for (const backup of incoming.sort((a, b) => a.appId.localeCompare(b.appId))) {
        const appId = backup.appId;
        const [install] = await tx
          .select()
          .from(installations)
          .where(and(installKey(userId, appId), isNull(installations.removedAt)))
          .for("update");
        if (!install) throw new AppError("请先恢复或安装备份涉及的札记、时辰和待办清单", 409);
        const [current] = await tx
          .select()
          .from(documents)
          .where(and(eq(documents.userId, userId), eq(documents.appId, appId)))
          .for("update");
        const merged = current ? mergeDocuments(documentSchema.parse(current), backup) : backup;
        if (new TextEncoder().encode(JSON.stringify(merged)).length > 510 * 1024)
          throw new AppError("合并后文档过大，请先整理内容", 413);
        const values = { data: merged.data, revision: (current?.revision ?? 0) + 1 };
        await tx
          .insert(documents)
          .values({ userId, appId, ...values })
          .onConflictDoUpdate({ target: [documents.userId, documents.appId], set: values });
      }
    });
    return Response.json({ ok: true });
  });
}
