import { expect, type Page, test } from "@playwright/test";

const icons = (page: Page) => page.getByRole("navigation", { name: "桌面应用" });
const dock = (page: Page) => page.getByRole("navigation", { name: "应用", exact: true });
const win = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
async function home(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "壶天" })).toBeVisible();
  await expect(icons(page)).toBeVisible({ timeout: 20000 });
}
async function shortcut(page: Page, name: string) {
  await icons(page).getByRole("button", { name, exact: true }).click();
  await expect(win(page, name)).toBeVisible();
}
async function close(page: Page, name: string) {
  await win(page, name)
    .getByRole("button", { name: `关闭${name}`, exact: true })
    .click();
  await expect(win(page, name)).toHaveCount(0);
}
async function add(page: Page, mode: string) {
  await icons(page).getByRole("button", { name: "添加应用" }).click();
  await win(page, "添加应用").getByText(mode, { exact: true }).click();
  return win(page, "发布中心");
}

test("排序和壁纸跨刷新保持，支持搜索与多窗口切换", async ({ page }) => {
  await home(page);
  await icons(page)
    .getByRole("button", { name: "时辰" })
    .dragTo(icons(page).getByRole("button", { name: "收纳" }));
  await expect(icons(page).getByRole("button").nth(1)).toHaveText(/时辰/);
  await dock(page).getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: "晴空纸鸢" }).click();
  await expect(page.getByRole("button", { name: "晴空纸鸢" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.reload();
  await expect(icons(page).getByRole("button").nth(1)).toHaveText(/时辰/);
  await expect(page.locator("main > [data-wallpaper]")).toHaveAttribute("data-wallpaper", "dawn");
  await page.keyboard.press("Control+k");
  await page.getByRole("textbox", { name: "搜索应用与服务" }).fill("计算器");
  await page.keyboard.press("Enter");
  const app = win(page, "计算器");
  await expect(app).toBeVisible();
  await page.keyboard.type("7*8=");
  await expect(app.locator("output")).toHaveText("56");
  const previous = await app.boundingBox();
  await page
    .getByRole("toolbar", { name: "计算器窗口控制" })
    .dragTo(page.locator("main"), { targetPosition: { x: 400, y: 220 } });
  expect((await app.boundingBox())?.x).not.toBe(previous?.x);
  await app.getByRole("button", { name: "最大化计算器" }).click();
  await expect(app).toHaveAttribute("data-full", "true");
  await app.getByRole("button", { name: "还原计算器" }).click();
  await app.getByRole("button", { name: "最小化计算器" }).click();
  await shortcut(page, "札记");
  await dock(page).getByRole("button", { name: "计算器" }).click();
  await expect(app.locator("output")).toHaveText("56");
  await page.getByRole("heading", { name: "壶天" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("下载 HTML 版本，沙箱运行，卸载、恢复与清除", async ({ page }) => {
  await home(page);
  await shortcut(page, "坊市");
  const market = win(page, "坊市");
  await market.getByRole("searchbox").fill("换算");
  const download = page.waitForResponse((r) => r.url().includes("/api/market/convert?"));
  await market.getByRole("button", { name: "安装 单位换算" }).click();
  expect((await download).headers()["content-disposition"]).toContain("attachment");
  await market.getByRole("button", { name: "打开 单位换算" }).click();
  const frame = page.frameLocator('iframe[title="单位换算"]');
  await frame.getByLabel("数值").fill("2");
  await expect(frame.getByLabel("结果")).toHaveValue("200");
  await page.reload();
  await shortcut(page, "单位换算");
  await expect(frame.getByLabel("结果")).toHaveValue("100");
  await close(page, "单位换算");
  const link = icons(page).getByText("单位换算");
  await link.click({ button: "right" });
  await page.getByRole("menuitem", { name: "固定到应用栏" }).click();
  await expect(dock(page).getByRole("button", { name: "单位换算" })).toBeVisible();
  await link.click({ button: "right" });
  await page.getByRole("menuitem", { name: "移至归墟" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "移至归墟" }).click();
  await expect(link).toHaveCount(0);
  await dock(page).getByTitle("归墟").click();
  await win(page, "归墟").getByRole("button", { name: "恢复" }).click();
  await expect(link).toBeVisible();
  await close(page, "归墟");
  await shortcut(page, "坊市");
  await market.getByText("单位换算", { exact: true }).click();
  await market.getByRole("button", { name: "卸载" }).click();
  await page.getByRole("button", { name: "移至归墟", exact: true }).click();
  await expect(link).toHaveCount(0);
  await dock(page).getByTitle("归墟").click();
  await win(page, "归墟").getByRole("button", { name: "彻底删除" }).click();
  await page
    .getByRole("dialog", { name: /彻底删除/ })
    .getByRole("button", { name: "彻底删除" })
    .click();
  await expect(page.getByText("归墟是空的")).toBeVisible();
});

test("注册服务，地址校验、窗口内交互与外部打开入口", async ({ page }) => {
  await home(page);
  const publisher = await add(page, "注册服务");
  await publisher.getByLabel("应用名称").fill("我的时钟");
  await publisher.getByLabel("一句话介绍").fill("嵌入时钟页");
  const url = publisher.getByLabel("服务地址");
  await url.fill("file:///tmp");
  await publisher.getByRole("button", { name: "注册并上架" }).click();
  await expect(publisher.getByRole("alert")).toContainText("HTTPS");
  await url.fill(new URL("/services/world.html", page.url()).href);
  await publisher.getByRole("button", { name: "注册并上架" }).click();
  await publisher.getByRole("button", { name: "下载到桌面" }).click();
  await publisher.getByRole("button", { name: "打开应用" }).click();
  await expect(page.frameLocator('iframe[title="我的时钟"]').getByText("上海")).toBeVisible();
  await expect(win(page, "我的时钟").getByRole("link", { name: "外部打开" })).toHaveAttribute(
    "href",
    /services\/world\.html/,
  );
  await close(page, "我的时钟");
  await publisher.getByRole("button", { name: "管理我的发布" }).click();
  await publisher.getByRole("button", { name: "下架" }).click();
  await page.getByRole("button", { name: "确认下架" }).click();
  await expect(publisher.getByRole("button", { name: "重新上架" })).toBeVisible();
  await page.reload();
  await shortcut(page, "我的时钟");
  await expect(page.frameLocator('iframe[title="我的时钟"]').getByText("东京")).toBeVisible();
});

test("自制 HTML 包保持版本，更新前校验，刷新后从桌面打开", async ({ page }) => {
  await home(page);
  const pub = await add(page, "上架软件");
  await pub.getByLabel("应用名称").fill("我的计数器");
  await pub.getByLabel("一句话介绍").fill("用来计算次数");
  async function upload(text: string) {
    await pub
      .locator('input[type="file"]')
      .setInputFiles({ name: "app.html", mimeType: "text/html", buffer: Buffer.from(text) });
    await expect(pub.getByText("app.html")).toBeVisible();
  }
  await upload(
    '<h1>版本一</h1><button onclick="this.textContent=1">开始</button><p id="status"></p><script>try{parent.document.body}catch{document.getElementById("status").textContent="隔离运行"}</script>',
  );
  await pub.getByRole("button", { name: "上架到坊市" }).click();
  await pub.getByRole("button", { name: "下载到桌面" }).click();
  await pub.getByRole("button", { name: "打开应用" }).click();
  const frame = page.frameLocator('iframe[title="我的计数器"]');
  await expect(frame.getByText("隔离运行")).toBeVisible();
  await frame.getByRole("button").click();
  await expect(frame.getByRole("button")).toHaveText("1");
  await close(page, "我的计数器");
  await pub.getByRole("button", { name: "管理我的发布" }).click();
  await pub.getByRole("button", { name: "发布新版" }).click();
  await upload("<h1>版本二</h1>");
  await pub.getByRole("button", { name: "发布新版", exact: true }).last().click();
  await expect(pub.getByRole("button", { name: "更新到桌面" })).toBeVisible();
  await page.reload();
  await icons(page).getByText("我的计数器").click();
  await expect(frame.getByText("版本一")).toBeVisible();
  await close(page, "我的计数器");
  await shortcut(page, "坊市");
  const market = win(page, "坊市");
  await market.getByRole("button", { name: /可更新/ }).click();
  await market.getByText("我的计数器").click();
  await page.route("**/api/market/*?version=1.0.1", (route) => route.fulfill({ body: "corrupt" }));
  await market.getByRole("button", { name: "更新 我的计数器" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "校验失败" })).toContainText("已停止安装");
  await expect(market.getByText(/当前安装 v1.0.0/)).toBeVisible();
  await page.unroute("**/api/market/*?version=1.0.1");
  await market.getByRole("button", { name: "更新 我的计数器" }).click();
  await market.getByRole("button", { name: "打开 我的计数器" }).click();
  await expect(frame.getByText("版本二")).toBeVisible();
});

test("Node.js 示例能在容器内提供网页，最小化不丢失后端计数，关窗停止", async ({ page }) => {
  test.skip(process.env.HUTIAN_E2E_NODE !== "1", "需已配置的非特权 Podman");
  await home(page);
  const pub = await add(page, "Node.js 应用");
  await pub.getByRole("button", { name: "使用示例" }).click();
  await expect(pub.getByText("node-demo.cjs")).toBeVisible();
  await pub.getByRole("button", { name: "上架到坊市" }).click();
  await pub.getByRole("button", { name: "下载到桌面" }).click();
  await pub.getByRole("button", { name: "打开应用" }).click();
  const frame = page.frameLocator('iframe[title="我的邮戳"]');
  await frame.getByLabel("文字").fill("你好");
  await frame.getByRole("button").click();
  await expect(frame.locator("output")).toContainText("第 1 枚");
  await win(page, "我的邮戳").getByTitle("最小化").click();
  await dock(page).getByTitle("我的邮戳").click();
  await frame.getByRole("button").click();
  await expect(frame.locator("output")).toContainText("第 2 枚");
  await win(page, "我的邮戳").getByTitle("最小化").click();
  await page.keyboard.press("Control+/");
  const keys = win(page, "设置").getByRole("searchbox", { name: "查找快捷键" });
  await keys.fill("我的邮戳");
  await keys.press("Enter");
  const recorder = page.getByRole("textbox", { name: "录入快捷键" });
  await recorder.press("Alt+Shift+9");
  await recorder.press("Enter");
  await page.keyboard.press("Alt+Shift+9");
  await expect(win(page, "我的邮戳")).toHaveAttribute("data-active", "true");
  await expect(frame.getByLabel("文字")).toHaveValue("你好");
  await frame.getByRole("button").click();
  await expect(frame.locator("output")).toContainText("第 3 枚");
  const shutdown = page.waitForResponse(
    (r) => r.url().endsWith("/api/runtime") && r.request().postDataJSON().action === "detach",
  );
  await close(page, "我的邮戳");
  expect((await shutdown).ok()).toBe(true);
  // 验证容器确实退出，避免仅检查关窗通知就判定回收成功。
  await expect
    .poll(
      async () => {
        const response = await page.request.post("/api/runtime", {
          headers: { Origin: new URL(page.url()).origin },
          data: { action: "list" },
        });
        expect(response.ok()).toBe(true);
        return (await response.json()).length;
      },
      { timeout: 12000 },
    )
    .toBe(0);
});

test("窄屏可打开坊市、发布入口和添加应用弹窗", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await home(page);
  await shortcut(page, "坊市");
  await win(page, "坊市").getByRole("button", { name: "查看应用" }).click();
  await expect(win(page, "坊市").getByRole("button", { name: "下载到桌面 拾色器" })).toBeVisible();
  await close(page, "坊市");
  const pub = await add(page, "注册服务");
  await expect(pub.getByLabel("服务地址")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
