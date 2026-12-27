import { createHash } from "node:crypto";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { checksumLine, installers, releaseChecksums } from "../../scripts/artifacts.mjs";

let directory: string;
const version = "1.2.3";

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "hutian-packages-"));
  for (const name of installers(version)) {
    const path = join(directory, name);
    await writeFile(path, name);
    await writeFile(`${path}.sha256`, await checksumLine(path));
  }
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

test("三个平台、两种架构的十份安装包合成标准 SHA256SUMS", async () => {
  const names = installers(version);
  expect(names).toHaveLength(10);
  const lines = names
    .sort()
    .map((name) => `${createHash("sha256").update(name).digest("hex")}  ${name}\n`);
  expect(await releaseChecksums(directory, version)).toBe(lines.join(""));
});

test("拒绝缺少 Mac 安装包、混用版本或漏传校验文件", async () => {
  await expect(releaseChecksums(directory, "1.2.4")).rejects.toThrow("缺失");
  await unlink(join(directory, "hutian-1.2.3-mac-arm64.dmg.sha256"));
  await expect(releaseChecksums(directory, version)).rejects.toThrow("dmg.sha256");
  await unlink(join(directory, "hutian-1.2.3-mac-arm64.dmg"));
  await expect(releaseChecksums(directory, version)).rejects.toThrow("mac-arm64.dmg");
});

test("阻止夹带调试文件、内容变动或非法版本", async () => {
  expect(() => installers("../other")).toThrow();
  const extra = join(directory, "debug.yml");
  await writeFile(extra, "extra");
  await expect(releaseChecksums(directory, version)).rejects.toThrow("非预期");
  await unlink(extra);
  await writeFile(join(directory, "hutian-1.2.3-win-x64.exe"), "modified");
  await expect(releaseChecksums(directory, version)).rejects.toThrow("校验失败");
});
