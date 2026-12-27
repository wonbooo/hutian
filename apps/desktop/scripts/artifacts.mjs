import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

/** @param {string} file */
export async function checksumLine(file) {
  const sha = createHash("sha256");
  for await (const chunk of createReadStream(file)) sha.update(chunk);
  return `${sha.digest("hex")}  ${basename(file)}\n`;
}

/** @param {string} version */
export function installers(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error("请先设置桌面端的三段式版本号。");
  }
  return [
    "win-x64.exe",
    "win-arm64.exe",
    "mac-x64.dmg",
    "mac-x64.zip",
    "mac-arm64.dmg",
    "mac-arm64.zip",
    "linux-amd64.deb",
    "linux-x86_64.AppImage",
    "linux-arm64.deb",
    "linux-arm64.AppImage",
  ].map((suffix) => `hutian-${version}-${suffix}`);
}

/**
 * 只发布同一版本和同一批构建的安装包。校验值由每个原生构建任务独立写入。
 * @param {string} directory
 * @param {string} version
 */
export async function releaseChecksums(directory, version) {
  const expected = installers(version);
  const files = await readdir(directory, { withFileTypes: true });
  const names = new Set(files.filter((file) => file.isFile()).map((file) => file.name));
  const required = expected.flatMap((name) => [name, `${name}.sha256`]);
  for (const name of required) {
    if (!names.has(name)) throw new Error(`发行文件缺失或类型不正确 ${name}`);
  }
  if (files.length !== required.length) throw new Error("发行目录包含非预期文件。");
  const lines = [];
  for (const name of expected.sort()) {
    const path = join(directory, name);
    const actual = await checksumLine(path);
    const expectedLine = await readFile(`${path}.sha256`, "utf8");
    if (actual !== expectedLine) throw new Error(`SHA-256 校验失败 ${name}`);
    lines.push(actual);
  }
  return lines.join("");
}
