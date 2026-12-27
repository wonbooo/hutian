import { expect, type Locator, type Page, test } from "@playwright/test";

const button = (where: Page | Locator, name: string) =>
  where.getByRole("button", { name, exact: true });
const desk = (page: Page) => page.getByRole("navigation", { name: "桌面应用" });
const panel = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const settings = (page: Page) => panel(page, "设置");
const action = (where: Locator, id: string) => where.locator(`[data-action="${id}"]`);
const record = (page: Page) => page.getByRole("textbox", { name: "录入快捷键" });
const search = (page: Page) => page.getByRole("textbox", { name: "搜索应用与服务", exact: true });
const active = (page: Page) => page.locator('[data-window-id][data-active="true"]');
const keys = (page: Page, key: string) => page.keyboard.press(`Alt+Shift+${key}`);

async function home(page: Page) {
  await page.goto("/");
  await expect(desk(page)).toBeVisible({ timeout: 20000 });
}
async function help(page: Page) {
  await page.keyboard.press("Control+/");
  await expect(settings(page).getByRole("searchbox", { name: "查找快捷键" })).toBeFocused();
}
async function bind(page: Page, key: string) {
  await expect(record(page)).toBeFocused();
  await record(page).press(key);
  await record(page).press("Enter");
  await expect(record(page)).toHaveCount(0);
}

test("以打开顺序循环窗口，分区与置顶、最小化、恢复桌面及关闭确认相互独立", async ({ page }) => {
  await home(page);
  await keys(page, "b");
  await expect(active(page)).toHaveAttribute("data-window-id", "market");
  await keys(page, "l");
  await expect(active(page)).toHaveAttribute("data-window-id", "launchpad");
  await keys(page, "s");
  await expect(active(page)).toHaveAttribute("data-window-id", "settings");
  for (const id of ["market", "launchpad", "settings"]) {
    await keys(page, "BracketRight");
    await expect(active(page)).toHaveAttribute("data-window-id", id);
  }
  await keys(page, "BracketLeft");
  await expect(active(page)).toHaveAttribute("data-window-id", "launchpad");
  await keys(page, "ArrowDown");
  await expect(panel(page, "星图")).toBeHidden();
  await keys(page, "ArrowRight");
  await expect(settings(page)).toHaveAttribute("data-zone", "right");
  await keys(page, "ArrowUp");
  await expect(settings(page)).toHaveAttribute("data-full", "true");
  await keys(page, "ArrowUp");
  await expect(settings(page)).toHaveAttribute("data-full", "false");
  await keys(page, "t");
  await expect(settings(page)).toHaveAttribute("data-pinned", "true");
  await keys(page, "d");
  await expect(active(page)).toHaveCount(0);
  await expect(button(desk(page), "坊市")).toBeFocused();
  await keys(page, "d");
  await expect(active(page)).toHaveAttribute("data-window-id", "settings");
  await expect(panel(page, "星图")).toBeHidden();
  await expect(settings(page)).toHaveAttribute("data-pinned", "true");
  await expect(settings(page)).toHaveAttribute("data-zone", "right");
  await keys(page, "w");
  const confirmation = panel(page, "关闭「设置」？");
  await expect(confirmation).toBeVisible();
  await keys(page, "d");
  await keys(page, "t");
  await keys(page, "a");
  await expect(confirmation).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settings(page)).toHaveAttribute("data-pinned", "true");
  await expect(panel(page, "FreeLLM")).toHaveCount(0);
  await keys(page, "w");
  await button(confirmation, "关闭窗口").click();
  await expect(settings(page)).toHaveCount(0);
  await expect(active(page)).toHaveAttribute("data-window-id", "market");
});

test("切到计算器后立即输入，不把数字留在后台的搜索框", async ({ page }) => {
  await home(page);
  await help(page);
  const filter = settings(page).getByRole("searchbox", { name: "查找快捷键" });
  await filter.fill("计算器");
  await filter.press("Enter");
  await bind(page, "Alt+Shift+2");
  await filter.focus();
  // 暂停动画帧，模拟已切换前台窗口但屏幕尚未刷新的情况。
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
  await keys(page, "2");
  await page.keyboard.type("9*9=");
  await expect(filter).toHaveValue("计算器");
  await expect(panel(page, "计算器").locator("output")).toHaveText("81");
});

