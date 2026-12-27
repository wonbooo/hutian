import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { runtimeCommand } from "@/lib/validation/runtime";
import { getDb } from "@/server/db";
import { appRecords, apps, installations, releases } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { readInput, withUser } from "@/server/http";
import { installKey } from "@/server/market/catalog";
import { openNode } from "@/server/runtime/podman";
import { runtime as windows } from "@/server/runtime/registry";

export function POST(request: Request) {
  return withUser(request, async (viewer, sessionId) => {
    if (!viewer.canRunNode) throw new AppError("当前桌面未启用 Node.js 容器", 403);
    const input = await readInput(request, runtimeCommand, 256 * 1024);
    if (input.action === "list") return Response.json(windows.list(viewer.id, sessionId));
    const target = {
      userId: viewer.id,
      sessionId,
      appId: input.id,
      version: input.version,
      windowId: input.session,
    };
    if (input.action === "background")
      return Response.json({ enabled: windows.background(target) });
    if (input.action === "detach") {
      windows.detach(target);
      return Response.json({ ok: true });
    }
    if (input.action === "close") {
      windows.stop(target);
      return Response.json({ closed: true });
    }
    const lookup = async () => {
      const db = await getDb();
      const [app] = await db
        .select({
          format: releases.format,
          digest: releases.digest,
          ...(input.action === "open" ? { source: releases.payload } : {}),
        })
        .from(installations)
        .innerJoin(apps, eq(installations.appId, apps.id))
        .innerJoin(
          releases,
          and(eq(installations.appId, releases.appId), eq(installations.version, releases.version)),
        )
        .where(
          and(
            installKey(viewer.id, input.id),
            eq(installations.version, input.version),
            isNull(installations.removedAt),
            eq(apps.kind, "node"),
          ),
        );
      if (!app || (app.format !== "cjs" && app.format !== "mjs")) {
        windows.stop(target);
        throw new AppError("只能运行当前安装的 Node.js 版本", 403);
      }
      return { source: app.source, format: app.format, digest: app.digest } as const;
    };
    if (input.action === "request") {
      await lookup();
      return Response.json(await windows.request(target, input.call));
    }
    if (windows.canReconnect(target)) {
      await lookup();
      const resume = windows.reconnect(target);
      if (resume) return Response.json(await resume);
    }
    // 新进程在读取应用和数据前先预约，确保启动期间关窗能取消预约。
    const key = and(eq(appRecords.userId, viewer.id), eq(appRecords.appId, input.id));
    let revision = 0;
    return Response.json(
      await openNode(
        target,
        async () => {
          const app = await lookup();
          if (!app.source || createHash("sha256").update(app.source).digest("hex") !== app.digest)
            throw new AppError("应用包校验失败", 422);
          const [saved] = await (await getDb()).select().from(appRecords).where(key);
          revision = saved?.revision ?? 0;
          return { source: app.source, format: app.format, initial: saved?.data };
        },
        async (data) => {
          const result = await (await getDb())
            .insert(appRecords)
            .values({ userId: viewer.id, appId: input.id, data, revision: revision + 1 })
            .onConflictDoUpdate({
              target: [appRecords.userId, appRecords.appId],
              set: { data, revision: revision + 1 },
              setWhere: eq(appRecords.revision, revision),
            })
            .returning({ revision: appRecords.revision });
          if (!result.length) throw Error("应用数据有变动");
          revision++;
        },
      ),
    );
  });
}
