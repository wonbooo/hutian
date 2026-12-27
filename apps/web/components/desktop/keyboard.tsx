"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type ActionId,
  ariaKey,
  type Binding,
  chordOf,
  chordProblem,
  isLocalAction,
  keyText,
  type LocalAction,
  type Preferences,
  parsePreferences,
  resolveBindings,
  shortcutsFor,
  updatePreferences,
} from "@/lib/keyboard";

import { shortcutKey } from "@/lib/tools/preferences";
import { useDesktop } from "./state";
import { appBase, foreground, useWindows } from "./windows";

type Handlers = Partial<Record<LocalAction, (triggeredAt: number) => void>> & {
  escape?: () => void;
};
type Popup = "add" | "search";

function readPreferences(key: string) {
  try {
    return parsePreferences(localStorage.getItem(key));
  } catch {
    return {};
  }
}

export function overlayOpen() {
  return !!document.querySelector(
    '[aria-modal="true"], [role="menu"][data-state="open"], [role="alertdialog"]',
  );
}

function tryFocusForeground() {
  if (overlayOpen()) return false;
  const next = document.querySelector<HTMLElement>('[data-window-id][data-active="true"]');
  if (next?.dataset.windowId !== foreground(useWindows.getState().windows)?.id) return false;
  if (!next) {
    document.querySelector<HTMLButtonElement>(".desktop-shortcuts > button")?.focus();
  } else {
    const field = Array.from(next.querySelectorAll<HTMLElement>("[data-keyboard-focus]")).find(
      (node) => node.getClientRects().length > 0,
    );
    (field ?? next).focus({ preventScroll: true });
  }
  return true;
}

export function focusForeground() {
  // 切窗后的下一次按键可能早于下一帧。DOM 还没跟上窗口状态时再等一帧。
  queueMicrotask(() => {
    if (!tryFocusForeground()) requestAnimationFrame(tryFocusForeground);
  });
}

function useBindings(show: (popup: Popup) => void) {
  const { data, open, notify, confirm, requestClose } = useDesktop();
  const storageKey = shortcutKey(data.viewer.id);
  const [preferences, change] = useState<Preferences>(() => readPreferences(storageKey));
  const [editing, edit] = useState<ActionId>();
  const [temporary, setTemporary] = useState(false);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const commands = useMemo(() => shortcutsFor(data.apps), [data.apps]);
  const keys = useMemo(() => resolveBindings(commands, preferences), [commands, preferences]);
  const appHandlers = useRef(new Map<string, Handlers>());
  const register = useCallback((id: string, actions: Handlers) => {
    appHandlers.current.set(id, actions);
    return () => {
      appHandlers.current.delete(id);
    };
  }, []);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      change(readPreferences(storageKey));
      setTemporary(false);
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [storageKey]);

  function persist(next: Preferences) {
    change(next);
    try {
      if (Object.keys(next).length) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
      setTemporary(false);
    } catch {
      setTemporary(true);
      notify("本机存储不可用，快捷键设置仅在当前页面生效。", undefined, true);
    }
  }

  function save(item: Binding, key: string | null) {
    const other = key && keys.taken.get(key);
    if ((other && other.id !== item.id) || (key && chordProblem(key, item.id))) return;
    persist(updatePreferences(preferences, item, key));
    edit(undefined);
  }
  function reset() {
    confirm({
      title: "恢复所有默认快捷键？",
      body: "会清除本机当前账号的全部自定义快捷键，包括暂时移到归墟的应用。",
      label: "恢复默认",
      onAccept: () => persist({}),
    });
  }

  function label(id: ActionId, name?: string) {
    const text = keyText(keys.byId.get(id)?.key, mac);
    return name ? (text ? `${name} · ${text}` : name) : text;
  }

  const keydown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey) return;
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || overlayOpen())
      return;
    const store = useWindows.getState();
    const id = foreground(store.windows)?.id;
    const local = id ? appHandlers.current.get(id) : undefined;
    if (
      event.key === "Escape" &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    ) {
      const off = store.pointer !== "off" ? () => store.setPointer("off") : local?.escape;
      if (off) {
        event.preventDefault();
        if (!event.repeat) off();
      }
      return;
    }
    const command = keys.taken.get(chordOf(event));
    if (!command || (command.group === "window" && !id)) return;
    if (window.innerWidth <= 700 && ["left", "right", "maximize", "pin"].includes(command.id))
      return;
    if (isLocalAction(command.id)) {
      const handler = local?.[command.id];
      if (!handler) return;
      event.preventDefault();
      if (!event.repeat) handler(Date.now());
      return;
    }
    event.preventDefault();
    if (event.repeat) return;
    if (command.launch) {
      const { id, section } = command.launch;
      open(id, section ? { section } : undefined);
      focusForeground();
      return;
    }
    switch (command.id) {
      case "search":
      case "add":
        show(command.id);
        return;
      case "help":
        open("settings", { section: "shortcuts" });
        focusForeground();
        return;
      case "reopen": {
        const last = store.recent.find(
          (candidate) =>
            !store.windows.some((w) => w.id === candidate) &&
            commands.some((c) => c.launch?.id === appBase(candidate)),
        );
        if (!last) {
          notify("没有可以恢复的窗口");
          return;
        }
        useWindows.setState({ recent: store.recent.filter((c) => c !== last) });
        open(last);
        focusForeground();
        return;
      }
      case "reveal":
        store.reveal();
        focusForeground();
        return;
      case "next":
      case "previous":
        store.cycle(command.id === "next" ? 1 : -1);
        focusForeground();
        return;
    }
    if (!id) return;
    switch (command.id) {
      case "left":
      case "right":
        store.place(id, command.id);
        break;
      case "pin":
        store.pin(id);
        break;
      case "maximize":
        store.maximize(id);
        break;
      case "minimize":
        store.minimize(id);
        focusForeground();
        break;
      case "close":
        requestClose(id, true, focusForeground);
    }
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keydown(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  return {
    ...keys,
    aria: (id: ActionId) => ariaKey(keys.byId.get(id)?.key, mac),
    label,
    register,
    edit,
    editing: editing ? keys.byId.get(editing) : undefined,
    save,
    reset,
    mac,
    temporary,
    customized: Object.keys(preferences).length > 0,
  };
}

const KeyboardContext = createContext<ReturnType<typeof useBindings> | null>(null);
export function KeyboardProvider({
  children,
  show,
}: {
  children: ReactNode;
  show: (popup: Popup) => void;
}) {
  const model = useBindings(show);
  return <KeyboardContext.Provider value={model}>{children}</KeyboardContext.Provider>;
}

export function useKeyboard() {
  const context = useContext(KeyboardContext);
  if (!context) throw new Error("缺少桌面快捷键上下文");
  return context;
}

export function useAppKeys(id: string, handlers: Handlers) {
  const { register } = useKeyboard();
  useLayoutEffect(() => register(id, handlers), [register, id, handlers]);
}
