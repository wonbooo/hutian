import { type CatalogApp, installedApps, kinds, systemApps } from "./market";
import { bySuite, isToolbox, type ToolId } from "./tools/catalog";

const desktop = [
  ["search", "桌面搜索", "Mod+KeyK", "搜索应用、工具和服务"],
  ["help", "快捷键设置", "Mod+Slash", "查找、修改或停用快捷键"],
  ["reveal", "显示桌面 / 恢复窗口", "Alt+Shift+KeyD", "保留原来已最小化的窗口"],
  ["reopen", "重新打开已关闭的窗口", "Alt+Shift+KeyY", "恢复最近关闭的应用，不带入临时输入"],
  ["add", "添加应用", null, "安装软件、注册服务或上传应用"],
] as const;

const windows = [
  ["next", "下一个窗口", "Alt+Shift+BracketRight", "按打开顺序切换可见窗口"],
  ["previous", "上一个窗口", "Alt+Shift+BracketLeft", "按打开顺序反向切换"],
  ["left", "当前窗口靠左", "Alt+Shift+ArrowLeft", "宽屏 · 左半屏"],
  ["right", "当前窗口靠右", "Alt+Shift+ArrowRight", "宽屏 · 右半屏"],
  ["maximize", "最大化 / 还原", "Alt+Shift+ArrowUp", "宽屏 · 当前窗口"],
  ["minimize", "最小化当前窗口", "Alt+Shift+ArrowDown", "可从应用栏恢复"],
  ["pin", "切换窗口置顶", "Alt+Shift+KeyT", "宽屏 · 当前窗口"],
  ["close", "关闭当前窗口", "Alt+Shift+KeyW", "关闭前需要确认"],
] as const;

const assistant = [
  ["chat.new", "新建对话", "Alt+Shift+KeyN", "保留未发送的草稿"],
  ["chat.focus", "聚焦提问框", "Alt+Shift+KeyI", "继续输入问题"],
  ["chat.save", "保存对话到本机", "Mod+KeyS", "仅保存已发送的问题和回答"],
  ["chat.copy", "复制最近的回答", "Alt+Shift+KeyC", "复制原始文本"],
  ["chat.retry", "重新回答", "Alt+Shift+KeyR", "使用当前模型重试上一条问题"],
] as const;
const toolbox = [
  ["tools.search", "搜索工具", "Alt+Shift+KeyF", "在当前工具箱内搜索"],
  ["tools.home", "返回工具主页", "Alt+Shift+KeyH", "保留各个工具的输入"],
  ["tools.star", "收藏 / 取消收藏", "Alt+Shift+KeyU", "当前打开的工具"],
] as const;

const appDefaults = new Map([
  ["settings", "Alt+Shift+KeyS"],
  ["launchpad", "Alt+Shift+KeyL"],
  ["market", "Alt+Shift+KeyB"],
  ["monitor", "Alt+Shift+KeyM"],
  ["freellm", "Alt+Shift+KeyA"],
  ["devtoys", "Alt+Shift+KeyV"],
  ["powertoys", "Alt+Shift+KeyE"],
]);
const toolDefaults = new Map<ToolId, string>([
  ["json", "Alt+Shift+KeyJ"],
  ["qr", "Alt+Shift+KeyQ"],
  ["picker", "Alt+Shift+KeyP"],
  ["ocr", "Alt+Shift+KeyO"],
]);

export const groups = {
  desktop: "桌面",
  window: "窗口",
  assistant: "FreeLLM",
  toolbox: "工具箱",
  app: "应用",
  tool: "单个工具",
} as const;
export type Group = keyof typeof groups;
type Action = (typeof desktop | typeof windows | typeof assistant | typeof toolbox)[number];
export type LocalAction = (typeof assistant | typeof toolbox)[number][0];
export type ActionId = Action[0] | `app:${string}` | `tool:${ToolId}`;
export type Shortcut = {
  id: ActionId;
  group: Group;
  label: string;
  hint: string;
  defaultKey: string | null;
  terms?: string;
  launch?: { id: string; section?: ToolId };
};
export type Binding = Shortcut & { key: string | null; changed: boolean };
export type Preferences = Record<string, string | null>;

export function shortcutsFor(apps: CatalogApp[]) {
  const local = installedApps(apps);
  const list: Shortcut[] = [];
  function add(group: Group, actions: readonly Action[]) {
    for (const [id, label, defaultKey, hint] of actions)
      list.push({ id, group, label, defaultKey, hint });
  }
  add("desktop", desktop);
  add("window", windows);
  if (local.some((app) => app.id === "freellm")) add("assistant", assistant);
  if (local.some((app) => isToolbox(app.id))) add("toolbox", toolbox);
  function launch(id: string, name: string, hint: string) {
    list.push({
      id: `app:${id}`,
      group: "app",
      label: `打开${name}`,
      hint,
      terms: id,
      defaultKey: appDefaults.get(id) ?? null,
      launch: { id },
    });
  }
  for (const [id, app] of Object.entries(systemApps)) launch(id, app.name, "系统应用");
  for (const app of local) launch(app.id, app.name, kinds[app.kind]);
  for (const app of local) {
    if (!isToolbox(app.id)) continue;
    for (const t of bySuite[app.id]) {
      list.push({
        id: `tool:${t.id}`,
        group: "tool",
        label: t.name,
        hint: `${app.name} · ${t.group}`,
        terms: `${t.id} ${t.aliases}`,
        defaultKey: toolDefaults.get(t.id) ?? null,
        launch: { id: app.id, section: t.id },
      });
    }
  }
  return list;
}

