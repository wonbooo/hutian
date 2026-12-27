import { join } from "node:path";
import type { NextConfig } from "next";

// 静态首页含 Next 的引导脚本。内嵌应用另有更严格的策略，仅允许内联代码。
const desktopPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "media-src blob: data:",
  "frame-src 'self' https: http:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  output: process.env.HUTIAN_BUNDLE === "1" ? "standalone" : undefined,
  reactStrictMode: true,
  // 资源接口按固定白名单读取，保证按 Next 追踪结果裁剪的生产部署也包含模型。
  outputFileTracingRoot: join(process.cwd(), "../.."),
  outputFileTracingExcludes: { "/*": ["./.hutian/**/*", "./.env*", "./e2e/**/*"] },
  outputFileTracingIncludes: {
    "/api/tool-assets/*": [
      "../../node_modules/tesseract.js/dist/worker.min.js",
      "../../node_modules/tesseract.js-core/tesseract-core*-lstm.wasm.js",
      "../../node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
      "../../node_modules/@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz",
      "../../node_modules/xmllint-wasm/xmllint-browser.mjs",
      "../../node_modules/xmllint-wasm/xmllint.wasm",
    ],
  },
  devIndicators: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
      {
        source: "/",
        headers: [
          {
            key: "Content-Security-Policy",
            value: desktopPolicy,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
