"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CodeXml, ExternalLink, Globe, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

import { PermissionPanel } from "@/components/market/grants";
import { Button } from "@/components/ui/button";
import { api, message, ServiceError } from "@/lib/client/api";
import { sandboxDocument } from "@/lib/client/sandbox";
import {
  callSchema,
  commandKey,
  granted,
  grants,
  injectSdk,
  invokeStorage,
  namespace,
} from "@/lib/client/sdk";
import { getPackage } from "@/lib/client/storage";
import type { CatalogApp, Release } from "@/lib/market";
import { type NodeCall, type NodeResponse, nodeCall } from "@/lib/validation/runtime";
import { useDesktop } from "./state";

type InstalledProps = { id: string; name: string; release: Release };
const allow =
  "camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; screen-wake-lock 'none'; clipboard-read 'none'; clipboard-write 'none'; payment 'none'";

function Waiting({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center gap-2 text-sm text-hint">
      <LoaderCircle className="size-4 animate-spin" />
      {text}
    </div>
  );
}

function Failure({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center text-sm text-hint">
      <ShieldCheck className="size-9 text-slate-400" />
      <p className="max-w-sm leading-6">{text}</p>
      {retry && (
        <Button variant="outline" onClick={retry}>
          <RefreshCw />
          重试
        </Button>
      )}
    </div>
  );
}

