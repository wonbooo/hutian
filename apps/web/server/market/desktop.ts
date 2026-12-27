import "server-only";
import { and, asc, desc, eq, ilike, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { AppCategory, AppKind, DesktopState } from "@/lib/market";
import type { DesktopAction } from "@/lib/validation/market";
import type { Database } from "@/server/db";
import { apps, desktops, installations, releases, user } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { Viewer } from "@/server/http";
import { defaultInstalls, installKey, releaseKey, seedCatalog } from "./catalog";

const pinnedRelease = alias(releases, "installed_release");
const latestFields = {
  version: releases.version,
  format: releases.format,
  url: releases.url,
  digest: releases.digest,
  bytes: releases.bytes,
  permissions: releases.permissions,
};
const installedFields = {
  version: pinnedRelease.version,
  format: pinnedRelease.format,
  url: pinnedRelease.url,
  digest: pinnedRelease.digest,
  bytes: pinnedRelease.bytes,
  permissions: pinnedRelease.permissions,
};

const listedFor = (userId: string) =>
  and(
    eq(apps.review, "approved"),
    eq(apps.listed, true),
    or(eq(apps.isPublic, true), eq(apps.ownerId, userId)),
  );
const ownInstalls = (userId: string) =>
  and(eq(installations.userId, userId), eq(installations.appId, apps.id));

const initializations = new WeakMap<Database, Promise<void>>();
async function ensureCatalog(db: Database) {
  let ready = initializations.get(db);
  if (!ready) {
    ready = seedCatalog(db).catch((error: unknown) => {
      initializations.delete(db);
      throw error;
    });
    initializations.set(db, ready);
  }
  await ready;
}

export type CatalogFilter = {
  offset: number;
  query: string;
  category?: AppCategory;
  kind?: AppKind;
};
export async function loadDesktop(
  db: Database,
  viewer: Viewer,
  scope?: "desktop" | CatalogFilter,
): Promise<DesktopState> {
  await ensureCatalog(db);
  const userId = viewer.id;
  return db.transaction(async (tx) => {
    let [desktop] = await tx
      .select()
      .from(desktops)
      .where(eq(desktops.userId, userId))
      .for("share");
    if (!desktop) {
      const inserted = await tx
        .insert(desktops)
        .values({ userId })
        .onConflictDoNothing()
        .returning();
      if (inserted.length) await tx.insert(installations).values(defaultInstalls(userId));
      [desktop] = await tx.select().from(desktops).where(eq(desktops.userId, userId));
    }
    if (!desktop) throw new AppError("桌面初始化失败", 409);
    const personal = or(
      isNull(apps.ownerId),
      eq(apps.ownerId, userId),
      isNotNull(installations.appId),
    );
    const market = typeof scope === "object" ? scope : null;
    const needle = `%${(market?.query ?? "").replace(/[\\%_]/g, (value) => `\\${value}`)}%`;
    const filter = market
      ? and(
          listedFor(userId),
          ne(apps.ownerId, userId),
          isNull(installations.appId),
          market.kind ? eq(apps.kind, market.kind) : undefined,
          market.category ? eq(apps.category, market.category) : undefined,
          market.query
            ? or(
                ilike(apps.name, needle),
                ilike(apps.description, needle),
                ilike(user.name, needle),
              )
            : undefined,
        )
      : scope === "desktop"
        ? personal
        : or(listedFor(userId), eq(apps.ownerId, userId), isNotNull(installations.appId));
    const rows = await tx
      .select({
        app: apps,
        author: user.name,
        latest: latestFields,
        install: installations,
        pinned: installedFields,
      })
      .from(apps)
      .innerJoin(releases, and(eq(releases.appId, apps.id), eq(releases.version, apps.version)))
      .leftJoin(user, eq(user.id, apps.ownerId))
      .leftJoin(installations, ownInstalls(userId))
      .leftJoin(
        pinnedRelease,
        and(eq(pinnedRelease.appId, apps.id), eq(pinnedRelease.version, installations.version)),
      )
      .where(filter)
      .orderBy(desc(apps.updatedAt), asc(apps.id))
      .limit(market ? 31 : 2147483647)
      .offset(market?.offset ?? 0);
    return {
      viewer,
      wallpaper: desktop.wallpaper,
      revision: desktop.revision,
      apps: rows.map(({ app, author, latest, install, pinned }) => ({
        id: app.id,
        name: app.name,
        description: app.description,
        icon: app.icon,
        kind: app.kind,
        category: app.category,
        isPublic: app.isPublic,
        listed: app.listed,
        review: app.review,
        official: !app.ownerId,
        owned: app.ownerId === userId,
        author: author ?? "壶天",
        latest: !app.listed && app.ownerId !== userId && pinned ? pinned : latest,
        installed:
          install && pinned
            ? {
                ...pinned,
                position: install.position,
                pinned: install.pinned,
                removed: !!install.removedAt,
              }
            : null,
      })),
    };
  });
}

export async function readArtifact(db: Database, userId: string, id: string, version: string) {
  // 新安装只取可见的当前版本。已安装者即使遇到下架，仍能取回固定版本。
  const [artifact] = await db
    .select({ release: releases, kind: apps.kind })
    .from(releases)
    .innerJoin(apps, eq(apps.id, releases.appId))
    .leftJoin(installations, ownInstalls(userId))
    .where(
      and(
        releaseKey(id, version),
        or(
          and(eq(apps.version, version), listedFor(userId)),
          and(
            listedFor(userId),
            isNull(installations.removedAt),
            isNotNull(installations.appId),
            or(eq(releases.published, true), eq(apps.ownerId, userId), isNull(apps.ownerId)),
          ),
          and(eq(installations.version, version), isNull(installations.removedAt)),
        ),
      ),
    );
  if (!artifact) throw new AppError("此版本不可用，请刷新坊市", 404);
  return artifact;
}

export async function changeDesktop(
  db: Database,
  viewer: Viewer,
  revision: number,
  action: DesktopAction,
) {
  const userId = viewer.id;
  await db.transaction(async (tx) => {
    const [desktop] = await tx
      .update(desktops)
      .set({
        revision: sql`${desktops.revision} + 1`,
        wallpaper: action.action === "wallpaper" ? action.wallpaper : undefined,
      })
      .where(and(eq(desktops.userId, userId), eq(desktops.revision, revision)))
      .returning();
    if (!desktop) throw new AppError("桌面已经在别处修改，请刷新后重试", 409);
    if (action.action === "wallpaper") return;
    if (action.action === "listing") {
      const [changed] = await tx
        .update(apps)
        .set({ listed: action.listed })
        .where(and(eq(apps.id, action.id), eq(apps.ownerId, userId)))
        .returning({ isPublic: apps.isPublic, review: apps.review });
      if (!changed) throw new AppError("无法管理此应用", 403);
      if (action.listed && changed.review !== "approved")
        throw new AppError("此应用需要管理员审核", 403);
      if (action.listed && changed.isPublic && !viewer.canPublish)
        throw new AppError("当前账号没有公开发布权限", 403);
      return;
    }
    const all = await tx.select().from(installations).where(eq(installations.userId, userId));
    const active = all.filter((item) => !item.removedAt);
    if (action.action === "order") {
      const ids = new Set(action.ids);
      if (
        action.ids.length !== active.length ||
        ids.size !== active.length ||
        active.some((item) => !ids.has(item.appId))
      )
        throw new AppError("应用列表已改变，请刷新", 409);
      for (const item of active) {
        const position = action.ids.indexOf(item.appId);
        if (position !== item.position)
          await tx.update(installations).set({ position }).where(installKey(userId, item.appId));
      }
      return;
    }
    const current = all.find((item) => item.appId === action.id);
    const where = installKey(userId, action.id);
    const position = Math.max(-1, ...active.map((item) => item.position)) + 1;
    if (action.action === "install" || action.action === "restore") {
      if ((!current || current.removedAt) && active.length >= 256)
        throw new AppError("桌面已满，请先移除部分应用");
      if (action.action === "restore") {
        if (!current?.removedAt) throw new AppError("应用不在归墟");
        await tx.update(installations).set({ removedAt: null, position }).where(where);
        return;
      }
      if (action.rollback && (!current || current.removedAt))
        throw new AppError("请先安装当前版本", 409);
      const [selected] = await tx
        .select({ version: releases.version, digest: releases.digest })
        .from(apps)
        .innerJoin(
          releases,
          action.rollback
            ? and(
                releaseKey(action.id, action.version),
                or(eq(releases.published, true), eq(apps.ownerId, userId), isNull(apps.ownerId)),
              )
            : and(eq(releases.appId, apps.id), eq(releases.version, apps.version)),
        )
        .where(and(eq(apps.id, action.id), listedFor(userId)))
        .for("share");
      if (!selected) throw new AppError("应用已下架或无权访问", 404);
      if (action.version !== selected.version || action.digest !== selected.digest)
        throw new AppError("版本已变更，请刷新后重新安装", 409);
      if (current) {
        await tx
          .update(installations)
          .set({
            version: action.version,
            removedAt: null,
            position: current.removedAt ? position : current.position,
          })
          .where(where);
      } else {
        await tx
          .insert(installations)
          .values({ userId, appId: action.id, version: action.version, position });
      }
      return;
    }
    if (!current) throw new AppError("应用未安装", 404);
    if (action.action === "purge") {
      if (!current.removedAt) throw new AppError("请先移至归墟");
      await tx.delete(installations).where(where);
      return;
    }
    if (current.removedAt) throw new AppError("应用已移除");
    if (
      action.action === "pin" &&
      action.pinned &&
      active.filter((item) => item.pinned).length >= 6
    )
      throw new AppError("应用栏最多固定 6 个应用");
    await tx
      .update(installations)
      .set(
        action.action === "remove"
          ? { removedAt: new Date(), pinned: false }
          : { pinned: action.pinned },
      )
      .where(where);
  });
}
