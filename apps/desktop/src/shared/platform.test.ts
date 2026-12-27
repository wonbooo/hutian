import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { installers } from "../../scripts/artifacts.mjs";
import { prepareFeeds } from "../../scripts/feeds.mjs";
import { serverAddress } from "./connection";

test("设置页只接受 HTTPS 根地址或回环 HTTP", () => {
  expect(serverAddress("http://localhost:3188/")).toBe("http://localhost:3188");
  expect(serverAddress("https://example.org/")).toBe("https://example.org");
  for (const bad of [
    "https://example.org/a",
    "http://example.org",
    "file:///tmp",
    "https://a:b@example.org",
    "https://example.org?q",
  ])
    expect(() => serverAddress(bad)).toThrow();
});
test("更新索引按平台和 CPU 分开，Linux 兼容 DEB 和 AppImage", async () => {
  const path = await mkdtemp(join(tmpdir(), "hutian-feeds-"));
  try {
    for (const name of installers("0.2.0")) await writeFile(join(path, name), "fixture");
    await prepareFeeds(path, "0.2.0");
    for (const [channel, suffix] of [
      ["x64", "win-x64.exe"],
      ["arm64", "win-arm64.exe"],
      ["x64-mac", "mac-x64.zip"],
      ["arm64-mac", "mac-arm64.zip"],
      ["x64-linux", "linux-x86_64.AppImage"],
      ["arm64-linux-arm64", "linux-arm64.AppImage"],
    ]) {
      const feed = JSON.parse(await readFile(join(path, `latest-${channel}.yml`), "utf8"));
      expect(feed.path).toBe(`hutian-0.2.0-${suffix}`);
      expect(feed.files[0].size).toBe(7);
      expect(feed.files[0].sha512).toHaveLength(88);
      expect(feed.files.length).toBe(channel?.includes("linux") ? 2 : 1);
    }
  } finally {
    await rm(path, { recursive: true, force: true });
  }
});
