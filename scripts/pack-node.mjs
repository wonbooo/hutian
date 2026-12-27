import { mkdir, writeFile } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { build } from "esbuild";

const [input, output = "dist/hutian-app.cjs"] = process.argv.slice(2);
if (!input || extname(output) !== ".cjs") {
  console.error("用法　pnpm pack:node <入口.js|.ts|.mjs|.cjs> [输出文件.cjs]");
  process.exit(1);
}

const destination = resolve(output);
const result = await build({
  entryPoints: [resolve(input)],
  platform: "node",
  target: "node24",
  format: "cjs",
  bundle: true,
  minify: true,
  charset: "utf8",
  loader: {
    ".html": "text",
    ".css": "text",
    ".svg": "text",
    ".png": "dataurl",
    ".webp": "dataurl",
  },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  write: false,
  metafile: true,
  outfile: destination,
});
const bundle = result.outputFiles[0];
if (result.outputFiles.length !== 1 || bundle.contents.length > 1024 * 1024) {
  throw new Error("需要单个 1 MB 以内的文件。请压缩内嵌资源或使用在线服务。");
}
if (Object.keys(result.metafile.inputs).some((source) => resolve(source) === destination)) {
  throw new Error("输出文件不能覆盖源文件");
}
await mkdir(dirname(destination), { recursive: true });
// 默认只新建，防止误将已有程序当成输出覆盖。
try {
  await writeFile(destination, bundle.contents, { flag: "wx" });
} catch (error) {
  if (error.code === "EEXIST")
    throw new Error("输出文件已存在，请换一个名称，例如 dist/app-v2.cjs");
  throw error;
}
console.log(
  `已生成 ${destination}（${bundle.contents.length} 字节）。请在发布中心选择 Node.js 并上传。`,
);
