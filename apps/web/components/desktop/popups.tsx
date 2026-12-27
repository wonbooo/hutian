import { useQuery } from "@tanstack/react-query";
import {
  Box,
  Check,
  ChevronRight,
  Cloud,
  CodeXml,
  Plus,
  Search,
  ShoppingBag,
  X,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { entries } from "@/lib/client/storage";
import { evaluateExpression, registeredCommands } from "@/lib/commands";
import { library } from "@/lib/flows";
import { installedApps, isSystemApp, kinds, matches, systemApps } from "@/lib/market";
import { searchMatch } from "@/lib/search";
import { bySuite, searchTools, suites } from "@/lib/tools/catalog";
import { cn } from "@/lib/utils";
import { AppGlyph } from "./icon";
import { focusForeground, overlayOpen, useKeyboard } from "./keyboard";
import { type NameRequest, useDesktop } from "./state";

export function Modal({
  title,
  close,
  children,
  hideTitle = false,
  wide = false,
  initialFocus,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  hideTitle?: boolean;
  wide?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
}) {
  const previous = useRef<HTMLElement>(null);
  return (
    <Dialog.Root
      open
      onOpenChange={(state) => {
        if (!state) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[180] bg-desktop/30 backdrop-blur-[6px]" />
        <Dialog.Content
          aria-modal="true"
          onOpenAutoFocus={(event) => {
            const element = document.activeElement;
            if (element instanceof HTMLElement && element !== document.body)
              previous.current = element;
            if (!initialFocus?.current) return;
            event.preventDefault();
            initialFocus.current.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const before = previous.current;
            // 关闭弹窗时恢复原输入光标，打开新窗口或已移动焦点时不抢回焦点。
            if (
              document.activeElement !== document.body ||
              overlayOpen() ||
              !before?.isConnected ||
              before.closest('[hidden], [data-active="false"]')
            )
              return;
            before.focus({ preventScroll: true });
          }}
          onEscapeKeyDown={(event) => {
            if (event.isComposing || event.keyCode === 229) event.preventDefault();
          }}
          aria-describedby={undefined}
          className={cn(
            "fixed top-1/2 left-1/2 z-[181] max-h-[90dvh] w-[92vw] max-w-md -translate-1/2 overflow-auto rounded-3xl border border-white/90 bg-white/98 p-6 text-ink shadow-window outline-none",
            wide && "max-w-[560px] p-0",
          )}
        >
          <div className={hideTitle ? "sr-only" : "mb-4 flex items-center justify-between gap-3"}>
            <Dialog.Title className="break-all text-lg font-semibold">{title}</Dialog.Title>
            {!hideTitle && (
              <Dialog.Close
                aria-label="关闭弹窗"
                className="rounded-full bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
              >
                <X className="size-4" />
              </Dialog.Close>
            )}
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const additions = [
  {
    id: "market",
    title: "从坊市安装",
    info: "浏览已经上架的应用和服务",
    Icon: ShoppingBag,
    color: "bg-blue-100 text-blue-600",
  },
  {
    id: "service",
    title: "注册服务",
    info: "用网址接入已经运行的 Web 服务",
    Icon: Cloud,
    color: "bg-cyan-100 text-cyan-700",
  },
  {
    id: "html",
    title: "上架软件",
    info: "上传自包含的 HTML 文件",
    Icon: Box,
    color: "bg-violet-100 text-violet-600",
  },
  {
    id: "node",
    title: "Node.js 应用",
    info: "上传打包好的 Node.js HTTP 服务",
    Icon: CodeXml,
    color: "bg-emerald-100 text-emerald-700",
  },
];

export function AddModal({ close }: { close: () => void }) {
  const { open } = useDesktop();
  return (
    <Modal title="添加应用" close={close}>
      <div className="space-y-1">
        {additions.map(({ id, title, info, Icon, color }) => (
          <button
            type="button"
            key={id}
            onClick={() => {
              close();
              if (id === "market") open("market", { section: "discover" });
              else open("publish", { section: id });
            }}
            className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-slate-50"
          >
            <span className={cn("rounded-xl p-2.5", color)}>
              <Icon className="size-5" />
            </span>
            <span className="flex-1">
              <span className="block text-sm font-semibold">{title}</span>
              <span className="text-xs text-hint">{info}</span>
            </span>
            <ChevronRight className="size-4 text-hint" />
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function SearchModal({ close }: { close: () => void }) {
  const { data, open, update, notify } = useDesktop();
  const { label } = useKeyboard();
  const [term, setTerm] = useState("");
  const [cursor, setCursor] = useState(0);
  const local = installedApps(data.apps);
  const keywords = term.trim().toLowerCase();
  const system = Object.keys(systemApps)
    .filter(isSystemApp)
    .filter((id) => searchMatch(systemApps[id].name, systemApps[id].description, keywords))
    .map((id) => ({
      id,
      name: systemApps[id].name,
      icon: id,
      detail: "系统",
      installed: true,
      shortcut: label(`app:${id}`),
    }));
  const results = [...local, ...data.apps.filter((a) => !local.includes(a) && a.listed)]
    .filter((app) => matches(app, term))
    .map((app) => ({
      id: app.id,
      name: app.name,
      icon: app.icon,
      detail: local.includes(app) ? kinds[app.kind] : "前往坊市安装",
      installed: local.includes(app),
      shortcut: label(`app:${app.id}`),
    }));
  const tools = keywords
    ? suites.flatMap((suite) => {
        const app = local.find((a) => a.id === suite);
        return app
          ? searchTools(bySuite[suite], keywords).map((tool) => ({
              id: `${suite}/${tool.id}`,
              name: tool.name,
              icon: suite,
              detail: app.name,
              installed: true,
              shortcut: label(`tool:${tool.id}`),
              target: suite,
              section: tool.id,
            }))
          : [];
      })
    : [];
  type Row = (typeof results)[number] & { target?: string; section?: string; execute?: () => void };
  const priority = (r: Row) =>
    r.name.toLowerCase() === keywords ? 0 : r.name.toLowerCase().startsWith(keywords) ? 1 : 2;
  const rows: Row[] = [...tools, ...system, ...results];
  if (keywords && "快捷键设置 键盘 快捷方式 hotkey shortcut keyboard".includes(keywords)) {
    rows.unshift({
      id: "settings/shortcuts",
      name: "快捷键设置",
      icon: "settings",
      detail: "设置",
      installed: true,
      target: "settings",
      section: "shortcuts",
      shortcut: label("help"),
    });
  }
  rows.sort((a, b) => priority(a) - priority(b));
  const files = useQuery({
    queryKey: ["files", data.viewer.id, "entries"],
    networkMode: "always",
    queryFn: () => entries(data.viewer.id),
    enabled: !!keywords && local.some((a) => a.id === "files"),
  });
  const actions: Row[] = [];
  function add(name: string, detail: string, icon: Row["icon"], execute: () => void) {
    actions.push({
      name,
      detail,
      icon,
      id: `command/${actions.length}`,
      installed: true,
      shortcut: "",
      execute,
    });
  }
  const raw = term.trim();
  const arg = raw.replace(/^\S+\s+/, "");
  const calc = evaluateExpression(raw);
  const stamp = raw.match(/^时间戳\s+(\d{10}|\d{13})$/)?.[1];
  const result =
    calc ??
    (stamp
      ? new Date(Number(stamp) * (stamp.length === 10 ? 1000 : 1)).toLocaleString()
      : undefined);
  if (result)
    add(
      result,
      "复制结果",
      "calculator",
      () =>
        void navigator.clipboard
          .writeText(result)
          .then(() => notify("已复制"))
          .catch(() => notify(result)),
    );
  if (/^ai\s+./i.test(raw) && local.some((a) => a.id === "freellm"))
    add("询问 FreeLLM", "预览草稿", "freellm", () =>
      open("freellm", { assistantDraft: { source: "命令中心", question: arg.slice(0, 3000) } }),
    );
  if (/^json\s+(?:[{["\d-]|true$|false$|null$)/i.test(raw) && local.some((a) => a.id === "devtoys"))
    add("格式化输入", "开发工具箱", "devtoys", () =>
      open("devtoys", {
        section: "json",
        localInput: { file: new File([arg], "command.json"), text: arg },
      }),
    );
  if (/^安装\s+/.test(raw))
    add(`搜索 ${arg}`, "坊市", "market", () => open("market", { search: arg }));
  if (/^笔记\s+/.test(raw))
    add(`搜索笔记 ${arg}`, "知识库", "knowledge", () => open("knowledge", { search: arg }));
  if (/^设置 (深色|浅色|跟随系统)$/.test(raw))
    add(`切换为${arg}`, "外观", "settings", () =>
      update({ theme: arg === "深色" ? "dark" : arg === "浅色" ? "light" : "auto" }),
    );
  if (keywords) {
    for (const f of library(data.viewer.id).filter((f) =>
      f.name.includes(raw.replace(/^运行\s+/, "")),
    ))
      add(f.name, "打开工作流", "flows", () => open("flows", { section: f.name }));
    for (const c of registeredCommands(data).filter((c) => c.label.includes(raw)))
      add(c.label, `指令 · ${c.app}`, "bolt", () => open(c.id, { command: c.label }));
    const fileTerm = raw.replace(/^文件\s+/, "").toLowerCase();
    for (const row of files.data
      ?.filter((f) => !f.deleted && f.file.name.toLowerCase().includes(fileTerm))
      .slice(0, 12) ?? [])
      add(row.file.name, "收纳", "files", () => open("files", { search: row.file.name }));
  }
  if (actions.length) {
    if ((raw !== arg || calc) && !rows.some((r) => r.name.toLowerCase() === keywords))
      rows.unshift(...actions);
    else rows.push(...actions);
  }
  function choose(index: number) {
    const row = rows[index];
    close();
    if (!row) open("market", { section: "discover", search: term });
    else if (row.execute) row.execute();
    else if (row.target) open(row.target, { section: row.section });
    else if (row.installed) open(row.id);
    else open("market", { detail: row.id });
    focusForeground();
  }

  return (
    <Modal title="搜索应用与服务" close={close} hideTitle wide>
      <div className="flex items-center gap-3 border-b px-5 py-4">
        <Search className="size-5 text-hint" />
        <input
          className="w-0 flex-1 text-base outline-none"
          aria-label="搜索应用与服务"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setCursor(0);
          }}
          placeholder="应用、文件、工作流，试试 12*30 或 ai 提问"
          onKeyDown={(e) => {
            if (
              e.nativeEvent.isComposing ||
              e.keyCode === 229 ||
              e.altKey ||
              e.ctrlKey ||
              e.metaKey ||
              e.shiftKey
            )
              return;
            if (e.key === "Enter") {
              e.preventDefault();
              if (!e.repeat) choose(cursor);
            }
            if ((e.key === "ArrowDown" || e.key === "ArrowUp") && rows.length) {
              e.preventDefault();
              const next = (cursor + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
              setCursor(next);
              document.getElementById(`search-row-${next}`)?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
        <Dialog.Close
          aria-label="关闭搜索"
          className="rounded-md border px-1.5 py-1 text-xs text-hint"
        >
          Esc
        </Dialog.Close>
      </div>
      <div className="max-h-[min(50dvh,376px)] overflow-auto p-2">
        {rows.map((item, i) => (
          <button
            type="button"
            key={item.id}
            id={`search-row-${i}`}
            onMouseEnter={() => setCursor(i)}
            onClick={() => choose(i)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-sm",
              cursor === i && "bg-breeze text-brand",
            )}
          >
            <AppGlyph icon={item.icon} className="size-9" />
            <span className="flex-1 truncate font-medium">{item.name}</span>
            {item.shortcut && (
              <kbd className="hidden rounded-md border bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] text-hint sm:inline">
                {item.shortcut}
              </kbd>
            )}
            <span className="text-xs text-hint">{item.detail}</span>
          </button>
        ))}
        {!rows.length && (
          <p className="p-8 text-center text-sm text-hint">没有找到匹配的应用或服务</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          close();
          open("publish", { section: "service" });
        }}
        className="flex w-full items-center gap-2 border-t px-5 py-3.5 text-sm text-brand hover:bg-breeze"
      >
        <Plus className="size-4" />
        注册新服务或上架软件
      </button>
    </Modal>
  );
}

function NameDialog({ request, close }: { request: NameRequest; close: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [value, set] = useState(request.initial ?? "");
  const clean = value.trim();
  const problem =
    !clean && !request.allowEmpty
      ? "请输入名称"
      : clean === "." || clean === ".." || /[\\/\0]/.test(clean)
        ? "名称中不能包含路径"
        : request.used?.some((v) => v.toLowerCase() === clean.toLowerCase())
          ? "这个名称已存在"
          : "";
  return (
    <Modal title={request.title} close={close} initialFocus={input}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) {
            close();
            request.accept(clean);
          }
        }}
      >
        <input
          ref={input}
          onFocus={(e) => e.target.select()}
          aria-label={request.title}
          className="entry-field"
          maxLength={request.max ?? 255}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        <p className="mt-2 text-sm text-hint">{problem || request.hint}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            取消
          </Button>
          <Button type="submit" disabled={!!problem}>
            确定
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function Feedback() {
  const { nameRequest, requestName, feedback, confirmation, confirm, open } = useDesktop();
  return (
    <>
      {feedback && (
        <div
          className="fixed inset-x-3 bottom-[calc(var(--dock-bottom)+24px)] z-[200] mx-auto flex w-fit max-w-[90vw] items-center gap-2.5 rounded-2xl border border-white/20 bg-slate-950/80 px-4 py-3 text-sm text-white shadow-panel backdrop-blur-xl"
          role={feedback.error ? "alert" : "status"}
        >
          {feedback.error ? (
            <X className="size-4 shrink-0 text-rose-300" />
          ) : (
            <Check className="size-4 shrink-0 text-emerald-300" />
          )}
          <span>{feedback.text}</span>
          {feedback.openId && (
            <button
              className="ml-2 shrink-0 border-l border-white/25 pl-3 text-blue-200 hover:text-white"
              type="button"
              onClick={() => {
                if (feedback.openId) open(feedback.openId);
              }}
            >
              打开
            </button>
          )}
        </div>
      )}
      {nameRequest && <NameDialog request={nameRequest} close={() => requestName(undefined)} />}
      {confirmation && (
        <Modal title={confirmation.title} close={() => confirm(undefined)}>
          <p className="text-sm leading-6 text-hint">{confirmation.body}</p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="outline" onClick={() => confirm(undefined)}>
              取消
            </Button>
            <Button
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={() => {
                confirm(undefined);
                confirmation.onAccept();
              }}
            >
              {confirmation.label}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
