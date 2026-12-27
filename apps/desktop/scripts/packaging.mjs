import { parseArgs } from "node:util";

const targets = new Map([
  ["darwin", "mac"],
  ["linux", "linux"],
  ["win32", "win"],
]);
const switches = ["mac", "linux", "win", "x64", "arm64", "all", "local", "dir", "zip"];

/**
 * 只从公开的客户端地址生成导航源和页面入口。不要把服务端环境文件传进构建。
 * @param {Record<string, string | undefined>} env
 * @param {boolean} local
 */
export function desktopUrl(env, local) {
  if (local) return "http://localhost:3000";
  const override = env.HUTIAN_DESKTOP_URL?.trim();
  const main = override || env.MAIN_VITE_HUTIAN_WEB_URL?.trim();
  const renderer = override || env.RENDERER_VITE_HUTIAN_WEB_URL?.trim();
  if (!main || !renderer) {
    throw new Error(
      "请设置 HUTIAN_DESKTOP_URL 或 apps/desktop/.env 的两项地址。本机联调可加 --local。",
    );
  }
  /** @param {string} input */
  function normalize(input) {
    const url = URL.canParse(input) ? new URL(input) : null;
    if (
      !url ||
      !/^https?:\/\//i.test(input) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      /[?#\\\r\n]/.test(input)
    ) {
      throw new Error("桌面地址须为 HTTP 或 HTTPS 地址，请移除账号、密码、查询参数和片段。");
    }
    return url.toString();
  }
  const url = normalize(main);
  if (url !== normalize(renderer)) throw new Error("主进程和页面入口的部署地址必须一致。");
  return url;
}

/**
 * @param {string[]} args
 * @param {NodeJS.Platform} host
 * @param {string} arch
 */
export function packagePlan(args, host, arch) {
  const { values } = parseArgs({
    args,
    options: Object.fromEntries(switches.map((flag) => [flag, { type: "boolean" }])),
  });
  const requested = [...targets.values()].filter((key) => values[key]);
  if (requested.length > 1) throw new Error("一次只能选择一个目标平台。");
  const platform = requested[0] ?? targets.get(host);
  if (!platform) throw new Error("不支持当前打包平台。");
  if (values.dir && values.zip) throw new Error("--dir 和 --zip 只能选择一项。");
  if (values.zip && platform !== "mac") throw new Error("--zip 仅用于单独构建 macOS ZIP。");
  if (platform === "mac" && host !== "darwin") {
    throw new Error("请在 GitHub Actions 的 Desktop packages 工作流或原生 macOS 上打包。");
  }
  if (platform === "linux" && host !== "linux") {
    throw new Error("请在 Linux、WSL 的独立工作副本或仓库的 Linux 构建任务中打包。");
  }
  const architectures = ["x64", "arm64"].filter((key) => values.all || values[key]);
  if (!architectures.length) {
    if (arch !== "x64" && arch !== "arm64") throw new Error("请指定 --x64 或 --arm64。");
    architectures.push(arch);
  }
  return {
    platform,
    architectures,
    local: !!values.local,
    format: values.dir ? "dir" : values.zip ? "zip" : undefined,
  };
}

/**
 * @param {string} platform
 * @param {Record<string, string | undefined>} env
 */
export function macSigning(platform, env) {
  if (platform !== "mac") return undefined;
  const certificate = env.CSC_LINK?.trim() || env.CSC_NAME?.trim();
  return certificate ? "developer-id" : "adhoc";
}
