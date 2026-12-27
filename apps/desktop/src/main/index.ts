import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  type MenuItemConstructorOptions,
  Notification,
  nativeImage,
  shell,
  Tray,
} from "electron";
import { serverAddress } from "../shared/connection";
import {
  allowedOrigins,
  DEV_WEB_URL,
  isAllowedNavigation,
  isExternalWebLink,
} from "../shared/navigation";
import { configureDisplayMedia } from "./display-media";
import { configuration, engine, provider, stats } from "./environment";
import iconPath from "./hutian.png?asset";
import {
  canStartLocal,
  localGate,
  onLocalExit,
  startLocal,
  stopLocal,
  testServer,
} from "./service";
import { checkUpdates, configureUpdates } from "./updates";

const APP_ID = "com.hutian.app";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

/** 区分关闭窗口与从托盘、Dock 或应用菜单退出。 */
let isQuitting = false;

const preset =
  process.env.HUTIAN_WEB_URL || import.meta.env.MAIN_VITE_HUTIAN_WEB_URL || DEV_WEB_URL;
const choiceFile = () => join(app.getPath("userData"), "connection.json");
const setupFile = () => join(__dirname, "../renderer/index.html");
let allowed: string[] = [];
let connecting = false;
const detached = new Set<BrowserWindow>();
let activeLocal = "";
let notice = "";
function choose() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const window = mainWindow;
  void window
    .loadFile(setupFile())
    .then(() => {
      if (window.isDestroyed() || window.webContents.getURL() !== pathToFileURL(setupFile()).href)
        return;
      for (const child of detached) child.destroy();
      activeLocal = "";
      allowed.splice(0);
    })
    .catch(() => {
      /* 用户保留了未保存的编辑。 */
    });
  showMainWindow();
}
function saved() {
  try {
    const value = JSON.parse(readFileSync(choiceFile(), "utf8")).url;
    return value === "local" ? "local" : serverAddress(value);
  } catch {
    return "";
  }
}
async function connect(value: string, save: boolean, checkOnly = false) {
  if (connecting) throw Error("正在准备工作空间…");
  connecting = true;
  try {
    const local = value === "local";
    const origin = local ? await startLocal() : serverAddress(value);
    if (local || checkOnly || save) {
      try {
        await testServer(origin, local);
      } catch {
        throw Error("连接失败，请检查服务器地址和服务状态，服务端需支持 /api/health。");
      }
    }
    if (checkOnly) return;
    if (save)
      writeFileSync(choiceFile(), JSON.stringify({ url: local ? "local" : origin }), {
        mode: 0o600,
      });
    activeLocal = local ? origin : "";
    allowed.splice(0, allowed.length, ...allowedOrigins(origin, !app.isPackaged));
    if (!mainWindow || mainWindow.isDestroyed()) return;
    await mainWindow.loadURL(origin);
  } finally {
    connecting = false;
  }
}
function setupIPC() {
  ipcMain.handle("local-desktop", async (event, action, ...args: unknown[]) => {
    const win = mainWindow;
    if (
      !win ||
      !activeLocal ||
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      new URL(event.senderFrame.url).origin !== activeLocal
    )
      throw Error("仅限本机主窗口");
    if (action === "stats") return stats();
    if (!win.isVisible() || !win.isFocused()) throw Error("请在本机窗口操作");
    if (action === "configuration") return configuration();
    if (action === "provider")
      return provider(
        win,
        args[0] as Parameters<typeof provider>[1],
        String(args[1] ?? ""),
        String(args[2]),
      );
    if (action === "engine" && typeof args[0] === "boolean") return engine(win, args[0]);
    if (action === "updates") return checkUpdates();
    if (
      action !== "detach" ||
      typeof args[0] !== "string" ||
      !/^[a-z0-9-]{1,64}$/.test(args[0]) ||
      detached.size >= 8
    )
      throw Error("独立窗口不可用");
    const child = new BrowserWindow({
      width: 980,
      height: 720,
      show: false,
      title: "壶天",
      webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true },
    });
    guardUnsaved(child);
    detached.add(child);
    child.once("closed", () => detached.delete(child));
    child.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    child.webContents.on("will-navigate", (event) => event.preventDefault());
    child.webContents.on("will-redirect", (event) => event.preventDefault());
    child.once("ready-to-show", () => child.show());
    try {
      await child.loadURL(`${activeLocal}/?standalone=${args[0]}`);
    } catch {
      child.destroy();
      throw Error("加载失败");
    }
  });
  ipcMain.handle("welcome", async (event, kind: unknown, value: unknown) => {
    if (
      event.sender !== mainWindow?.webContents ||
      event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url !== pathToFileURL(setupFile()).href
    )
      throw Error("仅限本机连接页");
    if (kind === "init")
      return {
        message: notice,
        url: saved() && saved() !== "local" ? saved() : preset,
        local: canStartLocal(),
      };
    if (typeof value !== "string" || !["local", "check", "connect"].includes(String(kind)))
      throw Error("无效操作");
    try {
      await connect(kind === "local" ? "local" : serverAddress(value), true, kind === "check");
      return { message: "连接正常，可以进入桌面。" };
    } catch (error) {
      return { message: error instanceof Error ? error.message : "服务未就绪" };
    }
  });
}
function guardUnsaved(window: BrowserWindow) {
  window.webContents.on("will-prevent-unload", (event) => {
    const choice = dialog.showMessageBoxSync(window, {
      type: "warning",
      message: "还有未保存的工作",
      detail: "离开桌面会丢失未保存的输入。",
      buttons: ["继续编辑", "放弃并离开"],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) event.preventDefault();
    else isQuitting = false;
  });
}
function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    show: false,
    title: "壶天",
    icon: iconPath,
    backgroundColor: "#0a0a0a",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      // 连接页和桌面页都在沙箱内，业务逻辑由独立服务提供。
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => {
    window.maximize();
    window.show();
  });

  allowed = [];
  window.webContents.session.webRequest.onBeforeSendHeaders((details, callback) => {
    if (
      activeLocal &&
      new URL(details.url).origin === activeLocal &&
      (details.webContentsId === window.webContents.id ||
        [...detached].some(
          (child) => !child.isDestroyed() && child.webContents.id === details.webContentsId,
        ))
    )
      details.requestHeaders["x-hutian-local"] = localGate;
    callback({ requestHeaders: details.requestHeaders });
  });
  configureDisplayMedia(window, allowed);

  // 并行启动时，开发服务器有时比桌面壳晚几秒监听端口。
  if (!app.isPackaged) {
    let attempts = 0;
    window.webContents.on("did-fail-load", (_, code, _reason, url, main) => {
      if (!main || code !== -102 || !url.startsWith(`${DEV_WEB_URL}/`) || attempts >= 20) return;
      attempts++;
      setTimeout(() => {
        if (!window.isDestroyed()) void window.loadURL(url).catch(() => undefined);
      }, 750);
    });
  }
  window.webContents.on("render-process-gone", (_event, details) => {
    if (!isQuitting && details.reason !== "clean-exit") {
      notice = "界面进程已中断，请重新进入。";
      choose();
    }
  });

  // 主框架只允许停留在自己的源里。窗口内点到的外部链接转给系统浏览器。
  window.webContents.on("will-navigate", (event, targetUrl) => {
    if (!isAllowedNavigation(targetUrl, allowed)) {
      event.preventDefault();
      if (isExternalWebLink(targetUrl)) void shell.openExternal(targetUrl);
    }
  });

  window.webContents.on("will-redirect", (event, url, _inPlace, main) => {
    if (main && !isAllowedNavigation(url, allowed)) event.preventDefault();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalWebLink(url)) {
      void shell.openExternal(url);
    }

    return { action: "deny" };
  });

  queueMicrotask(() => {
    const target = process.env.HUTIAN_WEB_URL || saved() || (!app.isPackaged ? preset : "");
    if (!target) {
      choose();
      return;
    }
    void connect(target, false).catch(() => {
      notice = "无法连接上次的工作空间，请检查地址或重新启动本机服务。";
      choose();
    });
  });

  if (!app.isPackaged) {
    window.webContents.openDevTools({ mode: "detach" });
  }

  window.on("close", (event) => {
    // macOS 也能通过 Dock 恢复。没有可用托盘时避免把进程留在后台。
    if (!isQuitting && (tray || process.platform === "darwin")) {
      event.preventDefault();
      window.hide();
    }
  });
  guardUnsaved(window);
  window.once("closed", () => {
    mainWindow = null;
  });

  return window;
}

