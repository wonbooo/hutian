import { join } from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  type MenuItemConstructorOptions,
  Notification,
  nativeImage,
  shell,
  Tray,
} from "electron";

import {
  allowedOrigins,
  DEV_WEB_URL,
  isAllowedNavigation,
  isExternalWebLink,
} from "../shared/navigation";
import { configureDisplayMedia } from "./display-media";
import iconPath from "./hutian.png?asset";

const APP_ID = "com.hutian.app";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

/** 区分关闭窗口与从托盘、Dock 或应用菜单退出。 */
let isQuitting = false;

/**
 * 打包脚本将同一地址注入主进程和页面入口。
 * 开发时通常为空，走 DEV_WEB_URL。
 */
const BUILD_WEB_URL = import.meta.env.MAIN_VITE_HUTIAN_WEB_URL ?? "";

function webUrl(): string {
  const fromEnv = process.env.HUTIAN_WEB_URL;

  if (fromEnv && fromEnv.length > 0) {
    return fromEnv;
  }

  if (BUILD_WEB_URL.length > 0) {
    return BUILD_WEB_URL;
  }

  if (!app.isPackaged) {
    return DEV_WEB_URL;
  }

  throw new Error("请先设置 HUTIAN_DESKTOP_URL 并重新打包桌面端。");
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
      // 渲染进程只加载远程页面，不给它任何 Node.js 能力。
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => {
    window.maximize();
    window.show();
  });

  const allowed = allowedOrigins(webUrl(), !app.isPackaged);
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
  } else {
    // 本地联调包需要单独启动 Web 服务，离线时也要给用户可恢复的入口。
    let prompting = false;
    window.webContents.on("did-fail-load", async (_, code, _reason, url, main) => {
      if (!main || code === -3 || prompting || isQuitting || !isAllowedNavigation(url, allowed)) {
        return;
      }
      prompting = true;
      const origin = new URL(url).origin;
      const hint =
        origin === DEV_WEB_URL ? "请先在本机启动壶天 Web 服务。" : "请检查网络和服务状态。";
      const { response } = await dialog.showMessageBox(window, {
        type: "warning",
        message: "无法连接壶天",
        detail: `${origin}\n${hint}`,
        buttons: ["重试", "退出"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      prompting = false;
      if (isQuitting || window.isDestroyed()) return;
      if (response === 0) void window.loadURL(webUrl()).catch(() => undefined);
      else app.quit();
    });
  }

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

  // 渲染进程没有自己的界面，加载后会立刻跳到页面地址。
  void window.loadFile(join(__dirname, "../renderer/index.html"));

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
    if (!mainWindow) mainWindow = createWindow();
    try {
      tray = createTray();
    } catch (error) {
      console.warn("系统托盘不可用", error);
    }
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
