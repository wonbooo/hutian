import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { stageDatabase } from "./upgrade";

test("升级复制打开前的数据，成功后才提交版本，同版重启不重复制", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hutian-upgrade-"));
  try {
    const init = await stageDatabase(dir, "0.2.0");
    const marker = join(dir, "workspace-version");
    expect(existsSync(marker)).toBe(false);
    const source = join(dir, "workspace");
    await mkdir(source);
    await writeFile(join(source, "PG_VERSION"), "17");
    await init();
    const finish = await stageDatabase(dir, "0.2.1");
    expect(await readFile(marker, "utf8")).toBe("0.2.0");
    await writeFile(join(source, "PG_VERSION"), "18");
    const backups = join(dir, "database-backups");
    const [folder] = await readdir(backups);
    expect(await readFile(join(backups, folder ?? "", "workspace", "PG_VERSION"), "utf8")).toBe(
      "17",
    );
    await finish();
    expect(await readFile(marker, "utf8")).toBe("0.2.1");
    await (await stageDatabase(dir, "0.2.1"))();
    expect(await readdir(backups)).toEqual([folder]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
