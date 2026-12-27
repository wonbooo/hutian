"use client";

import { Check, ChevronRight, Keyboard, LockKeyhole, RotateCcw, Search } from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type Binding, type Group, groups, keyNames, keyText } from "@/lib/keyboard";
import { cn } from "@/lib/utils";
import { useKeyboard } from "./keyboard";
import { useDesktop } from "./state";

type Reference = {
  group: Group;
  label: string;
  hint: string;
  key: string;
  terms?: string;
};
const fixed: Reference[] = [
  {
    group: "desktop",
    label: "选择桌面图标",
    hint: "图标获得焦点时 · Home / End 跳到首尾",
    key: "↑ ↓ ← →",
  },
  { group: "desktop", label: "选择搜索结果", hint: "桌面搜索", key: "↑ ↓" },
  { group: "desktop", label: "打开选中的项目", hint: "桌面图标或搜索结果", key: "Enter" },
  { group: "desktop", label: "关闭弹窗或退出指针效果", hint: "优先关闭当前弹窗", key: "Esc" },
  { group: "assistant", label: "发送问题", hint: "在提问框内", key: "Enter" },
  { group: "assistant", label: "插入换行", hint: "在提问框内", key: "Shift+Enter" },
  { group: "assistant", label: "停止生成", hint: "正在生成时保留已收到的内容", key: "Esc" },
  { group: "toolbox", label: "在开发工具箱主页识别文本", hint: "在输入框外粘贴", key: "Mod+V" },
  { group: "toolbox", label: "在文本输入区重新运行", hint: "文本工具", key: "Mod+Enter" },
];

function normalize(term: string) {
  return term
    .toLowerCase()
    .replace(/cmd|command|control|⌘/g, "ctrl")
    .replace(/option|⌥/g, "alt")
    .replace(/[\s+]/g, "");
}

