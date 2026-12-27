import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { entries } from "@/lib/client/storage";
import { library } from "@/lib/flows";
import { cn } from "@/lib/utils";
import { useDesktop } from "./state";

export const widgetNames = {
  agenda: "今日待办",
  pad: "便签",
  recent: "最近文件",
  actions: "快捷工作流",
  health: "系统状态",
  ask: "快速提问",
};
type Widget = keyof typeof widgetNames;
export function Widgets({ now }: { now: Date }) {
  const {
    profile,
    update,
    data: { viewer },
  } = useDesktop();
  const widgets = profile.widgets;
  if (!widgets.length) return null;
  return (
    <section
      aria-label="桌面组件"
      className="mb-7 grid w-[min(90%,846px)] gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {widgets.map((id, i) => (
        <WidgetCard
          key={id + viewer.id + profile.current}
          id={id}
          day={now.getDate()}
          remove={() => update({ widgets: widgets.filter((k) => k !== id) })}
          move={(delta) => {
            const next = widgets.slice();
            next.splice(i, 1);
            next.splice((i + delta + widgets.length) % widgets.length, 0, id);
            update({ widgets: next });
          }}
        />
      ))}
    </section>
  );
}
function WidgetCard({
  id,
  day,
  move,
  remove,
}: {
  id: Widget;
  day: number;
  move: (delta: number) => void;
  remove: () => void;
}) {
  const {
    data: { viewer, apps },
    profile,
    update,
    open,
    notify,
  } = useDesktop();
  const key = `hutian:pad:${viewer.id}:${profile.current}`;
  const [value, set] = useState(() => (id === "pad" ? (localStorage.getItem(key) ?? "") : ""));
  const large = profile.largeWidgets.includes(id);
  function resize(next: boolean) {
    update({
      largeWidgets: next
        ? [...profile.largeWidgets, id]
        : profile.largeWidgets.filter((k) => k !== id),
    });
  }
  const enabled = (name: string) =>
    apps.some((a) => a.id === name && a.installed && !a.installed.removed);
  const tasks = useQuery({
    queryKey: ["today", viewer.id, day],
    queryFn: () =>
      api<{ data: { id: string; text: string; done: boolean }[] }>(
        "document?id=tasks",
        undefined,
        viewer.id,
      ),
    enabled: id === "agenda" && enabled("tasks"),
    refetchInterval: 30000,
  });
  const files = useQuery({
    queryKey: ["files", viewer.id, "recent"],
    queryFn: () => entries(viewer.id),
    enabled: id === "recent",
  });
  const stats = useQuery({
    queryKey: ["desktop-stats"],
    queryFn: () => window.hutianDesktop?.stats() ?? null,
    enabled: id === "health",
    refetchInterval: 5000,
  });
  const jump = (name: string) => (enabled(name) ? open(name) : open("market", { detail: name }));
  return (
    <article
      className={cn("group desktop-glass rounded-3xl px-4 py-3 text-sm", large && "sm:col-span-2")}
    >
      <div className="mb-2 flex items-center gap-2">
        <strong className="flex-1">{widgetNames[id]}</strong>
        <button type="button" title="向前移动" onClick={() => move(-1)}>
          <ChevronLeft size={15} />
        </button>
        <button type="button" title="向后移动" onClick={() => move(1)}>
          <ChevronRight size={15} />
        </button>
        <button type="button" title="调整大小" onClick={() => resize(!large)}>
          <Expand size={14} />
        </button>
        <button type="button" title="移除组件" onClick={remove}>
          <X size={15} />
        </button>
      </div>
      <div className={cn("space-y-1 overflow-auto", large ? "h-36" : "h-20")}>
        {id === "pad" && (
          <textarea
            className="size-full resize-none rounded-xl bg-black/10 p-2"
            aria-label="快速便签"
            placeholder="记录灵感…"
            value={value}
            maxLength={4000}
            onChange={(e) => {
              set(e.target.value);
              try {
                localStorage.setItem(key, e.target.value);
              } catch {
                notify("便签存储空间不足", undefined, true);
              }
            }}
          />
        )}
        {id === "ask" && (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!enabled("freellm")) return jump("freellm");
              open("freellm", { assistantDraft: { source: "桌面", question: value } });
              set("");
            }}
          >
            <input
              className="min-w-0 flex-1 rounded-xl bg-black/15 px-3 py-2"
              maxLength={3000}
              placeholder="交给 FreeLLM…"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
            <button type="submit" title="写入对话草稿">
              <ArrowUpRight />
            </button>
          </form>
        )}
        {id === "agenda" && (
          <button
            type="button"
            className="block w-full truncate text-left"
            onClick={() => jump("tasks")}
          >
            {tasks.data?.data
              .filter((t) => !t.done)
              .map((t) => (
                <span className="block truncate" key={t.id}>
                  ○ {t.text}
                </span>
              ))}
            {!tasks.data?.data.some((t) => !t.done) && "添加待办 →"}
          </button>
        )}
        {id === "recent" && (
          <>
            {files.data
              ?.filter((f) => !f.folder && !f.deleted)
              .sort((a, b) => b.file.lastModified - a.file.lastModified)
              .slice(0, 5)
              .map((f) => (
                <button
                  className="block w-full truncate text-left"
                  key={f.id}
                  type="button"
                  onClick={() => open("files", { search: f.file.name })}
                >
                  {f.file.name}
                </button>
              ))}
            <button type="button" onClick={() => jump("files")}>
              打开收纳 →
            </button>
          </>
        )}
        {id === "health" && (
          <button type="button" onClick={() => open("monitor")} className="text-left">
            {stats.data
              ? `CPU ${stats.data.cpu}% · 内存 ${stats.data.ram}% · ${stats.data.processes} 个进程`
              : "查看正在运行的应用 →"}
          </button>
        )}
        {id === "actions" && (
          <>
            {library(viewer.id).map((flow) => (
              <button
                key={flow.name}
                type="button"
                className="block"
                onClick={() => open("flows", { section: flow.name })}
              >
                {flow.name}
              </button>
            ))}
            <button type="button" onClick={() => open("flows")}>
              管理工作流 →
            </button>
          </>
        )}
      </div>
    </article>
  );
}
