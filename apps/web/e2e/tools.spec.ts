import { readFile } from "node:fs/promises";
import { rootCertificates } from "node:tls";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { developerTools, efficiencyTools, type ToolId } from "@/lib/tools/catalog";
import { forms } from "@/lib/tools/forms";

const button = (where: Page | Locator, name: string) =>
  where.getByRole("button", { name, exact: true });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const desk = (page: Page) => page.getByRole("navigation", { name: "桌面应用" });
const field = (where: Locator, name: string) => where.getByRole("textbox", { name, exact: true });
async function home(page: Page) {
  await page.goto("/");
  await expect(desk(page)).toBeVisible({ timeout: 20000 });
}
async function search(page: Page, name: string) {
  await page.keyboard.press("Control+k");
  const search = page.getByRole("textbox", { name: "搜索应用与服务", exact: true });
  await search.fill(name);
  await search.press("Enter");
  await expect(search).toHaveCount(0);
}
async function tool(page: Page, id: ToolId) {
  const meta = [...developerTools, ...efficiencyTools].find((t) => t.id === id);
  if (!meta) throw new Error("未知工具");
  await search(page, meta.name);
  const work = page.locator(`[data-tool="${id}"]`);
  await expect(work).toBeVisible();
  await expect(work.getByText("正在载入工具…")).toHaveCount(0);
  return work;
}
async function captureDownload(page: Page, trigger: Locator) {
  const pending = page.waitForEvent("download");
  await trigger.click();
  const download = await pending;
  const file = await download.path();
  expect(await download.failure()).toBeNull();
  return { name: download.suggestedFilename(), data: await readFile(file) };
}
function imageInput(work: Locator) {
  return work.locator('input[type=file][accept*="image/png"]').first();
}
async function pixels(page: Page, text = false) {
  const uri = await page.evaluate((write) => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 240;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("缺少画布");
    context.fillStyle = write ? "#ffffff" : "#ff0000";
    context.fillRect(0, 0, 800, 240);
    if (write) {
      context.fillStyle = "#000";
      context.font = "bold 82px Arial, sans-serif";
      context.fillText("HELLO 1234", 60, 140);
    }
    return canvas.toDataURL().split(",")[1] ?? "";
  }, text);
  return { name: "demo.png", mimeType: "image/png", buffer: Buffer.from(uri, "base64") };
}
async function draw(page: Page, canvas: Locator) {
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("没有显示画布");
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, { steps: 5 });
  await page.mouse.up();
}

test("桌面搜索直达、粘贴推荐、工具切换、收藏与仅本机处理", async ({ page }) => {
  await home(page);
  await button(desk(page), "开发工具箱").click();
  const win = dialog(page, "开发工具箱");
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.postData()?.includes("local-test-unique") || r.url().includes("local-test-unique"))
      sent.push(r.url());
  });
  await button(win, "粘贴内容，匹配工具").click();
  const data = '[{"name":"local-test-unique","id":"001"}]';
  await field(win, "待识别内容").fill(data);
  await button(win.getByRole("region", { name: "推荐工具" }), "JSON ↔ CSV").click();
  const input = field(win, "输入");
  await expect(input).toHaveValue(data);
  await expect(field(win, "结果")).toHaveValue(/local-test-unique,001/);
  await button(win, "反向").click();
  await expect(field(win, "结果")).toHaveValue(/"id": "001"/);
  await button(win, "收藏工具").click();
  const json = await tool(page, "json");
  await field(json, "输入").fill('{"z":12,"a":12345678901234567890}');
  await json.getByLabel("按键名排序").check();
  await expect(field(json, "结果")).toHaveValue('{\n  "a": 12345678901234567890,\n  "z": 12\n}');
  await field(json, "输入").fill("{bad}");
  await expect(json.getByRole("alert")).toBeVisible();
  await tool(page, "csv");
  await expect(field(win, "结果")).toHaveValue(/"id": "001"/);
  await button(win, "返回工具主页").click();
  await expect(win.getByRole("heading", { name: "我的收藏" })).toBeVisible();
  await button(win, "关闭开发工具箱").click();
  await expect(dialog(page, "关闭「开发工具箱」？")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(win).toBeVisible();
  await button(win, "关闭开发工具箱").click();
  await button(dialog(page, "关闭「开发工具箱」？"), "关闭窗口").click();
  await page.reload();
  await expect(desk(page)).toBeVisible({ timeout: 20000 });
  await button(desk(page), "开发工具箱").click();
  await expect(win.getByRole("heading", { name: "我的收藏" })).toBeVisible();
  await tool(page, "csv");
  await expect(input).toHaveValue("");
  expect(sent).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "local-test-unique",
  );
});