function HtmlApp({ name, id, release, command }: InstalledProps & { command?: string }) {
  const {
    data: { viewer },
  } = useDesktop();
  const { open, notify, data } = useDesktop();
  const frame = useRef<HTMLIFrameElement>(null);
  const [token] = useState(() => crypto.randomUUID());
  const last = useRef(0);
  useEffect(() => {
    function receive(e: MessageEvent) {
      const port = e.ports[0];
      if (
        !port ||
        e.source !== frame.current?.contentWindow ||
        e.origin !== "null" ||
        e.data?.channel !== "hutian-sdk" ||
        e.data.token !== token
      )
        return;
      try {
        const call = callSchema.parse(e.data.call);
        const permission =
          call.method === "send" ? "transfer" : call.method === "notify" ? "notify" : "storage";
        if (
          !release.permissions?.includes(permission) ||
          !granted(grants(viewer.id, id, release), permission)
        )
          throw Error("请先在应用顶部授权");
        let result: string | boolean | null = true;
        if (call.method === "register") {
          const k = commandKey(viewer.id, id);
          localStorage.setItem(k, JSON.stringify({ digest: release.digest, label: call.value }));
        } else if (call.method === "send" || call.method === "notify") {
          if (Date.now() - last.current < 1500) throw Error("请求太频繁");
          last.current = Date.now();
          if (call.method === "notify") notify(`${name} · ${call.value}`, id);
          else {
            if (
              call.target !== "flows" &&
              !data.apps.some(
                (app) => app.id === call.target && app.installed && !app.installed.removed,
              )
            )
              throw Error("请先安装目标应用");
            if (
              !window.confirm(
                name +
                  " 请求发送文本至 " +
                  call.target +
                  "，不会自动发送给模型。\n" +
                  call.value.slice(0, 180),
              )
            )
              throw Error("已取消");
            if (call.target === "freellm")
              open("freellm", {
                assistantDraft: { source: name, question: call.value.slice(0, 3000) },
              });
            else if (call.target === "flows") open("flows", { text: call.value });
            else
              open("devtoys", {
                section: "text",
                localInput: {
                  file: new File([call.value], "transfer.txt", { type: "text/plain" }),
                  text: call.value,
                },
              });
          }
        } else
          result = invokeStorage(
            namespace(viewer.id, id),
            call.key,
            call.method === "get" ? undefined : call.value,
          );
        port.postMessage({ value: result });
      } catch (error) {
        port.postMessage({ error: message(error) });
      } finally {
        port.close();
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [data.apps, viewer.id, name, id, notify, open, release, token]);
  const pkg = useQuery({
    networkMode: "always",
    queryKey: ["package", viewer.id, id, release.digest],
    queryFn: async () =>
      new TextDecoder("utf-8", { fatal: true }).decode(await getPackage(viewer.id, id, release)),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  if (pkg.isPending) return <Waiting text="正在校验软件包…" />;
  if (pkg.isError) return <Failure text={message(pkg.error)} retry={() => void pkg.refetch()} />;
  return (
    <div className="flex h-full flex-col">
      <PermissionPanel id={id} release={release} />
      <iframe
        ref={frame}
        title={name}
        referrerPolicy="no-referrer"
        sandbox="allow-scripts"
        allow={allow}
        className="block size-full border-0 bg-white"
        srcDoc={sandboxDocument(
          (release.permissions?.length ? injectSdk(token, command) : "") + pkg.data,
        )}
      />
    </div>
  );
}

function ServiceApp({ name, release }: { name: string; release: Release }) {
  const [key, reload] = useState(0);
  const url = release.url;
  if (!url) return <Failure text="该版本没有有效的服务地址" />;
  return (
    <div className="flex size-full flex-col bg-white">
      <div className="flex shrink-0 items-center gap-2 border-b bg-slate-50 px-3 py-1.5 text-xs text-hint">
        <Globe className="size-3.5 shrink-0" />
        <span title={url} className="min-w-0 flex-1 truncate">
          {url.startsWith("/") ? "壶天在线服务" : url}
        </span>
        <Button variant="ghost" size="icon-sm" title="重新加载" onClick={() => reload(key + 1)}>
          <RefreshCw className="size-3.5" />
        </Button>
        {url.startsWith("http") && (
          <Button size="sm" variant="outline" asChild>
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={url}
              title="服务不允许嵌入或页面空白时，使用浏览器打开"
            >
              <ExternalLink className="size-3.5" />
              外部打开
            </a>
          </Button>
        )}
      </div>
      <iframe
        title={name}
        key={key}
        src={url}
        sandbox="allow-scripts allow-forms"
        allow={allow}
        referrerPolicy="no-referrer"
        className="w-full min-h-0 flex-1 border-0"
      />
    </div>
  );
}

function NodeApp({
  id,
  name,
  release,
  frame,
  retry,
}: InstalledProps & { frame: RefObject<HTMLIFrameElement | null>; retry: () => void }) {
  const {
    data: { viewer },
  } = useDesktop();
  const [session] = useState(() => crypto.randomUUID());
  const version = release.version;
  const [stopped, setStopped] = useState("");
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { open } = useDesktop();
  const enabled = viewer.canRunNode;
  const page = useQuery({
    queryKey: ["runtime", viewer.id, id, version, session],
    queryFn: () =>
      api<NodeResponse>("runtime", { id, version, session, action: "open" }, viewer.id),
    enabled,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });
  const { mutateAsync } = useMutation({
    scope: { id: session },
    mutationFn: (call: NodeCall) =>
      api<NodeResponse>("runtime", { id, version, session, action: "request", call }, viewer.id),
  });
  useEffect(() => {
    if (!enabled) return;
    clearTimeout(closeTimer.current);
    function receive(event: MessageEvent) {
      const port = event.ports[0];
      if (
        !port ||
        !frame.current ||
        event.source !== frame.current.contentWindow ||
        event.origin !== "null" ||
        event.data?.channel !== "hutian-node"
      )
        return;
      const input = nodeCall.safeParse(event.data.call);
      if (!input.success) {
        port.postMessage({ error: "不支持此请求路径、方法或内容格式" });
        port.close();
        return;
      }
      void mutateAsync(input.data)
        .then((result) => port.postMessage(result))
        .catch((error: unknown) => {
          if (error instanceof ServiceError && [403, 410, 502].includes(error.status))
            setStopped(message(error));
          port.postMessage({ error: message(error) });
        })
        .finally(() => port.close());
    }
    function shutdown() {
      void api("runtime", { id, version, session, action: "detach" }, viewer.id, true).catch(
        () => undefined,
      );
    }
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", shutdown);
    return () => {
      window.removeEventListener("message", receive);
      window.removeEventListener("pagehide", shutdown);
      // StrictMode 会重放一次挂载，延迟到下一个任务再真正关闭。
      closeTimer.current = setTimeout(shutdown, 0);
    };
  }, [id, version, session, enabled, frame, mutateAsync, viewer.id]);

  if (!enabled)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-hint">
        <ShieldCheck />
        <p>此应用需要 Node.js 容器。请在设置中查看当前账号的运行权限，或注册已部署的服务网址。</p>
        <Button onClick={() => open("settings", { section: "runtime" })}>检测运行环境</Button>
      </div>
    );
  if (page.isPending) return <Waiting text="正在启动独立的 Node.js 容器…" />;
  if (page.isError || stopped)
    return <Failure text={stopped || message(page.error)} retry={retry} />;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b bg-slate-50 px-3 py-2 text-xs text-hint">
        <CodeXml className="size-4 text-emerald-600" />
        Node.js · 独立容器
        <span className="flex-1 text-right">
          <button type="button" onClick={() => open("monitor")}>
            任务管理器 · 未开启后台时闲置 5 分钟回收
          </button>
        </span>
      </div>
      <iframe
        className="w-full min-h-0 flex-1 border-0 bg-white"
        ref={frame}
        title={name}
        allow={allow}
        referrerPolicy="no-referrer"
        sandbox="allow-scripts"
        srcDoc={sandboxDocument(page.data.body, true)}
      />
    </div>
  );
}

export function SandboxedApp({
  app,
  active,
  command,
}: {
  app: CatalogApp;
  active: boolean;
  command?: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [generation, restart] = useState(0);
  const { open } = useDesktop();
  if (!app.installed) return null;
  const props = { id: app.id, name: app.name, release: app.installed };
  return (
    <div className="relative size-full">
      {app.kind === "service" ? (
        <ServiceApp {...props} />
      ) : app.kind === "node" ? (
        <NodeApp key={generation} frame={frame} retry={() => restart(generation + 1)} {...props} />
      ) : (
        <HtmlApp {...props} command={command} />
      )}
      {!active && (
        <button
          type="button"
          className="absolute inset-0"
          aria-label={`激活${app.name}`}
          onPointerDown={() => open(app.id)}
          onClick={() => open(app.id)}
        />
      )}
    </div>
  );
}
