import { createHash } from "node:crypto";
import { and, avg, count, desc, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import { env } from "@/lib/env";
import { command } from "@/lib/hub";
import { getDb } from "@/server/db";
import {
  apps,
  desktops,
  installations,
  releases,
  reviews,
  session,
  user,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { gateway, infoFor } from "@/server/freellm/config";
import { checkModels } from "@/server/freellm/service";
import { readInput, withUser } from "@/server/http";
import { installKey, releaseKey } from "@/server/market/catalog";
import { checkEngine } from "@/server/runtime/podman";
import { runtime as registry } from "@/server/runtime/registry";

export function POST(request: Request) {
  return withUser(request, async (viewer, current) => {
    const input = await readInput(request, command, 384 * 1024);
    const id = viewer.id;
    const db = await getDb();
    const denied = () => new AppError("当前账号无权操作", 403);
    switch (input.action) {
      case "runtime": {
        const info = infoFor(env, viewer);
        const [node, assistant] = await Promise.all([
          viewer.canRunNode
            ? checkEngine().then(
                () => "非特权引擎连接正常",
                () => "无法连接非特权 Podman",
              )
            : "未启用或未授权",
          info.state === "configured"
            ? checkModels(gateway(env, viewer), id, request.signal).then(
                (data) => (data.listed.length ? data.listed.join("、") : "网关未提供已授权模型"),
                () => "网关不可用或拒绝访问",
              )
            : info.state === "restricted"
              ? "当前账号未授权"
              : "未配置网关",
        ]);
        return Response.json({ node, assistant });
      }
      case "account": {
        const devices = await db
          .select({ id: session.id, agent: session.userAgent, time: session.updatedAt })
          .from(session)
          .where(and(eq(session.userId, id), gt(session.expiresAt, new Date())))
          .orderBy(desc(session.updatedAt));
        const [state] = await db
          .select({ syncedAt: desktops.syncedAt, preferences: desktops.preferences })
          .from(desktops)
          .where(eq(desktops.userId, id));
        return Response.json({
          ...state,
          devices: devices.map((d) => ({ ...d, current: current === d.id })),
        });
      }
      case "sync": {
        if (viewer.guest) throw denied();
        const updated = await db
          .update(desktops)
          .set({ preferences: input.preferences, syncedAt: new Date() })
          .where(
            and(
              eq(desktops.userId, id),
              input.previous
                ? eq(desktops.syncedAt, new Date(input.previous))
                : isNull(desktops.syncedAt),
            ),
          )
          .returning({ id: desktops.userId });
        if (!updated.length) throw new AppError("其他设备已更新，请刷新后重新选择", 409);
        return Response.json({ ok: true });
      }
      case "revoke": {
        if (input.session === current) throw new AppError("请使用退出登录");
        const revoked = await db
          .delete(session)
          .where(and(eq(session.userId, id), eq(session.id, input.session)))
          .returning({ id: session.id });
        if (!revoked.length) throw denied();
        registry.stopSession(input.session);
        return Response.json({ ok: true });
      }
      case "source":
      case "queue":
      case "review": {
        if (!viewer.admin) throw denied();
        const eligible = and(eq(apps.isPublic, true), isNotNull(apps.ownerId));
        if (input.action === "queue") {
          return Response.json(
            await db
              .select({
                id: apps.id,
                name: apps.name,
                description: apps.description,
                kind: apps.kind,
                author: user.name,
                version: apps.version,
                review: apps.review,
                digest: releases.digest,
                permissions: releases.permissions,
              })
              .from(apps)
              .innerJoin(user, eq(user.id, apps.ownerId))
              .innerJoin(
                releases,
                and(eq(apps.id, releases.appId), eq(apps.version, releases.version)),
              )
              .where(eligible)
              .orderBy(desc(apps.updatedAt)),
          );
        }
        const where = and(eligible, eq(apps.id, input.id), eq(apps.version, input.version));
        if (input.action === "source") {
          const [source] = await db
            .select({ payload: releases.payload })
            .from(apps)
            .innerJoin(releases, releaseKey(input.id, input.version))
            .where(where);
          if (!source) throw denied();
          return Response.json(source);
        }
        await db.transaction(async (tx) => {
          const [row] = await tx
            .update(apps)
            .set({ review: input.approve ? "approved" : "rejected", listed: input.approve })
            .where(where)
            .returning({ id: apps.id });
          if (!row) throw new AppError("审核版本已变更，请刷新", 409);
          await tx
            .update(releases)
            .set({ published: input.approve })
            .where(releaseKey(input.id, input.version));
        });
        return Response.json({ ok: true });
      }
      case "rate":
      case "detail": {
        const [app] = await db
          .select({ owner: apps.ownerId, public: apps.isPublic, installed: installations.appId })
          .from(apps)
          .leftJoin(installations, and(installKey(id, input.id), isNull(installations.removedAt)))
          .where(
            and(
              eq(apps.id, input.id),
              eq(apps.listed, true),
              or(eq(apps.ownerId, id), eq(apps.isPublic, true)),
            ),
          );
        if (!app) throw denied();
        if (input.action === "rate") {
          if (viewer.guest || !app.public || !app.installed || app.owner === id) throw denied();
          const values = { rating: input.rating, comment: input.comment };
          await db
            .insert(reviews)
            .values({ appId: input.id, userId: id, ...values })
            .onConflictDoUpdate({ target: [reviews.userId, reviews.appId], set: values });
          return Response.json({ ok: true });
        }
        const versions = await db
          .select({
            version: releases.version,
            digest: releases.digest,
            bytes: releases.bytes,
            format: releases.format,
            url: releases.url,
            permissions: releases.permissions,
          })
          .from(releases)
          .where(
            and(
              eq(releases.appId, input.id),
              app.owner && app.owner !== id ? eq(releases.published, true) : undefined,
            ),
          )
          .orderBy(desc(releases.createdAt));
        const comments = await db
          .select({
            rating: reviews.rating,
            comment: reviews.comment,
            author: user.name,
            userId: reviews.userId,
          })
          .from(reviews)
          .innerJoin(user, eq(user.id, reviews.userId))
          .where(eq(reviews.appId, input.id))
          .orderBy(desc(reviews.updatedAt))
          .limit(40);
        const [stats] = await db
          .select({ average: avg(reviews.rating), total: count() })
          .from(reviews)
          .where(eq(reviews.appId, input.id));
        return Response.json({
          versions,
          comments: comments.map(({ userId, ...c }) => ({
            ...c,
            key: createHash("sha256").update(`${input.id}:${userId}`).digest("hex"),
            mine: userId === id,
          })),
          total: stats?.total ?? 0,
          average: Number(stats?.average ?? 0),
        });
      }
    }
  });
}
