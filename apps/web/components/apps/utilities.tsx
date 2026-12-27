"use client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Activity, Clipboard, Copy, FileText, Star, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { z } from "zod";
import type { Zone } from "@/components/desktop/layout";
import { useDesktop } from "@/components/desktop/state";
import {
  appBase,
  canClone,
  duplicate,
  useWindows,
  type WindowState,
} from "@/components/desktop/windows";
import { Button } from "@/components/ui/button";
import { api, message } from "@/lib/client/api";
import { downloadFile } from "@/lib/client/files";
import { isSystemApp, systemApps } from "@/lib/market";
import { serviceUrl } from "@/lib/validation/market";

const Studio = dynamic(() => import("./studio"));
const Sources = dynamic(() => import("./sources"));
const Knowledge = dynamic(() => import("./knowledge"));
const Markdown = dynamic(() => import("react-markdown"));
export default function Utility({ item }: { item: WindowState }) {
  const {
    data: { viewer },
  } = useDesktop();
  const key = `hutian:workbench:${viewer.id}:${item.id}`;
  switch (appBase(item.id)) {
    case "monitor":
      return <Monitor />;
    case "clipboard":
      return <Clips storage={key} />;
    case "notebook":
      return <Notebook storage={key} initial={item.intent.text} />;
    case "http":
      return <Http storage={key} />;
    case "studio":
      return <Studio />;
    case "sources":
      return <Sources />;
    case "knowledge":
      return <Knowledge initial={item.intent.search} />;
    default:
      return null;
  }
}
const layouts: Record<string, Zone[]> = {
  左右: ["left", "right"],
  主次: ["wideLeft", "last"],
  三列: ["first", "middle", "last"],
  四宫格: ["topLeft", "topRight", "bottomLeft", "bottomRight"],
};
type Running = {
  id: string;
  state: string;
  started: number;
  session: string;
  version: string;
  logs: string[];
  background: boolean;
};
function Monitor() {
  const { data, open, requestClose, history, notify } = useDesktop();
  const windows = useWindows((s) => s.windows);
  const { minimize, arrange } = useWindows.getState();
  const id = data.viewer.id;
  const stats = useQuery({
    queryKey: ["desktop-stats"],
    queryFn: () => window.hutianDesktop?.stats() ?? null,
    refetchInterval: 4000,
  });
  const engines = useQuery({
    queryKey: ["processes", id],
    queryFn: () => api<Running[]>("runtime", { action: "list" }, id),
    enabled: data.viewer.canRunNode,
    refetchInterval: 5000,
  });
  const control = useMutation({
    mutationFn: ({ row, action }: { row: Running; action: "background" | "close" }) =>
      api("runtime", { action, id: row.id, version: row.version, session: row.session }, id),
    onError: (e) => notify(message(e), undefined, true),
    onSuccess: (_, input) => {
      if (input.action === "close") requestClose(input.row.id);
      void engines.refetch();
    },
  });
  const [selected, select] = useState<string[]>([]);
  const storage = useQuery({
    queryKey: ["quota", id],
    queryFn: async () => navigator.storage?.estimate() ?? { usage: 0 },
  });
  const metrics = stats.data;
  return (
    <div className="space-y-5 p-5 text-sm">
      <div className="grid grid-cols-2 gap-2 @lg:grid-cols-4">
        {[
          ["活动窗口", windows.length],
          ["站点存储", `${Math.ceil((storage.data?.usage ?? 0) / 1048576)} MiB`],
          ["客户端 CPU", metrics ? `${metrics.cpu}%` : "—"],
          ["工作集", metrics ? `${metrics.memory} MiB` : "—"],
        ].map(([title, value]) => (
          <div className="rounded-2xl bg-breeze p-4" key={title}>
            <span className="block text-xs text-hint">{title}</span>
            <strong className="mt-1 block text-lg">{value}</strong>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Activity size={17} />
        <strong>任务视图</strong>
        {Object.entries(layouts).map(([name, zones]) => (
          <Button
            key={name}
            variant="outline"
            size="sm"
            onClick={() => {
              const ids = windows
                .filter((w) => w.id !== "monitor" && (!selected.length || selected.includes(w.id)))
                .map((w) => w.id)
                .slice(0, zones.length);
              if (!ids.length) return;
              arrange(ids, zones);
              minimize("monitor");
            }}
          >
            {name}
          </Button>
        ))}
      </div>
      <div className="divide-y">
        {windows.map((w) => {
          const base = appBase(w.id);
          const name = isSystemApp(base)
            ? systemApps[base].name
            : data.apps.find((a) => a.id === base)?.name;
          return (
            <div key={w.id} className="flex flex-wrap items-center gap-2 py-2">
              <input
                type="checkbox"
                aria-label={`排列 ${name}`}
                disabled={w.id === "monitor"}
                checked={selected.includes(w.id)}
                onChange={(e) =>
                  select(
                    e.target.checked ? [...selected, w.id] : selected.filter((i) => i !== w.id),
                  )
                }
              />
              <button
                type="button"
                className="min-w-24 flex-1 truncate text-left font-medium text-brand"
                onClick={() => open(w.id)}
              >
                {name} {w.id.split("~")[1]}
              </button>
              <span className="text-xs text-hint">
                {w.hidden ? "后台" : "显示中"}{" "}
                {w.started && new Date(w.started).toLocaleTimeString()}
              </span>
              {canClone(w.id) && (
                <Button variant="ghost" size="sm" onClick={() => duplicate(w.id, w.intent.section)}>
                  新实例
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => (w.hidden ? open(w.id) : minimize(w.id))}
              >
                {w.hidden ? "恢复" : "最小化"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => requestClose(w.id)}>
                关闭
              </Button>
            </div>
          );
        })}
      </div>
      <h3 className="font-semibold">Node.js 服务</h3>
      {engines.error && message(engines.error)}
      {engines.data?.map((row) => (
        <div className="space-y-2 rounded-xl border p-3" key={row.session}>
          <div className="flex flex-wrap items-center gap-2">
            <strong>{data.apps.find((a) => a.id === row.id)?.name}</strong>
            {row.state} · v{row.version} · {new Date(row.started).toLocaleTimeString()}
            <Button
              disabled={control.isPending}
              variant="outline"
              size="sm"
              onClick={() => control.mutate({ row, action: "background" })}
            >
              {row.background ? "取消后台" : "允许后台"}
            </Button>
            <Button
              disabled={control.isPending}
              variant="destructive"
              size="sm"
              onClick={() => control.mutate({ row, action: "close" })}
            >
              停止服务
            </Button>
          </div>
          <pre className="max-h-36 overflow-auto whitespace-pre-wrap text-xs">
            {row.logs.join("\n")}
          </pre>
        </div>
      ))}
      <p className="text-xs text-hint">
        后台服务关窗后可继续运行，退出账号或达到 30 分钟上限时停止。资源上限为 0.5 核、160 MiB。
      </p>
      <Button variant="outline" onClick={() => open("settings", { section: "runtime" })}>
        运行环境与更新
      </Button>
      {metrics && (
        <p className="text-xs text-hint">
          壶天 {metrics.version} · {metrics.platform} · {metrics.update || "尚未检查更新"}
        </p>
      )}
      <h3 className="font-semibold">本次运行日志</h3>
      {history.slice(0, 30).map((row) => (
        <p key={row.key} className="break-all text-xs text-hint">
          {new Date(row.time).toLocaleTimeString()} · {row.text}
        </p>
      ))}
    </div>
  );
}
const clipsSchema = z.array(z.object({ text: z.string(), star: z.boolean() })).max(60);
function read<T>(storage: string, schema: z.ZodType<T>, fallback: T): T {
  try {
    return schema.parse(JSON.parse(localStorage.getItem(storage) || "null"));
  } catch {
    return fallback;
  }
}
function Clips({ storage }: { storage: string }) {
  const { notify, open, confirm } = useDesktop();
  const [rows, set] = useState(() => read(storage, clipsSchema, []));
  const [filter, find] = useState("");
  const [listen, watch] = useState(false);
  function persist(next: typeof rows) {
    try {
      const limited = next.sort((a, b) => Number(b.star) - Number(a.star)).slice(0, 60);
      localStorage.setItem(storage, JSON.stringify(limited));
      set(limited);
    } catch {
      notify("保存失败，请检查可用空间", undefined, true);
    }
  }
  function add(text: string) {
    if (!text.trim() || text.length > 20000) return notify("只能收藏 1 到 20000 个字符");
    persist([
      { text, star: rows.some((r) => r.text === text && r.star) },
      ...rows.filter((r) => r.text !== text),
    ]);
  }
  useEffect(() => {
    if (!listen) return;
    const capture = (e: ClipboardEvent) => {
      if (
        !e.isTrusted ||
        !(e.target instanceof HTMLElement) ||
        e.target.closest('input[type="password"],[data-sensitive]')
      )
        return;
      const text =
        e.type === "paste"
          ? e.clipboardData?.getData("text/plain")
          : e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement
            ? e.target.value.slice(e.target.selectionStart ?? 0, e.target.selectionEnd ?? 0)
            : getSelection()?.toString();
      if (text) add(text);
    };
    document.addEventListener("paste", capture);
    document.addEventListener("copy", capture);
    return () => {
      document.removeEventListener("paste", capture);
      document.removeEventListener("copy", capture);
    };
  });
  return (
    <div className="space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() =>
            void navigator.clipboard
              .readText()
              .then(add)
              .catch(() => notify("请允许读取剪贴板"))
          }
        >
          <Clipboard />
          收录当前文本
        </Button>
        <Button variant="outline" onClick={() => watch(!listen)}>
          {listen ? "停止记录" : "记录壶天内复制与粘贴"}
        </Button>
        <Button
          variant="ghost"
          onClick={() =>
            confirm({
              title: "清空历史？",
              body: "将保留星标内容。",
              label: "清空",
              onAccept: () => persist(rows.filter((r) => r.star)),
            })
          }
        >
          清空
        </Button>
      </div>
      <p className="text-xs text-hint">
        仅在主动启用后记录当前页面的文本，关窗停止。最近 60 条保存在本机，请避开敏感内容。
      </p>
      <input
        className="entry-field"
        value={filter}
        placeholder="搜索剪贴板"
        onChange={(e) => find(e.target.value)}
      />
      {rows
        .filter((r) => r.text.includes(filter))
        .map((r) => (
          <div className="rounded-xl border p-3" key={r.text}>
            <p className="max-h-28 select-text overflow-auto whitespace-pre-wrap break-all">
              {r.text}
            </p>
            <div className="mt-2 flex gap-1">
              <Button
                variant="ghost"
                title="星标"
                aria-pressed={r.star}
                onClick={() => persist(rows.map((t) => (t === r ? { ...r, star: !r.star } : t)))}
              >
                <Star fill={r.star ? "currentColor" : "none"} />
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(r.text)
                    .then(() => notify("已复制"))
                    .catch(() => notify("复制失败"))
                }
              >
                <Copy />
                复制
              </Button>
              <Button variant="outline" onClick={() => open("flows", { text: r.text })}>
                工作流
              </Button>
              <Button
                title="删除记录"
                variant="ghost"
                onClick={() => persist(rows.filter((t) => t !== r))}
              >
                <Trash2 />
              </Button>
            </div>
          </div>
        ))}
    </div>
  );
}
function Notebook({ storage, initial }: { storage: string; initial?: string }) {
  const { notify, open } = useDesktop();
  const [value, edit] = useState(() => initial ?? localStorage.getItem(storage) ?? "");
  const [preview, toggle] = useState(true);
  function save(text: string) {
    edit(text);
    try {
      localStorage.setItem(storage, text);
    } catch {
      notify("本机草稿空间不足，请导出", undefined, true);
    }
  }
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <FileText size={18} />
        <label className="cursor-pointer text-sm text-brand">
          打开文件
          <input
            type="file"
            className="sr-only"
            accept=".txt,.md"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f && f.size < 1000000) void f.text().then(save);
            }}
          />
        </label>
        <Button variant="outline" onClick={() => toggle(!preview)}>
          {preview ? "专注编辑" : "预览"}
        </Button>
        <Button variant="outline" onClick={() => open("flows", { text: value.slice(0, 150000) })}>
          工作流
        </Button>
        <Button
          onClick={() => downloadFile(new File([value], "手记.md", { type: "text/markdown" }))}
        >
          导出 Markdown
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 gap-3">
        <textarea
          className="entry-field h-full min-w-0 flex-1 resize-none font-mono"
          value={value}
          placeholder="写下你的想法，自动保存到本机"
          onChange={(e) => save(e.target.value)}
        />
        {preview && (
          <div className="prose min-w-0 flex-1 overflow-auto break-words rounded-xl bg-slate-50 p-4">
            <Markdown skipHtml disallowedElements={["img"]}>
              {value}
            </Markdown>
          </div>
        )}
      </div>
    </div>
  );
}
const requests = z.array(z.object({ id: z.string(), method: z.string(), url: z.string() })).max(30);
function Http({ storage }: { storage: string }) {
  const [url, address] = useState("");
  const [body, write] = useState("");
  const [method, change] = useState("GET");
  const [history, set] = useState(() => read(storage, requests, []));
  const { notify, open } = useDesktop();
  const run = useMutation({
    mutationFn: async () => {
      const parsed = serviceUrl.safeParse(url);
      if (!parsed.success || new URL(parsed.data).origin === location.origin)
        throw Error("请输入其他 HTTPS 服务或本机 HTTP 地址");
      const start = performance.now();
      const response = await fetch(parsed.data, {
        method,
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        body: method === "GET" ? undefined : body,
        signal: AbortSignal.timeout(15000),
      });
      const reader = response.body?.getReader(),
        decoder = new TextDecoder();
      let text = "";
      while (reader) {
        const chunk = await reader.read();
        if (chunk.done) break;
        text += decoder.decode(chunk.value, { stream: true });
        if (text.length > 500000) {
          await reader.cancel();
          text = `${text.slice(0, 500000)}…`;
          break;
        }
      }
      text += decoder.decode();
      const next = [
        {
          id: crypto.randomUUID(),
          url: new URL(parsed.data).origin + new URL(parsed.data).pathname,
          method,
        },
        ...history,
      ].slice(0, 30);
      set(next);
      localStorage.setItem(storage, JSON.stringify(next));
      return {
        text,
        status: response.status,
        ms: Math.round(performance.now() - start),
        headers: Array.from(response.headers)
          .map((r) => r.join(": "))
          .join("\n"),
      };
    },
  });
  return (
    <div data-sensitive className="space-y-3 p-5 text-sm">
      <div className="flex gap-2">
        <select
          value={method}
          className="rounded-lg border p-1"
          onChange={(e) => change(e.target.value)}
        >
          {["GET", "POST", "PUT", "PATCH", "DELETE"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <input
          className="entry-field flex-1"
          placeholder="https://…"
          value={url}
          onChange={(e) => address(e.target.value)}
        />
        <Button disabled={run.isPending} onClick={() => run.mutate()}>
          发送
        </Button>
      </div>
      <p className="text-xs text-hint">
        使用浏览器网络权限，受跨域策略限制。历史仅记住方法和路径。不会携带登录凭据。
      </p>
      {method !== "GET" && (
        <textarea
          className="entry-field h-24 font-mono"
          placeholder="文本请求体"
          value={body}
          onChange={(e) => write(e.target.value)}
        />
      )}
      {run.error && <p role="alert">{message(run.error)}</p>}
      {run.data && (
        <div className="space-y-2">
          <strong>
            {run.data.status} · {run.data.ms} ms
          </strong>
          <Button
            size="sm"
            variant="outline"
            onClick={() => run.data && open("flows", { text: run.data.text.slice(0, 150000) })}
          >
            传给工作流
          </Button>
          <pre className="max-h-72 select-text overflow-auto rounded-xl bg-slate-50 p-4 text-xs">
            {run.data.headers}
            {"\n\n"}
            {run.data.text}
          </pre>
        </div>
      )}
      <Button
        variant="ghost"
        onClick={() => {
          localStorage.removeItem(storage);
          set([]);
          notify("历史已清空");
        }}
      >
        清空历史
      </Button>
      {history.map((h) => (
        <button
          type="button"
          className="block max-w-full truncate text-brand"
          key={h.id}
          onClick={() => {
            change(h.method);
            address(h.url);
          }}
        >
          {h.method} {h.url}
        </button>
      ))}
    </div>
  );
}
