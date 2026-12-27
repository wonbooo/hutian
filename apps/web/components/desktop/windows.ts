import { create } from "zustand";
import type { LocalInput } from "@/lib/tools/open-with";
import type { SavedWindow, Zone } from "./layout";

export type PointerMode = "spotlight" | "crosshair" | "click" | "off";

export type Bounds = { x: number; y: number; width: number; height: number };
export type Intent = {
  section?: string;
  detail?: string;
  bundle?: import("@/lib/validation/market").PublishInput;
  command?: string;
  flow?: import("@/lib/flows").Flow;
  html?: string;
  text?: string;
  search?: string;
  localInput?: LocalInput;
  assistantDraft?: { source: string; question: string };
};
export const appBase = (id: string) => id.split("~")[0] || id;
export const canClone = (id: string) =>
  ["files", "calculator", "devtoys", "powertoys", "http", "notebook"].includes(appBase(id));
export function duplicate(id: string, section?: string) {
  const base = appBase(id);
  if (!canClone(base)) return;
  const store = useWindows.getState();
  let n = 2;
  while (store.windows.some((w) => w.id === `${base}~${n}`)) n++;
  store.open(`${base}~${n}`, { section });
}
export type WindowState = {
  started?: number;
  id: string;
  hidden: boolean;
  full: boolean;
  layer: number;
  intent: Intent;
  revision: number;
  zone?: Zone;
  pinned?: boolean;
  bounds?: Bounds;
};

type WindowStore = {
  recent: string[];
  windows: WindowState[];
  desktopSnapshot: string[];
  cycle: (direction: 1 | -1) => void;
  pointer: PointerMode;
  setPointer: (mode: PointerMode) => void;
  pin: (id: string) => void;
  place: (id: string, zone?: Zone) => void;
  remember: (id: string, bounds: Bounds) => void;
  arrange: (ids: string[], cells: readonly Zone[]) => void;
  restore: (layout: SavedWindow[]) => void;
  open: (id: string, intent?: Intent) => void;
  focus: (id: string) => void;
  minimize: (id: string) => void;
  close: (id: string) => void;
  maximize: (id: string) => void;
  reveal: () => void;
  clear: () => void;
};

export function foreground(items: WindowState[]) {
  return items.reduce<WindowState | undefined>(
    (top, item) => (!item.hidden && (!top || top.layer < item.layer) ? item : top),
    undefined,
  );
}
function nextLayer(items: WindowState[]) {
  return Math.max(0, ...items.map((w) => w.layer)) + 1;
}

