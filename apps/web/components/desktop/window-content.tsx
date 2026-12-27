"use client";

import { Pin, Search, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Calculator } from "@/components/apps/calculator";
import { Documents } from "@/components/apps/documents";
import { Files } from "@/components/apps/files";
import { Focus } from "@/components/apps/focus";
import { Market } from "@/components/market/market";
import { Publisher } from "@/components/market/publish";
import { Button } from "@/components/ui/button";
import {
  type CatalogApp,
  canUpdate,
  installedApps,
  matches,
  systemApps,
  utilities,
} from "@/lib/market";
import { searchMatch } from "@/lib/search";
import { AppGlyph } from "./icon";
import { SandboxedApp } from "./runtime";
import { Settings } from "./settings";
import { useDesktop } from "./state";
import { appBase, type WindowState } from "./windows";

const Utility = dynamic(() => import("@/components/apps/utilities"), { ssr: false });
const Flows = dynamic(() => import("@/components/apps/flows"), { ssr: false });
const FreeLlm = dynamic(() => import("@/components/apps/freellm/panel"), {
  ssr: false,
  loading: () => (
    <div role="status" className="grid h-full place-items-center text-sm text-hint">
      正在打开 FreeLLM…
    </div>
  ),
});
const Toolbox = dynamic(() => import("@/components/tools/toolbox"), {
  ssr: false,
  loading: () => (
    <div role="status" className="grid h-full place-items-center text-sm text-hint">
      正在打开工具箱…
    </div>
  ),
});

export function WindowContent({
  item,
  app,
  active,
}: {
  item: WindowState;
  app?: CatalogApp;
  active: boolean;
}) {
  const base = appBase(item.id);
  switch (base) {
    case "monitor":
    case "clipboard":
    case "knowledge":
    case "studio":
    case "sources":
    case "http":
    case "notebook":
      return <Utility item={item} />;
    case "flows":
      return (
        <Flows proposal={item.intent.flow} selected={item.intent.section} text={item.intent.text} />
      );
    case "inbox":
      return <Inbox />;
    case "freellm":
      return <FreeLlm item={item} />;
    case "devtoys":
    case "powertoys":
      return <Toolbox suite={base} item={item} active={active} />;
    case "market":
      return <Market intent={item.intent} />;
    case "publish":
      return <Publisher intent={item.intent} />;
    case "settings":
      return <Settings initial={item.intent.section} />;
    case "calendar":
    case "notes":
    case "tasks":
      return <Documents id={base} />;
    case "focus":
      return <Focus />;
    case "calculator":
      return <Calculator active={active} />;
    case "files":
      return <Files searchFor={item.intent.search} />;
    case "launchpad":
      return <Launchpad />;
    case "trash":
      return <Trash />;
    default:
      return app ? <SandboxedApp command={item.intent.command} app={app} active={active} /> : null;
  }
}

