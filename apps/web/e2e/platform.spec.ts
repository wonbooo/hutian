import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

const panel = (p: Page, name: string) => p.getByRole("dialog", { name, exact: true });
const icons = (p: Page) => p.getByRole("navigation", { name: "桌面应用" });
async function enter(p: Page) {
  await p.goto("/");
  await expect(icons(p)).toBeVisible({ timeout: 20000 });
}
async function search(p: Page, term: string) {
  await p.keyboard.press("Control+k");
  const input = p.getByRole("textbox", { name: "搜索应用与服务" });
  await input.fill(term);
  return input;
}
async function launch(p: Page, name: string) {
  await (await search(p, name)).press("Enter");
  await expect(panel(p, name)).toBeVisible();
  return panel(p, name);
}
test("重启后恢复写入失败的札记，不自动覆盖已保存版本", async ({ page }) => {
  await enter(page);
  await icons(page).getByText("札记").click();
  const note = panel(page, "札记"),
    editor = note.getByRole("textbox");
  await editor.fill("已保存");
  await expect(note.getByText("已保存", { exact: true }).last()).toBeVisible();
  await page.route(
    "**/api/document",
    (r) => r.fulfill({ status: 503, json: { error: "本次保存失败" } }),
    { times: 1 },
  );
  await editor.fill("本机草稿内容");
  await note.getByTitle("关闭").click();
  await expect(page.getByText("本次保存失败")).toBeVisible();
  await page.reload();
  await icons(page).getByText("札记").click();
  await expect(editor).toHaveValue("本机草稿内容");
  await note.getByText("重试", { exact: true }).click();
  await expect(note.getByText("已保存", { exact: true })).toBeVisible();
});
test("命令中心搜索文件、计算、创建独立窗口、桌面便签", async ({ page }) => {
  await enter(page);
  await icons(page).getByText("收纳").click();
  const files = panel(page, "收纳");
  await files
    .locator("input[type=file]")
    .setInputFiles({ name: "paper.txt", mimeType: "text/plain", buffer: Buffer.from("ok") });
  await expect(files.getByText("paper.txt")).toBeVisible();
  await files.getByTitle("窗口分区").click();
  await page.getByRole("menuitem", { name: "新建同类窗口" }).click();
  await expect(panel(page, "收纳 · 2")).toBeVisible();
  await search(page, "paper.txt");
  await expect(panel(page, "搜索应用与服务").getByText("paper.txt")).toBeVisible();
  await page.keyboard.press("Escape");
  await search(page, "(3+5)*11");
  await expect(panel(page, "搜索应用与服务").getByText("88")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTitle("桌面设置").click();
  await panel(page, "设置").getByLabel("便签", { exact: true }).check();
  await page.getByRole("heading", { name: "壶天" }).click();
  await page.getByLabel("快速便签").fill("今天");
  await page.reload();
  await expect(page.getByLabel("快速便签")).toHaveValue("今天");
});
test("102 MiB 自动分卷，加密卷用正确密码恢复", async ({ page }) => {
  test.setTimeout(90000);
  await enter(page);
  await icons(page).getByText("收纳").click();
  const files = panel(page, "收纳");
  await files.locator("input[type=file]").evaluate((el: HTMLInputElement) => {
    const dt = new DataTransfer();
    const block = new Uint8Array(17 * 1024 * 1024);
    for (let i = 0; i < 6; i++) dt.items.add(new File([block], `${i}.bin`));
    el.files = dt.files;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(files.getByText("5.bin")).toBeVisible({ timeout: 30000 });
  await page.getByTitle("桌面设置").click();
  const settings = panel(page, "设置");
  await settings.getByText("同步与备份").click();
  const password = settings.getByLabel("备份密码");
  await password.fill("example-zip");
  await settings.getByText("导出备份").click();
  await expect(settings.getByText(/第 1 卷 · 85/)).toBeVisible();
  const download = page.waitForEvent("download");
  await settings.getByText(/第 2 卷 · 17/).click();
  const result = await download;
  expect(result.suggestedFilename()).toMatch(/\.htb$/);
  const restore = settings.locator("input[type=file]");
  await password.fill("incorrect");
  await restore.setInputFiles(await result.path());
  await expect(page.getByText("密码错误或备份已损坏")).toBeVisible();
  await password.fill("example-zip");
  await restore.setInputFiles(await result.path());
  await page.getByRole("button", { name: "恢复并刷新" }).click();
  await expect(settings).not.toBeVisible();
  await icons(page).getByText("收纳").click();
  await expect(files.getByText(/恢复的文件/)).toBeVisible();
});
test("开发者模板沙箱预览，SDK 指令，注册后重新授权读回数据", async ({ page }) => {
  await enter(page);
  const studio = await launch(page, "开发者中心");
  await studio.getByText("SDK 2", { exact: true }).click();
  await page.getByRole("button", { name: "载入", exact: true }).click();
  await studio.getByText("沙箱预览", { exact: true }).click();
  await expect(
    page.frameLocator('iframe[title="应用沙箱预览"]').getByText("保存数字"),
  ).toBeVisible();
  await studio.getByText("前往发布").click();
  const pub = panel(page, "发布中心");
  await pub.getByRole("button", { name: "上架到坊市" }).click();
  await pub.getByRole("button", { name: "下载到桌面" }).click();
  await pub.getByRole("button", { name: "打开应用" }).click();
  const app = panel(page, "我的小应用");
  const frame = page.frameLocator('iframe[title="我的小应用"]');
  await app.getByLabel("本机独立存储").check();
  await frame.getByText("保存数字").click();
  await expect(frame.locator("output")).toHaveText("1");
  // 沙箱内的按键属于应用，使用顶栏进入桌面命令中心。
  await page.getByTitle("搜索", { exact: true }).click();
  await page.getByRole("textbox", { name: "搜索应用与服务" }).fill("增加计数");
  await panel(page, "搜索应用与服务").getByText("增加计数", { exact: true }).click();
  await expect(frame.locator("output")).toHaveText("2");
  await page.getByTitle("账号与登录").click();
  const account = panel(page, "设置");
  await account.getByLabel("昵称").fill("注册者");
  await account.getByLabel("邮箱").fill(`${randomUUID()}@example.org`);
  await account.getByLabel("密码").fill(randomUUID());
  await account.getByRole("button", { name: "注册账号" }).click();
  await expect(page.getByTitle("账号与登录")).toContainText("注册者");
  await icons(page).getByText("我的小应用").click();
  await expect(app.getByLabel("本机独立存储")).not.toBeChecked();
  await app.getByLabel("本机独立存储").check();
  await app.getByTitle("关闭", { exact: true }).click();
  await icons(page).getByText("我的小应用").click();
  await expect(frame.locator("output")).toHaveText("2");
});
test("验证签名应用源，拒绝篡改过的清单", async ({ page }) => {
  await enter(page);
  const source = await launch(page, "应用源");
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const payload = JSON.stringify({
    format: "hutian-source/1",
    name: "社区样例",
    apps: [
      JSON.stringify({
        format: "hutian/1",
        name: "源应用",
        kind: "html",
        description: "已签名",
        version: "1.0.0",
        entry: "index.html",
        files: { "index.html": "<main>示例</main>" },
      }),
    ],
  });
  const signature = sign(null, Buffer.from(payload), privateKey).toString("base64");
  const load = (raw: string) =>
    source.locator("input[type=file]").setInputFiles({
      name: "source.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          payload: raw,
          signature,
          publicKey: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
        }),
      ),
    });
  await load(payload);
  await expect(source.getByText(/源应用 · 1/)).toBeVisible();
  await load(`${payload} `);
  await expect(source.getByText("目录签名无效")).toBeVisible();
});
test("文件传输限制账号，旧修订不能改写新文件", async ({ page, browser }) => {
  await enter(page);
  const origin = new URL(page.url()).origin;
  const post = (p: Page, path: string, data: unknown) =>
    p.request.post(`${origin}/api/${path}`, { headers: { Origin: origin }, data });
  const account = { name: "甲", email: `${randomUUID()}@example.org`, password: randomUUID() };
  expect((await post(page, "auth/sign-up/email", account)).ok()).toBe(true);
  const content = Buffer.from("数据");
  const input = {
    action: "put",
    name: "note.txt",
    id: randomUUID(),
    path: ["笔记"],
    digest: createHash("sha256").update(content).digest("hex"),
    content: content.toString("base64"),
    type: "text/plain",
    revision: 0,
  };
  expect((await post(page, "files", input)).ok()).toBe(true);
  expect((await post(page, "files", input)).status()).toBe(409);
  const other = await browser.newPage({ baseURL: origin });
  try {
    await enter(other);
    const get = { action: "get", id: input.id };
    expect((await post(other, "files", get)).status()).toBe(403);
    await post(other, "auth/sign-in/email", { email: account.email, password: account.password });
    expect((await (await post(other, "files", get)).json()).content).toBe(input.content);
    await other.reload();
    await other.getByTitle("桌面设置").click();
    const prefs = panel(other, "设置");
    await prefs.getByText("同步与备份").click();
    await prefs.getByText("增量接收").click();
    await other.getByRole("button", { name: "开始接收" }).click();
    await expect(other.getByText("传输完成").first()).toBeVisible();
    await prefs.getByText("增量上传").click();
    const complete = other.waitForResponse(
      (r) => r.url().endsWith("/api/files") && r.request().postDataJSON()?.action === "list",
    );
    await other.getByRole("button", { name: "确认上传" }).click();
    const data = await (await complete).json();
    expect(data).toHaveLength(1);
    expect(data[0].revision).toEqual(1);
    await prefs.getByTitle("关闭", { exact: true }).click();
    await icons(other).getByText("收纳").click();
    const files = panel(other, "收纳");
    await files.getByText("笔记", { exact: true }).click();
    await expect(files.getByText("note.txt", { exact: true })).toBeVisible();
  } finally {
    await other.close();
  }
});

