import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import metadata from "../package.json" with { type: "json" };
import { releaseChecksums } from "./artifacts.mjs";
import { prepareFeeds } from "./feeds.mjs";

const directory = process.argv[2];
const repo = process.env.GITHUB_REPOSITORY;
if (!directory || !repo) throw new Error("缺少发行目录或 GitHub 仓库名。");

const base = `https://github.com/${repo}`;
const tag = `v${metadata.version}`;

const checksums = await releaseChecksums(directory, metadata.version);
await prepareFeeds(directory, metadata.version);
const downloads = `${base}/releases/download/${tag}`;

/** @param {string} suffix @param {string} text */
function link(suffix, text) {
  return `[${text}](${downloads}/hutian-${metadata.version}-${suffix})`;
}

const mac =
  process.env.SIGN_MAC === "true"
    ? "macOS 已使用 Developer ID 签名并通过 Apple 公证。"
    : "macOS 使用临时签名，未经 Apple 公证，系统可能阻止打开。";

const start =
  "首次启动选择「在这台电脑上使用」即可进入本机桌面，或测试并连接团队服务器。可在托盘菜单切换工作空间和检查更新。";
const guide = existsSync(new URL(`../../../docs/${metadata.version}.md`, import.meta.url))
  ? `[查看 ${tag} 新功能与升级指南](${base}/blob/${tag}/docs/${metadata.version}.md)\n\n`
  : "";
const notes = `壶天桌面支持从坊市安装应用、注册 Web 服务和运行 Node.js 软件，内置开发工具箱、效率工具箱、FreeLLM 助手与可自定义的快捷键。

本机模式内置 Web 服务与数据库。FreeLLM 网关和 Podman 容器需要单独配置。

${guide}## 选择安装包

| 平台 | x64 / Intel | ARM64 / Apple Silicon |
| --- | --- | --- |
| Windows | ${link("win-x64.exe", "安装程序")} | ${link("win-arm64.exe", "安装程序")} |
| macOS | ${link("mac-x64.dmg", "DMG")} · ${link("mac-x64.zip", "ZIP")} | ${link("mac-arm64.dmg", "DMG")} · ${link("mac-arm64.zip", "ZIP")} |
| Linux | ${link("linux-amd64.deb", "DEB")} · ${link("linux-x86_64.AppImage", "AppImage")} | ${link("linux-arm64.deb", "DEB")} · ${link("linux-arm64.AppImage", "AppImage")} |

- ${mac} 打开 DMG 后将「壶天」拖入「应用程序」。
- ${process.env.SIGN_WIN === "true" ? "Windows 安装程序已签名并验证。" : "Windows 安装程序未签名，系统可能提示未知发布者。"}
- Debian、Ubuntu 用户可安装 DEB。使用 AppImage 时请先授予文件执行权限，再用普通用户启动。
- 可以使用 [SHA256SUMS](${downloads}/SHA256SUMS) 核对下载文件。

## 开始使用

${start}

Node.js 容器和 FreeLLM 按需在服务端启用。按 \`Ctrl + /\`（Mac 用 \`⌘ + /\`）查看和修改快捷键。

[使用说明](${base}/blob/${tag}/README.md) · [部署与权限](${base}/blob/${tag}/docs/platform.md) · [桌面构建](${base}/blob/${tag}/apps/desktop/README.md)
`;

await writeFile(join(directory, "SHA256SUMS"), checksums);
await writeFile("release-notes.md", notes);
