// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { canUpdate, installedApps } from "@/lib/market";
import type { DesktopAction, PublishInput } from "@/lib/validation/market";
import * as schema from "@/server/db/schema";
import type { Viewer } from "@/server/http";
import { makeRelease, seedCatalog } from "./catalog";
import { changeDesktop, loadDesktop, readArtifact } from "./desktop";
import { publish } from "./publish";

vi.mock("server-only", () => ({}));
const pg = new PGlite();
const db = drizzle({ client: pg, schema });
const creator: Viewer = {
  id: "alice",
  name: "测试发布者",
  guest: false,
  canPublish: true,
  canRunNode: false,
};
const reader: Viewer = {
  id: "bob",
  name: "另一位用户",
  guest: false,
  canPublish: true,
  canRunNode: false,
};
const guest: Viewer = {
  id: "guest",
  name: "访客",
  guest: true,
  canPublish: false,
  canRunNode: false,
};
const legacy: Viewer = { ...reader, id: "legacy" };
const example: PublishInput = {
  name: "试用应用",
  description: "测试版本",
  kind: "html",
  category: "创意",
  icon: "rocket",
  isPublic: false,
  url: "",
  filename: "main.html",
  content: "<h1>第一版</h1>",
  version: "1.0.0",
};
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./server/db/migrations" });
  for (const { id, name } of [creator, reader, guest, legacy])
    await db.insert(schema.user).values({ id, name, email: `${id}@example.org` });
  await db.insert(schema.desktops).values({ userId: legacy.id, wallpaper: "ink", revision: 3 });
  await seedCatalog(db);
  for (const viewer of [creator, reader, guest]) await loadDesktop(db, viewer);
}, 30000);
afterAll(() => pg.close());

async function act(viewer: Viewer, action: DesktopAction) {
  const desktop = await loadDesktop(db, viewer);
  await changeDesktop(db, viewer, desktop.revision, action);
  return loadDesktop(db, viewer);
}
async function find(viewer: Viewer, id: string) {
  const state = await loadDesktop(db, viewer);
  const app = state.apps.find((item) => item.id === id);
  if (!app) throw new Error("应用不可见");
  return app;
}
async function install(viewer: Viewer, id: string) {
  const { latest } = await find(viewer, id);
  return act(viewer, { action: "install", id, version: latest.version, digest: latest.digest });
}

test("官方预置包升级保留已安装版本，重复初始化不改写历史包", async () => {
  const id = "node-demo";
  const old = makeRelease(id, "1.0.0", { format: "cjs", payload: "// 旧的示例", url: null });
  await db.insert(schema.releases).values(old);
  await db.update(schema.apps).set({ version: "1.0.0" }).where(eq(schema.apps.id, id));
  await install(creator, id);
  await seedCatalog(db);
  await seedCatalog(db);
  const app = await find(creator, id);
  expect(canUpdate(app)).toBe(true);
  expect(app.installed?.version).toBe("1.0.0");
  expect((await readArtifact(db, creator.id, id, "1.0.0")).release.digest).toBe(old.digest);
  expect(app.latest.digest).not.toBe(old.digest);
});

test("旧桌面只补齐一次工具箱和 FreeLLM，保留壁纸并尊重之后的彻底删除", async () => {
  const before = await loadDesktop(db, legacy);
  expect(before.wallpaper).toBe("ink");
  expect(before.revision).toBe(6);
  expect(installedApps(before.apps).map((a) => a.id)).toEqual(["devtoys", "powertoys", "freellm"]);
  await act(legacy, { action: "remove", id: "devtoys" });
  await act(legacy, { action: "purge", id: "devtoys" });
  await seedCatalog(db);
  expect((await find(legacy, "devtoys")).installed).toBeNull();
});

