import { readFile, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { build } from "esbuild";

const root = await realpath(process.argv[2] || "examples/counter");
const out = resolve(process.argv[3] || "app.hutian");
async function source(key) {
  const path = await realpath(join(root, key));
  const name = relative(root, path);
  if (name.startsWith("..") || isAbsolute(name)) throw Error("文件超出应用目录");
  return path;
}
const { files: assets = [], ...manifest } = JSON.parse(
  await readFile(await source("hutian.json"), "utf8"),
);
const files = Object.create(null);
if (manifest.kind === "node") {
  const result = await build({
    entryPoints: [await source(manifest.entry)],
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    write: false,
  });
  manifest.entry = "server.cjs";
  files[manifest.entry] = result.outputFiles[0].text;
} else {
  for (const key of [manifest.entry, ...assets]) {
    const path = await source(key);
    if (/\.[jt]s$/.test(key)) {
      const result = await build({
        entryPoints: [path],
        bundle: true,
        platform: "browser",
        format: "iife",
        write: false,
      });
      files[key] = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
    } else if (/\.(png|webp|jpg|gif)$/.test(key))
      files[key] =
        "data:image/" +
        key.split(".").pop().replace("jpg", "jpeg") +
        ";base64," +
        (await readFile(path)).toString("base64");
    else files[key] = await readFile(path, "utf8");
  }
}
const result = JSON.stringify({ ...manifest, format: "hutian/1", files });
if (Buffer.byteLength(result) > 1024 * 1024) throw Error("软件包超过 1 MB");
await writeFile(out, result, { flag: "wx" });
console.log("已生成", out);