test("录入拒绝冲突和保留键，支持取消、解绑、恢复单项及同账号多标签同步", async ({
  page,
  context,
}) => {
  await home(page);
  await help(page);
  const second = await context.newPage();
  await home(second);
  const scope = settings(page);
  const row = action(scope, "search");
  await row.click();
  const input = record(page);
  await input.press("k");
  await expect(page.getByRole("alert")).toContainText("避免影响正常输入");
  await input.press("Control+c");
  await expect(page.getByRole("alert")).toContainText("浏览器");
  await input.press("Alt+Shift+a");
  await expect(page.getByRole("alert")).toContainText("打开FreeLLM");
  await expect(button(page, "保存")).toBeDisabled();
  await input.press("Escape");
  await expect(row).toBeFocused();
  await expect(row).toHaveAccessibleName(/Ctrl \+ K/);
  await row.click();
  await bind(page, "Alt+Shift+9");
  await expect(row).toHaveAccessibleName(/Alt \+ Shift \+ 9/);
  await expect(second.locator(".desktop-clock kbd")).toHaveText("Alt + Shift + 9");
  await keys(second, "9");
  await expect(search(second)).toBeFocused();
  await second.keyboard.press("Escape");
  await page.reload();
  await expect(desk(page)).toBeVisible();
  await expect(page.locator(".desktop-clock kbd")).toHaveText("Alt + Shift + 9");
  await help(page);
  await button(scope, "已更改").click();
  await expect(scope.locator("[data-action]")).toHaveCount(1);
  await row.click();
  await button(page, "取消绑定").click();
  await button(page, "保存").click();
  await expect(row).toContainText("已停用");
  await expect(second.locator(".desktop-clock kbd")).toHaveCount(0);
  await keys(second, "9");
  await expect(search(second)).toHaveCount(0);
  await row.click();
  await button(page, "恢复默认").click();
  await input.press("Enter");
  await expect(second.locator(".desktop-clock kbd")).toHaveText("Ctrl + K");
  await expect(scope.getByText("还没有更改快捷键")).toBeVisible();
  await second.close();
});