test("按账号初始化，列表不返回其他用户的标识或上传源码", async () => {
  const desktop = await loadDesktop(db, reader);
  expect(installedApps(desktop.apps)).toHaveLength(11);
  expect(desktop.apps.some((a) => a.kind === "node")).toBe(true);
  expect(desktop.apps[0]).not.toHaveProperty("ownerId");
  expect(JSON.stringify(desktop)).not.toContain("payload");
});
test("游客只能私有上架，其他用户不能下载、管理或升级", async () => {
  const id = await publish(db, guest, example);
  await expect(publish(db, guest, { ...example, isPublic: true })).rejects.toMatchObject({
    status: 403,
  });
  await expect(find(reader, id)).rejects.toThrow("不可见");
  await expect(readArtifact(db, reader.id, id, "1.0.0")).rejects.toMatchObject({ status: 404 });
  await expect(publish(db, creator, { ...example, id, version: "1.0.1" })).rejects.toMatchObject({
    status: 403,
  });
  await expect(act(reader, { action: "listing", id, listed: false })).rejects.toMatchObject({
    status: 403,
  });
  const owned = await find(guest, id);
  await expect(
    act(reader, { action: "install", id, version: "1.0.0", digest: owned.latest.digest }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(publish(db, guest, example)).rejects.toMatchObject({ status: 409 });
});
test("发布竞态、不可变版本、选择更新及下架后恢复已安装软件", async () => {
  const shared = { ...example, isPublic: true, name: "公共工具" };
  const id = await publish(db, creator, shared);
  const app = await find(reader, id);
  expect(app.latest.bytes).toBe(Buffer.byteLength(example.content));
  await expect(
    act(reader, { action: "install", id, version: "1.0.0", digest: "0".repeat(64) }),
  ).rejects.toMatchObject({ status: 409 });
  await install(reader, id);
  const next = { ...shared, id, version: "1.0.1", content: "<p>下一版</p>" };
  const races = await Promise.allSettled([publish(db, creator, next), publish(db, creator, next)]);
  expect(races.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(canUpdate(await find(reader, id))).toBe(true);
  expect((await find(reader, id)).installed?.version).toBe("1.0.0");
  expect((await readArtifact(db, reader.id, id, "1.0.0")).release.payload).toBe(example.content);
  await expect(readArtifact(db, guest.id, id, "1.0.0")).rejects.toMatchObject({ status: 404 });
  await expect(
    act(reader, { action: "install", id, version: "1.0.0", digest: app.latest.digest }),
  ).rejects.toMatchObject({ status: 409 });
  await install(reader, id);
  expect((await find(reader, id)).installed?.version).toBe("1.0.1");
  await act(creator, { action: "listing", id, listed: false });
  await expect(find(guest, id)).rejects.toThrow();
  expect((await readArtifact(db, reader.id, id, "1.0.1")).release.payload).toBe(next.content);
  await act(reader, { action: "remove", id });
  await expect(readArtifact(db, reader.id, id, "1.0.1")).rejects.toMatchObject({ status: 404 });
  await act(reader, { action: "restore", id });
  expect((await find(reader, id)).installed?.removed).toBe(false);
  await expect(act(reader, { action: "purge", id })).rejects.toThrow();
  await act(reader, { action: "remove", id });
  await act(reader, { action: "purge", id });
  await expect(find(reader, id)).rejects.toThrow();
  await expect(
    act({ ...creator, canPublish: false }, { action: "listing", id, listed: true }),
  ).rejects.toMatchObject({ status: 403 });
  await act(creator, { action: "listing", id, listed: true });
  expect((await find(reader, id)).installed).toBe(null);
});
test("同一桌面的并发变更只接受当前版本，不完整排序整笔回滚", async () => {
  const { revision } = await loadDesktop(db, guest);
  const changes = await Promise.allSettled([
    changeDesktop(db, guest, revision, { action: "wallpaper", wallpaper: "ink" }),
    changeDesktop(db, guest, revision, { action: "wallpaper", wallpaper: "dawn" }),
  ]);
  expect(changes.filter((item) => item.status === "fulfilled")).toHaveLength(1);
  await expect(act(guest, { action: "order", ids: ["notes", "notes"] })).rejects.toMatchObject({
    status: 409,
  });
  const fresh = await loadDesktop(db, guest);
  expect(fresh.revision).toBe(revision + 1);
  const ids = installedApps(fresh.apps)
    .map((a) => a.id)
    .reverse();
  const moved = await act(guest, { action: "order", ids });
  expect(installedApps(moved.apps).map((a) => a.id)).toEqual(ids);
  expect((await loadDesktop(db, reader)).wallpaper).toBe("moon");
});
test("软移除保留文档，彻底删除仅清理本人的对应文档", async () => {
  for (const u of [reader, guest])
    await db
      .insert(schema.documents)
      .values({ userId: u.id, appId: "notes", data: [], revision: 1 });
  await act(reader, { action: "remove", id: "notes" });
  expect(await db.select().from(schema.documents)).toHaveLength(2);
  await act(reader, { action: "purge", id: "notes" });
  const rows = await db.select().from(schema.documents).where(eq(schema.documents.appId, "notes"));
  expect(rows.map((row) => row.userId)).toEqual([guest.id]);
});

test("开启审核后发布者不能自行恢复上架，其他用户不可取包", async () => {
  const owner = { ...creator, moderated: true };
  const id = await publish(db, owner, { ...example, name: "待审", isPublic: true });
  expect((await find(owner, id)).review).toBe("pending");
  await expect(act(owner, { action: "listing", id, listed: true })).rejects.toMatchObject({
    status: 403,
  });
  await expect(readArtifact(db, reader.id, id, example.version)).rejects.toMatchObject({
    status: 404,
  });
});
test("回退只能选择曾公开过的版本，升级前的个人包不会泄露", async () => {
  const input = { ...example, name: "历史回退" };
  const id = await publish(db, creator, input);
  const privateRelease = (await find(creator, id)).latest;
  await publish(db, creator, {
    ...input,
    id,
    version: "1.1.0",
    isPublic: true,
    permissions: ["storage"],
  });
  const first = (await find(reader, id)).latest;
  await install(reader, id);
  await publish(db, creator, { ...input, id, version: "1.2.0", isPublic: true });
  await install(reader, id);
  const rollback = (v: typeof first) =>
    act(reader, { action: "install", id, rollback: true, version: v.version, digest: v.digest });
  await expect(rollback(privateRelease)).rejects.toMatchObject({ status: 404 });
  await expect(readArtifact(db, reader.id, id, privateRelease.version)).rejects.toMatchObject({
    status: 404,
  });
  await rollback(first);
  expect((await find(reader, id)).installed).toMatchObject({
    version: "1.1.0",
    permissions: ["storage"],
  });
});
