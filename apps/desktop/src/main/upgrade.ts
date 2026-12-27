import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

// 在 PGlite 打开数据目录和执行迁移前复制。仅在新服务通过数据库健康检查后更新版本记录。
export async function stageDatabase(root: string, version: string) {
  const stamp = join(root, "workspace-version");
  const source = join(root, "workspace");
  const old = existsSync(stamp) ? (await readFile(stamp, "utf8")).trim() : "legacy";
  if (old === version) return async () => {};
  if (existsSync(join(source, "PG_VERSION"))) {
    const base = join(root, "database-backups");
    await mkdir(base, { recursive: true, mode: 0o700 });
    const name = `${old}-to-${version}-`.replace(/[^\w.-]/g, "_");
    const folder = await mkdtemp(join(base, name));
    try {
      await cp(source, join(folder, "incomplete"), {
        recursive: true,
        force: false,
        errorOnExist: true,
        preserveTimestamps: true,
      });
      await rename(join(folder, "incomplete"), join(folder, "workspace"));
    } catch {
      throw Error("无法创建升级前备份，请检查可用空间和目录权限。本机数据库尚未打开。");
    }
  }
  return async () => {
    await writeFile(`${stamp}.tmp`, version, { mode: 0o600 });
    await rename(`${stamp}.tmp`, stamp);
  };
}
