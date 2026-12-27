"use client";

import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useRef, useState } from "react";
import { changeDesktop, desktopKey, message, publishApp, ServiceError } from "@/lib/client/api";
import { dropPackage, getPackage } from "@/lib/client/storage";
import type { CatalogApp, DesktopState } from "@/lib/market";
import { conversationKey } from "@/lib/tools/preferences";
import type { DesktopAction, PublishInput } from "@/lib/validation/market";
import { useWindows } from "./windows";

export const sessionChannel = "hutian-session-change";
export async function forgetDesktop(client: QueryClient) {
  useWindows.getState().clear();
  for (const key of ["document", "files", "package", "runtime", "freellm"])
    client.removeQueries({ queryKey: [key] });
  await client.resetQueries({ queryKey: desktopKey });
}

type Feedback = { text: string; error?: boolean; openId?: string };
export type Confirmation = { title: string; body: string; label: string; onAccept: () => void };
export function useDesktopModel(data: DesktopState) {
  const client = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback>();
  const [confirmation, confirm] = useState<Confirmation>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const processing = useRef(false);
  const { open, close } = useWindows.getState();
  const viewer = data.viewer.id;
  function notify(text: string, openId?: string, error = false) {
    clearTimeout(timer.current);
    setFeedback({ text, openId, error });
    timer.current = setTimeout(() => setFeedback(undefined), 4200);
  }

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
      if (app && input.action === "install") await getPackage(viewer, app.id, app.latest);
      const desktop = await changeDesktop(data, input);
      if (
        app &&
        (input.action === "remove" || input.action === "purge" || input.action === "install")
      ) {
        close(app.id);
        if (
          app.installed &&
          (input.action === "purge" ||
            (input.action === "install" && input.digest !== app.installed.digest))
        )
          void dropPackage(viewer, app.id, app.installed);
        if (input.action === "purge") {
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
    open,
    change,
    install,
    remove,
    notify,
    feedback,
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
