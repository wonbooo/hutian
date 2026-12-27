import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

const icons = (page: Page) => page.getByRole("navigation", { name: "桌面应用" });
const panel = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
async function enter(page: Page) {
  await page.goto("/");
  await expect(icons(page)).toBeVisible({ timeout: 20000 });
}
async function search(page: Page, query: string) {
  await page.keyboard.press("Control+k");
  const input = page.getByRole("textbox", { name: "搜索应用与服务" });
  await input.fill(query);
  await input.press("Enter");
}
test("按别名与拼音打开应用，跨桌面保留窗口，深色和工作流可恢复", async ({ page }) => {
  await enter(page);
  await search(page, "jishiben");
  await expect(panel(page, "札记")).toBeVisible();
  await page.getByTitle("切换桌面").click();
  await page.getByRole("menuitem", { name: "工作", exact: true }).click();
  await expect(panel(page, "札记")).not.toBeVisible();
  await search(page, "工作流");
  const flows = panel(page, "工作流");
  await flows.getByLabel("工作流输入").fill("a\nb\n\na");
  await flows.getByRole("button", { name: "运行工作流" }).click();
  await expect(flows.getByLabel("工作流结果")).toHaveValue("a\nb");
  await flows.getByRole("button", { name: "保存工作流" }).click();
  await expect(flows.getByRole("button", { name: "清理重复行", exact: true })).toBeVisible();
  await page.getByTitle("切换桌面").click();
  await page.getByRole("menuitem", { name: "日常", exact: true }).click();
  await expect(panel(page, "札记")).toBeVisible();
  await page.getByTitle("桌面设置").click();
  const settings = panel(page, "设置");
  await settings.getByText("深色", { exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await settings.getByLabel(/启动时恢复/).check();
  await page.reload();
  await expect(panel(page, "札记")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);
});
test("桌面断网后缓存应用和本机文件可用，支持新建目录、回收、恢复和备份", async ({
  page,
  context,
}) => {
  await enter(page);
  await icons(page).getByText("坊市").click();
  const market = panel(page, "坊市");
  await market.getByRole("searchbox").fill("换算");
  await market.getByRole("button", { name: "安装 单位换算" }).click();
  await expect(market.getByRole("button", { name: "打开 单位换算" })).toBeVisible();
  await market.getByTitle("关闭").click();
  await context.setOffline(true);
  await icons(page).getByText("单位换算").click();
  const converter = page.frameLocator('iframe[title="单位换算"]');
  await converter.getByLabel("数值").fill("3");
  await expect(converter.getByLabel("结果")).toHaveValue("300");
  await panel(page, "单位换算").getByTitle("关闭").click();
  await icons(page).getByText("收纳").click();
  const files = panel(page, "收纳");
  await files.getByText("新建文件夹").click();
  await panel(page, "文件夹名称").getByRole("textbox").fill("本地");
  await panel(page, "文件夹名称").getByRole("button", { name: "确定" }).click();
  await files.getByText("本地", { exact: true }).click();
  await files
    .locator("input[type=file]")
    .setInputFiles({ name: "offline.txt", mimeType: "text/plain", buffer: Buffer.from("ok") });
  await expect(files.getByText("offline.txt")).toBeVisible();
  await files.getByTitle("删除文件").click();
  await panel(page, "删除本机文件？").getByText("删除", { exact: true }).click();
  await files.getByText("文件回收站").click();
  await files.getByText("恢复", { exact: true }).click();
  await files.getByText("根目录").click();
  await files.getByText("本地", { exact: true }).click();
  await expect(files.getByText("offline.txt")).toBeVisible();
  await context.setOffline(false);
  await page.getByTitle("桌面设置").click();
  const settings = panel(page, "设置");
  await settings.getByText("同步与备份").click();
  await settings.getByLabel(/包含已保存的札记/).check();
  const download = page.waitForEvent("download");
  await settings.getByText("导出备份").click();
  const path = await (await download).path();
  await settings.locator("input[type=file]").setInputFiles(path);
  await page.getByRole("button", { name: "恢复并刷新" }).click();
  await expect(settings).not.toBeVisible();
  await icons(page).getByText("收纳").click();
  await expect(files.getByText(/恢复的文件/)).toBeVisible();
});
test("多文件 SDK 默认拒绝写入，授权后同一应用重新打开可读回数据", async ({ page }) => {
  await enter(page);
  await icons(page).getByText("添加应用").click();
  await panel(page, "添加应用").getByText("上架软件", { exact: true }).click();
  const pub = panel(page, "发布中心");
  const pkg = {
    format: "hutian/1",
    name: "权限测试",
    version: "1.0.0",
    kind: "html",
    description: "多文件测试",
    permissions: ["storage"],
    entry: "index.html",
    files: {
      "index.html":
        '<button type="button" id="save">写入</button><output></output><script>/*{{file:app.js}}*/</script>',
      "app.js":
        'const view=document.querySelector("output");hutian.get("x").then(x=>view.textContent=x).catch(()=>view.textContent="无权限");document.querySelector("#save").onclick=()=>hutian.set("x","已保留").then(()=>view.textContent="完成")',
    },
  };
  await pub.locator("input[type=file]").setInputFiles({
    name: "app.hutian",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(pkg)),
  });
  await expect(pub.getByLabel("应用名称")).toHaveValue("权限测试");
  await pub.getByRole("button", { name: "上架到坊市" }).click();
  await pub.getByRole("button", { name: "下载到桌面" }).click();
  await pub.getByRole("button", { name: "打开应用" }).click();
  const frame = page.frameLocator('iframe[title="权限测试"]');
  await expect(frame.getByText("无权限")).toBeVisible();
  await panel(page, "权限测试").getByLabel("本机独立存储").check();
  await frame.getByRole("button").click();
  await expect(frame.getByText("完成")).toBeVisible();
  await page.reload();
  await icons(page).getByText("权限测试").click();
  await expect(frame.getByText("已保留")).toBeVisible();
});
test("跨设备偏好有冲突检测，不能撤销他人会话，匿名不能评价", async ({ page, browser }) => {
  await enter(page);
  const origin = new URL(page.url()).origin;
  const data = { name: "测试用户", email: `${randomUUID()}@example.com`, password: randomUUID() };
  const post = async (p: Page, path: string, body: unknown) => {
    const result = await p.request.post(`${origin}/api/${path}`, {
      data: body,
      headers: { Origin: origin },
    });
    return { status: result.status(), data: await result.json() };
  };
  expect(
    (await post(page, "hub", { action: "rate", id: "notes", rating: 1, comment: "test" })).status,
  ).toBe(403);
  expect((await post(page, "auth/sign-up/email", data)).status).toBeLessThan(300);
  await page.reload();
  await expect(icons(page)).toBeVisible();
  const other = await browser.newPage({ baseURL: origin });
  try {
    await enter(other);
    const guest = await post(other, "hub", { action: "account" });
    expect(
      (await post(page, "hub", { action: "revoke", session: guest.data.devices[0].id })).status,
    ).toBe(403);
    await post(other, "auth/sign-in/email", { email: data.email, password: data.password });
    const push = { action: "sync", preferences: { flows: "[]" }, previous: null };
    expect((await post(page, "hub", push)).status).toBe(200);
    expect((await post(other, "hub", push)).status).toBe(409);
    const saved = await post(other, "hub", { action: "account" });
    expect(saved.data.preferences).toEqual(push.preferences);
    expect(saved.data.devices.length).toBe(2);
    expect(
      (
        await post(page, "hub", {
          action: "revoke",
          session: saved.data.devices.find((d: { current: boolean }) => d.current).id,
        })
      ).status,
    ).toBe(200);
    expect((await post(other, "hub", { action: "account" })).status).toBe(401);
    expect((await post(page, "hub", { action: "queue" })).status).toBe(403);
    expect(
      (await post(page, "hub", { action: "rate", id: "notes", rating: 5, comment: "很好" })).status,
    ).toBe(200);
    expect(
      (await post(page, "hub", { action: "detail", id: "notes" })).data.comments[0].comment,
    ).toBe("很好");
  } finally {
    await other.close();
  }
});
test("390px 坊市六个分区均直接可用", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enter(page);
  await icons(page).getByText("坊市").click();
  const market = panel(page, "坊市");
  for (const name of ["发现", "在线服务", "软件", "Node.js", "已安装", "可更新"]) {
    await expect(market.getByRole("button", { name, exact: true }).first()).toBeInViewport({
      ratio: 1,
    });
  }
  expect(await market.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
