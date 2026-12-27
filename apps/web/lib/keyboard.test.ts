import { expect, test } from "vitest";
import {
  ariaKey,
  chordOf,
  chordProblem,
  keyText,
  parsePreferences,
  resolveBindings,
  shortcutsFor,
  updatePreferences,
} from "./keyboard";
import type { CatalogApp } from "./market";
import { developerTools, efficiencyTools } from "./tools/catalog";

function installed(id: string, removed = false): CatalogApp {
  const release = { version: "1", digest: "", url: null, bytes: 0, format: null };
  return {
    id,
    name: id,
    description: "",
    kind: id === "server" ? "node" : "native",
    icon: "planet",
    category: "工具",
    author: "",
    owned: true,
    official: false,
    listed: true,
    isPublic: false,
    latest: release,
    installed: { ...release, position: 1, pinned: false, removed },
  };
}
const apps = ["devtoys", "powertoys", "freellm", "server"].map((id) => installed(id));
const all = shortcutsFor(apps);

test("默认按键均有效且唯一，每个已安装应用和工具都有入口", () => {
  const { bindings, byId, taken } = resolveBindings(all, {});
  expect(bindings.length).toBe(byId.size);
  expect(taken.size).toBe(all.filter((item) => item.defaultKey).length);
  for (const [key, item] of taken) expect(chordProblem(key, item.id)).toBe("");
  for (const tool of [...developerTools, ...efficiencyTools])
    expect(byId.get(`tool:${tool.id}`)?.launch?.section).toBe(tool.id);
  expect(byId.get("app:server")?.hint).toBe("Node.js");
  expect(byId.get("help")?.key).toBe("Mod+Slash");
  expect(byId.get("search")?.key).toBe("Mod+KeyK");
  expect(byId.get("left")?.key).toBe("Alt+Shift+ArrowLeft");
  expect(byId.get("pin")?.key).toBe("Alt+Shift+KeyT");
});

test("Ctrl 与 ⌘ 对应同一操作，字母、方向键和移位标点按物理位置识别", () => {
  const event = new KeyboardEvent("keydown", { code: "KeyK", key: "k", ctrlKey: true });
  expect(chordOf(event)).toBe("Mod+KeyK");
  expect(chordOf(new KeyboardEvent("keydown", { key: "K", metaKey: true }))).toBe(chordOf(event));
  expect(
    chordOf(
      new KeyboardEvent("keydown", { code: "BracketLeft", key: "{", shiftKey: true, altKey: true }),
    ),
  ).toBe("Alt+Shift+BracketLeft");
  expect(keyText("Alt+Shift+ArrowRight")).toBe("Alt + Shift + →");
  expect(keyText("Mod+Slash", true)).toBe("⌘ + /");
  expect(keyText("Alt+Shift+Digit8", true)).toBe("⌥ + Shift + 8");
  expect(keyText(null)).toBe("");
  expect(ariaKey("Alt+Shift+ArrowRight")).toBe("Alt+Shift+ArrowRight");
  expect(ariaKey("Mod+Slash", true)).toBe("Meta+/");
  expect(ariaKey(null)).toBeUndefined();
  expect(chordOf(new KeyboardEvent("keydown", { code: "AltLeft", key: "Alt", altKey: true }))).toBe(
    "",
  );
  expect(
    chordOf(
      new KeyboardEvent("keydown", { code: "KeyA", key: "Dead", altKey: true, shiftKey: true }),
    ),
  ).toBe("");
  expect(
    chordOf({
      code: "KeyC",
      key: "c",
      ctrlKey: true,
      metaKey: false,
      altKey: true,
      shiftKey: false,
      getModifierState: (key) => key === "AltGraph",
    }),
  ).toBe("");
});

test("不允许把普通打字、文本编辑、浏览器标签页与固定交互键绑定到命令", () => {
  for (const key of [
    "KeyL",
    "Shift+Digit1",
    "Alt+KeyA",
    "Mod+KeyW",
    "Mod+KeyV",
    "Mod+KeyS",
    "Mod+KeyX",
    "Mod+KeyZ",
    "Mod+KeyA",
    "Mod+Enter",
    "Mod+Shift+KeyT",
    "Alt+Shift+Escape",
    "Alt+F4",
    "Mod+ArrowRight",
    "Tab",
    "Alt+Shift+Shift",
  ])
    expect(chordProblem(key, "search")).toBeTruthy();
  expect(chordProblem("Mod+KeyS", "chat.save")).toBe("");
  expect(chordProblem("Mod+Alt+KeyY", "search")).toBe("");
});

test("损坏、越界、已移除或未安装的本地条目无法触发命令", () => {
  expect(parsePreferences("not JSON")).toEqual({});
  expect(parsePreferences('["Alt+Shift+KeyK"]')).toEqual({});
  const parsed = parsePreferences(
    '{"__proto__":null,"help":[],"search":"Mod+KeyW","pin":null,"tool:json":"Mod+Alt+KeyG","app:server":"Alt+Shift+KeyG","app:unknown":"Mod+Alt+KeyU","other":"Mod+Alt+KeyB"}',
  );
  expect(parsed).toEqual({
    pin: null,
    "tool:json": "Mod+Alt+KeyG",
    "app:server": "Alt+Shift+KeyG",
    "app:unknown": "Mod+Alt+KeyU",
  });
  const { byId, taken } = resolveBindings(
    shortcutsFor([installed("server", true), installed("devtoys", true)]),
    parsed,
  );
  expect(byId.get("pin")?.key).toBeNull();
  expect(byId.get("search")?.key).toBe("Mod+KeyK");
  expect(byId.has("chat.save")).toBe(false);
  expect(byId.has("tools.home")).toBe(false);
  expect(taken.has("Mod+Alt+KeyG")).toBe(false);
  expect(taken.has("Alt+Shift+KeyG")).toBe(false);
  expect(taken.has("Mod+Alt+KeyU")).toBe(false);
  expect(resolveBindings(all, parsed).taken.get("Mod+Alt+KeyG")?.launch).toEqual({
    id: "devtoys",
    section: "json",
  });
});

test("改键不覆盖其他偏好，支持取消绑定、恢复默认和重装后的冲突处理", () => {
  const search = all.find((s) => s.id === "search");
  if (!search) throw new Error("缺少搜索");
  const before = { "app:missing": "Alt+Shift+KeyK", left: null };
  const next = updatePreferences(before, search, "Alt+Shift+KeyK");
  expect(before["app:missing"]).toBe("Alt+Shift+KeyK");
  expect(next).toEqual({ "app:missing": null, search: "Alt+Shift+KeyK", left: null });
  expect(updatePreferences(next, search, null).search).toBeNull();
  expect(updatePreferences(next, search, "Mod+KeyK")).not.toHaveProperty("search");
  const conflict = resolveBindings(all, { search: "Alt+Shift+KeyJ", add: "Alt+Shift+KeyJ" });
  expect(conflict.taken.get("Alt+Shift+KeyJ")?.id).toBe("search");
  expect(conflict.byId.get("tool:json")?.key).toBeNull();
  expect(conflict.byId.get("add")?.key).toBeNull();
});
