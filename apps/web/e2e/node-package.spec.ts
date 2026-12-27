import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { DesktopState } from "../lib/market";

test("多文件 Node.js 示例由打包工具构建，页面中的 fetch 只连接本窗口服务", async ({
  page,
}, info) => {
  test.skip(process.env.HUTIAN_E2E_NODE !== "1", "需要非特权 Podman");
  const filename = info.outputPath("clock.cjs");
  execFileSync(
    process.execPath,
    ["../../scripts/pack-node.mjs", "../../examples/node/entry.mjs", filename],
    { windowsHide: true },
  );
  await page.goto("/");
  await page.getByTitle("发布中心", { exact: true }).click();
  const pub = page.getByRole("dialog", { name: "发布中心" });
  await pub.getByRole("button", { name: /Node.js/ }).click();
  const template = page.waitForEvent("download");
  await pub.getByRole("link", { name: "下载示例源码" }).click();
  expect((await template).suggestedFilename()).toMatch(/^node-demo-.*\.cjs$/);
  await pub.getByText("如何打包多文件项目").click();
  await expect(pub.getByText(/pnpm pack:node/)).toBeVisible();
  await pub.getByText("如何打包多文件项目").click();
  await pub.getByLabel("应用名称").fill("容器时钟");
  await pub.getByLabel("一句话介绍").fill("多文件入口");
  await pub.locator("input[type=file]").setInputFiles(filename);
  await expect(pub.getByRole("button", { name: "clock.cjs", exact: true })).toBeVisible();
  await pub.getByRole("button", { name: "上架到坊市" }).click();
  await pub.getByRole("button", { name: "下载到桌面" }).click();
  await pub.getByRole("button", { name: "打开应用" }).click();
  const frame = page.frameLocator('iframe[title="容器时钟"]');
  await expect(frame.getByText(/Node\.js v24/)).toBeVisible({ timeout: 18000 });
  await expect(frame.locator("output")).toHaveText(/\d{2}:\d{2}:\d{2}/);
  await frame.getByRole("button", { name: "刷新时间" }).click();
  await page.getByRole("button", { name: "关闭容器时钟" }).click();
});

test("原生 ESM 包只允许运行已安装版本，卸载再恢复不会继承旧进程", async ({ page }) => {
  test.skip(process.env.HUTIAN_E2E_NODE !== "1", "需要非特权 Podman");
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "桌面应用" })).toBeVisible({ timeout: 20000 });
  const headers = { Origin: new URL(page.url()).origin };
  const post = (path: string, data: unknown) =>
    page.request.post(`/api/${path}`, { headers, data });
  const pkg = await post("market", {
    kind: "node",
    name: "模块测试",
    version: "1.0.0",
    description: "单文件 ES 模块",
    isPublic: false,
    category: "开发",
    icon: "terminal",
    url: "",
    filename: "app.mjs",
    content: `import {createServer} from "node:http";
      createServer((req,res)=>{
        if(req.url==="/")return res.writeHead(200,{"content-type":"text/html"}).end("<p>Ready</p>");
        res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({
          url:req.url, uid:process.getuid(), port:process.env.PORT, cookie:Boolean(req.headers.cookie),
          hostSecrets:Boolean(process.env.BETTER_AUTH_SECRET||process.env.DATABASE_URL)
        }));
      }).listen(Number(process.env.PORT),"127.0.0.1");`,
  });
  expect(pkg.status()).toBe(201);
  const { id, desktop }: { id: string; desktop: DesktopState } = await pkg.json();
  const call = { method: "GET", path: "/check?name=ok", body: "", contentType: "text/plain" };
  const target = { id, version: "1.0.0", session: randomUUID() };
  const runtime = (action: string) =>
    post("runtime", { ...target, action, ...(action === "request" ? { call } : {}) });
  expect((await runtime("open")).status()).toBe(403);
  async function update(previous: DesktopState, command: unknown): Promise<DesktopState> {
    const response = await post("desktop", {
      userId: previous.viewer.id,
      revision: previous.revision,
      command,
    });
    expect(response.status()).toBe(200);
    return response.json();
  }
  const release = desktop.apps.find((app) => app.id === id)?.latest;
  const installed = await update(desktop, {
    action: "install",
    id,
    version: target.version,
    digest: release?.digest,
  });
  try {
    const start = await runtime("open");
    expect(start.status()).toBe(200);
    expect((await start.json()).body).toContain("Ready");
    expect((await runtime("open")).status()).toBe(409);
    const reply = await runtime("request");
    expect(reply.status()).toBe(200);
    expect(JSON.parse((await reply.json()).body)).toEqual({
      url: call.path,
      uid: 1000,
      port: "3000",
      cookie: false,
      hostSecrets: false,
    });
    const removed = await update(installed, { action: "remove", id });
    await update(removed, { action: "restore", id });
    expect((await runtime("request")).status()).toBe(410);
  } finally {
    await runtime("close");
  }
});

