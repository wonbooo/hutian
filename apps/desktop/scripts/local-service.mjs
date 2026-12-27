import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { access, cp } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";

// 独立进程运行的 Next 服务。只复制可部署的运行文件，密钥和数据库由每台设备首次启动时生成。
export async function buildService() {
  const web = resolve("../web");
  const target = join(web, ".next/standalone");
  const next = createRequire(join(web, "package.json")).resolve("next/dist/bin/next");
  const env = {
    ...process.env,
    HUTIAN_BUNDLE: "1",
    NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL: "pglite://memory",
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    BETTER_AUTH_URL: "http://127.0.0.1:3197",
  };
  execFileSync(process.execPath, [next, "build"], {
    cwd: web,
    env,
    windowsHide: true,
    stdio: "inherit",
  });
  const app = join(target, "apps/web");
  await access(join(app, "server.js"));
  for (const name of ["public", ".next/static", "server/db/migrations", "server/bundles"]) {
    await cp(join(web, name), join(app, name), {
      recursive: true,
      filter: (p) => !basename(p).startsWith(".env"),
    });
  }
  // PGlite 按运行时路径读取 WASM 及数据库模板。
  await cp(
    resolve("../../node_modules/@electric-sql/pglite/dist"),
    join(target, "node_modules/@electric-sql/pglite/dist"),
    { recursive: true },
  );
  return {
    from: target,
    to: "local-service",
    filter: [
      "package.json",
      "apps/web/package.json",
      "apps/web/server.js",
      "apps/web/server/db/migrations/**/*",
      "apps/web/server/bundles/**/*",
      "apps/web/.next/**/*",
      "apps/web/public/**/*",
      "!**/.env*",
      "!**/.hutian/**/*",
      "!**/.git/**/*",
      "!**/.next/cache/**/*",
      "!**/*.map",
      "!**/*.tsbuildinfo",
    ],
  };
}

// electron-builder 会忽略 extraResources 中顶层 node_modules。
// 只在签名前复制 Next 独立输出中已追踪的依赖，并验证关键运行时资源。
/** @param {string} source @param {string} resources */
export async function copyRuntime(source, resources) {
  const root = join(resources, "local-service");
  await cp(join(source, "node_modules"), join(root, "node_modules"), {
    recursive: true,
    filter: (p) => !/^\.env|^\.hutian$|^\.git$|\.map$/.test(basename(p)),
  });
  for (const file of [
    "apps/web/server.js",
    "apps/web/.next/BUILD_ID",
    "apps/web/server/db/migrations/meta/_journal.json",
    "node_modules/next/package.json",
    "node_modules/@electric-sql/pglite/dist/pglite.data",
    "node_modules/@electric-sql/pglite/dist/pglite.wasm",
  ])
    await access(join(root, file));
}
