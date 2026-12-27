import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

const dock = (page: Page) => page.getByRole("navigation", { name: "应用", exact: true });
const icons = (page: Page) => page.getByRole("navigation", { name: "桌面应用" });
const win = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const show = (page: Page) => page.getByRole("heading", { name: "壶天" }).click();
async function visit(page: Page) {
  await page.goto("/");
  await expect(icons(page)).toBeVisible({ timeout: 20000 });
}
async function notes(page: Page) {
  await icons(page).getByText("札记").click();
  const text = win(page, "札记").getByRole("textbox");
  await expect(text).toBeVisible();
  return text;
}

test("关窗提交最后一次编辑，日程与待办刷新后保持", async ({ page }) => {
  await visit(page);
  const editor = await notes(page);
  const save = page.waitForResponse(
    (r) => r.url().endsWith("/api/document") && r.request().method() === "POST",
  );
  await editor.pressSequentially("Fast typing 1234");
  await expect(editor).toHaveValue("Fast typing 1234");
  await editor.fill("暂存想法");
  await win(page, "札记").getByTitle("关闭").click();
  expect((await save).ok()).toBe(true);
  await icons(page).getByText("待办清单").click();
  await win(page, "待办清单").getByLabel("新待办").fill("完成报告");
  await win(page, "待办清单").getByRole("button", { name: "添加" }).click();
  await win(page, "待办清单").getByRole("checkbox", { name: "完成报告" }).check();
  await expect(win(page, "待办清单").getByText("已保存")).toBeVisible();
  await show(page);
  await icons(page).getByText("时辰").click();
  await win(page, "时辰").getByRole("textbox").fill("下午两点 开会");
  await expect(win(page, "时辰").getByText("已保存")).toBeVisible();
  await page.reload();
  await expect(await notes(page)).toHaveValue("暂存想法");
  await show(page);
  await icons(page).getByText("待办清单").click();
  await expect(win(page, "待办清单").getByRole("checkbox", { name: "完成报告" })).toBeChecked();
  await show(page);
  await icons(page).getByText("时辰").click();
  await expect(win(page, "时辰").getByRole("textbox")).toHaveValue("下午两点 开会");
});

test("关窗时写入失败可重开草稿、重试保存", async ({ page }) => {
  await visit(page);
  const editor = await notes(page);
  await page.route(
    "**/api/document",
    (route) => route.fulfill({ status: 503, json: { error: "暂时不可用" } }),
    { times: 1 },
  );
  await editor.fill("保留最后一次输入");
  await win(page, "札记").getByTitle("关闭").click();
  await expect(page.getByText("暂时不可用")).toBeVisible();
  await expect(await notes(page)).toHaveValue("保留最后一次输入");
  await win(page, "札记").getByRole("button", { name: "重试" }).click();
  await expect(win(page, "札记").getByText("已保存")).toBeVisible();
  await page.reload();
  await expect(await notes(page)).toHaveValue("保留最后一次输入");
});

test("两页同时编辑，冲突保留草稿并可重新载入", async ({ page, context }) => {
  await visit(page);
  const first = await notes(page);
  const other = await context.newPage();
  await visit(other);
  const second = await notes(other);
  await first.fill("第一个窗口的笔记");
  await expect(win(page, "札记").getByText("已保存")).toBeVisible();
  await second.fill("保留我的修改");
  await expect(other.getByText("保存失败", { exact: true })).toBeVisible();
  await expect(second).toHaveValue("保留我的修改");
  await win(other, "札记").getByRole("button", { name: "重新载入" }).click();
  await other
    .getByRole("dialog", { name: /重新载入/ })
    .getByRole("button", { name: "重新载入" })
    .click();
  await expect(second).toHaveValue("第一个窗口的笔记");
  await other.close();
});

