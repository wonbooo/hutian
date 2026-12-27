import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// 只有这里列出的本地运行库与模型可以被访问，URL 不参与文件路径拼接。
const assets = new Map<string, string>([
  ["worker.min.js", "tesseract.js/dist/worker.min.js"],
  ["tesseract-core-lstm.wasm.js", "tesseract.js-core/tesseract-core-lstm.wasm.js"],
  ["tesseract-core-simd-lstm.wasm.js", "tesseract.js-core/tesseract-core-simd-lstm.wasm.js"],
  [
    "tesseract-core-relaxedsimd-lstm.wasm.js",
    "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  ],
  ["eng.traineddata.gz", "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"],
  ["chi_sim.traineddata.gz", "@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz"],
  ["xmllint-browser.mjs", "xmllint-wasm/xmllint-browser.mjs"],
  ["xmllint.wasm", "xmllint-wasm/xmllint.wasm"],
]);
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const file = assets.get(name);
  if (!file) return new Response(null, { status: 404 });
  const type = file.endsWith(".wasm")
    ? "application/wasm"
    : file.endsWith(".gz")
      ? "application/octet-stream"
      : "application/javascript";
  const bytes = await readFile(join(process.cwd(), "../../node_modules", file));
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=86400",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; frame-ancestors 'none'",
    },
  });
}