export function ShortcutPanel() {
  const { bindings, edit, reset, mac, temporary, customized } = useKeyboard();
  const { data } = useDesktop();
  const [term, search] = useState("");
  const [group, select] = useState("all");
  const list = useRef<HTMLDivElement>(null);
  const filter = useRef<HTMLInputElement>(null);
  const has = (id: string) =>
    data.apps.some((app) => app.id === id && app.installed && !app.installed.removed);
  const categories = Object.entries(groups).filter(([id]) => bindings.some((b) => b.group === id));
  const choices = [["all", "全部"], ...categories, ["changed", "已更改"]];
  const references = fixed.filter(
    (item) =>
      (item.group !== "assistant" || has("freellm")) &&
      (item.group !== "toolbox" ||
        has("devtoys") ||
        (has("powertoys") && item.key === "Mod+Enter")),
  );
  const rows: (Binding | Reference)[] = [
    ...bindings.filter((b) => b.key),
    ...references,
    ...bindings.filter((b) => !b.key),
  ];
  const words = term
    .trim()
    .replace(/\s*\+\s*/g, "+")
    .split(/\s+/)
    .map(normalize);
  const shown = rows.filter((item) => {
    if (
      group === "changed"
        ? !("changed" in item && item.changed)
        : group !== "all" && item.group !== group
    )
      return false;
    const text = normalize(
      [groups[item.group], item.label, item.hint, item.terms, keyText(item.key)].join(" "),
    );
    return words.every((word) => text.includes(word));
  });
  function navigate(event: KeyboardEvent<HTMLElement>) {
    if (
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const inSearch = event.currentTarget === filter.current;
    if (
      !(inSearch ? ["ArrowDown", "Enter"] : ["ArrowDown", "ArrowUp", "Home", "End"]).includes(
        event.key,
      )
    )
      return;
    const items = Array.from(list.current?.querySelectorAll<HTMLElement>("[data-action]") ?? []);
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(event.currentTarget);
    if (event.key === "Enter") {
      if (!event.repeat) items[0]?.click();
    } else if (event.key === "Home") items[0]?.focus();
    else if (event.key === "End") items.at(-1)?.focus();
    else if (event.key === "ArrowUp" && index === 0) filter.current?.focus();
    else items[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
  }
  function top() {
    if (list.current) list.current.scrollTop = 0;
  }
  return (
    <div className="@container/keys flex h-full min-h-0 flex-col">
      <div className="mb-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
        <Keyboard className="size-5 shrink-0 text-brand" />
        <h3 className="mr-auto font-semibold">键盘快捷键</h3>
        <Button
          variant="ghost"
          size="sm"
          disabled={!customized}
          className="text-hint"
          onClick={reset}
        >
          <RotateCcw />
          恢复全部默认
        </Button>
        <p className={cn("w-full text-xs leading-5 text-hint", temporary && "text-amber-700")}>
          {temporary
            ? "本机存储不可用，设置仅在当前页面生效。"
            : "点击操作或用 ↑ ↓ 选择，按 Enter 改键。仅在壶天内生效，按账号保存在本机。"}
        </p>
      </div>
      <label className="relative block shrink-0">
        <Search className="absolute top-3 left-3.5 size-4 text-hint" />
        <input
          type="search"
          aria-label="查找快捷键"
          ref={filter}
          onKeyDown={navigate}
          data-keyboard-focus=""
          className="entry-field h-10 pl-10"
          value={term}
          autoComplete="off"
          onChange={(e) => {
            search(e.target.value);
            top();
          }}
          placeholder="搜索操作、应用或组合键，如 Ctrl+K"
        />
      </label>
      <div className="flex shrink-0 flex-wrap items-center gap-1 py-3">
        {choices.map(
          ([id, title]) =>
            id && (
              <Button
                key={id}
                variant="ghost"
                size="sm"
                aria-pressed={id === group}
                className={cn(
                  "rounded-lg px-2 text-xs text-hint @lg/keys:px-2.5 @lg/keys:text-[13px]",
                  group === id && "bg-breeze text-brand hover:bg-breeze hover:text-brand",
                )}
                onClick={() => {
                  select(id);
                  top();
                }}
              >
                {title}
              </Button>
            ),
        )}
        <span className="ml-auto pr-1 text-xs text-hint tabular-nums">{shown.length} 项</span>
      </div>
      <div
        ref={list}
        className="min-h-36 flex-1 overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white"
      >
        <div className="divide-y divide-slate-100">
          {shown.map((item) => {
            const custom = "id" in item;
            const hint = `${groups[item.group]} · ${item.hint}`;
            const keys = item.key ? keyNames(item.key, mac) : [];
            const content = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-5 font-medium wrap-anywhere @md/keys:text-sm">
                    {item.label}
                    {custom && item.changed && (
                      <Check
                        aria-label="已更改"
                        className="ml-1.5 inline-block size-3.5 text-brand"
                      />
                    )}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-hint @md/keys:text-xs">
                    {hint}
                  </span>
                </span>
                <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                  {keys.length ? (
                    keys.map((key) => (
                      <kbd
                        key={key}
                        className="min-w-5 rounded-md border border-b-2 border-slate-200 bg-slate-50 px-1 py-0.5 text-center font-sans text-[11px] font-medium text-slate-700 group-hover:border-blue-200 @md/keys:min-w-6 @md/keys:px-1.5 @md/keys:text-xs"
                      >
                        {key}
                      </kbd>
                    ))
                  ) : (
                    <span className="text-xs text-hint">
                      {custom && item.defaultKey ? "已停用" : "未设置"}
                    </span>
                  )}
                </span>
              </>
            );
            const common = "flex w-full items-center gap-2 px-3 py-2.5 text-left @md/keys:px-4";
            return custom ? (
              <button
                key={item.id}
                type="button"
                data-action={item.id}
                onKeyDown={navigate}
                aria-label={`设置快捷键 · ${item.label}，${keyText(item.key, mac) || "无快捷键"}`}
                className={cn(
                  common,
                  "group transition hover:bg-blue-50/60 focus-visible:bg-breeze focus-visible:outline-brand focus-visible:-outline-offset-2",
                )}
                onClick={() => edit(item.id)}
              >
                {content}
                <ChevronRight className="size-3.5 shrink-0 text-slate-400 group-hover:text-brand" />
              </button>
            ) : (
              <div className={common} key={item.label}>
                {content}
                <LockKeyhole className="size-3.5 shrink-0 text-slate-400" aria-label="固定按键" />
              </div>
            );
          })}
        </div>
        {!shown.length && (
          <div className="px-4 py-8 text-center text-sm text-hint">
            <p>{group === "changed" && !term ? "还没有更改快捷键" : "没有匹配的快捷键"}</p>
            <Button
              variant="link"
              onClick={() => {
                select("all");
                search("");
              }}
            >
              查看全部
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