test("没有运行权限的桌面仍可查看 Node 包并获得配置提示", async ({ page }) => {
  test.skip(process.env.HUTIAN_E2E_NODE === "1", "普通无运行权限测试");
  await page.goto("/");
  await page.getByRole("navigation", { name: "桌面应用" }).getByText("坊市").click();
  const shop = page.getByRole("dialog", { name: "坊市" });
  await shop.getByText("时光邮戳").click();
  await expect(shop.getByText(/未启用 Node.js/)).toBeVisible();
  await shop.getByRole("button", { name: "下载到桌面 时光邮戳" }).click();
  await shop.getByRole("button", { name: "打开 时光邮戳" }).click();
  await expect(page.getByText(/需要 Node.js 容器/)).toBeVisible();
  const blocked = await page.request.post("/api/runtime", {
    headers: { Origin: new URL(page.url()).origin },
    data: {},
  });
  expect(blocked.status()).toBe(403);
});
test("后台服务可重新连接，手动停止后只恢复已保存数据", async ({ page }) => {
  test.skip(process.env.HUTIAN_E2E_NODE !== "1", "需要非特权 Podman");
  test.setTimeout(70000);
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "桌面应用" })).toBeVisible({ timeout: 20000 });
  const headers = { Origin: new URL(page.url()).origin };
  const post = (path: string, data: unknown) =>
    page.request.post(`/api/${path}`, { headers, data });
  const created = await post("market", {
    kind: "node",
    name: "后台恢复",
    version: "1.0.0",
    description: "验证受管存储",
    isPublic: false,
    category: "开发",
    icon: "terminal",
    url: "",
    filename: "service.cjs",
    content: `let memory=0
 require("node:http").createServer((req,res)=>{
 const data=Number(hutian.getData()||0)+1
 hutian.setData(String(data))
 console.log("saved",data)
 res.writeHead(200,{"content-type":"text/html"}).end(data+"-"+(++memory))
 }).listen(3000)`,
  });
  expect(created.status()).toBe(201);
  const { id, desktop }: { id: string; desktop: DesktopState } = await created.json();
  const installed = await post("desktop", {
    userId: desktop.viewer.id,
    revision: desktop.revision,
    command: {
      action: "install",
      id,
      version: "1.0.0",
      digest: desktop.apps.find((a) => a.id === id)?.latest.digest,
    },
  });
  expect(installed.ok()).toBe(true);
  let session = randomUUID();
  const run = (action: string) => post("runtime", { id, version: "1.0.0", session, action });
  try {
    expect((await (await run("open")).json()).body).toBe("1-1");
    expect((await (await run("background")).json()).enabled).toBe(true);
    await run("detach");
    session = randomUUID();
    expect((await (await run("open")).json()).body).toBe("2-2");
    const list = await (await run("list")).json();
    expect(list[0].background).toBe(true);
    expect(list[0].logs.join("")).toContain("saved");
    await run("close");
    await expect.poll(async () => (await (await run("list")).json()).length).toBe(0);
    session = randomUUID();
    expect((await (await run("open")).json()).body).toBe("3-1");
  } finally {
    await run("close");
  }
});