function showMainWindow(): void {
  if (isQuitting || !app.isReady()) return;
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray(): Tray {
  const size = process.platform === "darwin" ? 18 : 24;
  const icon = nativeImage.createFromPath(iconPath).resize({ width: size, height: size });
  const created = new Tray(icon);

  created.setToolTip("壶天");

  const template: MenuItemConstructorOptions[] = [
    {
      label: "显示窗口",
      click: showMainWindow,
    },
    {
      label: "切换工作空间…",
      click: async () => {
        if (
          (
            await dialog.showMessageBox({
              message: "切换工作空间？",
              detail: "所有独立窗口将一并关闭，未保存的内容会丢失。",
              buttons: ["取消", "切换"],
              cancelId: 0,
            })
          ).response === 1
        ) {
          notice = "";
          choose();
        }
      },
    },
    {
      label: "全局快捷键",
      type: "checkbox",
      checked: hotkeysEnabled,
      click: (item) => setHotkeys(item.checked),
    },
    {
      label: "打开升级备份目录",
      click: async () => {
        const directory = join(app.getPath("userData"), "database-backups");
        if (!existsSync(directory)) {
          await dialog.showMessageBox({ message: "暂无本机数据库升级备份" });
          return;
        }
        const error = await shell.openPath(directory);
        if (error) await dialog.showMessageBox({ message: "无法打开升级备份目录", detail: error });
      },
    },
    { label: "检查更新", click: () => void checkUpdates() },
    { type: "separator" },
    {
      label: "退出",
      click: () => app.quit(),
    },
  ];

  created.setContextMenu(Menu.buildFromTemplate(template));

  created.on("click", showMainWindow);

  return created;
}

/**
 * 发送一条系统通知。业务事件发生在远程页面里，桌面端不主动发通知；
 * 这个函数留给以后主进程需要提醒用户的场景。
 */
export function notify(title: string, body: string): void {
  if (!Notification.isSupported()) {
    return;
  }

  new Notification({ title, body }).show();
}

let hotkeysEnabled = false;
function setHotkeys(enabled: boolean) {
  globalShortcut.unregisterAll();
  hotkeysEnabled = enabled;
  writeFileSync(join(app.getPath("userData"), "hotkeys.json"), JSON.stringify(enabled));
  if (!enabled) return;
  const failures = [];
  for (const [key, target] of [
    ["CommandOrControl+Alt+Space", "search"],
    ["CommandOrControl+Alt+A", "freellm"],
    ["CommandOrControl+Alt+N", "notes"],
  ] as const) {
    if (
      !globalShortcut.register(key, () => {
        showMainWindow();
        mainWindow?.webContents.send("hutian-open", target);
      })
    )
      failures.push(key);
  }
  if (failures.length) notify("部分快捷键已被占用", failures.join("、"));
  else notify("全局快捷键已启用", "Ctrl / ⌘ + Alt + 空格搜索，A 呼出助手，N 打开札记。");
}
// 包名是 @hutian/desktop，不设名字的话用户数据目录会变成 "Roaming/@hutian/desktop"。
// 必须在拿单实例锁之前设置，否则锁和数据目录会落在不同的名字下。
app.setName("hutian");

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else if (
  process.platform === "linux" &&
  app.isPackaged &&
  app.commandLine.hasSwitch("no-sandbox")
) {
  // 部分 AppImage 启动器在无法创建用户命名空间时会自行加上这个参数。
  dialog.showErrorBox(
    "壶天需要 Chromium 沙箱",
    "请用普通用户启动。在限制用户命名空间的 Debian 或 Ubuntu 系统上，请安装壶天的 DEB 包。",
  );
  app.exit(1);
} else {
  app.on("second-instance", showMainWindow);
  app.on("activate", showMainWindow);

  void app.whenReady().then(() => {
    if (process.platform === "win32") app.setAppUserModelId(APP_ID);
    setupIPC();
    let lastRestart = 0;
    onLocalExit(() => {
      if (!activeLocal || isQuitting || connecting || !mainWindow) return;
      const fallback = () => {
        notice = "本机服务已中断，请重新进入。";
        choose();
      };
      if (Date.now() - lastRestart < 60000) {
        fallback();
        return;
      }
      lastRestart = Date.now();
      notify("本机服务正在重启", "当前窗口将保留，连接恢复后可继续操作。");
      void startLocal().then(() => notify("本机服务已恢复", "请重试刚才未完成的操作。"), fallback);
    });
    if (!mainWindow) mainWindow = createWindow();
    try {
      if (readFileSync(join(app.getPath("userData"), "hotkeys.json"), "utf8") === "true")
        setHotkeys(true);
    } catch {
      /* 默认关闭 */
    }
    if (app.isPackaged) {
      configureUpdates(() => {
        isQuitting = true;
      });
      setTimeout(() => void checkUpdates(false), 15000).unref();
    }
    try {
      tray = createTray();
    } catch (error) {
      console.warn("系统托盘不可用", error);
    }
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });
  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    stopLocal();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
