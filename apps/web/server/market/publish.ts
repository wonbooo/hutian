import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { compareVersions, type PublishInput } from "@/lib/validation/market";
import type { Database } from "@/server/db";
import { apps, desktops, releases } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { Viewer } from "@/server/http";
import { makeRelease } from "./catalog";

export async function publish(db: Database, viewer: Viewer, input: PublishInput) {
  if (input.isPublic && !viewer.canPublish) throw new AppError("当前账号没有公开发布权限", 403);
  const ownerId = viewer.id;
  const pending = !!viewer.moderated && input.isPublic;
  const review = pending ? "pending" : "approved";
  const id = input.id ?? crypto.randomUUID();
  const url = input.kind === "service" ? new URL(input.url.trim()).href : null;
  const format =
    input.kind === "service"
      ? null
      : input.kind === "html"
        ? "html"
        : /\.mjs$/i.test(input.filename)
          ? "mjs"
          : "cjs";
  const release = makeRelease(id, input.version, {
    format,
    url,
    payload: url ? JSON.stringify({ url }) : input.content,
  });
  return db.transaction(async (tx) => {
    // 同一发布者的限额、名称检查、版本切换在一把行锁下完成。
    const [owner] = await tx
      .select()
      .from(desktops)
      .where(eq(desktops.userId, ownerId))
      .for("update");
    if (!owner) throw new AppError("请先进入桌面", 409);
    const owned = await tx.select().from(apps).where(eq(apps.ownerId, ownerId));
    const [quota] = await tx
      .select({
        bytes: sql<number>`coalesce(sum(${releases.bytes}),0)`.mapWith(Number),
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(releases)
      .innerJoin(apps, eq(apps.id, releases.appId))
      .where(eq(apps.ownerId, ownerId));
    const limit = viewer.guest ? 5 : 50;
    if (quota && (quota.bytes + release.bytes > limit * 1024 * 1024 || quota.count >= limit * 20))
      throw new AppError(`发布容量已满，当前限额为 ${limit} MB`);
    if (owned.some((app) => app.name === input.name && app.id !== id))
      throw new AppError("你已经发布过同名应用，请选择发布新版", 409);
    if (input.id) {
      const current = owned.find((app) => app.id === id);
      if (!current) throw new AppError("只能更新自己的应用", 403);
      if (current.kind !== input.kind || current.name !== input.name)
        throw new AppError("发布新版不能更改应用名称和类型");
      if (current.isPublic && !input.isPublic)
        throw new AppError("公开应用可下架，无法通过升级改为私有");
      if (compareVersions(input.version, current.version) <= 0)
        throw new AppError(`版本号必须高于 ${current.version}`, 409);
      await tx
        .update(apps)
        .set({
          description: input.description,
          category: input.category,
          icon: input.icon,
          version: input.version,
          isPublic: input.isPublic,
          listed: !pending,
          review,
        })
        .where(and(eq(apps.id, id), eq(apps.ownerId, ownerId)));
    } else {
      if (owned.length >= limit * 4) throw new AppError("已达到应用数量上限");
      await tx.insert(apps).values({
        id,
        listed: !pending,
        review,
        ownerId,
        name: input.name,
        description: input.description,
        icon: input.icon,
        category: input.category,
        kind: input.kind,
        version: input.version,
        isPublic: input.isPublic,
      });
    }
    await tx.insert(releases).values({
      ...release,
      permissions: input.permissions ?? [],
      published: input.isPublic && !pending,
    });
    return id;
  });
}
