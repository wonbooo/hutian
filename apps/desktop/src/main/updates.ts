import { app, BrowserWindow, dialog, shell } from "electron";
import { autoUpdater } from "electron-updater";

const feed = "https://github.com/wonbooo/hutian/releases/latest/download/";
let markQuitting = () => {};
let checking = false;
let downloaded = false;
let progress = "";
export const updateStatus = () => progress;
function restart() {
  return dialog
    .showMessageBox({
      type: "info",
      message: "壶天更新已下载",
      detail: "请先保存正在编辑的内容。",
      buttons: ["稍后", "重启并安装"],
      cancelId: 0,
    })
    .then(({ response }) => {
      if (response === 1) {
        markQuitting();
        autoUpdater.quitAndInstall(false, true);
      }
    });
}
export function configureUpdates(onRestart: () => void) {
  markQuitting = onRestart;
  const channel = `latest-${process.arch}`;
  autoUpdater.setFeedURL({
    provider: "generic",
    url: feed,
    channel,
    useMultipleRangeRequest: false,
  });
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on("download-progress", (status) => {
    progress = `下载 ${status.percent.toFixed(1)}% · ${(status.bytesPerSecond / 1048576).toFixed(2)} MiB/s`;
    for (const win of BrowserWindow.getAllWindows()) win.setProgressBar(status.percent / 100);
  });
  autoUpdater.on("error", () => console.warn("更新请求失败"));
}
export async function checkUpdates(manual = true) {
  if (!app.isPackaged) {
    if (manual) dialog.showErrorBox("开发模式", "已打包客户端支持检查更新。");
    return;
  }
  if (downloaded) return restart();
  if (checking) return;
  checking = true;
  let requested = false;
  progress = "检查中…";
  try {
    const result = await autoUpdater.checkForUpdates();
    if (!result?.isUpdateAvailable) {
      progress = "已是最新版本";
      if (manual)
        await dialog.showMessageBox({
          message: `当前版本 ${app.getVersion()}`,
          detail: "没有可用更新。",
        });
      return;
    }
    progress = `可更新至 ${result.updateInfo.version}`;
    const { response } = await dialog.showMessageBox({
      type: "info",
      message: `发现新版本 ${result.updateInfo.version}`,
      detail: `下载后将校验更新包，确认后才会重启。${typeof result.updateInfo.releaseNotes === "string" ? `\n${result.updateInfo.releaseNotes.replace(/<[^>]+>/g, "").slice(0, 450)}` : ""}`,
      buttons: ["稍后", "下载更新"],
      cancelId: 0,
    });
    if (response === 1) {
      requested = true;
      progress = "准备下载…";
      await autoUpdater.downloadUpdate();
      progress = "已下载，等待安装";
      downloaded = true;
      await restart();
    }
  } catch {
    progress = requested ? "下载失败，可重试" : "暂时无法获取更新";
    if (manual || requested) {
      const { response } = await dialog.showMessageBox({
        message: "暂时无法获取更新",
        detail: "请检查网络或直接前往版本页。",
        buttons: ["关闭", "查看发行版", "重试"],
        cancelId: 0,
      });
      if (response === 2) setTimeout(() => void checkUpdates(), 500);
      if (response === 1)
        await shell.openExternal("https://github.com/wonbooo/hutian/releases/latest");
    }
  } finally {
    for (const win of BrowserWindow.getAllWindows()) win.setProgressBar(-1);
    checking = false;
  }
}
