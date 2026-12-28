import { strict as assert } from "node:assert";
import { mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { _electron } from "@playwright/test";
import metadata from "../apps/desktop/package.json" with { type: "json" };

const previous = process.argv[3] ? resolve(process.argv[3]) : undefined;
const latest = resolve(process.argv[2] || "apps/desktop/dist/win-unpacked/壶天.exe");
const profile = await mkdtemp(join(tmpdir(), "hutian-client-test-"));
const env = { ...process.env };
delete env.HUTIAN_WEB_URL;
delete env.ELECTRON_RUN_AS_NODE;
let origin;
try {
  for (let round = 0; round < 2; round++) {
    const executablePath = previous && !round ? previous : latest;
    const client = await _electron.launch({
      executablePath,
      // Playwright 在 Linux 默认注入 --no-sandbox，发行版会拒绝这种启动方式。
      chromiumSandbox: true,
      env,
      cwd: dirname(executablePath),
      args: [`--user-data-dir=${profile}`, "--disable-gpu"],
      timeout: 40000,
    });
    try {
      const page = await client.firstWindow();
      const app = await client.evaluate(({ app }) => ({
        version: app.getVersion(),
        profile: app.getPath("userData"),
        packaged: app.isPackaged,
      }));
      if (!previous || round) assert.equal(app.version, metadata.version);
      else assert.notEqual(app.version, metadata.version);
      assert(app.packaged);
      // macOS 的 /var 指向 /private/var，Electron 可能已解析临时目录的符号链接。
      assert.equal(await realpath(app.profile), await realpath(profile));
      if (!round) {
        await page.locator("#url").fill("http://example.org");
        await page.locator("#check").click();
        await page.getByText(/仅支持 HTTPS/).waitFor();
        await page.locator("#local").click();
      }
      const icons = page.getByRole("navigation", { name: "桌面应用" });
      await icons.waitFor({ timeout: 50000 });
      const url = new URL(page.url());
      assert.equal(url.hostname, "127.0.0.1");
      if (round) assert.equal(url.origin, origin);
      origin = url.origin;
      assert.equal((await fetch(`${origin}/api/health`)).status, 403);
      assert.equal(await page.evaluate(() => typeof window.require), "undefined");
      await icons.getByText("收纳", { exact: true }).click();
      if (!round)
        await page
          .locator("input[type=file]")
          .first()
          .setInputFiles({
            name: "smoke.txt",
            mimeType: "text/plain",
            buffer: Buffer.from("sample"),
          });
      await page.getByText("smoke.txt", { exact: true }).waitFor({ timeout: 12000 });
      if (round) {
        const errors = [];
        page.on("pageerror", (err) => errors.push(err.message));
        const win = (name) => page.getByRole("dialog", { name, exact: true });
        const fill = async (title, name) => {
          const modal = win(title);
          const input = modal.getByRole("textbox");
          await input.fill(name);
          await input.press("Enter");
          await modal.waitFor({ state: "hidden" });
        };
        const files = win("收纳");
        await files.getByText("新建文件夹", { exact: true }).click();
        await fill("文件夹名称", "验收");
        await files.getByText("验收", { exact: true }).waitFor();
        await files.getByLabel("选择 smoke.txt").check();
        await files.getByText("重命名", { exact: true }).click();
        await fill("新名称", "verified.txt");
        await files.getByText("verified.txt", { exact: true }).waitFor();
        await files.getByTitle("关闭", { exact: true }).click();
        await page.getByTitle("桌面设置").click();
        await win("设置").getByTitle("重命名桌面").first().click();
        await fill("桌面名称", "桌面验收");
        await win("设置").getByTitle("关闭", { exact: true }).click();
        await icons.getByText("札记", { exact: true }).click({ button: "right" });
        await page.getByRole("menuitem", { name: /移入文件夹/ }).click();
        await fill("移入文件夹", "试用");
        await icons.getByText("试用", { exact: true }).waitFor();
        await page.reload();
        await page
          .getByTitle("切换桌面")
          .getByText("桌面验收", { exact: false })
          .or(page.getByText("桌面验收", { exact: true }))
          .first()
          .waitFor();
        await icons.getByText("试用", { exact: true }).waitFor();
        await page.getByTitle("桌面设置").click();
        const settings = win("设置");
        await settings.getByText("运行环境", { exact: true }).click();
        await settings.getByText("本机模型网关").waitFor({ timeout: 10000 });
        const metrics = await page.evaluate(() => window.hutianDesktop.stats());
        assert.equal(metrics.version, metadata.version);
        assert(metrics.processes > 0);
        await settings.getByTitle("窗口分区").click();
        const [child] = await Promise.all([
          client.waitForEvent("window", { timeout: 12000 }),
          page.getByRole("menuitem", { name: "在独立窗口打开" }).click(),
        ]);
        await child.getByRole("dialog", { name: "设置", exact: true }).waitFor({ timeout: 15000 });
        assert.equal(await child.evaluate(() => typeof window.hutianDesktop), "undefined");
        await child.close();
        await page.bringToFront();
        if (previous) {
          const dir = join(profile, "database-backups");
          const paths = await readdir(dir);
          assert.equal(paths.length, 1);
          assert.ok(await readFile(join(dir, paths[0], "workspace", "PG_VERSION"), "utf8"));
        }
        assert.equal(await readFile(join(profile, "workspace-version"), "utf8"), metadata.version);
        assert.deepEqual(errors, []);
      }
      await client.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.send("hutian-open", "search"),
      );
      await page.getByRole("textbox", { name: "搜索应用与服务" }).waitFor({ timeout: 5000 });
      console.log("本机桌面启动和文件检查成功", round + 1);
    } finally {
      await client.close();
    }
  }
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 4 });
}