test("知识库按来源合并 JSON，任务视图可排列不同窗口", async ({ page }) => {
  await enter(page);
  const knowledge = await launch(page, "知识库");
  await knowledge.locator("input[type=file]").setInputFiles(
    ["[1,2]", "[2,3]"].map((data, i) => ({
      name: `doc${i}.json`,
      mimeType: "application/json",
      buffer: Buffer.from(data),
    })),
  );
  for (const i of [0, 1]) await knowledge.getByLabel(new RegExp(`doc${i}`)).check();
  await knowledge.getByText("合并 JSON 并去重").click();
  await expect(page.getByText(/将 3 条记录/)).toBeVisible();
  await page.getByRole("button", { name: "保存到收纳", exact: true }).click();
  await launch(page, "收纳");
  await expect(panel(page, "收纳").getByText(/合并-.*json/)).toBeVisible();
  await page.keyboard.press("Alt+Shift+m");
  const tasks = panel(page, "任务管理器");
  await tasks.getByLabel("排列 收纳").check();
  await tasks.getByLabel("排列 知识库").check();
  await tasks.getByRole("button", { name: "左右", exact: true }).click();
  await expect(tasks).not.toBeVisible();
  await expect(panel(page, "收纳")).toBeVisible();
  await expect(knowledge).toBeVisible();
});
test("导出并应用主题，手动创建本机恢复点", async ({ page }) => {
  await enter(page);
  await page.getByTitle("桌面设置").click();
  const settings = panel(page, "设置");
  const checkbox = settings.getByLabel("紧凑图标");
  await checkbox.check();
  const download = page.waitForEvent("download");
  await settings.getByText("导出主题").click();
  const theme = await download;
  expect(theme.suggestedFilename()).toContain(".theme.json");
  await checkbox.uncheck();
  await settings.locator('input[accept=".json"]').setInputFiles(await theme.path());
  await page.getByRole("button", { name: "应用", exact: true }).click();
  await expect(checkbox).toBeChecked();
  await settings.getByText("同步与备份").click();
  await settings.getByText("立即创建快照").click();
  await expect(settings.getByText("下载卷 1")).toBeVisible();
});
test("从星图固定开发者中心，重启后带回模板配置并重新导入应用包", async ({ page }) => {
  await enter(page);
  await page.keyboard.press("Alt+Shift+l");
  const launchpad = panel(page, "星图");
  await launchpad.getByTitle("固定到应用栏 · 开发者中心").click();
  const dock = page.getByRole("navigation", { name: "应用", exact: true });
  await dock.getByTitle("开发者中心").click();
  const studio = panel(page, "开发者中心");
  await studio.getByRole("button", { name: "Node.js", exact: true }).click();
  await page.getByRole("button", { name: "载入", exact: true }).click();
  await studio.getByLabel("软件名称").fill("示例服务");
  await studio.getByLabel("软件版本").fill("1.3.5");
  const download = page.waitForEvent("download");
  await studio.getByText("导出应用包").click();
  const file = await download;
  await page.reload();
  await dock.getByTitle("开发者中心").click();
  await expect(studio.getByLabel("运行方式")).toHaveValue("node");
  await expect(studio.getByLabel("软件名称")).toHaveValue("示例服务");
  await studio.getByLabel("软件版本").fill("1.4.0");
  await studio.locator("input[type=file]").setInputFiles(await file.path());
  await page.getByRole("button", { name: "载入", exact: true }).click();
  await expect(studio.getByLabel("软件版本")).toHaveValue("1.3.5");
});