const symbols = new Map([
  ["ArrowUp", "↑"],
  ["ArrowDown", "↓"],
  ["ArrowLeft", "←"],
  ["ArrowRight", "→"],
  ["BracketLeft", "["],
  ["BracketRight", "]"],
  ["Backquote", "`"],
  ["Backslash", "\\"],
  ["Comma", ","],
  ["Period", "."],
  ["Semicolon", ";"],
  ["Quote", "'"],
  ["Slash", "/"],
  ["Minus", "-"],
  ["Equal", "="],
]);

export function keyNames(key: string, mac = false) {
  return key.split("+").map((part) => {
    if (part === "Mod") return mac ? "⌘" : "Ctrl";
    if (part === "Alt" && mac) return "⌥";
    return symbols.get(part) ?? part.replace(/^(?:Key|Digit)/, "");
  });
}

export function keyText(key: string | null | undefined, mac = false) {
  return key ? keyNames(key, mac).join(" + ") : "";
}

export function ariaKey(key: string | null | undefined, mac = false) {
  if (!key) return undefined;
  return key
    .split("+")
    .map((part) => {
      if (part === "Mod") return mac ? "Meta" : "Control";
      if (part.startsWith("Arrow")) return part;
      return symbols.get(part) ?? part.replace(/^(?:Key|Digit)/, "");
    })
    .join("+");
}

type KeyEvent = Pick<
  KeyboardEvent,
  "code" | "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "getModifierState"
>;

// 以物理键位匹配，兼容组合键产生的标点变化和不同输入法。只接受一个主键。
export function chordOf(e: KeyEvent) {
  if (
    (e.ctrlKey && e.metaKey) ||
    e.getModifierState("AltGraph") ||
    e.key === "Dead" ||
    e.key === "Process"
  )
    return "";
  if (/^(?:Alt|Control|Shift|Meta)(Left|Right)?$/.test(e.code)) return "";
  const code = e.code || (/^[a-z]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.key);
  return [
    e.ctrlKey || e.metaKey ? "Mod" : "",
    e.altKey ? "Alt" : "",
    e.shiftKey ? "Shift" : "",
    code,
  ]
    .filter(Boolean)
    .join("+");
}

export function chordProblem(key: string, id: string) {
  const parts = key.split("+");
  const code = parts.pop() ?? "";
  const modifiers = parts.join("+");
  if (!/^(?:Key[A-Z]|Digit[0-9])$/.test(code) && !symbols.has(code))
    return "请选择字母、数字、方向键或标点键作为主键。";
  if (!modifiers.includes("Mod") && modifiers !== "Alt+Shift")
    return "请搭配 Ctrl、⌘ 或 Alt + Shift，避免影响正常输入。";
  // 保留编辑、浏览器标签页、导航、缩放和开发者工具等常用组合键。
  if (modifiers === "Alt+Shift" || modifiers === "Mod+Alt" || modifiers === "Mod+Alt+Shift")
    return "";
  if (modifiers === "Mod") {
    if (code === "KeyK" || code === "Slash" || code === "Backquote" || code === "Semicolon")
      return "";
    if (code === "KeyS" && id === "chat.save") return "";
  }
  if (modifiers === "Mod+Shift" && /^(?:Key[EFKUX]|Slash|Backquote|Semicolon)$/.test(code))
    return "";
  return "这个组合键可能与浏览器或编辑快捷键冲突，请换用 Alt + Shift 加字母或数字。";
}

// 不从本地存储执行命令。移除的应用保留键位，重新安装后才加入可执行列表。
const localActions = new Set<string>([...assistant, ...toolbox].map(([id]) => id));
export function isLocalAction(id: ActionId): id is LocalAction {
  return localActions.has(id);
}
const actionIds = new Set<string>(
  [...desktop, ...windows, ...assistant, ...toolbox].map(([id]) => id),
);
export function parsePreferences(raw: string | null): Preferences {
  const saved: Preferences = {};
  if (!raw || raw.length > 100000) return saved;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [id, key] of Object.entries(parsed)) {
        if (!actionIds.has(id) && !/^(app|tool):[\w.-]{1,128}$/.test(id)) continue;
        if (key === null || (typeof key === "string" && key.length < 40 && !chordProblem(key, id)))
          saved[id] = key;
      }
    }
  } catch {
    // 损坏的本地设置不阻止桌面启动。
  }
  return saved;
}

export function resolveBindings(list: Shortcut[], preferences: Preferences) {
  const taken = new Map<string, Binding>();
  const bindings = list.map(
    (item): Binding => ({
      ...item,
      key: Object.hasOwn(preferences, item.id) ? (preferences[item.id] ?? null) : item.defaultKey,
      changed: Object.hasOwn(preferences, item.id),
    }),
  );
  // 应用重新安装或新增默认按键时，已有的自定义选择优先。一次按键至多执行一项操作。
  for (const changed of [true, false]) {
    for (const item of bindings) {
      if (item.changed !== changed || !item.key) continue;
      if (taken.has(item.key)) {
        item.key = null;
        item.changed = true;
      } else taken.set(item.key, item);
    }
  }
  return { bindings, taken, byId: new Map(bindings.map((item) => [item.id, item])) };
}

export function updatePreferences(
  preferences: Preferences,
  item: Shortcut,
  key: string | null,
): Preferences {
  const next = { ...preferences };
  if (key) {
    for (const [id, value] of Object.entries(next)) {
      if (value === key && id !== item.id) next[id] = null;
    }
  }
  if (item.defaultKey === key) delete next[item.id];
  else next[item.id] = key;
  return next;
}
