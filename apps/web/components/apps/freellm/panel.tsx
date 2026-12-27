"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUp,
  Bookmark,
  Check,
  ChevronDown,
  CircleDashed,
  History,
  LoaderCircle,
  Menu,
  MessageSquare,
  PencilLine,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Unplug,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useAppKeys, useKeyboard } from "@/components/desktop/keyboard";
import { useDesktop } from "@/components/desktop/state";
import type { WindowState } from "@/components/desktop/windows";
import { CopyButton, SaveText, Wait } from "@/components/tools/shared";
import { Button } from "@/components/ui/button";
import { api, message, ServiceError } from "@/lib/client/api";
import {
  type ChatSession,
  historyFor,
  newChat,
  storeChat,
  streamChat,
  titleOf,
  transcript,
} from "@/lib/client/freellm";
import { cn } from "@/lib/utils";
import {
  type ChatInput,
  contextFor,
  type FreeLlmInfo,
  type ModelStatus,
  maxQuestion,
  questionSchema,
  type Turn,
} from "@/lib/validation/freellm";
import { Answer, AssistantMark, ViewInTools } from "./answer";
import { DataHint, Intro, Setup } from "./intro";

function loadSaved(viewer: string) {
  try {
    return historyFor(viewer);
  } catch {
    return [];
  }
}
function labelOf(model: string) {
  return model === "free-fast"
    ? "free-fast · 快速"
    : model === "free-smart"
      ? "free-smart · 推理"
      : model === "free"
        ? "free · 自动"
        : model.startsWith("ollama/")
          ? model.slice(7)
          : model;
}
function HistoryPane({
  current,
  sessions,
  choose,
  remove,
  add,
  close,
  pending,
}: {
  current: ChatSession;
  sessions: ChatSession[];
  choose: (s: ChatSession) => void;
  remove: (s: ChatSession) => void;
  add: () => void;
  close: () => void;
  pending: boolean;
}) {
  const { label } = useKeyboard();
  const [term, filter] = useState("");
  const shown = [current, ...sessions]
    .filter((s) => titleOf(s).toLowerCase().includes(term.trim().toLowerCase()))
    .sort((a, b) => b.updated - a.updated);
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 border-r border-slate-200/80 bg-slate-50 px-3.5 py-4">
      <div className="flex items-center gap-2">
        <Button
          className="h-10 flex-1 rounded-xl bg-teal-700 text-white hover:bg-teal-800"
          onClick={add}
          title={label("chat.new", "新建对话")}
          disabled={pending}
        >
          <Plus />
          新建对话
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="@3xl/assistant:hidden"
          aria-label="收起对话列表"
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <div className="mt-2 flex items-center gap-2 px-1 text-[12px] font-medium text-hint">
        <History className="size-3.5" />
        对话记录
      </div>
      {(sessions.length >= 4 || term) && (
        <input
          type="search"
          aria-label="搜索对话"
          placeholder="搜索对话"
          value={term}
          onChange={(e) => filter(e.target.value)}
          className="entry-field h-8 bg-white text-xs"
        />
      )}
      <section className="min-h-0 flex-1 space-y-1 overflow-y-auto" aria-label="历史对话">
        {!shown.length && <p className="p-2 text-xs text-hint">未找到对话</p>}
        {shown.map((s) => (
          <div
            key={s.id}
            className={cn(
              "group flex items-center gap-1 rounded-xl pr-1",
              s.id === current.id
                ? "bg-teal-100/65 text-teal-900"
                : "text-slate-600 hover:bg-slate-200/50",
            )}
          >
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 p-2.5 text-left"
              title={titleOf(s)}
              aria-label={titleOf(s)}
              disabled={pending}
              aria-current={s.id === current.id}
              onClick={() => choose(s)}
            >
              {s.saved === s.updated ? (
                <Bookmark className="size-4 shrink-0 text-teal-700" aria-label="已保存" />
              ) : (
                <MessageSquare className="size-4 shrink-0" />
              )}
              <span className="truncate text-[13px]">{titleOf(s)}</span>
            </button>
            {(!!s.turns.length || !!s.draft) && (
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={pending}
                aria-label={`删除对话 ${titleOf(s)}`}
                onClick={() => remove(s)}
                className="text-hint hover:text-rose-600"
              >
                <Trash2 className="size-3.5" />
              </Button>
            )}
          </div>
        ))}
      </section>
      <p className="flex gap-2 border-t border-slate-200 px-1 pt-3 text-xs leading-5 text-hint">
        <CircleDashed className="mt-0.5 size-4 shrink-0" />
        临时对话在关窗后清除。点击保存可留在本机。
      </p>
    </div>
  );
}
function Exchange({
  turn,
  last,
  retry,
  edit,
}: {
  turn: Turn;
  last: boolean;
  retry: () => void;
  edit: () => void;
}) {
  const { label } = useKeyboard();
  return (
    <div className="space-y-5">
      <div className="ml-auto flex w-fit max-w-[92%] flex-col items-end gap-1.5">
        <p className="rounded-[18px] rounded-tr-sm bg-teal-50 px-4 py-2.5 text-sm leading-6 wrap-anywhere whitespace-pre-wrap text-teal-950">
          {turn.question}
        </p>
        <div className="flex items-center gap-1 text-hint">
          {last && (
            <Button
              size="icon-sm"
              variant="ghost"
              title="编辑问题"
              aria-label="编辑问题"
              onClick={edit}
            >
              <PencilLine />
            </Button>
          )}
          <CopyButton compact text={turn.question} label="复制问题" />
        </div>
      </div>
      <div className="flex gap-3">
        <AssistantMark />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex min-h-7 flex-wrap items-center gap-2">
            <strong className="text-sm font-semibold">FreeLLM</strong>
            <span className="truncate text-xs text-hint">{labelOf(turn.model)}</span>
          </div>
          {turn.status === "generating" ? (
            <p className="text-sm leading-7 wrap-anywhere whitespace-pre-wrap text-slate-800">
              {turn.answer || (
                <span className="inline-flex items-center gap-2 text-hint">
                  <LoaderCircle className="size-4 animate-spin" />
                  正在生成…
                </span>
              )}
              <span
                aria-hidden="true"
                className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-teal-500 align-middle"
              />
            </p>
          ) : turn.answer ? (
            <Answer text={turn.answer} />
          ) : null}
          {turn.status === "error" && (
            <p
              role="alert"
              className="flex gap-2 rounded-xl bg-rose-50 p-3 text-[13px] leading-5 text-rose-700"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {turn.error || "回答没有完成，请重试"}
            </p>
          )}
          {turn.status === "stopped" && (
            <p role="status" className="text-xs text-hint">
              已停止生成
            </p>
          )}
          {turn.status === "limited" && (
            <p role="status" className="text-xs text-hint">
              回答已达长度上限，可以发送“请继续”。
            </p>
          )}
          {turn.status !== "generating" && (
            <div className="flex flex-wrap items-center gap-1 text-hint">
              {!!turn.answer && (
                <>
                  <CopyButton
                    compact
                    text={turn.answer}
                    label="复制回答"
                    title={last ? label("chat.copy", "复制回答") : undefined}
                  />
                  <ViewInTools text={turn.answer} />
                </>
              )}
              {last && (
                <Button
                  variant="ghost"
                  size="sm"
                  title={label("chat.retry", "重新回答")}
                  onClick={retry}
                >
                  <RefreshCw />
                  重新回答
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

type StreamTask = { id: string; payload: ChatInput; abort: AbortController };
export default function FreeLlm({ item }: { item: WindowState }) {
  const { data, confirm, open, notify } = useDesktop();
  const viewer = data.viewer.id;
  const { label } = useKeyboard();
  const info = useQuery({
    queryKey: ["freellm", viewer],
    queryFn: () => api<FreeLlmInfo>("freellm", undefined, viewer),
    staleTime: 60000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const config = info.data?.state === "configured" ? info.data : undefined;
  const [selected, setModel] = useState("");
  const model = config?.models.includes(selected) ? selected : (config?.models[0] ?? "");
  const [chat, update] = useState<ChatSession>(newChat);
  const [sessions, replace] = useState(() => loadSaved(viewer));
  const [sidebar, toggle] = useState(false);
  const active = useRef<AbortController>(undefined);
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const {
    handleSubmit,
    control,
    register,
    reset,
    setFocus,
    getValues,
    formState: { errors },
  } = useForm<{ question: string }>({
    resolver: zodResolver(questionSchema),
    defaultValues: { question: "" },
  });
  const input = useWatch({ control, name: "question", defaultValue: "" });
  const incoming = item.intent.assistantDraft;
  const probe = useMutation({
    mutationFn: () => api<ModelStatus>("freellm", { action: "models" }, viewer),
    onSuccess: ({ listed }) =>
      notify(
        listed.includes(model)
          ? "网关已连接，所选模型在列表中"
          : "网关已连接，当前模型未在列表中声明",
      ),
    onError: (e) => notify(message(e), undefined, true),
  });
  function editLast(id: string, change: (old: Turn) => Turn) {
    update((s) => {
      const last = s.turns.at(-1);
      if (s.id !== id || !last) return s;
      return { ...s, turns: [...s.turns.slice(0, -1), change(last)] };
    });
  }
  const send = useMutation({
    gcTime: 0,
    retry: false,
    networkMode: "always",
    mutationFn: ({ id, payload, abort }: StreamTask) =>
      streamChat(viewer, payload, abort.signal, (text) => {
        if (active.current !== abort) return;
        editLast(id, (t) => ({ ...t, answer: t.answer + text }));
      }),
    onSuccess: (limited, { id, abort }) => {
      if (active.current === abort)
        editLast(id, (t) => ({
          ...t,
          status: abort.signal.aborted ? "stopped" : limited ? "limited" : "done",
        }));
    },
    onError: (e, { id, abort }) => {
      if (active.current === abort)
        editLast(id, (t) => ({
          ...t,
          status: abort.signal.aborted ? "stopped" : "error",
          error: e instanceof ServiceError ? e.message : "连接意外中断，请检查网络后重试",
        }));
    },
    onSettled: (_data, _error, { abort }) => {
      if (active.current === abort) active.current = undefined;
    },
  });
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = undefined;
    },
    [],
  );
  useEffect(() => {
    const el = scroller.current;
    if (el && follow.current) el.scrollTop = chat.turns.length ? el.scrollHeight : 0;
  }, [chat.turns]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const resize = new ResizeObserver(() => {
      if (follow.current) el.scrollTop = el.scrollHeight;
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  function fill(value: string) {
    reset({ question: value });
    setFocus("question");
  }
  function switchTo(next: ChatSession, value?: string) {
    if (active.current) return;
    toggle(false);
    if (next.id === chat.id) return;
    const typed = getValues("question");
    const remaining = sessions.filter((s) => s.id !== next.id);
    if (chat.turns.length || typed.trim()) remaining.unshift({ ...chat, draft: typed });
    replace(remaining);
    update({ ...next, draft: undefined });
    follow.current = true;
    fill(value ?? next.draft ?? "");
  }
  function propose(text: string) {
    if (getValues("question").trim()) switchTo(newChat(), text);
    else fill(text);
  }
  function remove(session: ChatSession) {
    confirm({
      title: "删除这段对话？",
      body: "会删除当前窗口中的记录和对应的本机副本，无法恢复。",
      label: "删除",
      onAccept: () => {
        if (active.current) return;
        try {
          if (session.saved) storeChat(viewer, session, true);
          if (chat.id === session.id) {
            update(newChat());
            reset({ question: "" });
          } else replace((list) => list.filter((s) => s.id !== session.id));
        } catch {
          notify("无法删除本机副本，请重新打开工具后重试", undefined, true);
        }
      },
    });
  }
  function save() {
    try {
      storeChat(viewer, chat);
      update((s) => ({ ...s, saved: s.updated }));
      notify("对话已保存在本机");
    } catch (e) {
      notify(
        e instanceof Error && e.name === "Error" ? e.message : "无法保存对话，请先下载副本",
        undefined,
        true,
      );
    }
  }
  function submit(question: string, submittedAt: number, retry = false) {
    if (!question.trim() || active.current || !model || !config || probe.isPending) return;
    if (chat.turns.length >= 50 && !retry) {
      notify("本段对话已达 50 轮，请新建对话", undefined, true);
      return;
    }
    const previous = retry ? chat.turns.slice(0, -1) : chat.turns;
    const next: Turn = { answer: "", model, question, status: "generating" };
    const abort = new AbortController();
    active.current = abort;
    follow.current = true;
    update({
      ...chat,
      updated: Math.max(submittedAt, chat.updated + 1),
      turns: [...previous, next],
    });
    if (!retry) {
      reset({ question: "" });
    }
    send.mutate({
      id: chat.id,
      abort,
      payload: { model, messages: contextFor(previous, question) },
    });
  }
  const pending = send.isPending;
  const saved = chat.updated === chat.saved;
  const last = chat.turns.at(-1);
  useEffect(() => {
    if (config && document.activeElement?.getAttribute("data-window-id") === "freellm")
      setFocus("question");
  }, [config, setFocus]);
  useAppKeys("freellm", {
    "chat.new": () => {
      if (!pending) switchTo(newChat());
    },
    "chat.focus": () => {
      toggle(false);
      if (config) setFocus("question");
    },
    "chat.save": () => {
      if (!last) notify("发送问题后可以保存对话");
      else if (pending) notify("请等待回答完成或先停止生成");
      else if (saved) notify("对话已保存在本机");
      else save();
    },
    "chat.copy": async () => {
      if (!last?.answer || pending) {
        notify("暂无可复制的回答");
        return;
      }
      try {
        await navigator.clipboard.writeText(last.answer);
        notify("已复制最近的回答");
      } catch {
        notify("无法写入剪贴板，请选中回答手动复制", undefined, true);
      }
    },
    "chat.retry": (triggeredAt) => {
      if (config && last && !pending) submit(last.question, triggeredAt, true);
    },
    escape: sidebar ? () => toggle(false) : pending ? () => active.current?.abort() : undefined,
  });
  const history = (
    <HistoryPane
      current={chat}
      sessions={sessions}
      choose={switchTo}
      add={() => switchTo(newChat())}
      remove={remove}
      close={() => toggle(false)}
      pending={pending}
    />
  );
  return (
    <div className="@container/assistant relative flex h-full min-h-0 overflow-hidden bg-white text-ink">
      <div
        className={cn(
          "absolute inset-0 z-20 @3xl/assistant:static @3xl/assistant:block @3xl/assistant:w-56 @3xl/assistant:shrink-0",
          sidebar ? "block" : "hidden",
        )}
      >
        {sidebar && (
          <button
            type="button"
            aria-label="关闭对话列表"
            className="absolute inset-0 bg-slate-900/20 @3xl/assistant:hidden"
            onClick={() => toggle(false)}
          />
        )}
        <div className="relative h-full w-60 max-w-[90%] @3xl/assistant:w-full @3xl/assistant:max-w-none">
          {history}
        </div>
      </div>
      <div className="@container/chat flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-14 shrink-0 items-center gap-1 border-b border-slate-100 px-2 @md/chat:px-5">
          <Button
            size="icon"
            variant="ghost"
            className="@3xl/assistant:hidden"
            aria-label="打开对话列表"
            onClick={() => toggle(true)}
          >
            <Menu />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="@3xl/assistant:hidden"
            aria-label="新建对话"
            title={label("chat.new", "新建对话")}
            disabled={pending}
            onClick={() => switchTo(newChat())}
          >
            <Plus />
          </Button>
          {config ? (
            <div className="relative flex min-w-0 items-center">
              <select
                value={model}
                title={model}
                disabled={pending || probe.isPending}
                className="h-9 min-w-0 max-w-full cursor-pointer appearance-none truncate rounded-xl bg-slate-50 py-1.5 pr-8 pl-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                aria-label="选择模型"
                onChange={(e) => setModel(e.target.value)}
              >
                {config.models.map((m) => (
                  <option key={m} value={m}>
                    {labelOf(m)}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-hint" />
            </div>
          ) : (
            <span className="truncate pl-1 text-sm text-hint">FreeLLM</span>
          )}
          {config && (
            <Button
              size="icon"
              variant="ghost"
              title="检查网关连接"
              aria-label="检查网关连接"
              className="text-hint @max-xs/chat:hidden"
              disabled={pending || probe.isPending}
              onClick={() => probe.mutate()}
            >
              {probe.isPending ? (
                <LoaderCircle className="animate-spin" />
              ) : probe.isSuccess ? (
                <Check className="text-teal-700" />
              ) : (
                <Unplug />
              )}
            </Button>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1 text-hint">
            {chat.turns.length ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className={cn(saved && "text-teal-700")}
                  disabled={pending || saved}
                  onClick={save}
                  title={label(
                    "chat.save",
                    saved ? "已保存" : chat.saved ? "更新本机副本" : "保存到本机",
                  )}
                  aria-label={saved ? "已保存" : chat.saved ? "更新本机副本" : "保存到本机"}
                >
                  <Bookmark className={cn(saved && "fill-current")} />
                  <span className="hidden @md/chat:inline">
                    {saved ? "已保存" : chat.saved ? "更新保存" : "保存对话"}
                  </span>
                </Button>
                {!pending && (
                  <div className="hidden @xs/chat:flex">
                    <SaveText text={transcript(chat)} name="FreeLLM.md" />
                  </div>
                )}
              </>
            ) : (
              <span className="hidden items-center gap-1 text-xs @sm/chat:flex">
                <CircleDashed className="size-3.5" />
                临时对话
              </span>
            )}
          </div>
        </div>
        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
          }}
          className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 @md/chat:px-8"
        >
          {chat.turns.length ? (
            <section aria-label="对话内容" className="mx-auto max-w-3xl space-y-7 pt-6 pb-5">
              {Object.entries(chat.turns).map(([key, turn]) => (
                <Exchange
                  key={key}
                  turn={turn}
                  last={last === turn && !pending && !!config}
                  edit={() => propose(turn.question)}
                  retry={() => submit(turn.question, Date.now(), true)}
                />
              ))}
            </section>
          ) : info.isPending ? (
            <Wait>正在读取模型配置…</Wait>
          ) : config ? (
            <Intro choose={propose} />
          ) : (
            <Setup info={info.data} refresh={() => void info.refetch()} />
          )}
        </div>
        {incoming && config && (
          <div className="mx-4 mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-teal-100 bg-teal-50 p-2.5 text-xs text-teal-800">
            <span className="mr-auto">收到来自「{incoming.source}」的草稿，尚未发送。</span>
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => {
                switchTo(newChat(), incoming.question);
                open("freellm", { section: "chat" });
              }}
            >
              放入新对话
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="忽略草稿"
              onClick={() => open("freellm", { section: "chat" })}
            >
              <X />
            </Button>
          </div>
        )}
        {config ? (
          <div className="shrink-0 px-3 pb-3 @sm/chat:px-6 @sm/chat:pb-4">
            <form
              onSubmit={(event) => {
                const submittedAt = Date.now();
                void handleSubmit(({ question }) => submit(question, submittedAt))(event);
              }}
              className="mx-auto max-w-3xl rounded-[20px] border border-slate-200 bg-white p-2 shadow-sm transition focus-within:border-teal-400 focus-within:ring-3 focus-within:ring-teal-500/10"
            >
              <div className="flex flex-wrap items-center gap-3 px-2 text-xs text-hint">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    propose(
                      "请生成一个完整的单文件 HTML 应用，只输出 html 代码块。内嵌 CSS 和 JS，禁止外部请求。需求如下\n" +
                        getValues("question"),
                    )
                  }
                >
                  生成应用
                </button>
                <label className="cursor-pointer">
                  文本或图片
                  <input
                    type="file"
                    className="sr-only"
                    disabled={pending}
                    accept="text/*,.json,.md,.csv,image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      if (file.type.startsWith("image/")) {
                        if (
                          !data.apps.some(
                            (a) => a.id === "powertoys" && a.installed && !a.installed.removed,
                          )
                        ) {
                          open("market", { detail: "powertoys" });
                          return;
                        }
                        open("powertoys", { section: "ocr", localInput: { file } });
                        notify("识别完成后，点击「问助手」检查文字再发送。");
                        return;
                      }
                      if (file.size > 64000) {
                        notify("文件太大，请先摘选文本");
                        return;
                      }
                      try {
                        const text = await file.text();
                        const next = `请处理文件 ${file.name} 的内容\n${text}`;
                        if (next.length > maxQuestion) {
                          notify("内容超过 4000 字，请先摘选文本");
                          return;
                        }
                        propose(next);
                      } catch {
                        notify("文件读取失败", undefined, true);
                      }
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => open("flows", { text: getValues("question") })}
                >
                  交给工作流
                </button>
              </div>
              <textarea
                {...register("question")}
                data-keyboard-focus=""
                aria-label="向 FreeLLM 提问"
                title={label("chat.focus", "聚焦提问框")}
                className="field-sizing-content block max-h-[min(160px,22dvh)] min-h-14 w-full resize-none overflow-auto px-2.5 pt-1.5 text-sm leading-6 outline-none placeholder:text-slate-400"
                maxLength={maxQuestion}
                placeholder="输入问题，或粘贴需要处理的文本…"
                rows={2}
                spellCheck={false}
                autoComplete="off"
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.altKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    if (!pending && !e.repeat) e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <div className="flex min-h-9 items-center gap-2 pl-2 text-[11px] text-hint">
                {errors.question ? (
                  <span role="alert" className="text-rose-600">
                    {errors.question.message}
                  </span>
                ) : (
                  <span className="hidden @sm/chat:inline">
                    {pending ? "Esc 停止生成" : "Enter 发送　Shift + Enter 换行"}
                  </span>
                )}
                <span className="ml-auto tabular-nums">
                  {input.length} / {maxQuestion}
                </span>
                {pending ? (
                  <Button
                    aria-label="停止生成"
                    title="停止生成 · Esc"
                    size="icon-lg"
                    type="button"
                    className="rounded-full bg-teal-700 text-white hover:bg-teal-800"
                    onClick={() => active.current?.abort()}
                  >
                    <Square className="size-3.5 fill-current" />
                  </Button>
                ) : (
                  <Button
                    aria-label="发送"
                    type="submit"
                    title="发送 · Enter"
                    size="icon-lg"
                    className="rounded-full bg-teal-700 text-white hover:bg-teal-800 disabled:bg-slate-300"
                    disabled={!input.trim() || probe.isPending}
                  >
                    <ArrowUp className="size-5" />
                  </Button>
                )}
              </div>
            </form>
            <DataHint local={config.loopback} />
          </div>
        ) : (
          !!chat.turns.length && (
            <Button variant="outline" className="m-4" onClick={() => switchTo(newChat())}>
              查看连接设置
            </Button>
          )
        )}
      </div>
    </div>
  );
}