function Launchpad() {
  const { data, open, profile, update, notify } = useDesktop();
  const [term, setTerm] = useState("");
  const shown = installedApps(data.apps).filter((app) => matches(app, term));
  const ids = [...Object.keys(utilities), "flows"] as (keyof typeof utilities | "flows")[];
  const tools = ids.filter((id) =>
    searchMatch(systemApps[id].name, systemApps[id].description, term),
  );
  const count = shown.length + tools.length;
  return (
    <div className="p-5">
      <label className="relative mx-auto mb-6 block max-w-sm">
        <Search className="absolute top-3 left-3 size-4 text-hint" />
        <input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          className="entry-field pl-9"
          data-keyboard-focus=""
          placeholder="搜索已安装应用"
        />
      </label>
      {!!tools.length && (
        <>
          <h3 className="mb-3 text-xs font-medium text-hint">桌面工具</h3>
          <div className="mb-5 grid gap-2 @lg:grid-cols-2">
            {tools.map((id) => {
              const tool = systemApps[id],
                pinned = profile.pinnedTools.includes(id);
              return (
                <div
                  key={id}
                  className="flex items-center rounded-xl border border-slate-100 p-2 hover:bg-breeze"
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    onClick={() => open(id)}
                  >
                    <AppGlyph icon={id} className="size-10 shrink-0" />
                    <span className="min-w-0">
                      <strong className="block text-sm font-medium">{tool.name}</strong>
                      <span className="block truncate text-xs text-hint">{tool.description}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="rounded-lg p-2 hover:bg-slate-100"
                    aria-pressed={pinned}
                    title={`${pinned ? "取消固定" : "固定到应用栏"} · ${tool.name}`}
                    onClick={() => {
                      if (!pinned && profile.pinnedTools.length >= 6)
                        return notify("最多固定六个桌面工具");
                      update({
                        pinnedTools: pinned
                          ? profile.pinnedTools.filter((v) => v !== id)
                          : [...profile.pinnedTools, id],
                      });
                    }}
                  >
                    <Pin className={pinned ? "fill-brand text-brand" : "text-hint"} size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
      {!!shown.length && <h3 className="mb-3 text-xs font-medium text-hint">已安装应用</h3>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(94px,1fr))] gap-3">
        {shown.map((app) => (
          <button
            type="button"
            key={app.id}
            onClick={() => open(app.id)}
            className="flex min-w-0 flex-col items-center gap-2.5 rounded-2xl px-2 py-3.5 text-sm hover:bg-breeze"
          >
            <AppGlyph className="size-14 text-[44px]" icon={app.icon} day={new Date().getDate()} />
            <span className="w-full truncate">{app.name}</span>
          </button>
        ))}
      </div>
      <div className="my-6 text-center text-sm text-hint">
        {count ? `共 ${count} 个应用` : "没有匹配的应用"}
        <Button
          variant="link"
          onClick={() => open("market", { section: "discover", search: term })}
        >
          前往坊市
        </Button>
      </div>
    </div>
  );
}

function Trash() {
  const { data, change, busy, confirm } = useDesktop();
  const removed = data.apps.filter((a) => a.installed?.removed);
  if (!removed.length)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-hint">
        <Trash2 className="mb-1 size-10 text-slate-300" />
        <strong className="font-medium text-ink">归墟是空的</strong>从桌面移除的应用会暂存在这里
      </div>
    );
  return (
    <div className="p-5">
      <p className="mb-4 text-sm text-hint">
        可以恢复到移除时的版本。彻底删除后，应用内文档将无法找回。
      </p>
      {removed.map((app) => (
        <div
          key={app.id}
          className="mb-2.5 flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-3"
        >
          <AppGlyph icon={app.icon} className="size-11" />
          <div className="min-w-20 flex-1">
            <h3 className="truncate text-sm font-semibold">{app.name}</h3>
            <p className="text-xs text-hint">v{app.installed?.version}</p>
          </div>
          <Button
            disabled={busy}
            onClick={() =>
              void change({ action: "restore", id: app.id }, `已恢复 ${app.name}`, app.id)
            }
          >
            恢复
          </Button>
          <Button
            disabled={busy}
            variant="destructive"
            onClick={() =>
              confirm({
                title: `彻底删除「${app.name}」？`,
                body:
                  app.id === "freellm"
                    ? "会永久删除此安装和当前浏览器为该账号保存的对话。收纳文件和其他设备上的副本会保留。"
                    : "这会永久删除此安装及其云端文档，收纳中的本机文件会保留。",
                label: "彻底删除",
                onAccept: () => void change({ action: "purge", id: app.id }, "已彻底删除"),
              })
            }
          >
            彻底删除
          </Button>
        </div>
      ))}
    </div>
  );
}

function Inbox() {
  const { data, history, clearHistory, open } = useDesktop();
  const updates = data.apps.filter(canUpdate);
  return (
    <div className="bg-white p-5 min-h-full">
      <div className="mb-4 flex justify-between items-center">
        <h3 className="font-semibold">本次会话</h3>
        <Button variant="ghost" disabled={!history.length} onClick={clearHistory}>
          清空通知
        </Button>
      </div>
      {updates.length > 0 && (
        <Button onClick={() => open("market", { section: "updates" })}>
          {updates.length} 个应用可更新
        </Button>
      )}
      {!history.length && <p className="text-hint py-8 text-sm text-center">暂时没有新消息</p>}
      {history.map((item) => (
        <div key={item.key} className="border-b flex items-center gap-3 py-3 text-sm">
          <time className="text-hint text-xs">{new Date(item.time).toLocaleTimeString()}</time>
          <span className={item.error ? "text-rose-600" : "flex-1"}>{item.text}</span>
          {item.openId && (
            <Button size="sm" onClick={() => open(item.openId || "market")}>
              打开
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
