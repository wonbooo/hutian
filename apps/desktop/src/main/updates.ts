import { app, dialog, shell } from "electron";
import { autoUpdater } from "electron-updater";

const feed = "https://github.com/wonbooo/hutian/releases/latest/download/";
let markQuitting = () => {};
let checking = false;
let downloaded = false;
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
  try {
    const result = await autoUpdater.checkForUpdates();
    if (!result?.isUpdateAvailable) {
      if (manual)
        await dialog.showMessageBox({
          message: `当前版本 ${app.getVersion()}`,
          detail: "没有可用更新。",
        });
      return;
    }
    const { response } = await dialog.showMessageBox({
      type: "info",
      message: `发现新版本 ${result.updateInfo.version}`,
      detail: "下载后将校验更新包，确认后才会重启。",
      buttons: ["稍后", "下载更新"],
      cancelId: 0,
    });
    if (response === 1) {
      await autoUpdater.downloadUpdate();
      downloaded = true;
      await restart();
    }
  } catch {
    if (manual) {
      const { response } = await dialog.showMessageBox({
        message: "暂时无法获取更新",
        detail: "请检查网络或直接前往版本页。",
        buttons: ["关闭", "查看发行版"],
      });
      if (response === 1)
        await shell.openExternal("https://github.com/wonbooo/hutian/releases/latest");
    }
  } finally {
    checking = false;
  }
}
