"use client";

import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  changeDesktop,
  desktopKey,
  hub,
  message,
  publishApp,
  ServiceError,
} from "@/lib/client/api";
import { clearApp } from "@/lib/client/sdk";
import { dropPackage, getPackage } from "@/lib/client/storage";
import type { AppInfo } from "@/lib/hub";
import { type CatalogApp, type DesktopState, isSystemApp, systemApps } from "@/lib/market";
import { conversationKey } from "@/lib/tools/preferences";
import type { DesktopAction, PublishInput } from "@/lib/validation/market";
import { useProfile } from "./profile";
import { appBase, useWindows } from "./windows";

export const sessionChannel = "hutian-session-change";
export async function forgetDesktop(client: QueryClient) {
  useWindows.getState().clear();
  for (const key of [
    "document",
    "files",
    "package",
    "runtime",
    "freellm",
    "queue",
    "account",
    "hub",
    "probe",
    "sharing",
    "catalog",
    "developers",
    "snapshots",
    "knowledge",
    "processes",
    "today",
    "environment",
  ])
    client.removeQueries({ queryKey: [key] });
  await client.resetQueries({ queryKey: desktopKey });
}

type Feedback = { text: string; error?: boolean; openId?: string };
export type NameRequest = {
  title: string;
  initial?: string;
  hint?: string;
  max?: number;
  allowEmpty?: boolean;
  used?: string[];
  accept: (value: string) => void;
};
export type Confirmation = { title: string; body: string; label: string; onAccept: () => void };
export function useDesktopModel(data: DesktopState) {
  const client = useQueryClient();
  const viewer = data.viewer.id;
  const [feedback, setFeedback] = useState<Feedback>();
  const [nameRequest, requestName] = useState<NameRequest>();

  const [confirmation, confirm] = useState<Confirmation>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const processing = useRef(false);
  const { open, close } = useWindows.getState();

  const dirty = useRef(new Set<string>());
  const [history, log] = useState<(Feedback & { time: number; key: string })[]>([]);
  const [unread, mark] = useState(false);
  function hasDraft(id: string) {
    // 文档窗口在卸载时提交末次输入，失败的原文保留在独立的文档缓存。
    if (id === "freellm")
      return Boolean(
        document
          .querySelector<HTMLTextAreaElement>('[data-window-id="freellm"] textarea')
          ?.value.trim() ||
          document.querySelector('[data-window-id="freellm"] [title^="停止生成"]'),
      );
    return dirty.current.has(id);
  }
  useEffect(() => {
    function protect(e: BeforeUnloadEvent) {
      if (useWindows.getState().windows.some((w) => hasDraft(w.id))) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  });
  function requestClose(id: string, keyboard = false, after?: () => void) {
    const finish = () => {
      dirty.current.delete(id);
      close(id);
      after?.();
    };
    const base = appBase(id);
    const name = isSystemApp(base)
      ? systemApps[base].name
      : data.apps.find((app) => app.id === base)?.name;
    if (!hasDraft(id) && !keyboard) return finish();
    confirm({
      title: `关闭「${name ?? "当前窗口"}」？`,
      body: "未保存的输入和正在运行的任务可能丢失。按 Esc 可以继续编辑。",
      label: "关闭窗口",
      onAccept: finish,
    });
  }
  const notify = useCallback((text: string, openId?: string, error = false) => {
    clearTimeout(timer.current);
    setFeedback({ text, openId, error });
    const time = Date.now();
    const key = crypto.randomUUID();
    log((old) => [{ text, openId, error, time, key }, ...old].slice(0, 60));
    mark(true);
    timer.current = setTimeout(() => setFeedback(undefined), 4200);
  }, []);
  useEffect(() => {
    if (sessionStorage.getItem("hutian-migration-warning") === viewer) {
      sessionStorage.removeItem("hutian-migration-warning");
      queueMicrotask(() => notify("访客数据未迁移完成，请到同步与备份重试", "settings", true));
    }
  }, [viewer, notify]);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("standalone")) return;
    const run = () =>
      void import("@/lib/client/snapshots")
        .then((s) => s.schedule(viewer))
        .catch(() => notify("创建定时快照失败，请检查本机空间", "settings", true));
    const start = setTimeout(run, 5000);
    const timer = setInterval(run, 1800000);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, [viewer, notify]);
  const preferences = useProfile(data, (text) => notify(text, undefined, true));
  const mutation = useMutation({
    mutationFn: async (input: DesktopAction | PublishInput) => {
      await client.cancelQueries({ queryKey: desktopKey });
      if (!("action" in input)) return publishApp(viewer, input);
      const app = "id" in input ? data.apps.find((entry) => entry.id === input.id) : undefined;
      if (input.action === "remove" || input.action === "install") {
        const draft = client.getQueryData<{ saved: number; changes: number }>([
          "document",
          viewer,
          input.id,
        ]);
        if (draft && draft.saved !== draft.changes) {
          open(input.id);
          throw new Error("应用中有未保存的修改，请保存后重试");
        }
      }
      if (app && input.action === "install") {
        if (dirty.current.has(app.id)) throw new Error("请先保存并关闭应用");
        if (app.installed && app.installed.version !== input.version) {
          const { captureSnapshot, policyKey } = await import("@/lib/client/snapshots");
          if (["daily", "weekly"].includes(localStorage.getItem(policyKey(viewer)) ?? ""))
            await captureSnapshot(viewer, `升级前 · ${app.name}`);
        }
        if (input.rollback) {
          const { versions } = await hub<AppInfo>(viewer, { action: "detail", id: app.id });
          const target = versions.find(
            (v) => v.version === input.version && v.digest === input.digest,
          );
          if (!target) throw Error("版本已失效");
          await getPackage(viewer, app.id, target);
        } else await getPackage(viewer, app.id, app.latest);
      }
      const desktop = await changeDesktop(data, input);
      if (
        app &&
        (input.action === "remove" || input.action === "purge" || input.action === "install")
      ) {
        dirty.current.delete(app.id);
        close(app.id);
        if (
          app.installed &&
          (input.action === "purge" ||
            (input.action === "install" && input.digest !== app.installed.digest))
        )
          void dropPackage(viewer, app.id, app.installed);
        if (input.action === "purge") {
          try {
            clearApp(viewer, app.id);
            localStorage.removeItem(`hutian:draft:${viewer}:${app.id}`);
          } catch {
            notify("本机应用数据未能清除", undefined, true);
          }
          client.removeQueries({ queryKey: ["document", viewer, app.id] });
          if (app.id === "freellm") {
            try {
              localStorage.removeItem(conversationKey(viewer));
            } catch {
              return { desktop, id: "", warning: "安装已删除，浏览器未允许清除本机对话。" };
            }
          }
        }
      }
      return { desktop, id: "" };
    },
    onSuccess({ desktop }) {
      if (client.getQueryData<DesktopState>(desktopKey)?.viewer.id === viewer)
        client.setQueryData(desktopKey, desktop);
    },
    onError(error) {
      notify(message(error), undefined, true);
      if (error instanceof ServiceError && [401, 404, 409].includes(error.status))
        void client.invalidateQueries({ queryKey: desktopKey });
    },
  });

  async function run(input: DesktopAction | PublishInput) {
    if (processing.current) return;
    processing.current = true;
    try {
      return await mutation.mutateAsync(input);
    } catch {
      return undefined;
    } finally {
      processing.current = false;
    }
  }

  async function change(command: DesktopAction, text?: string, openId?: string) {
    const result = await run(command);
    if (result && "warning" in result && typeof result.warning === "string")
      notify(result.warning, undefined, true);
    else if (result && text) notify(text, openId);
    return !!result;
  }

  async function install(app: CatalogApp) {
    if (!data.apps.some((a) => a.id === app.id)) {
      try {
        await getPackage(viewer, app.id, app.latest);
      } catch (error) {
        notify(message(error), undefined, true);
        return false;
      }
    }
    const updating = app.installed && !app.installed.removed;
    return change(
      { action: "install", id: app.id, version: app.latest.version, digest: app.latest.digest },
      app.name + (updating ? ` 已更新至 ${app.latest.version}` : " 已添加到桌面"),
      app.id,
    );
  }

  function remove(app: CatalogApp) {
    confirm({
      title: `移除「${app.name}」？`,
      body: "将关闭窗口并移至归墟，之后仍可恢复应用和数据。",
      label: "移至归墟",
      onAccept: () => void change({ action: "remove", id: app.id }, `${app.name} 已移至归墟`),
    });
  }

  return {
    data,
    open: (id: string, intent?: Parameters<typeof open>[1]) => {
      if (intent && dirty.current.has(id) && (id === "flows" || id === "publish")) {
        confirm({
          title: "替换正在编辑的内容？",
          body: "新内容将覆盖当前窗口中的输入。",
          label: "替换",
          onAccept: () => {
            dirty.current.delete(id);
            open(id, intent);
            if (intent.html || intent.text || intent.bundle) dirty.current.add(id);
          },
        });
        return;
      }
      open(id, intent);
      if (intent?.html || intent?.text || intent?.bundle) dirty.current.add(id);
    },
    change,
    install,
    remove,
    notify,
    nameRequest,
    requestName,
    feedback,
    ...preferences,
    history,
    unread,
    readAll: () => mark(false),
    clearHistory: () => {
      mark(false);
      log([]);
    },
    requestClose,
    dirty,
    confirm,
    confirmation,
    publish: async (input: PublishInput) => run(input),
    busy: mutation.isPending,
    installing:
      mutation.isPending &&
      mutation.variables &&
      "action" in mutation.variables &&
      mutation.variables.action === "install"
        ? mutation.variables.id
        : null,
  };
}

export const DesktopContext = createContext<ReturnType<typeof useDesktopModel> | null>(null);
export function useDesktop() {
  const context = useContext(DesktopContext);
  if (!context) throw new Error("缺少桌面上下文");
  return context;
}
