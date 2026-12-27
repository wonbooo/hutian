import { expect, test } from "@playwright/test";

const cycles = Number(
  process.env.HUTIAN_SOAK_CYCLES ??
    (process.argv.some((arg) => arg.includes("stability.spec.ts")) ? 200 : 0),
);
if (!Number.isSafeInteger(cycles) || cycles < 0 || cycles > 100000)
  throw Error("请设置有效的稳定性循环次数");
if (cycles > 0)
  test("反复打开、切换、销毁和恢复窗口", async ({ page, context }) => {
    test.setTimeout(60000 + cycles * 10000);
    const failures: string[] = [];
    page.on("pageerror", (error) => failures.push(error.message));
    page.on("crash", () => failures.push("页面崩溃"));
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const samples: number[] = [];
    await page.goto("/");
    const icons = page.getByRole("navigation", { name: "桌面应用" });
    await expect(icons).toBeVisible({ timeout: 30000 });
    const ordered = ["设置", "计算器", "收纳", "坊市", "工作流"];
    for (let i = 0; i < cycles; i++) {
      const name = ordered[i % ordered.length] ?? "计算器";
      if (name === "工作流") {
        await page.keyboard.press("Control+k");
        const box = page.getByRole("textbox", { name: "搜索应用与服务" });
        await box.fill("工作流");
        await box.press("Enter");
      } else if (name === "设置") await page.getByTitle("桌面设置").click();
      else await icons.getByText(name, { exact: true }).click();
      const panel = page.getByRole("dialog", { name, exact: true });
      await expect(panel).toBeVisible();
      if (i % 5 === 0) {
        await page.keyboard.press("Alt+Shift+d");
        await expect(panel).toBeHidden();
        await page.keyboard.press("Alt+Shift+d");
        await expect(panel).toBeVisible();
      }
      await panel.getByTitle("关闭", { exact: true }).click();
      await expect(page.locator("[data-window-id]")).toHaveCount(0);
      if ((i + 1) % 25 === 0) {
        await cdp.send("HeapProfiler.collectGarbage");
        const heap = (await cdp.send("Performance.getMetrics")).metrics.find(
          (m) => m.name === "JSHeapUsedSize",
        )?.value;
        if (heap) samples.push(Math.round(heap / 1024 / 1024));
      }
      if ((i + 1) % 250 === 0) {
        await page.reload();
        await expect(icons).toBeVisible();
      }
      expect(failures).toEqual([]);
    }
    console.log("循环次数", cycles, "回收后堆内存 MiB", samples);
    if (samples.length > 2) expect(Math.max(...samples)).toBeLessThan((samples[0] ?? 0) + 96);
  });
