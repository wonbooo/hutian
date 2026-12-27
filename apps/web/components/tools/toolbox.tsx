"use client";

import {
  ArrowLeft,
  ChevronRight,
  Clock3,
  Grid2X2,
  Keyboard,
  LockKeyhole,
  Search,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { focusForeground, useAppKeys, useKeyboard } from "@/components/desktop/keyboard";
import { useDesktop } from "@/components/desktop/state";
import type { WindowState } from "@/components/desktop/windows";
import { Button } from "@/components/ui/button";
import {
  bySuite,
  detectText,
  searchTools,
  type Tool,
  type ToolboxId,
  type ToolId,
} from "@/lib/tools/catalog";
import { forms } from "@/lib/tools/forms";
import { starKey } from "@/lib/tools/preferences";
import { cn } from "@/lib/utils";
import { Illustration, ToolIcon } from "./art";
import { Hint, PasteButton, Wait } from "./shared";
import { TextWorkbench } from "./text-workbench";

const loading = () => <Wait>正在载入工具…</Wait>;
const Markdown = dynamic(() => import("./markdown"), { loading });
const ImageTools = dynamic(() => import("./image-tools"), { loading });
const FileTools = dynamic(() => import("./file-tools"), { loading });
const DesktopTools = dynamic(() => import("./desktop-tools"), { loading });

type Page = { id: ToolId; initial?: string; file?: File; version: number; sourceRevision?: number };
function ToolView({ page, active }: { page: Page; active: boolean }) {
  const { id, initial, file } = page;
  const spec = forms[id];
  if (spec) return <TextWorkbench id={id} spec={spec} initial={initial} initialFile={file} />;
  switch (id) {
    case "markdown":
      return <Markdown initial={initial} />;
    case "zones":
    case "workspace":
    case "pin":
    case "awake":
    case "mouse":
    case "shortcuts":
      return <DesktopTools id={id} />;
    case "peek":
    case "rename":
      return <FileTools id={id} initial={file} />;
    case "picker":
    case "qr":
    case "image64":
    case "convert":
    case "resize":
    case "vision":
    case "ruler":
    case "annotate":
    case "ocr":
      return <ImageTools id={id} active={active} initial={initial} file={file} />;
    default:
      return null;
  }
}
const popular: Record<ToolboxId, ToolId[]> = {
  devtoys: ["json", "timestamp", "base64", "diff", "regex", "qr"],
  powertoys: ["zones", "rename", "picker", "ocr", "resize", "paste"],
};
function readPreferences(key: string, tools: readonly Tool[]) {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(parsed)) return tools.filter((t) => parsed.includes(t.id)).map((t) => t.id);
  } catch {
    /* 不允许本地存储时，收藏仍能在当前窗口使用。 */
  }
  return [];
}
function groups(tools: readonly Tool[]) {
  return Array.from(new Set(tools.map((t) => t.group))).map((group) => ({
    group,
    list: tools.filter((t) => t.group === group),
  }));
}
export default function Toolbox({
  suite,
  item,
  active,
}: {
  suite: ToolboxId;
  item: WindowState;
  active: boolean;
}) {
  const { data, open, notify, confirm } = useDesktop();
  const { edit, label } = useKeyboard();
  const desktopSearch = useRef<HTMLInputElement>(null);
  const mobileSearch = useRef<HTMLInputElement>(null);
  const tools = bySuite[suite];
  const dev = suite === "devtoys";
  const key = starKey(data.viewer.id, suite);
  const [stars, star] = useState<ToolId[]>(() => readPreferences(key, tools));
  const [recent, remember] = useState<ToolId[]>([]);
  const [query, search] = useState("");
  const [paste, setPaste] = useState("");
  const [smart, setSmart] = useState(false);
  const [pages, visit] = useState<Page[]>([]);
  const main = useRef<HTMLDivElement>(null);

  const username = dev ? "开发工具箱" : "效率工具箱";
  const current = tools.find((t) => t.id === item.intent.section);
  const rec = toolsFor(detectText(paste));
  const matches = searchTools(tools, query);
  const listing = groups(matches);
  const favorites = toolsFor(stars);
  const featured = favorites.length ? favorites : toolsFor(popular[suite]);
  const sections = groups(tools.filter((t) => !featured.includes(t)));
  const starSelected = !!current && stars.includes(current.id);
  const previous = pages.find((p) => p.id === current?.id);
  const incoming = item.intent.localInput;
  const fromFiles = incoming && previous?.sourceRevision !== item.revision;
  // 「收纳」无法判断工具箱有哪些后台草稿。仅首次进入和只读速览自动打开文件。
  const pending: Page | undefined =
    current && (!previous || fromFiles)
      ? {
          id: current.id,
          version: (previous?.version ?? -1) + 1,
          initial: incoming?.text,
          file: incoming?.file,
          sourceRevision: item.revision,
        }
      : undefined;
  if (pending && (!previous || pending.id === "peek"))
    visit([...pages.filter((p) => p.id !== pending.id), pending]);
  if (current && current.id !== recent[0])
    remember([current.id, ...recent.filter((id) => id !== current.id)].slice(0, 5));
  useEffect(() => {
    if (!active || !dev || current || smart) return;
    function pasteText(e: ClipboardEvent) {
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,[contenteditable]"))
        return;
      const text = e.clipboardData?.getData("text/plain");
      if (text) {
        e.preventDefault();
        setSmart(true);
        setPaste(text);
      }
    }
    window.addEventListener("paste", pasteText);
    return () => window.removeEventListener("paste", pasteText);
  }, [active, dev, current, smart]);
  useEffect(() => {
    // 首次快捷键启动时，外层窗口可能先于按需加载的工具箱获得焦点。
    if (active && document.activeElement?.getAttribute("data-window-id") === item.id)
      focusForeground();
  }, [active, item.id]);
  const lastIntent = useRef(item.revision);
  useEffect(() => {
    if (lastIntent.current !== item.revision) main.current?.scrollTo({ top: 0 });
    lastIntent.current = item.revision;
  }, [item.revision]);
  function toolsFor(ids: ToolId[]) {
    return ids.flatMap((id) => tools.filter((t) => t.id === id));
  }
  function go(id?: ToolId, provided?: string) {
    const initial = provided ?? (smart && id && rec.some((t) => t.id === id) ? paste : undefined);
    const activate = () => {
      if (initial)
        visit((prev) => [
          ...prev.filter((p) => p.id !== id),
          { id: id ?? "text", initial, version: (prev.find((p) => p.id === id)?.version ?? 0) + 1 },
        ]);
      open(item.id, { section: id ?? "home" });
      search("");
      setSmart(false);
      setPaste("");
    };
    if (initial && pages.some((p) => p.id === id)) {
      confirm({
        title: "使用粘贴的内容？",
        body: "会替换这个工具里当前的输入内容。",
        label: "替换并打开",
        onAccept: activate,
      });
    } else activate();
  }
  function toggle() {
    if (!current) return;
    const next = starSelected ? stars.filter((id) => id !== current.id) : [...stars, current.id];
    star(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      notify("浏览器未允许本地存储，收藏只保留到关闭窗口。");
    }
  }
  useAppKeys(item.id, {
    "tools.search": () => {
      if (desktopSearch.current?.getClientRects().length) desktopSearch.current.select();
      else {
        if (current) open(item.id, { section: "home" });
        requestAnimationFrame(() => mobileSearch.current?.select());
      }
    },
    "tools.home": () => {
      if (current) open(item.id, { section: "home" });
      search("");
    },
    "tools.star": toggle,
  });
  function findBox(mobile: boolean) {
    return (
      <div className={cn("relative", mobile ? "mb-4 @3xl/suite:hidden" : "mx-3 mt-4 mb-3")}>
        <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-hint" />
        <input
          type="search"
          aria-label="搜索工具"
          title={label("tools.search", "搜索工具")}
          data-keyboard-focus={!current ? "" : undefined}
          ref={mobile ? mobileSearch : desktopSearch}
          placeholder={dev ? "搜索工具，如 JSON" : "搜索工具，如取色"}
          className="entry-field h-9 rounded-xl border-slate-200/90 bg-white py-1 pr-2 pl-9 text-[13px]"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.nativeEvent.isComposing ||
              e.keyCode === 229 ||
              e.altKey ||
              e.shiftKey ||
              e.metaKey ||
              e.ctrlKey
            )
              return;
            if (e.key === "Enter" && matches[0]) {
              e.preventDefault();
              if (!e.repeat) {
                go(matches[0].id);
                focusForeground();
              }
            }
            if (e.key === "Escape" && query) {
              search("");
              e.stopPropagation();
            }
          }}
        />
      </div>
    );
  }
  function cards(items: Tool[], input?: string) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,207px),1fr))] gap-2.5">
        {items.map((t) => (
          <button
            type="button"
            key={t.id}
            aria-label={t.name}
            onClick={() => go(t.id, input)}
            className="group flex min-h-[80px] min-w-0 items-center gap-3 rounded-2xl border border-slate-200/90 bg-white px-3.5 py-3 text-left transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-sm"
          >
            <ToolIcon tool={t} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold group-hover:text-brand">
                {t.name}
              </span>
              <span className="mt-1 block text-xs leading-[1.45] text-hint">{t.hint}</span>
            </span>
          </button>
        ))}
      </div>
    );
  }
  const none = <p className="p-4 text-center text-xs leading-6 text-hint">没有找到匹配的工具</p>;
  const listItem =
    "flex h-9 w-full shrink-0 items-center gap-2.5 rounded-[10px] px-3 text-left text-[13px] text-slate-600 transition hover:bg-slate-200/65";
  const heading = "mb-3 flex items-center gap-2 text-[15px] font-semibold text-ink";
  return (
    <div className="@container/suite flex h-full overflow-hidden bg-white">
      <aside className="hidden h-full w-[208px] shrink-0 flex-col border-r border-slate-200/80 bg-slate-50/95 @3xl/suite:flex">
        {findBox(false)}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-4">
          <button
            type="button"
            className={cn(
              listItem,
              !current && "bg-breeze font-semibold text-brand hover:bg-breeze",
            )}
            onClick={() => go()}
          >
            <Grid2X2 className="size-4" />
            工具主页
          </button>
          {listing.map(({ group, list }) => (
            <div key={group}>
              <div className="mt-4 mb-1 px-3 text-[11px] font-semibold tracking-wide text-hint">
                {group}
              </div>
              {list.map((t) => (
                <button
                  type="button"
                  key={t.id}
                  aria-current={current?.id === t.id ? "page" : undefined}
                  onClick={() => go(t.id)}
                  className={cn(
                    listItem,
                    current?.id === t.id && "bg-breeze font-semibold text-brand hover:bg-breeze",
                  )}
                >
                  <ToolIcon tool={t} small />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  {stars.includes(t.id) && (
                    <Star className="size-3 fill-amber-400 text-amber-400" />
                  )}
                </button>
              ))}
            </div>
          ))}
          {!matches.length && none}
        </div>
        <div className="flex items-center gap-1.5 border-t border-slate-200/70 px-4 py-3 text-xs text-hint">
          <LockKeyhole className="size-3.5" />
          输入内容在本机处理
        </div>
      </aside>
      <div
        ref={main}
        className="@container/work min-w-0 flex-1 overflow-auto overscroll-contain select-text"
      >
        {!current ? (
          <div className="mx-auto max-w-[1100px] p-4 @lg/work:p-6">
            {findBox(true)}
            {query.trim() ? (
              <>
                <h3 className={heading}>
                  搜索结果<span className="text-xs font-normal text-hint">{matches.length} 项</span>
                </h3>
                {matches.length ? cards(matches) : none}
              </>
            ) : (
              <>
                <div
                  className={cn(
                    "relative isolate flex min-h-36 flex-col items-start justify-center overflow-hidden rounded-[20px] bg-linear-to-br px-6 py-4",
                    dev
                      ? "from-blue-50 via-indigo-50 to-violet-200"
                      : "from-amber-50 via-orange-50 to-orange-200",
                  )}
                >
                  <Illustration dev={dev} />
                  <div className="relative">
                    <p
                      className={cn(
                        "mb-1.5 text-xs font-bold tracking-widest uppercase",
                        dev ? "text-indigo-600" : "text-orange-700",
                      )}
                    >
                      {dev ? "DevToys" : "PowerToys"}{" "}
                      <span className="ml-1 font-normal tracking-normal">
                        · {tools.length} 款工具
                      </span>
                    </p>
                    <h3 className="text-[22px] font-semibold">{username}</h3>
                    {dev ? (
                      <button
                        type="button"
                        className="mt-3 flex items-center gap-1.5 rounded-[10px] bg-indigo-600 px-3 py-2 text-xs font-medium text-white shadow-xs hover:bg-indigo-700"
                        onClick={() => setSmart((v) => !v)}
                      >
                        <Sparkles className="size-3.5" />
                        粘贴内容，匹配工具
                        <ChevronRight className="size-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="mt-3 flex items-center gap-1.5 rounded-[10px] bg-orange-600 px-3 py-2 text-xs font-medium text-white hover:bg-orange-700"
                        onClick={() => go("shortcuts")}
                      >
                        查看桌面快捷键
                        <ChevronRight className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {dev && smart && (
                  <div className="mt-3 space-y-3 rounded-2xl border border-indigo-100 bg-slate-50 p-3.5">
                    <div className="flex items-center gap-1.5">
                      <span className="mr-auto text-sm font-medium">识别内容</span>
                      <PasteButton onText={setPaste} />
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="取消识别"
                        onClick={() => {
                          setSmart(false);
                          setPaste("");
                        }}
                      >
                        <X />
                      </Button>
                    </div>
                    <textarea
                      aria-label="待识别内容"
                      value={paste}
                      rows={3}
                      onChange={(e) => setPaste(e.target.value)}
                      placeholder="粘贴 JSON、时间戳、网址或其他文本…"
                      className="entry-field resize-y font-mono"
                      spellCheck={false}
                    />
                    {paste && <section aria-label="推荐工具">{cards(rec, paste)}</section>}
                  </div>
                )}
                {!!recent.length && (
                  <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-hint">
                    <Clock3 className="size-3.5" />
                    最近使用
                    {toolsFor(recent).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-slate-700 hover:bg-breeze hover:text-brand"
                        onClick={() => go(t.id)}
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-6">
                  <h4 className={heading}>
                    {favorites.length ? (
                      <>
                        <Star className="size-4 fill-amber-400 text-amber-400" />
                        我的收藏
                      </>
                    ) : (
                      "常用工具"
                    )}
                  </h4>
                  {cards(featured)}
                </div>
                {sections.map(({ group, list }) => (
                  <div key={group} className="mt-6">
                    <h4 className={heading}>
                      {group}
                      <span className="text-xs font-normal text-slate-400">{list.length}</span>
                    </h4>
                    {cards(list)}
                  </div>
                ))}
                <div className="mt-6">
                  <Hint>
                    点击工具右上角的星标即可收藏。收藏保存在本机，关闭窗口会清除工具中的输入内容。
                  </Hint>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="sticky top-0 z-10 flex min-h-[72px] items-center gap-2.5 border-b border-slate-100 bg-white/95 px-3 py-3 backdrop-blur @lg/work:gap-3 @lg/work:px-5">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => go()}
              aria-label="返回工具主页"
              title={label("tools.home", "返回工具主页")}
            >
              <ArrowLeft />
            </Button>
            <ToolIcon tool={current} />
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold">{current.name}</h3>
              <p className="mt-0.5 text-xs text-hint">{current.hint}</p>
            </div>
            <Button
              size="icon"
              variant="ghost"
              aria-label="设置工具快捷键"
              title={label(`tool:${current.id}`, "设置工具快捷键")}
              onClick={() => edit(`tool:${current.id}`)}
              className="text-hint"
            >
              <Keyboard />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label={starSelected ? "取消收藏" : "收藏工具"}
              aria-pressed={starSelected}
              title={label("tools.star", starSelected ? "取消收藏" : "收藏工具")}
              onClick={toggle}
            >
              <Star
                className={cn(
                  "size-[18px]",
                  starSelected ? "fill-amber-400 text-amber-400" : "text-hint",
                )}
              />
            </Button>
          </div>
        )}
        {pages.map((p) => (
          <div
            key={p.id + p.version}
            data-tool={p.id}
            hidden={p.id !== current?.id}
            className="mx-auto w-full max-w-[1300px] p-3.5 @lg/work:p-5"
          >
            {pending?.id === p.id && incoming && (
              <div
                role="status"
                className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"
              >
                <p className="min-w-0 flex-1 basis-60 wrap-anywhere">
                  用「{incoming.file.name}」替换当前输入？收纳中的原文件会保留。
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => open(item.id, { section: p.id })}
                >
                  保留草稿
                </Button>
                <Button
                  size="sm"
                  onClick={() => visit([...pages.filter((page) => page.id !== p.id), pending])}
                >
                  替换并打开
                </Button>
              </div>
            )}
            <ToolView page={p} active={active && p.id === current?.id} />
          </div>
        ))}
      </div>
    </div>
  );
}