test("单个工具直达与改键，保留文字草稿，指南、搜索结果和全部重置使用同一份设置", async ({
  page,
}) => {
  await home(page);
  await keys(page, "j");
  const json = page.locator('[data-tool="json"]');
  const input = json.getByRole("textbox", { name: "输入", exact: true });
  await expect(input).toBeFocused();
  await input.fill('{"key":42}');
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(input).toBeFocused();
  await keys(page, "w");
  await expect(panel(page, "关闭「开发工具箱」？")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(input).toBeFocused();
  await keys(page, "u");
  const dev = panel(page, "开发工具箱");
  await expect(button(dev, "取消收藏")).toBeVisible();
  await keys(page, "f");
  const filter = dev.getByRole("searchbox", { name: "搜索工具" });
  await expect(filter).toBeFocused();
  await filter.fill("SQL 格式化");
  await filter.press("Enter");
  await expect(page.locator('[data-tool="sql"]')).toBeVisible();
  await keys(page, "h");
  await expect(dev.getByRole("heading", { name: "我的收藏" })).toBeVisible();
  await keys(page, "j");
  await expect(input).toHaveValue('{"key":42}');
  await button(dev, "设置工具快捷键").click();
  await bind(page, "Alt+Shift+8");
  await keys(page, "h");
  await keys(page, "j");
  await expect(json).toBeHidden();
  await keys(page, "8");
  await expect(input).toHaveValue('{"key":42}');
  await page.keyboard.press("Control+k");
  await search(page).fill("JSON 格式化");
  await expect(
    panel(page, "搜索应用与服务")
      .getByRole("button", { name: /JSON 格式化/ })
      .first(),
  ).toContainText("Alt + Shift + 8");
  await search(page).fill("快捷键指南");
  await search(page).press("Enter");
  const guide = page.locator('[data-tool="shortcuts"]');
  const lookup = guide.getByRole("searchbox", { name: "查找快捷键" });
  await lookup.fill("Alt+Shift+8");
  await expect(guide.locator("[data-action]")).toHaveCount(1);
  await expect(action(guide, "tool:json")).toBeVisible();
  await lookup.clear();
  await button(guide, "恢复全部默认").click();
  await page.keyboard.press("Escape");
  await expect(action(guide, "tool:json")).toHaveAccessibleName(/Alt \+ Shift \+ 8/);
  await button(guide, "恢复全部默认").click();
  await button(panel(page, "恢复所有默认快捷键？"), "恢复默认").click();
  await expect(action(guide, "tool:json")).toHaveAccessibleName(/Alt \+ Shift \+ J/);
  await keys(page, "j");
  await expect(input).toHaveValue('{"key":42}');
  await expect(dev).toHaveAttribute("data-active", "true");
});

test("桌面图标按实际列数导航，右键设置的应用热键在移除期间停用，恢复后可用", async ({ page }) => {
  await home(page);
  const icons = desk(page).getByRole("button");
  await icons.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(icons.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(icons.first()).toBeFocused();
  const columns = await icons.evaluateAll((buttons) =>
    buttons.findIndex(
      (b) => b.getBoundingClientRect().top !== buttons[0]?.getBoundingClientRect().top,
    ),
  );
  expect(columns).toBeGreaterThan(1);
  await page.keyboard.press("ArrowDown");
  await expect(icons.nth(columns)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(icons.first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(button(desk(page), "添加应用")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel(page, "添加应用")).toBeVisible();
  await page.keyboard.press("Escape");
  const icon = button(desk(page), "计算器");
  await icon.click({ button: "right" });
  await keys(page, "a");
  await expect(page.locator('[data-window-id="freellm"]')).toHaveCount(0);
  await page.getByRole("menuitem", { name: "设置快捷键" }).click();
  await bind(page, "Alt+Shift+7");
  await keys(page, "7");
  const calc = panel(page, "计算器");
  await expect(calc).toBeVisible();
  await page.keyboard.type("7*6=");
  await expect(calc.locator("output")).toHaveText("42");
  await keys(page, "ArrowDown");
  await keys(page, "7");
  await expect(calc.locator("output")).toHaveText("42");
  await keys(page, "d");
  await icon.click({ button: "right" });
  await page.getByRole("menuitem", { name: "移至归墟" }).click();
  await button(panel(page, "移除「计算器」？"), "移至归墟").click();
  await expect(icon).toHaveCount(0);
  await keys(page, "7");
  await expect(active(page)).toHaveCount(0);
  await button(page.getByRole("navigation", { name: "应用", exact: true }), "归墟").click();
  await button(panel(page, "归墟"), "恢复").click();
  await expect(icon).toBeVisible();
  await keys(page, "7");
  await expect(active(page)).toHaveAttribute("data-window-id", "calculator");
});

test("焦点、输入法、普通编辑和按键重复不会误操作，窄屏保留导航并忽略分区", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await home(page);
  await help(page);
  const field = settings(page).getByRole("searchbox", { name: "查找快捷键" });
  await field.fill("你好");
  await field.press("Control+a");
  await page.keyboard.type("JSON");
  await expect(field).toHaveValue("JSON");
  for (const init of [{ isComposing: true }, { repeat: true }, { keyCode: 229 }]) {
    await field.dispatchEvent("keydown", {
      ...init,
      key: "J",
      code: "KeyJ",
      altKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
  }
  await expect(page.locator('[data-window-id="devtoys"]')).toHaveCount(0);
  await keys(page, "ArrowLeft");
  await expect(settings(page)).not.toHaveAttribute("data-zone", "left");
  await keys(page, "t");
  await expect(settings(page)).toHaveAttribute("data-pinned", "false");
  expect(await settings(page).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await keys(page, "j");
  await expect(page.locator('[data-tool="json"]')).toBeVisible();
  await keys(page, "f");
  const mobile = panel(page, "开发工具箱").getByRole("searchbox", { name: "搜索工具" });
  await expect(mobile).toBeFocused();
  await mobile.fill("URL 编解码");
  await mobile.press("Enter");
  await expect(page.locator('[data-tool="url"]')).toBeVisible();
});

test("仅用键盘即可查找与录入，存储受限时本页生效并给出说明", async ({ page }) => {
  await page.addInitScript(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("hutian:shortcuts:")) throw new DOMException("QuotaExceededError");
      save.call(this, key, value);
    };
  });
  await home(page);
  await page.keyboard.press("Control+k");
  await search(page).fill("快捷键设置");
  await page.keyboard.press("Enter");
  const filter = settings(page).getByRole("searchbox", { name: "查找快捷键" });
  await expect(filter).toBeFocused();
  await filter.fill("Ctrl + K");
  await expect(settings(page).locator("[data-action]")).toHaveCount(1);
  await filter.press("ArrowDown");
  await expect(action(settings(page), "search")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(filter).toBeFocused();
  await filter.fill("添加应用");
  await page.keyboard.press("Enter");
  await bind(page, "Alt+Shift+5");
  await expect(settings(page)).toContainText("设置仅在当前页面生效");
  await keys(page, "5");
  await expect(panel(page, "添加应用")).toBeVisible();
  await page.reload();
  await expect(desk(page)).toBeVisible();
  await keys(page, "5");
  await expect(panel(page, "添加应用")).toHaveCount(0);
});
