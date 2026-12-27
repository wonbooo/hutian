"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloudCheck,
  LoaderCircle,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { api, message } from "@/lib/client/api";
import { forget, recover, remember } from "@/lib/client/recovery";
import { cn } from "@/lib/utils";
import { type AppDocument, documentSchema, taskLabel } from "@/lib/validation/market";

type Entry = {
  document: AppDocument;
  revision: number;
  changes: number;
  saved: number;
  failed?: boolean;
  merged?: boolean;
};
type Content<Id extends AppDocument["appId"]> = Extract<AppDocument, { appId: Id }>["data"];

export function Documents({ id }: { id: AppDocument["appId"] }) {
  const {
    data: { viewer },
    notify,
    confirm,
  } = useDesktop();
  const client = useQueryClient();
  const key = ["document", viewer.id, id] as const;
  const draft = useQuery({
    queryKey: key,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: async (): Promise<Entry> => {
      const result = await api<{ revision: number; data: unknown }>(
        `document?id=${id}`,
        undefined,
        viewer.id,
      );
      const previous = recover(
        viewer.id,
        documentSchema.parse({ appId: id, data: result.data }),
        result.revision,
      );
      if (previous) return previous;
      return {
        revision: result.revision,
        document: documentSchema.parse({ appId: id, data: result.data }),
        changes: 0,
        saved: 0,
      };
    },
  });
  const save = useMutation({
    scope: { id: key.join("/") },
    onMutate: () => {
      client.setQueryData<Entry>(key, (current) =>
        current?.failed ? { ...current, failed: false } : current,
      );
    },
    mutationFn: async (entry: Entry) => {
      // 上次写入可能在这次编辑开始后才完成。串行执行时读取最新已确认的版本。
      const latest = client.getQueryData<Entry>(key);
      return api<{ revision: number }>(
        "document",
        { document: entry.document, revision: latest?.revision ?? entry.revision },
        viewer.id,
      );
    },
    onSuccess: ({ revision }, entry) => {
      forget(viewer.id, entry.document);
      client.setQueryData<Entry>(key, (current) =>
        current ? { ...current, revision, saved: entry.changes, failed: false } : current,
      );
    },
    onError: (error, entry) => {
      // 失败可能在关窗之后才送达，重开时仍需能取回草稿并重试。
      client.setQueryData<Entry>(key, (current) =>
        current?.changes === entry.changes ? { ...current, failed: true } : current,
      );
      notify(message(error), id, true);
    },
  });
  const delayed = useRef<{ timer: ReturnType<typeof setTimeout>; flush: () => void } | null>(null);
  // 受控输入须在本次事件就同步回显。Query 的批量通知可能在下一帧才送达。
  const [editing, setEditing] = useState<Entry>();
  const visible =
    editing && draft.data && editing.changes > draft.data.changes ? editing : draft.data;
  const dirty = visible && visible.changes !== visible.saved;
  useEffect(() => {
    function flush() {
      if (delayed.current) {
        clearTimeout(delayed.current.timer);
        delayed.current.flush();
        delayed.current = null;
      }
    }
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (draft.isPending)
    return (
      <div className="grid h-full place-items-center">
        <LoaderCircle className="animate-spin text-hint" />
      </div>
    );
  if (draft.isError)
    return (
      <div className="grid h-full place-items-center">
        <Button variant="outline" onClick={() => void draft.refetch()}>
          加载失败，重试
        </Button>
      </div>
    );
  const { document } = visible ?? draft.data;
  function change(next: AppDocument) {
    const parsed = documentSchema.safeParse(next);
    if (!parsed.success || new TextEncoder().encode(JSON.stringify(next)).length > 500 * 1024) {
      notify("内容已达到容量上限，请缩短文字", undefined, true);
      return;
    }
    const current = client.setQueryData<Entry>(key, (item) =>
      item ? { ...item, changes: item.changes + 1, document: parsed.data, failed: false } : item,
    );
    if (!current) return;
    try {
      remember(viewer.id, current.document, current.revision);
    } catch {
      notify("无法保存本机草稿，请先复制内容", id, true);
    }
    setEditing(current);
    clearTimeout(delayed.current?.timer);
    const flush = () => save.mutate(current);
    delayed.current = {
      flush,
      timer: setTimeout(() => {
        delayed.current = null;
        flush();
      }, 350),
    };
  }

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="min-h-0 flex-1 overflow-auto">
        {document.appId === "notes" ? (
          <Notes items={document.data} change={(data) => change({ appId: "notes", data })} />
        ) : document.appId === "tasks" ? (
          <Tasks items={document.data} change={(data) => change({ appId: "tasks", data })} />
        ) : (
          <Calendar items={document.data} change={(data) => change({ appId: "calendar", data })} />
        )}
      </div>
      <div
        className="flex min-h-8 shrink-0 items-center justify-end gap-2 border-t bg-slate-50 px-4 text-xs text-hint"
        role="status"
      >
        {visible?.failed && dirty ? (
          <>
            {visible.merged && <span>已合并本机副本，请核对后重试</span>}
            <span className="text-rose-600">保存失败</span>
            <button type="button" className="text-brand" onClick={() => save.mutate(draft.data)}>
              重试
            </button>
            <button
              type="button"
              className="text-brand"
              onClick={() =>
                confirm({
                  title: "重新载入？",
                  body: "将丢弃尚未保存的本地修改，使用服务器上的最新版本。",
                  label: "重新载入",
                  onAccept: () => {
                    forget(viewer.id, document);
                    save.reset();
                    setEditing(undefined);
                    void draft.refetch();
                  },
                })
              }
            >
              重新载入
            </button>
          </>
        ) : dirty ? (
          <>
            <LoaderCircle className="size-3.5 animate-spin" />
            保存中…
          </>
        ) : (
          <>
            <CloudCheck className="size-3.5" />
            已保存
          </>
        )}
      </div>
    </div>
  );
}

function Notes({
  items,
  change,
}: {
  items: Content<"notes">;
  change: (items: Content<"notes">) => void;
}) {
  const [picked, pick] = useState("");
  const note = items.find((item) => item.id === picked) ?? items[0];
  const { confirm } = useDesktop();
  function create(text = "") {
    const id = crypto.randomUUID();
    pick(id);
    change([{ id, text }, ...items]);
  }
  return (
    <div className="flex h-full min-h-56 flex-col @md:flex-row">
      <aside className="flex shrink-0 gap-1 overflow-auto border-b bg-amber-50/50 px-2 py-2 @md:w-44 @md:flex-col @md:border-r @md:border-b-0">
        <Button
          className="shrink-0 text-amber-800"
          variant="ghost"
          disabled={items.length >= 100}
          onClick={() => create()}
        >
          <Plus />
          新建札记
        </Button>
        {items.map((row) => (
          <button
            key={row.id}
            type="button"
            className={cn(
              "max-w-40 shrink-0 truncate rounded-xl px-3 py-2 text-left text-sm text-hint hover:bg-amber-100",
              note?.id === row.id && "bg-amber-100 text-amber-950",
            )}
            onClick={() => pick(row.id)}
          >
            {row.text.trim().split("\n")[0] || "未命名札记"}
          </button>
        ))}
      </aside>
      <section className="flex min-w-0 flex-1 flex-col p-4">
        <div className="mb-2 flex items-center justify-between text-xs text-hint">
          <span>{note?.text.length ?? 0} 字符</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="删除当前札记"
            disabled={!note}
            onClick={() =>
              confirm({
                title: "删除这篇札记？",
                body: "删除后将无法找回。",
                label: "删除",
                onAccept: () => change(items.filter((item) => item.id !== note?.id)),
              })
            }
          >
            <Trash2 />
          </Button>
        </div>
        <textarea
          value={note?.text ?? ""}
          onChange={(e) => {
            const text = e.target.value;
            if (!note) create(text);
            else change(items.map((item) => (item.id === note.id ? { ...item, text } : item)));
          }}
          aria-label="札记内容"
          className="min-h-20 w-full flex-1 resize-none text-[15px] leading-7 outline-none"
          placeholder="在这里写下想法…"
        />
      </section>
    </div>
  );
}

const taskForm = z.object({ text: taskLabel });
function Tasks({
  items,
  change,
}: {
  items: Content<"tasks">;
  change: (items: Content<"tasks">) => void;
}) {
  const {
    handleSubmit,
    register,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(taskForm) });
  const completed = items.filter((item) => item.done).length;
  return (
    <div className="mx-auto max-w-2xl p-5 @md:p-8">
      <h3 className="mb-5 flex items-baseline justify-between text-xl font-semibold">
        待办清单
        <span className="text-xs font-normal text-hint">
          已完成 {completed} / {items.length}
        </span>
      </h3>
      <form
        className="flex items-center gap-2"
        onSubmit={handleSubmit(({ text }) => {
          change([...items, { id: crypto.randomUUID(), text, done: false }]);
          reset({ text: "" });
        })}
      >
        <input
          className="entry-field"
          aria-label="新待办"
          {...register("text")}
          maxLength={120}
          placeholder="添加一件要做的事"
        />
        <Button size="lg" disabled={items.length >= 300}>
          <Plus />
          添加
        </Button>
      </form>
      {errors.text && <p className="mt-2 text-xs text-rose-600">{errors.text.message}</p>}
      <ul className="mt-4 divide-y">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-2">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
              <input
                className="size-4.5 shrink-0 rounded-lg accent-brand"
                type="checkbox"
                checked={item.done}
                onChange={() =>
                  change(
                    items.map((row) => (row.id === item.id ? { ...item, done: !item.done } : row)),
                  )
                }
              />
              <span className={cn("text-sm break-all", item.done && "text-hint line-through")}>
                {item.text}
              </span>
            </label>
            <Button
              aria-label={`删除 ${item.text}`}
              variant="ghost"
              size="icon-sm"
              className="text-slate-400 hover:text-rose-600"
              onClick={() => change(items.filter((row) => row.id !== item.id))}
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>
      {!items.length && (
        <div className="mt-16 text-center text-sm text-hint">
          <Check className="mx-auto mb-3 size-10 rounded-full bg-emerald-50 p-2 text-emerald-600" />
          没有待办事项
        </div>
      )}
    </div>
  );
}

