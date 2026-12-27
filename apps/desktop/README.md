# 桌面端

客户端可以启动随包提供的本机服务，也能加载已经部署的壶天服务器。Electron 负责原生窗口、工作空间选择、全局快捷键、更新、导航限制与屏幕选择。桌面逻辑与 Web 端共用。

## 下载安装

在 [GitHub Releases](https://github.com/wonbooo/hutian/releases/latest) 按系统和处理器选包。Windows 提供 EXE，macOS 提供 DMG 和 ZIP，Linux 提供 DEB 和 AppImage。可用同一版本的 `SHA256SUMS` [核对下载文件](#github-构建与发布)。

[v0.1.0](https://github.com/wonbooo/hutian/releases/tag/v0.1.0) 的客户端连接 `http://localhost:3000`。请先在安装客户端的电脑上[启动 Web 服务](../../README.md#本机启动)，确认浏览器能打开桌面后再启动客户端。此版本的 Windows 安装包未签名，macOS 应用使用临时签名，未经 Apple 公证。

## 工具箱的屏幕权限

截图标注、标尺、取色和文字提取等功能通过标准的 `getDisplayMedia` 申请画面。主进程使用 [Electron 的显示媒体请求处理器](https://www.electronjs.org/docs/latest/api/session#sessetdisplaymediarequesthandlerhandler-opts)和[桌面捕获接口](https://www.electronjs.org/docs/latest/api/desktop-capturer)显示选屏确认。只有聚焦、可见、来源受信任的主页面在用户操作后可以申请纯视频画面，内嵌服务与软件、音频和并发请求会被拒绝。取消为默认操作。工具取得一帧后立即停止共享。

多屏环境需要能将所选显示器与捕获源对应起来。无法确认来源或系统拒绝权限时，改用本机图片或粘贴截图即可。桌面壳继续开启上下文隔离与沙箱，不向页面提供 Node.js 或文件系统接口。

## 安装

`pnpm install` 时这个包的 `postinstall` 会调用 `install-electron` 下载 Electron 二进制。Electron 45 的 npm 包自己不再带这个步骤。二进制不在 npm registry 里，默认从 GitHub Releases 下载；仓库根目录 `.npmrc` 里的 `electron_mirror` 指向国内镜像，网络正常的机器可以删掉那一行。

## 开发

在仓库根目录运行，会同时启动前端和壳：

```bash
pnpm dev
```

只启动壳，加载已经在 `http://localhost:3000` 运行的前端：

```bash
pnpm dev:desktop
```

开发时不需要配置地址，未设置就加载 `http://localhost:3000`。

## 打包

从仓库根目录运行。使用 Node.js 22.12 或更高版本和仓库指定的 pnpm，首次执行 `pnpm install --frozen-lockfile`。独立服务使用 Web 端依赖，请安装完整工作区。构建机需要能下载 Electron 和 electron-builder 的平台工具。

### 选择服务地址

每个 0.2.1 包都带有 Next 独立输出、静态资源、数据库迁移和官方应用。本机服务使用 Electron 的独立进程，在 127.0.0.1 监听。首次运行在 Electron 用户数据目录生成端口和随机密钥，数据库写入 `workspace`。每次启动还会生成临时请求标识。服务器密钥和个人数据库不会从构建机复制进安装包。
- 本机试打包使用 `pnpm dist:desktop --local`。首启选择本机模式，无需先启动开发服务器。
- 设置 `HUTIAN_DESKTOP_URL=https://hutian.example.com` 可以预填团队服务器地址。原有两个 Vite 变量仍可成对设置。请使用站点根地址，避免写入口令。部署后的 `BETTER_AUTH_URL` 需与该地址一致。
- 连接页会检查 `/api/health`。首选项保存在 `connection.json`，由托盘菜单切换。调试时 `HUTIAN_WEB_URL` 可覆盖已保存选择。
- 单独开发时仍可用 `pnpm dev` 联调。可选的 FreeLLM 和 Podman 需要在服务端配置，构建机的 `.env` 文件不会随包分发。

### 原生构建

| 构建环境            | 从仓库根目录运行                           | 产物                                   |
| ------------------- | ------------------------------------------ | -------------------------------------- |
| 当前系统和 CPU 架构 | `pnpm dist:desktop`                        | 当前平台默认格式                       |
| macOS               | `pnpm dist:desktop:mac --all`              | Intel 和 Apple Silicon 各一份 DMG、ZIP |
| Linux / WSL 2       | `pnpm dist:desktop:linux --all`            | x64 和 ARM64 各一份 AppImage、DEB      |
| Windows             | `pnpm dist:desktop:win --x64` 或 `--arm64` | 对应架构的 NSIS 安装程序               |

`--all` 在当前目标平台分别构建 x64 和 arm64 两套文件。单独出包用 `--x64` 或 `--arm64`，仅检查应用目录用 `--dir`，macOS 只需 ZIP 时加 `--zip`。以上命令均可加 `--local`。例如在 Linux 上试打双架构本地包可运行 `pnpm dist:desktop:linux --all --local`。

产物在 `apps/desktop/dist/`。文件名包含项目版本、平台和架构，x64 的 AppImage 标为 `x86_64`、DEB 标为 `amd64`。每个安装包都配有同名 `.sha256`，在所在目录执行 `sha256sum -c *.sha256` 或 macOS 上的 `shasum -a 256 -c *.sha256`。开发模式跳过自动更新。安装包会在启动约 15 秒后检查 GitHub 最新正式版，也可在托盘中检查。用户确认下载并同意重启后才安装。

**Linux**　Debian 和 Ubuntu 可用 `sudo apt install ./包名.deb`，安装后从应用菜单打开「壶天」或执行 `hutian`。AppImage 下载后先执行 `chmod +x 文件名.AppImage` 再启动。请用普通用户运行。若系统限制用户命名空间导致 AppImage 无法启用 Chromium 沙箱，优先使用 DEB 及其安装的 AppArmor 配置。运行时拒绝关闭沙箱加载远程页面。在 WSL 里请将工作副本放在 Linux 文件系统中，单独安装依赖，避免复用 Windows 的 `node_modules`。

**macOS**　打开 DMG 后将「壶天」拖入「应用程序」，或解压 ZIP。当前 Electron 45 的应用包声明最低系统版本为 macOS 13。无 Developer ID 时使用临时签名，仅用于测试。正式分发在 Mac 上为构建进程设置 `CSC_LINK` 和 `CSC_KEY_PASSWORD`，或用 `CSC_NAME` 指定钥匙串中的签名身份。指定身份后若签名失败会中止构建。使用 Apple ID 公证时还需 `APPLE_ID`、`APPLE_APP_SPECIFIC_PASSWORD` 和 `APPLE_TEAM_ID`。详见 [electron-builder 的 macOS 签名说明](https://www.electron.build/v26/docs/mac/)。请通过安全的环境变量或 CI Secrets 注入凭据。

### 更新与签名验证

更新源指向 `wonbooo/hutian` 的 GitHub Releases。每种 CPU 使用独立通道。Windows 下载 NSIS，macOS 下载 ZIP，Linux 根据安装方式选择 AppImage 或 DEB。客户端校验 SHA-512。切换发行仓库时需同步修改 `src/main/updates.ts` 和 `scripts/dist.mjs`。新索引发布前，旧发行页可能缺少对应文件，手动检查会提供发行页入口。

启用 `sign_win` 前配置 `WIN_CSC_LINK` 和 `WIN_CSC_KEY_PASSWORD`。构建会强制签名并用 Authenticode 校验安装器和主程序。启用 `sign_mac` 前按下节配置 Apple 凭据。macOS 正式更新需要保持签名身份一致。正式分发前应使用上一版已安装签名程序，逐平台实测下载、重启、保留本机数据与更新失败恢复。

在 Windows x64 上运行 `pnpm smoke:desktop` 可以用临时配置验证解包目录的本机启动、拒绝未授权访问、导入文件、快捷键事件和二次启动。也可在命令后指定对应平台的可执行文件路径。运行 `pnpm smoke:desktop "<新版可执行文件>" "<旧版可执行文件>"` 会用相同的临时用户目录先运行旧版，写入测试文件后切换新版，检查迁移副本、文件持久化、四处命名对话框、运行环境和独立窗口。两个参数都应指向应用本身。详见[本机升级与恢复](../../docs/0.2.1.md#管理员升级与恢复)。

## GitHub 构建与发布

在 [Actions → Desktop packages](https://github.com/wonbooo/hutian/actions/workflows/desktop-packages.yml) 选择 **Run workflow**。[工作流](../../.github/workflows/desktop-packages.yml) 默认在 Windows、macOS 和 Linux 各自的 x64 和 ARM64 运行器上构建。macOS 发行包由 GitHub 的 Mac 运行器生成，使用 `hdiutil`、`lipo` 和 `codesign` 检查镜像、架构和签名。

Apple Silicon 构建默认使用 `macos-26`。如果 GitHub 因 ARM64 机器不足取消任务，可勾选 `mac_arm64_on_intel` 重新运行，命令行追加 `-f mac_arm64_on_intel=true`。此时 GitHub Intel Mac 仍会生成 ARM64 的 DMG 和 ZIP，工作流按目标架构验证可执行文件。
1. 选择 `main`。打包地址依次取 `web_url` 输入、仓库变量 `HUTIAN_DESKTOP_URL`、`http://localhost:3000`。该地址用于预填连接页。
2. 默认使用 macOS 临时签名。要启用 `sign_mac`，先在仓库 Secrets 配置 `CSC_LINK`、`CSC_KEY_PASSWORD`、`APPLE_ID`、`APPLE_APP_SPECIFIC_PASSWORD` 和 `APPLE_TEAM_ID`。签名和公证失败会阻止发布。
3. 默认只生成 Actions Artifacts。要发布到 [Releases](https://github.com/wonbooo/hutian/releases)，先更新 `apps/desktop/package.json` 的版本号并推送到 `main`，再勾选 `publish`。六个构建任务均成功后，发布任务会校验十份安装包及其 SHA-256，生成 `SHA256SUMS` 与六份平台更新索引，在本次提交创建对应的 `vX.Y.Z` 标签和下载页。若 `main` 已有更新或标签已存在，流程会停止，已有版本会保留。

已登录 GitHub CLI 的维护者可以从仓库根目录手动发布当前 `main`。

```bash
gh workflow run desktop-packages.yml --ref main -f publish=true
```

验证已下载的文件时，将安装包和 `SHA256SUMS` 放在同一目录。在 Linux 执行 `sha256sum --check --ignore-missing SHA256SUMS`。macOS 使用 `shasum -a 256 文件名`，Windows PowerShell 使用 `Get-FileHash 文件名 -Algorithm SHA256`，将结果与清单中相同文件名的记录对照。
