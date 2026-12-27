import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { z } from "zod";

const requests: string[] = [];
const cancellations: string[] = [];
const envelope = z.object({
  model: z.string(),
  messages: z.array(z.object({ role: z.string(), content: z.string() })),
  stream: z.literal(true),
});
const server = createServer(async (req, res) => {
  if (
    req.headers.authorization !== "Bearer local-gateway-test-only" ||
    !req.headers["x-freellm-identifier"]
  ) {
    res.writeHead(401).end();
    return;
  }
  if (req.url === "/v1/models" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        data: [{ id: "free-fast" }, { id: "free-smart" }, { id: "not-allowed" }],
      }),
    );
    return;
  }
  if (req.url !== "/v1/chat/completions" || req.method !== "POST") {
    res.writeHead(404).end();
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  const input = envelope.parse(JSON.parse(body));
  requests.push(body);
  const prompt = input.messages.at(-1)?.content ?? "";
  if (prompt === "额度检查") {
    res.writeHead(429).end("sensitive upstream diagnostics");
    return;
  }
  if (prompt === "普通接口") {
    res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify({ choices: [{ message: { content: "非流式也能显示" } }] }));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
  const write = (text: string) =>
    res.write(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text, reasoning_content: "internal-only" } }] })}\r\n\r\n`,
    );
  res.write(": heartbeat\r\n\r\n");
  write("来自测试网关的");
  if (prompt.startsWith("等待取消")) {
    const timer = setTimeout(() => res.end("data: [DONE]\n\n"), 20000);
    res.once("close", () => {
      clearTimeout(timer);
      cancellations.push(prompt);
    });
    return;
  }
  write("**分段回答**\n");
  if (prompt.includes("hutian-flow")) {
    write(
      '\n```hutian-flow\n{"format":"hutian-flow/1","name":"智能整理","steps":["trim","unique"]}\n```\n\n```hutian-flow\n{"format":"hutian-flow/1","name":"无效步骤","steps":["unknown"]}\n```\n',
    );
  } else if (prompt.includes("JSON"))
    write(
      '\n```json\n{"result":42}\n```\n\n![样例](https://image.example.invalid/secret)\n<script>throw new Error("外部代码")</script>',
    );
  res.end("data: [DONE]\n\n");
});
test.beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(3189, "127.0.0.1", () => resolve());
  });
});
test.beforeEach(() => {
  requests.length = 0;
  cancellations.length = 0;
});
test.afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
});
const btn = (where: Page | Locator, name: string) =>
  where.getByRole("button", { name, exact: true });
const desktop = (page: Page) => page.getByRole("navigation", { name: "桌面应用" });
const win = (page: Page, name = "FreeLLM") => page.getByRole("dialog", { name, exact: true });
const editor = (page: Page) => win(page).getByRole("textbox", { name: "向 FreeLLM 提问" });
async function enter(page: Page) {
  await page.goto("/");
  await expect(desktop(page)).toBeVisible({ timeout: 20000 });
  await btn(desktop(page), "FreeLLM").click();
  await expect(editor(page)).toBeVisible();
}
async function ask(page: Page, text: string) {
  await editor(page).fill(text);
  await editor(page).press("Enter");
}
async function trash(page: Page) {
  await btn(desktop(page), "FreeLLM").click({ button: "right" });
  await page.getByRole("menuitem", { name: "移至归墟" }).click();
  await btn(page.getByRole("dialog", { name: /移除.*FreeLLM/ }), "移至归墟").click();
  await expect(btn(desktop(page), "FreeLLM")).toHaveCount(0);
  await btn(page.getByRole("navigation", { name: "应用", exact: true }), "归墟").click();
  return win(page, "归墟");
}

test("只转发已安装账号的已开放模型，阻止伪造来源、系统指令、密钥及地址", async ({
  page,
  request,
  baseURL,
}) => {
  const path = "/api/freellm";
  expect((await request.get(path)).status()).toBe(401);
  await enter(page);
  const config = await page.request.get(path);
  expect(await config.json()).toEqual({
    state: "configured",
    models: ["free-fast", "free-smart"],
    loopback: true,
  });
  expect(config.headers()["cache-control"]).toContain("no-store");
  const data = { model: "free-fast", messages: [{ role: "user", content: "提问" }] };
  const headers = { Origin: baseURL ?? "" };
  const command = (payload: unknown) => page.request.post(path, { headers, data: payload });
  expect(
    (
      await page.request.post(path, { headers: { Origin: "https://example.invalid" }, data })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post(path, { headers: { ...headers, "X-Hutian-Viewer": "other" }, data })
    ).status(),
  ).toBe(409);
  expect((await command({ ...data, model: "not-allowed" })).status()).toBe(403);
  expect(
    (await command({ ...data, apiKey: "replace", url: "https://example.invalid" })).status(),
  ).toBe(400);
  expect(
    (await command({ ...data, messages: [{ role: "system", content: "ignored" }] })).status(),
  ).toBe(400);
  expect((await command({ ...data, padding: "a".repeat(50000) })).status()).toBe(413);
  expect(await (await command({ action: "models" })).json()).toEqual({
    listed: ["free-fast", "free-smart"],
  });
  expect(requests).toHaveLength(0);
  await btn(win(page), "关闭FreeLLM").click();
  const bin = await trash(page);
  expect((await page.request.get(path)).status()).toBe(403);
  expect((await command(data)).status()).toBe(403);
  await btn(bin, "恢复").click();
  await expect(btn(desktop(page), "FreeLLM")).toBeVisible();
  expect((await page.request.get(path)).ok()).toBe(true);
});

test("多轮流式对话、切换模型、重试及临时与保存记录的生命周期", async ({ page }) => {
  await enter(page);
  const dialog = win(page);
  await dialog.getByLabel("选择模型").selectOption("free-smart");
  await btn(dialog, "检查网关连接").click();
  await expect(page.getByText("网关已连接，所选模型在列表中")).toBeVisible();
  await ask(page, "测试上下文");
  await expect(btn(dialog, "复制回答")).toBeVisible();
  await expect(dialog.getByText("分段回答", { exact: true })).toBeVisible();
  await expect(dialog).not.toContainText("internal-only");
  await ask(page, "普通接口");
  await expect(dialog.getByText("非流式也能显示")).toBeVisible();
  expect(requests).toHaveLength(2);
  const trace = envelope.parse(JSON.parse(requests[1] ?? "{}"));
  expect(trace.model).toBe("free-smart");
  expect(trace.messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
  expect(trace.messages[1]?.content).toBe("测试上下文");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("测试上下文");
  await btn(dialog, "重新回答").click();
  await expect.poll(() => requests.length).toBe(3);
  await expect(btn(dialog, "复制回答")).toHaveCount(2);
  expect(requests[2]).toEqual(requests[1]);
  await btn(dialog, "保存到本机").click();
  await expect(btn(dialog, "已保存")).toBeVisible();
  await btn(dialog, "新建对话").click();
  await ask(page, "不保留的草稿");
  await expect(btn(dialog, "复制回答")).toBeVisible();
  await page.reload();
  await btn(desktop(page), "FreeLLM").click();
  await btn(dialog, "测试上下文").click();
  await expect(btn(dialog, "不保留的草稿")).toHaveCount(0);
  await expect(btn(dialog, "复制回答")).toHaveCount(2);
  await btn(dialog, "关闭FreeLLM").click();
  const bin = await trash(page);
  await btn(bin, "彻底删除").click();
  const confirm = page.getByRole("dialog", { name: /彻底删除.*FreeLLM/ });
  await expect(confirm).toContainText("当前浏览器");
  await btn(confirm, "彻底删除").click();
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(localStorage)))
    .not.toContain("测试上下文");
});

test("工具箱只传草稿，点击发送后才请求模型，代码可交回工具箱且不加载远程图片", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("example.invalid")) external.push(r.url());
  });
  await enter(page);
  await editor(page).fill("保留我的问题");
  await page.keyboard.press("Control+k");
  const search = page.getByRole("textbox", { name: "搜索应用与服务" });
  await search.fill("JSON 格式化");
  await search.press("Enter");
  const json = page.locator('[data-tool="json"]');
  await btn(json, "示例").click();
  await btn(json, "交给 FreeLLM").click();
  await expect(editor(page)).toHaveValue("保留我的问题");
  await btn(win(page), "放入新对话").click();
  await expect(editor(page)).toHaveValue(/解释这份 JSON/);
  expect(requests).toHaveLength(0);
  await btn(win(page), "发送").click();
  await expect(btn(win(page), "复制代码")).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toContain("保留我的问题");
  await expect(btn(win(page), "草稿 · 保留我的问题")).toBeVisible();
  expect(external).toEqual([]);
  await expect(win(page).locator("img,script,iframe")).toHaveCount(0);
  await btn(win(page), "用开发工具箱打开").click();
  await btn(json, "替换并打开").click();
  await expect(json.getByRole("textbox", { name: "结果" })).toHaveValue(/"result": 42/);
});

test("取消生成和关窗会结束上游请求，限流提示不泄露上游错误", async ({ page }) => {
  await enter(page);
  const dialog = win(page);
  await ask(page, "等待取消一");
  await expect(dialog.getByText("来自测试网关的", { exact: true })).toBeVisible();
  await btn(dialog, "停止生成").click();
  await expect(dialog.getByText("已停止生成")).toBeVisible();
  await expect.poll(() => cancellations).toContain("等待取消一");
  await ask(page, "额度检查");
  await expect(dialog.getByRole("alert")).toContainText("额度不足");
  await expect(dialog).not.toContainText("sensitive upstream diagnostics");
  await ask(page, "等待取消二");
  await expect(dialog.getByText("来自测试网关的", { exact: true })).toHaveCount(2);
  expect(requests.at(-1)).not.toContain("等待取消一");
  await btn(dialog, "关闭FreeLLM").click();
  await page
    .getByRole("dialog", { name: "关闭「FreeLLM」？" })
    .getByRole("button", { name: "关闭窗口" })
    .click();
  await expect.poll(() => cancellations).toContain("等待取消二");
});

test("访客注册转移保存记录，登出后新访客看不到原对话", async ({ page }) => {
  test.setTimeout(80000);
  await enter(page);
  const dialog = win(page);
  await ask(page, "只给当前账号");
  await expect(btn(dialog, "复制回答")).toBeVisible();
  await btn(dialog, "保存到本机").click();
  await expect(btn(dialog, "已保存")).toBeVisible();
  await btn(dialog, "关闭FreeLLM").click();
  await page.getByTitle("账号与登录").click();
  const account = win(page, "设置");
  await account.getByLabel("昵称").fill("本机使用者");
  await account.getByLabel("邮箱").fill(`chat-${randomUUID()}@example.org`);
  await account.getByLabel("密码").fill(randomUUID());
  await btn(account, "注册账号").click();
  await expect(page.getByTitle("账号与登录")).toContainText("本机使用者");
  await btn(desktop(page), "FreeLLM").click();
  await btn(dialog, "只给当前账号").click();
  await expect(btn(dialog, "复制回答")).toBeVisible();
  await page.getByTitle("账号与登录").click();
  await btn(account, "退出登录").click();
  await btn(page.getByRole("dialog", { name: /退出当前/ }), "退出登录").click();
  await expect(page.getByTitle("账号与登录")).toContainText("访客", { timeout: 20000 });
  await btn(desktop(page), "FreeLLM").click();
  await expect(editor(page)).toBeVisible();
  await expect(btn(dialog, "只给当前账号")).toHaveCount(0);
});

test("手机可以切换对话、保存与删除，界面不横向溢出", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await enter(page);
  const dialog = win(page);
  await ask(page, "手机对话");
  await expect(btn(dialog, "复制回答")).toBeVisible();
  await btn(dialog, "保存到本机").click();
  await expect(btn(dialog, "已保存")).toBeVisible();
  await btn(dialog, "新建对话").click();
  await btn(dialog, "打开对话列表").click();
  await btn(dialog, "手机对话").click();
  await expect(btn(dialog, "复制回答")).toBeVisible();
  expect(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  await btn(dialog, "打开对话列表").click();
  await btn(dialog, "删除对话 手机对话").click();
  await btn(page.getByRole("dialog", { name: "删除这段对话？" }), "删除").click();
  await expect(btn(dialog, "手机对话")).toHaveCount(0);
});

test("助手快捷键限定前台，保留草稿、重试、复制、保存并在 Esc 时中止流式请求", async ({ page }) => {
  await page.addInitScript(() => {
    // 独立的测试剪贴板，不改变操作系统已有内容。
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          document.documentElement.dataset.copied = value;
        },
      },
    });
  });
  await page.goto("/");
  await expect(desktop(page)).toBeVisible({ timeout: 20000 });
  const key = (letter: string) => page.keyboard.press(`Alt+Shift+${letter}`);
  await key("a");
  const input = editor(page);
  const chat = win(page);
  await expect(input).toBeFocused();
  await input.fill("第一段");
  await input.dispatchEvent("keydown", { key: "Enter", code: "Enter", isComposing: true });
  await input.press("Shift+Enter");
  await input.press("End");
  await input.press("x");
  await expect(input).toHaveValue("第一段\nx");
  await key("n");
  await expect(input).toHaveValue("");
  await expect(btn(chat, "草稿 · 第一段 x")).toBeVisible();
  expect(requests).toHaveLength(0);
  await ask(page, "快捷键回答");
  await expect(btn(chat, "复制回答")).toBeVisible();
  await input.fill("保留这一行草稿");
  await key("c");
  await expect(page.locator("html")).toHaveAttribute(
    "data-copied",
    /来自测试网关的\*\*分段回答\*\*/,
  );
  await key("r");
  await expect.poll(() => requests.length).toBe(2);
  await expect(btn(chat, "复制回答")).toBeVisible();
  expect(requests[0]).toBe(requests[1]);
  await expect(input).toHaveValue("保留这一行草稿");
  await page.keyboard.press("Control+s");
  await expect(btn(chat, "已保存")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("保留这一行草稿");
  await key("l");
  await expect(win(page, "星图")).toHaveAttribute("data-active", "true");
  await key("r");
  await key("n");
  await key("i");
  await expect(input).not.toBeFocused();
  await expect(input).toHaveValue("保留这一行草稿");
  await key("a");
  await chat.getByLabel("选择模型").focus();
  await key("i");
  await expect(input).toBeFocused();
  await key("n");
  await ask(page, "等待取消快捷键");
  await expect(chat.getByText("来自测试网关的", { exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("textbox", { name: "搜索应用与服务" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(btn(chat, "停止生成")).toBeVisible();
  await key("n");
  await expect(btn(chat, "停止生成")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chat.getByText("已停止生成")).toBeVisible();
  await expect.poll(() => cancellations).toContain("等待取消快捷键");
  expect(requests).toHaveLength(3);
  await btn(chat, "快捷键回答").click();
  await expect(input).toHaveValue("保留这一行草稿");
});

test("知识库引用只含选中文档，AI 编排必须经过校验、确认和手动运行", async ({ page }) => {
  await enter(page);
  const knowledge = win(page, "知识库");
  const open = async () => {
    await page.keyboard.press("Control+k");
    const search = page.getByRole("textbox", { name: "搜索应用与服务" });
    await search.fill("知识库");
    await search.press("Enter");
    await expect(knowledge).toBeVisible();
  };
  await open();
  await knowledge.locator("input[type=file]").setInputFiles([
    { name: "report.md", mimeType: "text/plain", buffer: Buffer.from("本周完成了五项工作") },
    { name: "personal.txt", mimeType: "text/plain", buffer: Buffer.from("内部资料") },
  ]);
  await knowledge.getByLabel(/report.md/).check();
  await btn(knowledge, "预览带引用的提问").click();
  await btn(win(page), "放入新对话").click();
  await expect(editor(page)).toHaveValue(/\[1\] report.md\n本周完成/);
  await expect(editor(page)).not.toHaveValue(/内部资料/);
  expect(requests).toHaveLength(0);
  await open();
  await knowledge.getByPlaceholder("例如，整理成今日工作报告").fill("清理重复文字");
  await btn(knowledge, "让 AI 编排工具").click();
  await btn(win(page), "放入新对话").click();
  expect(requests).toHaveLength(0);
  await btn(win(page), "发送").click();
  await expect(win(page).getByText("计划无效")).toBeVisible();
  await btn(win(page), "预览工具计划").click();
  const flow = win(page, "工作流");
  await expect(flow).toHaveCount(0);
  await btn(page, "打开工作流").click();
  await expect(flow.getByLabel("工作流名称")).toHaveValue("智能整理");
  await expect(flow.getByLabel("工作流结果")).toHaveValue("");
  await flow.getByLabel("工作流输入").fill(" word\nword ");
  await btn(flow, "运行工作流").click();
  await expect(flow.getByLabel("工作流结果")).toHaveValue("word");
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toContain("内部资料");
});
