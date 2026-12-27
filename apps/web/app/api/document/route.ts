import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { documentSchema } from "@/lib/validation/market";
import { getDb } from "@/server/db";
import { documents, installations } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { readInput, withUser } from "@/server/http";
import { installKey } from "@/server/market/catalog";

const schema = z.object({ document: documentSchema, revision: z.int().nonnegative() });

export function GET(request: Request) {
  return withUser(request, async (viewer) => {
    const id = z
      .enum(["notes", "calendar", "tasks"])
      .parse(new URL(request.url).searchParams.get("id"));
    const db = await getDb();
    const [row] = await db
      .select({ data: documents.data, revision: documents.revision })
      .from(documents)
      .innerJoin(
        installations,
        and(eq(documents.appId, installations.appId), eq(documents.userId, installations.userId)),
      )
      .where(and(installKey(viewer.id, id), isNull(installations.removedAt)));
    return Response.json(row ?? { revision: 0, data: id === "calendar" ? {} : [] });
  });
}

export function POST(request: Request) {
  return withUser(request, async (viewer) => {
    const { document, revision } = await readInput(request, schema, 512 * 1024);
    const db = await getDb();
    const userId = viewer.id;
    const { appId, data } = document;
    const saved = await db.transaction(async (tx) => {
      const [installed] = await tx
        .select()
        .from(installations)
        .where(and(installKey(userId, appId), isNull(installations.removedAt)))
        .for("share");
      if (!installed) throw new AppError("请先安装应用", 403);
      const content = { data, revision: revision + 1 };
      const [result] =
        revision === 0
          ? await tx
              .insert(documents)
              .values({ userId, appId, ...content })
              .onConflictDoNothing()
              .returning({ revision: documents.revision })
          : await tx
              .update(documents)
              .set(content)
              .where(
                and(
                  eq(documents.userId, userId),
                  eq(documents.appId, appId),
                  eq(documents.revision, revision),
                ),
              )
              .returning({ revision: documents.revision });
      if (!result) throw new AppError("其他窗口已修改内容，请保留当前文字并重新载入", 409);
      return result;
    });
    return Response.json(saved);
  });
}
