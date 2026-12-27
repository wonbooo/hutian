# 壶天

壶天是一块可以自己布置的桌面。常用的东西从坊市取回来，放进壶中，变成一颗星子。名字取自一个旧故事，市集上有人卖药，收摊时跳进自己的葫芦，里面另有日月。

在同一块桌面上，可以开着札记、日程和计时器，把自己的网页注册成服务，或从坊市下载别人发布的软件。浏览器和 Electron 共用同一套桌面。

[下载桌面客户端](https://github.com/wonbooo/hutian/releases/latest) · [本机启动](#本机启动) · [构建与发布](apps/desktop/README.md#github-构建与发布)

本分支版本为 **0.2.1**。安装后选择「在这台电脑上使用」，客户端会在本机启动 Web 服务和数据库。也可以输入团队的 HTTPS 地址，先测试连接再进入。如果使用 v0.1.0 客户端，需要[手动启动服务](#本机启动)。

[0.2.1 新功能与升级](docs/0.2.1.md) · [桌面与数据管理](docs/workspace.md) · [开发者指南与 SDK](docs/sdk.md) · [团队部署与审核](docs/platform.md) · [计数器示例](examples/counter)

![壶天桌面和组件](docs/screenshots/widgets-021.jpg)

[星图](docs/screenshots/launcher-021.jpg) · [开发者中心](docs/screenshots/studio-021.jpg) · [逛坊市](docs/screenshots/market.webp) · [发布应用](docs/screenshots/publish.webp) · [运行 Node.js](docs/screenshots/node.webp) · [手机视图](docs/screenshots/mobile.webp)

## 从桌面开始

按 `Ctrl + K`（Mac 用 `⌘ + K`）搜索文件、工作流、开发者中心、应用源、Markdown 编辑器、剪贴板、知识库或接口调试。按 `Alt + Shift + M` 查看任务、分屏和管理 Node.js 服务，`Alt + Shift + Y` 可重开最近关闭的应用。

在「设置 → 桌面外观」添加便签等组件，在「运行环境」配置模型与容器，在「同步与备份」创建恢复点、导出加密分卷或与同账号的其他设备传输文件。

## 用一次工作流

打开左上角「日常 → 工作流」，在右侧输入几行重复文字，点击「运行工作流」查看去重结果。用「添加步骤」选择「保存到收纳」就能输出文本文件。「分享文件」导出不带原文的流程定义，另一台设备可通过「安装工作流」查看并导入。

## 键盘操作

按 `Ctrl + /`（Mac 用 `⌘ + /`）打开「设置 → 快捷键」。按 `Alt + Shift + D` 显示桌面或恢复窗口，`Alt + Shift + A` 进入 FreeLLM，`Alt + Shift + J` 直达 JSON 格式化。右键桌面图标可以给已安装应用设置专用按键。每个工具也能单独绑定。

[快捷键设置界面](docs/screenshots/shortcuts.webp) · [默认键位、冲突处理与自定义方法](docs/shortcuts.md)

## FreeLLM 智能助手

桌面内置 FreeLLM，可以流式对话、切换模型、停止生成、重新回答和导出 Markdown。工具箱中的 JSON、SQL、OCR 等结果可以放入对话草稿，点击发送前可以检查和修改。临时对话随窗口关闭而清除，点「保存对话」可以保留本机副本。

[助手界面](docs/screenshots/freellm.webp) · [手机视图](docs/screenshots/freellm-mobile.webp) · [本机推理、现有网关和权限配置](docs/freellm.md)

## 内置工具箱

按 `Ctrl + K` 或 `⌘ + K` 搜索 `JSON`、`OCR`、`PowerRename` 等工具，或直接打开桌面的两个图标。点击星标可以收藏常用工具。
- [开发工具箱](docs/screenshots/devtoys.webp)提供 30 项工具。粘贴接口返回的 JSON 就可以排版、按路径提取数据，或[导出表格](docs/screenshots/csv.webp)。
- [效率工具箱](docs/screenshots/powertoys.webp)提供 14 项工具。可以从截图提取中英文、批量整理图片、给壶天窗口分区或置顶，也可以保存整组窗口布局。

文件可以从「收纳 → 打开方式」直接交给已安装的工具处理。图片和文本在本机处理，工具箱不需要额外启用 Node.js 容器。完整功能、快捷键、权限和数据保存方式见[内置工具箱手册](docs/toolboxes.md)。

![开发工具箱与效率工具箱分屏](docs/screenshots/zones.webp)

## 本机启动

以下步骤供源码开发、独立 Web 服务和 v0.1.0 客户端使用。0.2.1 安装包首次进入本机桌面时会自动准备运行环境。

使用 Node.js 22.12 以上和 pnpm 10.28 以上。在仓库根目录执行以下命令。

```bash
pnpm install
pnpm setup:local
pnpm dev:web
```

需要启用本机 AI 时，启动无特权 Podman 后在仓库根目录执行 `pnpm freellm:up`。首次运行需要下载镜像和约 523 MB 的模型。已有网关可直接按照 [FreeLLM 接入说明](docs/freellm.md)配置服务端，无需下载本机模型。未配置 AI 时其他应用仍可正常使用。

打开 [http://localhost:3000](http://localhost:3000)。首次访问会初始化本机数据库和访客桌面。点击右上角头像可注册账号，保留桌面、发布和文档。访客依赖当前浏览器会话，清除站点数据前请先注册。

本机配置保存在 `apps/web/.env.local`，默认使用 `apps/web/.hutian/local` 中的 PGlite。初始化脚本会生成随机密钥，并保留已有自定义配置。使用独立 PostgreSQL 时请按照[平台部署说明](docs/platform.md#部署与运维)运行迁移。请勿提交密钥、运行目录或数据库文件。

要同时启动 Electron 和网页，可用 `pnpm dev`。网页已在本机运行时只需另开终端执行 `pnpm dev:desktop`。桌面壳的部署地址和打包方法见 [apps/desktop/README.md](apps/desktop/README.md)。

## 三种接入方式

| 已有内容                               | 入口                | 安装后                                                |
| -------------------------------------- | ------------------- | ----------------------------------------------------- |
| 已部署的网站、内网工具或完整 Node 服务 | 发布中心 → 注册服务 | 保存服务地址，在独立窗口加载，受限站点可外部打开      |
| HTML 或多文件 `.hutian` 包             | 发布中心 → 上架软件 | 下载、校验，在受限的网页窗口运行                      |
| 轻量 Node.js HTTP 应用                 | 发布中心 → Node.js  | 下载并固定版本，打开时在服务端启动独立的 Node 24 容器 |

**先试一次安装。** 打开「坊市」，搜索「单位换算」，点击「安装」再「打开」。刷新后可以直接从桌面打开。拖动图标能排序，右键或长按可固定到应用栏、前后移动或移至归墟。按 Ctrl / ⌘ + K 搜索，点击左上角「壶天」显示桌面。

**再试一次发布。** 点击「添加应用 → 上架软件 → 使用示例」，然后「上架到坊市 → 下载到桌面 → 打开应用」。默认仅自己可见。进入「我的发布」可以升级、下架或重新上架。升级前会保留安装者当前使用的版本。

## 启用 Node.js

只有运行 Node 包需要非特权 Podman。先确保壶天服务所在机器的 rootless Podman 已启动。Windows 使用默认虚拟机时，可用 `podman machine start podman-machine-default` 启动已初始化的虚拟机。停止正在运行的网页开发服务后执行以下命令。

```bash
pnpm setup:local --node
pnpm dev:web
```

首次启用会获取官方 Node 24 Alpine 镜像并固定摘要。自定义连接可传 `--connection=连接名`。本机模式允许该本机站点的访客启动容器，只用于本人开发和可信示例。请勿将该模式暴露到公网。

打开「坊市 → Node.js → 时光邮戳」，下载、打开，写下一句话再点击「盖上邮戳」。最小化后再打开，计数会延续。默认关闭窗口会停止服务，示例下一次从头计数。需要关窗后继续运行时，可在任务管理器中开启后台。

![在壶天桌面运行的 Node.js 示例](docs/screenshots/node.webp)

也可以打包仓库中的[多文件时钟](examples/node/entry.mjs)。输出文件已存在时需要换名。

```bash
pnpm pack:node examples/node/entry.mjs dist/clock.cjs
```

把生成的 `dist/clock.cjs` 拖到「发布中心 → Node.js」。单包上限 1 MiB，服务在容器内监听 `process.env.PORT`，根路径返回自包含 HTML。页面通过 `fetch("/api/clock")` 调用同一窗口的 Node 服务。需要外部数据库、联网、WebSocket、原生依赖或常驻任务的应用，建议独立部署后注册服务。

## 开发与验证

| 命令                                                                      | 作用                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------- |
| `pnpm typecheck`                                                          | 检查 Web、Electron 和浏览器测试的 TypeScript 类型 |
| `pnpm lint`                                                               | Biome 与 ESLint                                   |
| `pnpm test`                                                               | Vitest 与内存数据库集成测试                       |
| `pnpm build`                                                              | 构建 Web 服务和 Electron 壳                       |
| `pnpm --filter @hutian/web exec playwright install chromium --only-shell` | 准备 Chromium 测试环境                            |
| `pnpm e2e`                                                                | 在独立端口、内存数据库中测试默认配置              |
| `pnpm dist:desktop`                                                       | 按已配置的 Web 地址生成当前系统和架构的桌面包     |
| `pnpm dist:desktop --local`                                               | 生成连接本机 localhost:3000 的联调包              |
| `pnpm dist:desktop:mac --all`                                             | 在 macOS 构建 Intel 和 Apple Silicon 的 DMG、ZIP  |
| `pnpm dist:desktop:linux --all`                                           | 在 Linux 构建 x64 和 ARM64 的 AppImage、DEB       |
| `pnpm dist:desktop:win --x64` 或 `--arm64`                                | 在 Windows 构建对应架构的 NSIS 安装程序           |

分发前在 `apps/desktop/.env` 设置 `HUTIAN_DESKTOP_URL`，填写客户端可以访问的 Web 部署地址。安装包和 SHA-256 校验文件输出到 `apps/desktop/dist/`。使用 [GitHub Actions](https://github.com/wonbooo/hutian/actions/workflows/desktop-packages.yml) 可一次构建三个平台并发布到同一 Release，详见[桌面打包和签名说明](apps/desktop/README.md#打包)。

运行开发模式端到端测试前请关闭同一仓库的 Next 开发服务。完整验证命令和 Node 权限说明见[平台设计与接入手册](docs/platform.md)。
- [平台架构、数据模型与运行限制](docs/platform.md)
- [壁纸资源与生成提示词](docs/wallpapers.md)
- [技术栈与代码约定](CLAUDE.md)
