import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename } from "node:path";
import { loadEnv } from "vite";
import { checksumLine } from "./artifacts.mjs";
import { buildService, copyRuntime } from "./local-service.mjs";
import { desktopUrl, macSigning, packagePlan } from "./packaging.mjs";

/**
 * @param {ReturnType<typeof packagePlan>} plan
 * @returns {import("electron-builder").Configuration}
 */
function signingOptions(plan) {
  const mode = macSigning(plan.platform, process.env);
  if (!mode) return {};
  if (mode === "developer-id") {
    return { mac: { type: "distribution" }, forceCodeSigning: true };
  }
  console.warn("未指定 Developer ID，使用临时签名，未经 Apple 公证。");
  return { mac: { identity: "-", hardenedRuntime: false, notarize: false } };
}

async function dist() {
  const plan = packagePlan(process.argv.slice(2), process.platform, process.arch);
  const env = loadEnv("production", process.cwd(), [
    "HUTIAN_DESKTOP_URL",
    "MAIN_VITE_HUTIAN_WEB_URL",
    "RENDERER_VITE_HUTIAN_WEB_URL",
  ]);
  const url = desktopUrl(env, plan.local);
  const signing = signingOptions(plan);
  process.env.MAIN_VITE_HUTIAN_WEB_URL = url;
  process.env.RENDERER_VITE_HUTIAN_WEB_URL = url;
  console.log(`壶天 · ${plan.platform} · ${plan.architectures.join(" / ")} · ${url}`);
  const service = await buildService();
  const { build } = await import("electron-vite");
  await build();

  const { default: builder } = await import("electron-builder");
  const paths = await builder.build({
    [plan.platform]: plan.format ? [plan.format] : [],
    x64: plan.architectures.includes("x64"),
    arm64: plan.architectures.includes("arm64"),
    publish: "never",
    config: {
      extends: "./electron-builder.yml",
      extraResources: [service],
      afterPack: async ({ packager, appOutDir }) =>
        copyRuntime(service.from, packager.getResourcesDir(appOutDir)),
      publish: {
        provider: "generic",
        url: "https://github.com/wonbooo/hutian/releases/latest/download/",
      },
      ...(plan.platform === "win" && process.env.WIN_CSC_LINK ? { forceCodeSigning: true } : {}),
      // pnpm 扁平布局会把 Electron 安装到仓库根目录。
      electronVersion: createRequire(import.meta.url)("electron/package.json").version,
      ...signing,
    },
  });
  if (plan.format === "dir") return;
  const artifacts = paths.filter((file) => /\.(?:dmg|zip|AppImage|deb|exe)$/.test(file));
  if (!artifacts.length) throw new Error("未生成桌面发行文件。");
  for (const file of artifacts) {
    await writeFile(`${file}.sha256`, await checksumLine(file));
    console.log(`已生成 ${basename(file)} 及 SHA-256 校验文件`);
  }
}

dist().catch((error) => {
  console.error(error instanceof Error ? error.message : "桌面打包失败");
  process.exitCode = 1;
});
