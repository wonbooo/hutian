import { type BrowserWindow, desktopCapturer, dialog, screen } from "electron";
import { canAskToCapture, chosenSource } from "../shared/capture";

// 仅为标准 getDisplayMedia 提供一次性的显式选屏，不向网页暴露原生 API。
export function configureDisplayMedia(window: BrowserWindow, allowed: readonly string[]) {
  const contents = window.webContents;
  let asking = false;
  contents.session.setDisplayMediaRequestHandler((request, reply) => {
    function eligible() {
      if (
        window.isDestroyed() ||
        contents.isDestroyed() ||
        !window.isVisible() ||
        window.isMinimized()
      )
        return false;
      return canAskToCapture(
        {
          topLevel: request.frame === contents.mainFrame,
          securityOrigin: request.securityOrigin,
          page: contents.getURL(),
          audioRequested: request.audioRequested,
          videoRequested: request.videoRequested,
          userGesture: request.userGesture,
        },
        allowed,
      );
    }
    if (asking || !eligible() || !window.isFocused()) {
      reply(null);
      return;
    }
    asking = true;
    async function choose() {
      const displays = screen.getAllDisplays();
      if (!displays.length) return null;
      const primary = screen.getPrimaryDisplay().id;
      const { response } = await dialog.showMessageBox(window, {
        type: "question",
        title: "壶天 · 选择屏幕",
        message: "允许壶天读取哪个屏幕的画面？",
        detail: `${request.securityOrigin} 将获得所选屏幕的画面，包括屏幕上的其他应用。截图工具获取一帧后会停止共享，不包含声音。`,
        buttons: [
          "取消",
          ...displays.map(
            (d, i) =>
              `屏幕 ${i + 1}${d.id === primary ? "（主屏）" : ""} · ${d.size.width} × ${d.size.height}`,
          ),
        ],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      const selected = displays[response - 1];
      if (!selected || !eligible()) return null;
      const sources = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: { width: 0, height: 0 },
      });
      const current = screen.getAllDisplays();
      if (!eligible() || !current.some((d) => d.id === selected.id)) return null;
      const video = chosenSource(sources, selected.id, Math.max(current.length, displays.length));
      return video ? { video } : null;
    }
    void choose()
      .catch(() => null)
      .then((streams) => {
        asking = false;
        reply(streams);
      });
  });
}