test("每个文本处理器都能在真实 Worker 中运行，包括证书、XSD 和公式安全表格", async ({ page }) => {
  test.setTimeout(130000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await home(page);
  for (const { id, name } of [...developerTools, ...efficiencyTools]) {
    const spec = forms[id];
    if (!spec) continue;
    await test.step(name, async () => {
      const work = await tool(page, id);
      if (id === "certificate") await field(work, "输入").fill(rootCertificates[0] ?? "");
      else if (!spec.generator) await button(work, "示例").click();
      if (id === "diff") await expect(work.getByLabel("差异结果")).toContainText("山间晚风");
      else await expect(field(work, "结果")).toHaveValue(/.+/s, { timeout: 18000 });
      await expect(work.getByRole("alert")).toHaveCount(0);
      if (id === "xsd") {
        await expect(field(work, "结果")).toHaveValue(/符合 XSD/);
        await field(work, "XML 文本").fill("<price>不是数字</price>");
        await expect(work.getByRole("alert")).toContainText(/not a valid value|not valid|integer/i);
      }
      if (id === "certificate") await expect(field(work, "结果")).toHaveValue(/SHA-256 指纹/);
      if (id === "jsonpath") await expect(field(work, "结果")).toHaveValue(/苹果/);
      if (id === "csv") {
        await field(work, "输入").fill('[{"v":"=1+2"}]');
        await expect(field(work, "结果")).toHaveValue(/'=1\+2/);
      }
    });
  }
  expect(errors).toEqual([]);
});

test("窗口快捷键、布局与工作区恢复保留同一实例并忽略已最小化窗口", async ({ page }) => {
  await home(page);
  await button(desk(page), "计算器").click();
  const calc = dialog(page, "计算器");
  await expect(calc).toBeVisible();
  await page.keyboard.type("6*7=");
  await expect(calc.locator("output")).toHaveText("42");
  await page.keyboard.press("Alt+Shift+ArrowLeft");
  await expect(calc).toHaveAttribute("data-zone", "left");
  await page.keyboard.press("Alt+Shift+t");
  await expect(calc).toHaveAttribute("data-pinned", "true");
  await button(calc, "取消置顶计算器").click();
  await search(page, "札记");
  const notes = dialog(page, "札记");
  await button(notes, "排列札记").click();
  await page.getByRole("menuitem", { name: "右半屏", exact: true }).click();
  await expect(notes).toHaveAttribute("data-zone", "right");
  const zones = await tool(page, "zones");
  await button(zones, "主次栏").click();
  await button(zones, "应用布局").click();
  await expect(calc).toHaveAttribute("data-zone", "wideLeft");
  await expect(notes).toHaveAttribute("data-zone", "last");
  const bounds = await calc.boundingBox(),
    other = await notes.boundingBox();
  if (!bounds || !other) throw new Error("未排列窗口");
  expect(bounds.width).toBeGreaterThan(other.width * 1.9);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(other.x);
  const work = await tool(page, "workspace");
  await field(work, "工作区名称").fill("账单核对");
  await button(work, "保存布局").click();
  await expect(work.getByText("账单核对", { exact: true })).toBeVisible();
  await button(dialog(page, "效率工具箱"), "最小化效率工具箱").click();
  await button(notes, "关闭札记").click();
  await search(page, "收纳");
  await tool(page, "workspace");
  await button(work, "恢复").click();
  await expect(dialog(page, "收纳")).toBeHidden();
  await expect(notes).toHaveAttribute("data-zone", "last");
  await expect(calc.locator("output")).toHaveText("42");
  await page.reload();
  await expect(desk(page)).toBeVisible({ timeout: 20000 });
  await tool(page, "workspace");
  await button(work, "恢复").click();
  await expect(notes).toHaveAttribute("data-zone", "last");
  await expect(calc).toHaveAttribute("data-zone", "wideLeft");
  const mouse = await tool(page, "mouse");
  await mouse.getByRole("button", { name: /十字线/ }).click();
  await page.mouse.move(420, 300);
  await expect(page.locator('.pointer-marker[data-mode="crosshair"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pointer-marker")).toHaveCount(0);
});

test("文件批量改名检查冲突、导出内容与纯文本速览", async ({ page }) => {
  await home(page);
  const rename = await tool(page, "rename");
  const input = rename.locator("input[type=file]");
  await input.setInputFiles([
    { name: "A.txt", mimeType: "text/plain", buffer: Buffer.from("原始数据 A") },
    { name: "B.txt", mimeType: "text/plain", buffer: Buffer.from("原始数据 B") },
  ]);
  await rename.getByLabel("自动编号").uncheck();
  await rename.getByLabel("正则表达式").check();
  await field(rename, "查找").fill("^[AB]");
  await field(rename, "替换为").fill("汇总");
  await expect(rename.getByText("重名")).toHaveCount(2);
  await expect(button(rename, "下载 ZIP 副本")).toBeDisabled();
  await rename.getByLabel("自动编号").check();
  await expect(rename.getByText("汇总_002.txt", { exact: true })).toBeVisible();
  await button(rename, "上移").last().click();
  const zip = await captureDownload(page, button(rename, "下载 ZIP 副本"));
  expect(zip.name).toBe("hutian-renamed.zip");
  const files = unzipSync(new Uint8Array(zip.data));
  expect(Object.keys(files)).toEqual(["汇总_001.txt", "汇总_002.txt"]);
  expect(new TextDecoder().decode(files["汇总_001.txt"])).toBe("原始数据 B");
  const peek = await tool(page, "peek");
  const text = "<strong>本机预览</strong>";
  await peek
    .locator("input[type=file]")
    .setInputFiles({ name: "sample.html", mimeType: "text/html", buffer: Buffer.from(text) });
  await expect(peek.locator("pre")).toHaveText(text);
  await expect(peek.locator("strong")).toHaveCount(0);
});

test("二维码生成和图片扫码往返，Markdown 预览不加载远程资源", async ({ page }) => {
  await home(page);
  const qr = await tool(page, "qr");
  const text = "壶天 QR 123";
  await field(qr, "二维码内容").fill(text);
  const png = await captureDownload(page, button(qr, "下载 PNG"));
  expect(png.data.readUInt32BE(16)).toBe(512);
  await button(qr, "识别二维码").click();
  await imageInput(qr).setInputFiles({ name: png.name, mimeType: "image/png", buffer: png.data });
  await expect(field(qr, "扫码结果")).toHaveValue(text);
  const base = await tool(page, "image64");
  await imageInput(base).setInputFiles({ name: png.name, mimeType: "image/png", buffer: png.data });
  const encoded = `data:image/png;base64,${png.data.toString("base64")}`;
  await expect(field(base, "结果")).toHaveValue(encoded);
  await button(base, "编码转图片").click();
  await field(base, "图片编码").fill(encoded);
  const restored = await captureDownload(page, button(base, "下载图片"));
  expect(restored.data.equals(png.data)).toBe(true);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("example.org")) requests.push(r.url());
  });
  const markdown = await tool(page, "markdown");
  await field(markdown, "Markdown 输入").fill(
    "# 说明\n\n![示例](https://example.org/x.png)\n[链接](https://example.org)\n<script>void 1</script>",
  );
  await expect(markdown.getByRole("heading", { name: "说明" })).toBeVisible();
  await expect(markdown.getByText(/图片 · 示例/)).toBeVisible();
  await expect(markdown.locator("img,script,a")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("图片像素取色、标尺、标注撤销、缩放与格式转换的实际文件", async ({ page }) => {
  test.setTimeout(85000);
  await home(page);
  const sample = await pixels(page);
  const picker = await tool(page, "picker");
  await imageInput(picker).setInputFiles(sample);
  await picker.getByLabel("图片取色").click();
  await expect(picker.getByText("#FF0000", { exact: true })).toBeVisible();
  const ruler = await tool(page, "ruler");
  await imageInput(ruler).setInputFiles(sample);
  await draw(page, ruler.getByLabel("测量区域"));
  await expect(ruler.getByRole("status")).toContainText(
    /宽 (399|400|401) px · 高 (119|120|121) px/,
  );
  const annotate = await tool(page, "annotate");
  await imageInput(annotate).setInputFiles(sample);
  await button(annotate, "裁剪").click();
  await draw(page, annotate.getByLabel("标注画布"));
  const cropped = await captureDownload(page, button(annotate, "导出 PNG"));
  expect(cropped.data.readUInt32BE(16)).toBeCloseTo(400, -1);
  expect(cropped.data.readUInt32BE(20)).toBeCloseTo(120, -1);
  await button(annotate, "撤销").click();
  const original = await captureDownload(page, button(annotate, "导出 PNG"));
  expect(original.data.readUInt32BE(16)).toBe(800);
  expect(original.data.readUInt32BE(20)).toBe(240);
  const resize = await tool(page, "resize");
  await imageInput(resize).setInputFiles(sample);
  await resize.getByLabel("导出格式").selectOption("png");
  await resize.getByRole("spinbutton", { name: "宽" }).fill("400");
  const resized = await captureDownload(page, button(resize, "下载图片"));
  expect(resized.data.readUInt32BE(16)).toBe(400);
  expect(resized.data.readUInt32BE(20)).toBe(120);
  const convert = await tool(page, "convert");
  await imageInput(convert).setInputFiles([sample, { ...sample, name: "demo.bmp" }]);
  await convert.getByLabel("导出格式").selectOption("webp");
  const zip = await captureDownload(page, button(convert, "下载 ZIP"));
  const converted = unzipSync(new Uint8Array(zip.data));
  expect(Object.keys(converted)).toEqual(["demo.webp", "demo-2.webp"]);
  expect(Buffer.from(converted["demo-2.webp"] ?? []).toString("ascii", 8, 12)).toBe("WEBP");
  const vision = await tool(page, "vision");
  await imageInput(vision).setInputFiles(sample);
  await button(vision, "灰度").click();
  await expect
    .poll(() =>
      vision.getByLabel("模拟效果").evaluate((el) => {
        if (!(el instanceof HTMLCanvasElement)) return false;
        const d = el.getContext("2d")?.getImageData(10, 10, 1, 1).data;
        return !!d && d[0] === d[1] && d[0] === d[2] && d[3] === 255;
      }),
    )
    .toBe(true);
});

test("OCR 完全由同源的模型和引擎识别，不上传图片", async ({ page }) => {
  test.setTimeout(100000);
  await home(page);
  const work = await tool(page, "ocr");
  const sample = await pixels(page, true);
  const resources: string[] = [],
    external: string[] = [],
    uploads: string[] = [];
  const origin = new URL(page.url()).origin;
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.pathname.startsWith("/api/tool-assets/")) resources.push(url.pathname);
    if (["http:", "https:"].includes(url.protocol) && url.origin !== origin)
      external.push(url.origin);
    if (req.method() === "POST" && req.postDataBuffer()?.includes(sample.buffer))
      uploads.push(url.pathname);
  });
  await imageInput(work).setInputFiles(sample);
  await button(work, "提取文字").click();
  await expect(field(work, "提取结果")).toHaveValue(/HELLO\s*1234/i, { timeout: 75000 });
  expect(resources).toContain("/api/tool-assets/worker.min.js");
  expect(resources).toContain("/api/tool-assets/eng.traineddata.gz");
  expect(resources).toContain("/api/tool-assets/chi_sim.traineddata.gz");
  expect(external).toEqual([]);
  expect(uploads).toEqual([]);
  const response = await page.request.get("/api/tool-assets/unknown.js");
  expect(response.status()).toBe(404);
});

test("窄屏主页和各类工具可操作且不横向溢出", async ({ page }) => {
  test.setTimeout(80000);
  await page.setViewportSize({ width: 375, height: 812 });
  await home(page);
  await button(desk(page), "开发工具箱").click();
  const win = dialog(page, "开发工具箱");
  await win.getByRole("searchbox", { name: "搜索工具" }).fill("JSONPath");
  await button(win, "JSONPath 查询").click();
  await button(win, "示例").click();
  await expect(field(win, "结果")).toHaveValue(/苹果/);
  await button(win, "返回工具主页").click();
  await expect(win.getByRole("heading", { name: "常用工具" })).toBeVisible();
  for (const id of [
    "regex",
    "password",
    "qr",
    "rename",
    "workspace",
    "pin",
    "zones",
    "shortcuts",
    "awake",
    "picker",
    "resize",
    "ruler",
    "annotate",
    "ocr",
  ] as const) {
    const work = await tool(page, id);
    await expect
      .poll(() => work.evaluate((el) => el.scrollWidth - el.clientWidth), {
        message: `${id} 超过屏幕宽度`,
      })
      .toBeLessThanOrEqual(1);
  }
});

test("用户点击后截取合成画面一帧，结束视频轨道并在关窗后释放唤醒", async ({ page }) => {
  await page.addInitScript(() => {
    // 用合成画面和可观察的锁检查生命周期，测试不接触系统屏幕。
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
      configurable: true,
      value: async (options: DisplayMediaStreamOptions) => {
        document.documentElement.dataset.captureRequest = JSON.stringify(options);
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 320;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("缺少画布");
        const stream = canvas.captureStream(20);
        const track = stream.getVideoTracks()[0];
        if (!track) throw new Error("缺少视频轨道");
        const finish = track.stop.bind(track);
        const draw = () => {
          ctx.fillStyle = "#12bb89";
          ctx.fillRect(0, 0, 640, 320);
        };
        const timer = window.setInterval(draw, 40);
        track.stop = () => {
          window.clearInterval(timer);
          finish();
          document.documentElement.dataset.captureState = track.readyState;
        };
        draw();
        return stream;
      },
    });
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: {
        request: async (kind: string) => {
          document.documentElement.dataset.lockState = kind;
          const sentinel = new EventTarget();
          return Object.assign(sentinel, {
            release: async () => {
              document.documentElement.dataset.lockState = "released";
              sentinel.dispatchEvent(new Event("release"));
            },
          });
        },
      },
    });
  });
  await home(page);
  const picker = await tool(page, "picker");
  await expect(page.locator("html")).not.toHaveAttribute("data-capture-request");
  await button(picker, "截取屏幕").click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-capture-request",
    '{"video":true,"audio":false}',
  );
  await expect(page.locator("html")).toHaveAttribute("data-capture-state", "ended");
  await picker.getByLabel("图片取色").click();
  await expect(picker.getByText("#12BB89", { exact: true })).toBeVisible();
  const awake = await tool(page, "awake");
  await button(awake, "保持屏幕常亮").click();
  await expect(page.locator("html")).toHaveAttribute("data-lock-state", "screen");
  await tool(page, "shortcuts");
  await expect(page.locator("html")).toHaveAttribute("data-lock-state", "screen");
  await button(dialog(page, "效率工具箱"), "关闭效率工具箱").click();
  await expect(page.locator("html")).toHaveAttribute("data-lock-state", "released");
});

