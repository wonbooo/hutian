import { strict as assert } from "node:assert";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { _electron } from "@playwright/test";
import metadata from "../apps/desktop/package.json" with { type: "json" };

const executablePath = resolve(process.argv[2] || "apps/desktop/dist/win-unpacked/壶天.exe");
const profile = await mkdtemp(join(tmpdir(), "hutian-client-test-"));
const env = { ...process.env };
delete env.HUTIAN_WEB_URL;
delete env.ELECTRON_RUN_AS_NODE;
let origin;
try {
  for (let round = 0; round < 2; round++) {
    const client = await _electron.launch({
      executablePath,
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
      assert.equal(app.version, metadata.version);
      assert(app.packaged);
      assert.equal(resolve(app.profile), profile);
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
