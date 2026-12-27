// @vitest-environment node
import { generateKeyPairSync, sign } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import * as backup from "@/app/api/backup/route";
import { POST as catalog } from "@/app/api/catalog/route";
import { POST as developers } from "@/app/api/developers/route";
import { POST as hub } from "@/app/api/hub/route";
import { POST as publish } from "@/app/api/market/route";
import * as schema from "@/server/db/schema";
import { loadDesktop } from "./desktop";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  env: {
    BETTER_AUTH_URL: "http://localhost:3188",
    HUTIAN_NODE_USERS: "",
    HUTIAN_ADMINS: "manager",
    HUTIAN_PUBLISHERS: "writer",
  },
}));
const identity = vi.hoisted(() => ({ id: "writer" }));
vi.mock("@/server/auth", () => ({
  getAuth: async () => ({
    api: {
      getSession: async () => ({
        user: { id: identity.id, name: identity.id },
        session: { id: "test" },
      }),
    },
  }),
}));
vi.mock("@/server/db", () => ({ getDb: async () => db }));
const pg = new PGlite();
const db = drizzle({ client: pg, schema });
const viewer = (id: string) => ({
  id,
  name: id,
  guest: false,
  canPublish: id === "writer",
  canRunNode: false,
});
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./server/db/migrations" });
  for (const id of ["manager", "writer", "other"]) {
    await db.insert(schema.user).values({ id, name: id, email: `${id}@example.com` });
    await loadDesktop(db, viewer(id));
  }
}, 30000);
afterAll(() => pg.close());
function request(id: string, data: unknown) {
  identity.id = id;
  return new Request("http://localhost:3188/api/hub", {
    method: "POST",
    headers: {
      origin: "http://localhost:3188",
      "Content-Type": "application/json",
      "X-Hutian-Viewer": id,
    },
    body: JSON.stringify(data),
  });
}
test("审核依据具体版本，过期决定不能放行新版，拒绝后从市场消失", async () => {
  const input = {
    name: "审核验证",
    description: "测试上架",
    version: "1.0.0",
    kind: "html",
    category: "开发",
    filename: "index.html",
    url: "",
    content: "<main>第一版</main>",
    icon: "cube",
    isPublic: true,
  };
  const first = await publish(request("writer", input));
  expect(first.status).toBe(201);
  const { id } = await first.json();
  const source = { action: "source", id, version: "1.0.0" };
  const command = { action: "review", id, version: "1.0.0", approve: true };
  expect((await hub(request("writer", command))).status).toBe(403);
  expect((await hub(request("other", source))).status).toBe(403);
  const visible = async () =>
    (await loadDesktop(db, viewer("other"))).apps.some((app) => app.id === id);
  expect(await visible()).toBe(false);
  expect((await (await hub(request("manager", { action: "queue" }))).json())[0]).toMatchObject({
    id,
    review: "pending",
  });
  expect(await (await hub(request("manager", source))).json()).toEqual({ payload: input.content });
  expect((await hub(request("manager", command))).ok).toBe(true);
  expect(await visible()).toBe(true);
  const next = { ...input, id, version: "1.1.0", content: "<main>第二版</main>" };
  expect((await publish(request("writer", next))).ok).toBe(true);
  expect((await hub(request("manager", command))).status).toBe(409);
  expect(
    (await hub(request("manager", { ...command, version: next.version, approve: false }))).ok,
  ).toBe(true);
  expect(await visible()).toBe(false);
});
test("文档恢复重复导入不累加，冲突时保留两份，超过配额时整批回滚", async () => {
  const key = crypto.randomUUID();
  const note = (text: string) => ({ appId: "notes", data: [{ id: key, text }] });
  const read = async (id: string) => await (await backup.GET(request(id, {}))).json();
  expect((await backup.POST(request("writer", [note("原文")]))).ok).toBe(true);
  expect((await backup.POST(request("writer", [note("修订")]))).ok).toBe(true);
  expect((await backup.POST(request("writer", [note("修订")]))).ok).toBe(true);
  expect((await read("writer"))[0].data).toHaveLength(2);
  expect(await read("other")).toEqual([]);
  const calendar = { appId: "calendar", data: { "2026-12-27": "会议" } };
  expect((await backup.POST(request("writer", [calendar, note("字".repeat(180000))]))).status).toBe(
    413,
  );
  expect(await read("writer")).toHaveLength(1);
});
test("开发者签名绑定账号，仅其他管理员可以认证，更新密钥需重新审核", async () => {
  function proof(user: string) {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    return {
      action: "register",
      publicKey: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
      signature: sign(null, Buffer.from(`hutian-developer/1\n${user}`), privateKey).toString(
        "base64",
      ),
    };
  }
  const first = proof("writer");
  const send = (id: string, input: unknown) => developers(request(id, input));
  expect((await send("other", first)).status).toBe(400);
  expect((await send("writer", first)).ok).toBe(true);
  const approve = { action: "review", id: "writer", publicKey: first.publicKey, verified: true };
  expect((await send("writer", approve)).status).toBe(403);
  expect((await send("manager", approve)).ok).toBe(true);
  const list = async () => (await send("other", { action: "list" })).json();
  expect(await list()).toMatchObject([{ id: "writer", verified: true }]);
  expect((await send("writer", proof("writer"))).ok).toBe(true);
  expect((await send("manager", approve)).status).toBe(409);
  expect(await list()).toEqual([]);
  const self = proof("manager");
  await send("manager", self);
  expect(
    (await send("manager", { ...approve, id: "manager", publicKey: self.publicKey })).status,
  ).toBe(403);
});

test("社区目录按 30 条分页，排除个人私有内容，桌面仅获取自身应用和官方包", async () => {
  const items = Array.from({ length: 34 }, (_, i) => ({
    id: `feed-${i}`,
    ownerId: "writer",
    name: `示例%${i}`,
    kind: "html" as const,
    description: "示例",
    category: "开发" as const,
    icon: "cube" as const,
    version: "1.0.0",
    isPublic: i !== 33,
  }));
  await db.insert(schema.apps).values(items);
  await db.insert(schema.releases).values(
    items.map((row) => ({
      appId: row.id,
      version: "1.0.0",
      digest: "x",
      payload: "<p>私人内容</p>",
      bytes: 18,
    })),
  );
  const desk = await loadDesktop(db, viewer("other"), "desktop");
  expect(desk.apps.some((a) => a.id.startsWith("feed-"))).toBe(false);
  const get = async (offset: number) =>
    (await catalog(request("other", { query: "示例%", offset }))).json();
  const first = await get(0),
    last = await get(30);
  expect(first.items).toHaveLength(30);
  expect(first.more).toBe(true);
  expect(last.items).toHaveLength(3);
  expect(last.more).toBe(false);
  const ids = new Set([...first.items, ...last.items].map((i) => i.id));
  expect(ids.size).toBe(33);
  expect(ids.has("feed-33")).toBe(false);
  expect(JSON.stringify(first.items)).not.toContain("私人内容");
});