test("移除内置应用后搜索遵守安装状态，恢复后可再次打开", async ({ page }) => {
  await home(page);
  await button(desk(page), "开发工具箱").click({ button: "right" });
  await page.getByRole("menuitem", { name: "移至归墟" }).click();
  const confirm = page.getByRole("dialog", { name: /移除.*开发工具箱/ });
  await button(confirm, "移至归墟").click();
  await expect(button(desk(page), "开发工具箱")).toHaveCount(0);
  await page.reload();
  await expect(desk(page)).toBeVisible({ timeout: 20000 });
  await page.keyboard.press("Control+k");
  await page.getByRole("textbox", { name: "搜索应用与服务", exact: true }).fill("JSONPath");
  await expect(page.getByText("没有找到匹配的应用或服务")).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("navigation", { name: "应用", exact: true })
    .getByRole("button", { name: "归墟", exact: true })
    .click();
  const trash = dialog(page, "归墟");
  await button(trash, "恢复").click();
  await expect(button(desk(page), "开发工具箱")).toBeVisible();
  const work = await tool(page, "jsonpath");
  await button(work, "示例").click();
  await expect(field(work, "结果")).toHaveValue(/梨/);
});

test("收纳按文件类型打开工具，工具另存副本后可速览，工作区不包含文件内容", async ({ page }) => {
  await home(page);
  await button(desk(page), "收纳").click();
  const files = dialog(page, "收纳");
  const rows = '[{"name":"只在本机的内容","qty":2},{"name":"茶","qty":5}]';
  const picture = await pixels(page);
  await files
    .locator("input[type=file]")
    .setInputFiles([
      { name: "原稿.json", mimeType: "application/json", buffer: Buffer.from(rows) },
      picture,
    ]);
  await button(files, "打开方式 原稿.json").click();
  await page.getByRole("menuitem", { name: "JSON ↔ CSV", exact: true }).click();
  const csv = page.locator("[data-tool=csv]");
  await expect(field(csv, "输入")).toHaveValue(rows);
  await expect(field(csv, "结果")).toHaveValue(/只在本机的内容,2/);
  await button(csv, "存入本机收纳").click();
  await expect(page.getByText("已存入本机收纳", { exact: false })).toBeVisible();
  const draft = '[{"name":"草稿"}]';
  await field(csv, "输入").fill(draft);
  await tool(page, "json");
  for (const accept of [false, true]) {
    await search(page, "收纳");
    await button(files, "打开方式 原稿.json").click();
    await page.getByRole("menuitem", { name: "JSON ↔ CSV", exact: true }).click();
    await expect(field(csv, "输入")).toHaveValue(draft);
    await button(csv, accept ? "替换并打开" : "保留草稿").click();
    await expect(button(csv, "保留草稿")).toBeHidden();
    await expect(field(csv, "输入")).toHaveValue(accept ? rows : draft);
  }
  const workspace = await tool(page, "workspace");
  await field(workspace, "工作区名称").fill("文件处理");
  await button(workspace, "保存布局").click();
  await expect(workspace.getByText("文件处理", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("只在本机的内容");
  await search(page, "收纳");
  await button(files, "速览 hutian-csv.csv").click();
  await expect(page.locator("[data-tool=peek] pre")).toContainText("只在本机的内容,2");
  await search(page, "收纳");
  await button(files, "打开方式 demo.png").click();
  await page.getByRole("menuitem", { name: "屏幕取色", exact: true }).click();
  const picker = page.locator("[data-tool=picker]");
  await picker.getByLabel("图片取色").click();
  await expect(picker.getByText("#FF0000", { exact: true })).toBeVisible();
  await page.reload();
  await expect(desk(page)).toBeVisible({ timeout: 20000 });
  await button(desk(page), "收纳").click();
  await expect(button(files, "速览 hutian-csv.csv")).toBeVisible();
  await button(files, "速览 原稿.json").click();
  await expect(page.locator("[data-tool=peek] pre")).toHaveText(rows);
});

test("拖动标题栏贴边有预览，三栏切换到窄屏仍能操作窗口", async ({ page }) => {
  await home(page);
  const work = await tool(page, "json");
  const dev = dialog(page, "开发工具箱");
  await field(work, "输入").fill('{"value":42}');
  await expect(field(work, "结果")).toHaveValue(/42/);
  const title = dev.getByRole("heading", { name: "开发工具箱", exact: true });
  await title.hover();
  await page.mouse.down();
  await page.mouse.move(10, 350, { steps: 8 });
  await expect(page.locator(".window-preview:visible")).toHaveCount(1);
  await page.mouse.up();
  await expect(dev).toHaveAttribute("data-zone", "left");
  await expect(page.locator(".window-preview:visible")).toHaveCount(0);
  await page.setViewportSize({ width: 760, height: 768 });
  await button(dev, "排列开发工具箱").click();
  await page.getByRole("menuitem", { name: "右侧三分之一", exact: true }).click();
  await expect(dev).toHaveAttribute("data-zone", "last");
  const close = button(dev, "关闭开发工具箱");
  await expect(close).toBeInViewport({ ratio: 1 });
  await button(dev, "最大化开发工具箱").click();
  await expect(dev).toHaveAttribute("data-full", "true");
  await button(dev, "还原开发工具箱").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(button(dev, "排列开发工具箱")).toBeHidden();
  await expect(field(work, "结果")).toHaveValue(/42/);
  await page.setViewportSize({ width: 760, height: 768 });
  await expect(dev).toHaveAttribute("data-zone", "last");
  await close.click();
  await expect(dev).toHaveCount(0);
});