test("访客转账号保留桌面，公开后其他用户能安装，私有内容保持隔离", async ({ page, browser }) => {
  const email = `hutian-${randomUUID()}@example.org`;
  const password = randomUUID();
  await visit(page);
  const text = await notes(page);
  await text.fill("我的私人札记");
  await expect(win(page, "札记").getByText("已保存")).toBeVisible();
  await show(page);
  await dock(page).getByTitle("发布中心").click();
  const publisher = win(page, "发布中心");
  await publisher.getByText("上架软件", { exact: false }).click();
  await publisher.getByRole("button", { name: "使用示例" }).click();
  await publisher.getByRole("button", { name: "上架到坊市" }).click();
  await publisher.getByRole("button", { name: "下载到桌面" }).click();
  await expect(icons(page).getByText("我的换算器")).toHaveCount(1);
  const viewer = await browser.newPage();
  await visit(viewer);
  await icons(viewer).getByText("坊市").click();
  const catalog = win(viewer, "坊市");
  await catalog.getByRole("searchbox").fill("我的换算器");
  await expect(catalog.getByText("没有找到匹配的应用")).toBeVisible();
  // 访客给刚安装的 HTML 软件设键，注册时应迁移给新账号。
  await page.keyboard.press("Control+/");
  const filter = win(page, "设置").getByRole("searchbox", { name: "查找快捷键" });
  await filter.fill("我的换算器");
  await filter.press("Enter");
  const recorder = page.getByRole("textbox", { name: "录入快捷键" });
  await recorder.press("Alt+Shift+6");
  await recorder.press("Enter");
  const converter = icons(page).getByRole("button", { name: /^(有更新 )?我的换算器$/ });
  await expect(converter).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+6");
  await page.getByTitle("账号与登录").click();
  const account = win(page, "设置");
  await account.getByLabel("昵称").fill("星子发布者");
  await account.getByLabel("邮箱").fill(email);
  await account.getByLabel("密码").fill(password);
  await account.getByRole("button", { name: "注册账号" }).click();
  await expect(page.getByTitle("账号与登录")).toContainText("星子发布者");
  await expect(converter).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+6");
  await page.keyboard.press("Alt+Shift+6");
  await expect(win(page, "我的换算器")).toBeVisible();
  await win(page, "我的换算器").getByTitle("关闭").click();
  await expect(await notes(page)).toHaveValue("我的私人札记");
  await show(page);
  await dock(page).getByTitle("发布中心").click();
  await publisher.getByRole("button", { name: /我的发布/ }).click();
  await publisher.getByRole("button", { name: "发布新版" }).click();
  await publisher.getByRole("button", { name: "使用示例" }).click();
  await publisher.getByLabel("公开到所有人的坊市").check();
  await publisher.getByRole("button", { name: "发布新版", exact: true }).last().click();
  await expect(publisher.getByText(/公开坊市/)).toBeVisible();
  await catalog.getByRole("button", { name: "刷新坊市" }).click();
  await catalog.getByRole("button", { name: "安装 我的换算器" }).click();
  await catalog.getByRole("button", { name: "下载到桌面 我的换算器" }).click();
  await expect(icons(viewer).getByText("我的换算器")).toHaveCount(1);
  await show(viewer);
  await expect(await notes(viewer)).toHaveValue("");
  await viewer.close();
  const secondTab = await page.context().newPage();
  await visit(secondTab);
  await expect(await notes(secondTab)).toHaveValue("我的私人札记");
  await page.getByTitle("账号与登录").click();
  await account.getByRole("button", { name: "退出登录" }).click();
  await page
    .getByRole("dialog", { name: /退出当前/ })
    .getByRole("button", { name: "退出登录" })
    .click();
  await expect(page.getByTitle("账号与登录")).toContainText("访客", { timeout: 20000 });
  await expect(secondTab.getByTitle("账号与登录")).toContainText("访客", { timeout: 20000 });
  await expect(win(secondTab, "札记")).toHaveCount(0);
  await expect(converter).toHaveCount(0);
  await page.keyboard.press("Alt+Shift+6");
  await expect(win(page, "我的换算器")).toHaveCount(0);
  await expect(await notes(secondTab)).toHaveValue("");
  await secondTab.close();
  await page.getByTitle("账号与登录").click();
  await account.getByText("已有账号，去登录").click();
  await account.getByLabel("邮箱").fill(email);
  await account.getByLabel("密码").fill(password);
  await account.getByRole("button", { name: "登录", exact: true }).click();
  await page.getByRole("button", { name: "确认切换" }).click();
  await expect(page.getByTitle("账号与登录")).toContainText("星子发布者");
  await expect(converter).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+6");
  await page.keyboard.press("Alt+Shift+6");
  await expect(win(page, "我的换算器")).toHaveAttribute("data-active", "true");
  await win(page, "我的换算器").getByTitle("关闭").click();
  await expect(await notes(page)).toHaveValue("我的私人札记");
});

test("本机收纳文件可导入、保存、下载和删除", async ({ page }) => {
  await visit(page);
  await icons(page).getByText("收纳").click();
  const files = win(page, "收纳");
  await files
    .locator("input[type=file]")
    .setInputFiles({ name: "sample.txt", mimeType: "text/plain", buffer: Buffer.from("test") });
  await expect(files.getByText("sample.txt")).toBeVisible();
  await page.reload();
  await icons(page).getByText("收纳").click();
  const download = page.waitForEvent("download");
  await files.getByTitle("下载文件").click();
  expect((await download).suggestedFilename()).toBe("sample.txt");
  await files.getByTitle("删除文件").click();
  await page
    .getByRole("dialog", { name: /删除本机文件/ })
    .getByRole("button", { name: "删除" })
    .click();
  await expect(files.getByText("sample.txt")).toHaveCount(0);
});