function keyFor(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function Calendar({
  items,
  change,
}: {
  items: Content<"calendar">;
  change: (items: Content<"calendar">) => void;
}) {
  const [selected, select] = useState(() => new Date());
  const year = selected.getFullYear(),
    month = selected.getMonth();
  const key = keyFor(selected),
    today = keyFor(new Date());
  const start = new Date(year, month, 1).getDay();
  const dates = Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 + i - start));
  return (
    <div className="mx-auto max-w-3xl p-4 @md:p-5">
      <div className="mb-4 flex items-center gap-2">
        <h3 className="flex-1 font-semibold">
          {year} 年 {month + 1} 月
        </h3>
        <Button variant="outline" size="sm" onClick={() => select(new Date())}>
          今天
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="上月"
          onClick={() => select(new Date(year, month - 1, 1))}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="下月"
          onClick={() => select(new Date(year, month + 1, 1))}
        >
          <ChevronRight />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-sm">
        {Array.from("日一二三四五六").map((day) => (
          <span key={day} className="py-1 text-xs text-hint">
            {day}
          </span>
        ))}
        {dates.map((date) => {
          const id = keyFor(date);
          return (
            <button
              type="button"
              key={id}
              aria-label={id}
              aria-pressed={id === key}
              onClick={() => select(date)}
              className={cn(
                "relative rounded-xl py-2 tabular-nums hover:bg-breeze",
                date.getMonth() !== month && "text-slate-400",
                id === today && "bg-breeze font-medium text-brand",
                id === key && "bg-brand text-white hover:bg-brand",
              )}
            >
              {date.getDate()}
              {items[id] && (
                <span className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" />
              )}
            </button>
          );
        })}
      </div>
      <label className="mt-5 block text-sm font-medium">
        {month + 1}月{selected.getDate()}日的日程
        <textarea
          className="entry-field mt-2 resize-none text-sm font-normal"
          rows={3}
          placeholder="写下这一天的安排…"
          value={items[key] ?? ""}
          maxLength={300}
          onChange={(e) => {
            const updated = { ...items };
            if (e.target.value) updated[key] = e.target.value;
            else delete updated[key];
            change(updated);
          }}
        />
      </label>
    </div>
  );
}