// 只改变层级，不重新排列 DOM 节点。移动 iframe 节点会重置正在运行的应用。
export const useWindows = create<WindowStore>((set, get) => ({
  windows: [],
  recent: [],
  desktopSnapshot: [],
  pointer: "off",
  setPointer(pointer) {
    set({ pointer });
  },
  pin(id) {
    set(({ windows }) => ({
      desktopSnapshot: [],
      windows: windows.map((w) =>
        w.id === id ? { ...w, pinned: !w.pinned, hidden: false, layer: nextLayer(windows) } : w,
      ),
    }));
  },
  place(id, zone) {
    set(({ windows }) => ({
      desktopSnapshot: [],
      windows: windows.map((w) =>
        w.id === id ? { ...w, zone, hidden: false, full: false, layer: nextLayer(windows) } : w,
      ),
    }));
  },
  remember(id, bounds) {
    set(({ windows }) => ({
      windows: windows.map((w) => (w.id === id ? { ...w, bounds, zone: undefined } : w)),
    }));
  },
  arrange(ids, cells) {
    if (!ids.length) return;
    set(({ windows }) => {
      const first = nextLayer(windows);
      return {
        desktopSnapshot: [],
        windows: windows.map((w) => {
          const i = ids.indexOf(w.id);
          if (i < 0 || !cells[i]) return w.id === "powertoys" ? { ...w, hidden: true } : w;
          return { ...w, zone: cells[i], hidden: false, full: false, layer: first + i };
        }),
      };
    });
  },
  restore(layout) {
    if (!layout.length) return;
    set(({ windows }) => {
      const start = nextLayer(windows);
      const next = new Map(
        layout.map(({ section, ...saved }, index) => {
          const previous = windows.find((w) => w.id === saved.id);
          const intent = section ? { section } : (previous?.intent ?? {});
          const revision = (previous?.revision ?? 0) + (section ? 1 : 0);
          return [
            saved.id,
            { ...saved, full: saved.full, hidden: false, layer: start + index, intent, revision },
          ];
        }),
      );
      // 保留原节点顺序和运行中的状态。工作区之外的窗口只最小化。
      return {
        desktopSnapshot: [],
        windows: [
          ...windows.map((w) => next.get(w.id) ?? { ...w, hidden: true }),
          ...Array.from(next.values()).filter((w) => !windows.some((item) => item.id === w.id)),
        ],
      };
    });
  },
  open(id, intent) {
    set(({ windows }) => {
      const layer = nextLayer(windows);
      if (windows.some((w) => w.id === id))
        return {
          desktopSnapshot: [],
          windows: windows.map((w) =>
            w.id === id
              ? {
                  ...w,
                  hidden: false,
                  layer,
                  ...(intent ? { intent, revision: w.revision + 1 } : {}),
                }
              : w,
          ),
        };
      return {
        desktopSnapshot: [],
        windows: [
          ...windows,
          {
            id,
            started: Date.now(),
            hidden: false,
            full: false,
            layer,
            revision: 0,
            intent: intent ?? {},
          },
        ],
      };
    });
  },
  focus(id) {
    if (foreground(get().windows)?.id !== id) get().open(id);
  },
  minimize(id) {
    set(({ windows }) => ({
      windows: windows.map((w) => (w.id === id ? { ...w, hidden: true } : w)),
    }));
  },
  close(id) {
    set(({ windows, pointer, desktopSnapshot, recent }) => ({
      recent: windows.some((w) => w.id === id)
        ? [id, ...recent.filter((r) => r !== id)].slice(0, 12)
        : recent,
      desktopSnapshot: desktopSnapshot.filter((value) => value !== id),
      windows: windows.filter((w) => w.id !== id),
      pointer: id === "powertoys" ? "off" : pointer,
    }));
  },
  maximize(id) {
    set(({ windows }) => ({
      desktopSnapshot: [],
      windows: windows.map((w) =>
        w.id === id ? { ...w, full: !w.full, hidden: false, layer: nextLayer(windows) } : w,
      ),
    }));
  },
  cycle(direction) {
    const visible = get().windows.filter((w) => !w.hidden);
    const active = foreground(visible);
    if (!active || visible.length < 2) return;
    const index = (visible.indexOf(active) + direction + visible.length) % visible.length;
    const target = visible[index];
    if (target) get().focus(target.id);
  },
  reveal() {
    set(({ windows, desktopSnapshot }) => {
      const visible = windows.filter((w) => !w.hidden);
      if (!visible.length) {
        if (!desktopSnapshot.length) return {};
        const restore = new Set(desktopSnapshot);
        return {
          desktopSnapshot: [],
          windows: windows.map((w) => (restore.has(w.id) ? { ...w, hidden: false } : w)),
        };
      }
      return {
        desktopSnapshot: visible.map((w) => w.id),
        windows: windows.map((w) => (w.hidden ? w : { ...w, hidden: true })),
      };
    });
  },
  clear() {
    set({ windows: [], recent: [], desktopSnapshot: [], pointer: "off" });
  },
}));

export function fitBounds(rect: Bounds, width: number, height: number): Bounds {
  const w = Math.min(width, Math.max(340, rect.width));
  const h = Math.min(height, Math.max(280, rect.height));
  return {
    width: w,
    height: h,
    x: Math.max(0, Math.min(width - w, rect.x)),
    y: Math.max(0, Math.min(height - h, rect.y)),
  };
}

export function defaultBounds(id: string, width: number, height: number, offset: number) {
  const [w, h] =
    id === "devtoys" || id === "powertoys" || id === "freellm"
      ? [1060, 710]
      : id === "market"
        ? [942, 662]
        : id === "publish"
          ? [800, 660]
          : id === "calculator"
            ? [364, 536]
            : id === "focus"
              ? [440, 508]
              : id === "settings"
                ? [760, 620]
                : id === "calendar"
                  ? [716, 583]
                  : [746, 544];
  const fitW = Math.min(w ?? 720, width - 32);
  const fitH = Math.min(h ?? 540, height - 32);
  const shift = (offset % 5) * 22;
  return fitBounds(
    { width: fitW, height: fitH, x: (width - fitW) / 2 + shift, y: (height - fitH) / 2 + shift },
    width,
    height,
  );
}
