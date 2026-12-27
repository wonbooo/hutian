import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { runtimeCommand } from "@/lib/validation/runtime";
import { getDb } from "@/server/db";
import { apps, installations, releases } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { readInput, withUser } from "@/server/http";
import { installKey } from "@/server/market/catalog";
import { openNode } from "@/server/runtime/podman";
import { runtime as windows } from "@/server/runtime/registry";

export function POST(request: Request) {
  return withUser(request, async (viewer, sessionId) => {
    if (!viewer.canRunNode) throw new AppError("当前桌面未启用 Node.js 容器", 403);
    const input = await readInput(request, runtimeCommand, 256 * 1024);
    const target = {
      userId: viewer.id,
      sessionId,
      appId: input.id,
      version: input.version,
      windowId: input.session,
    };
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
    return Response.json(
      await openNode(target, async () => {
        const app = await lookup();
        if (!app.source || createHash("sha256").update(app.source).digest("hex") !== app.digest)
          throw new AppError("应用包校验失败", 422);
        return { source: app.source, format: app.format };
      }),
    );
  });
}
