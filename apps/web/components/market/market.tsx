import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CodeXml,
  Compass,
  Download,
  HardDrive,
  LoaderCircle,
  LockKeyhole,
  PackagePlus,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useState } from "react";
import { AppGlyph } from "@/components/desktop/icon";
import { useDesktop } from "@/components/desktop/state";
import type { Intent } from "@/components/desktop/windows";
import { Button } from "@/components/ui/button";
import { api, desktopKey } from "@/lib/client/api";
import { type CatalogApp, canUpdate, categories, formatBytes, kinds, matches } from "@/lib/market";
import { cn } from "@/lib/utils";
import { Community } from "./community";

const sections = [
  { id: "discover", label: "发现", Icon: Compass },
  { id: "service", label: "在线服务", Icon: Cloud },
  { id: "software", label: "软件", Icon: Box },
  { id: "node", label: "Node.js", Icon: CodeXml },
  { id: "installed", label: "已安装", Icon: HardDrive },
  { id: "updates", label: "可更新", Icon: Download },
];

function score(app: CatalogApp) {
  if (app.owned) return 0;
  if (!app.official) return 1;
  return app.installed && !app.installed.removed ? 3 : 2;
}

export function Market({ intent }: { intent: Intent }) {
  const { data, open } = useDesktop();
  const client = useQueryClient();
  const [section, setSection] = useState(intent.section ?? "discover");
  const [query, setQuery] = useState(intent.search ?? "");
  const [category, setCategory] = useState("全部");
  const [source, setSource] = useState("所有来源");
  const [detail, setDetail] = useState(intent.detail);
  const [refreshing, setRefreshing] = useState(false);
  const catalog = useInfiniteQuery({
    queryKey: ["catalog", data.viewer.id, data.revision, query, category, section],
    queryFn: ({ pageParam, signal }) => {
      signal.throwIfAborted();
      return api<{ items: CatalogApp[]; more: boolean }>(
        "catalog",
        {
          query: query.trim().slice(0, 120),
          category: category === "全部" ? undefined : category,
          kind:
            section === "software"
              ? "html"
              : ["node", "service"].includes(section)
                ? section
                : undefined,
          offset: pageParam,
        },
        data.viewer.id,
      );
    },
    enabled:
      !["installed", "updates"].includes(section) && !["壶天官方", "我的发布"].includes(source),
    initialPageParam: 0,
    getNextPageParam: (page, pages) => (page.more ? pages.length * 30 : undefined),
  });
  const all = Array.from(
    new Map(
      [...(catalog.data?.pages.flatMap((p) => p.items) ?? []), ...data.apps].map((a) => [a.id, a]),
    ).values(),
  );
  const selected = all.find((app) => app.id === detail);
  const updates = data.apps.filter(canUpdate).length;
  const results = all
    .filter((app) => {
      if (
        (source === "壶天官方" && !app.official) ||
        (source === "社区发布" && (app.official || !app.isPublic)) ||
        (source === "我的发布" && !app.owned)
      )
        return false;
      if (!matches(app, query) || (category !== "全部" && app.category !== category)) return false;
      if (section === "installed") return app.installed && !app.installed.removed;
      if (section === "updates") return canUpdate(app);
      if (!app.listed) return false;
      if (section === "software") return app.kind === "html" || app.kind === "native";
      return section === "discover" || app.kind === section;
    })
    .sort((a, b) => score(a) - score(b));
  function navigate(id: string) {
    setSection(id);
    setQuery("");
    setCategory("全部");
    setSource("所有来源");
    setDetail(undefined);
  }
  return (
    <div className="flex h-full flex-col bg-white @2xl:flex-row">
      <nav
        aria-label="坊市导航"
        className="grid grid-cols-3 shrink-0 items-center gap-1 border-b bg-slate-50 px-2 py-2 @2xl:flex @2xl:w-44 @2xl:flex-col @2xl:items-stretch @2xl:border-r @2xl:border-b-0 @2xl:py-5"
      >
        {sections.map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            className={cn(
              "flex shrink-0 justify-center @2xl:justify-start items-center gap-1 @2xl:gap-2.5 rounded-xl px-1 @2xl:px-3 py-2 text-left text-xs @2xl:text-sm whitespace-nowrap text-slate-600 transition hover:bg-slate-200/60",
              section === id && "bg-brand/10 font-medium text-brand hover:bg-brand/10",
              id === "installed" && "@2xl:mt-6",
            )}
            onClick={() => navigate(id)}
          >
            <Icon className="size-[18px]" />
            {label}
            {id === "updates" && updates > 0 && (
              <span className="ml-auto rounded-full bg-brand px-1.5 text-xs text-white">
                {updates}
              </span>
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={() => open("publish")}
          className="mt-auto hidden @2xl:flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-nowrap text-hint transition hover:bg-breeze hover:text-brand"
        >
          <UploadCloud className="size-[18px]" />
          发布中心
          <ChevronRight className="ml-auto size-4" />
        </button>
      </nav>
      {selected ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <Details app={selected} back={() => setDetail(undefined)} />
        </div>
      ) : (
        <section className="flex min-h-0 min-w-0 flex-1 flex-col px-4 pt-4 @2xl:px-6 @2xl:pt-5">
          <div className="mb-4 flex shrink-0 items-center justify-between gap-3">
            <h3 className="shrink-0 text-xl font-semibold tracking-tight">
              {sections.find((item) => item.id === section)?.label}
            </h3>
            <div className="flex min-w-0 items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={() => open("sources")}>
                应用源
              </Button>
              <label className="relative min-w-0">
                <Search className="absolute top-2.5 left-3 size-4 text-hint" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="搜索坊市"
                  placeholder="搜索应用或服务"
                  type="search"
                  className="entry-field h-9 w-full max-w-60 border-transparent bg-slate-100 py-1.5 pl-9"
                />
              </label>
              <Button
                className="text-hint"
                variant="ghost"
                size="icon"
                aria-label="刷新坊市"
                title="刷新坊市"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  await Promise.all([
                    client.invalidateQueries({ queryKey: desktopKey }),
                    client.invalidateQueries({ queryKey: ["catalog", data.viewer.id] }),
                  ]);
                  setRefreshing(false);
                }}
              >
                <RefreshCw className={cn(refreshing && "animate-spin")} />
              </Button>
            </div>
          </div>
          <div
            className="min-h-0 flex-1 overflow-auto overscroll-contain pb-5"
            key={section + category + query}
          >
            {section === "discover" &&
              !query &&
              category === "全部" &&
              (source === "所有来源" || source === "壶天官方") && (
                <div className="relative isolate mb-5 overflow-hidden rounded-[18px] bg-blue-600 px-5 py-5 text-white @2xl:px-6">
                  <div
                    className="wallpaper absolute inset-0 -z-20 bg-position-[center_39%]"
                    data-wallpaper="dawn"
                    role="presentation"
                  />
                  <div className="absolute inset-0 -z-10 bg-linear-to-r from-blue-900/65 via-blue-700/25 to-transparent" />
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-white/90">
                    <ShieldCheck className="size-4" />
                    壶天精选 · 创意
                  </div>
                  <h4 className="text-2xl font-semibold tracking-wide">拾色器</h4>
                  <p className="mt-1 max-w-[75%] text-[13px] text-white/90">
                    选一种喜欢的颜色，生成一组和谐的配色。
                  </p>
                  <Button
                    size="sm"
                    className="mt-4 rounded-full bg-white px-4 text-brand hover:bg-blue-50"
                    onClick={() => setDetail("palette")}
                  >
                    查看应用
                    <ArrowRight className="size-3.5" />
                  </Button>
                </div>
              )}
            {section !== "updates" && (
              <div className="mb-2.5 flex flex-wrap items-center gap-1">
                <select
                  aria-label="应用来源"
                  className="rounded-full border px-2 py-1 text-xs text-hint"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  {["所有来源", "壶天官方", "社区发布", "我的发布"].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
                {["全部", ...categories].map((item) => (
                  <button
                    type="button"
                    key={item}
                    aria-pressed={item === category}
                    onClick={() => setCategory(item)}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-[13px] text-hint transition hover:bg-slate-100",
                      item === category && "bg-breeze font-medium text-brand hover:bg-breeze",
                    )}
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 gap-x-6 @3xl:grid-cols-2 @6xl:grid-cols-3">
              {results.map((app) => (
                <article
                  key={app.id}
                  aria-label={app.name}
                  className="flex min-w-0 items-center gap-3 border-b border-slate-100 py-4"
                >
                  <button
                    type="button"
                    onClick={() => setDetail(app.id)}
                    className="group flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <AppGlyph
                      className="size-[52px] text-[32px] transition group-hover:scale-105"
                      icon={app.icon}
                      day={new Date().getDate()}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <strong className="truncate text-[15px] font-semibold group-hover:text-brand">
                          {app.name}
                        </strong>
                        {app.owned && !app.isPublic && (
                          <LockKeyhole
                            className="size-3.5 shrink-0 text-hint"
                            aria-label="仅自己可见"
                          />
                        )}
                      </span>
                      <span className="mt-1 block truncate text-xs text-hint">
                        {!app.listed ? "已下架" : kinds[app.kind]} · {app.category}
                      </span>
                    </span>
                  </button>
                  <Action app={app} details={() => setDetail(app.id)} />
                </article>
              ))}
            </div>
            {catalog.hasNextPage && (
              <Button
                variant="outline"
                disabled={catalog.isFetching}
                onClick={() => void catalog.fetchNextPage()}
              >
                加载更多社区应用
              </Button>
            )}
            {catalog.error && (
              <Button variant="ghost" onClick={() => void catalog.refetch()}>
                加载社区目录失败，重试
              </Button>
            )}
            {!results.length && !catalog.isFetching && (
              <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-hint">
                {section === "updates" && !query ? (
                  <>
                    <CheckCircle2 className="size-10 text-emerald-500" />
                    所有应用都是最新版本
                  </>
                ) : (
                  <>
                    <Search className="size-9 text-slate-300" />
                    没有找到匹配的应用
                    <Button variant="outline" onClick={() => navigate("discover")}>
                      返回发现
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function Action({ app, details }: { app: CatalogApp; details?: () => void }) {
  const { data, open, install, busy, installing } = useDesktop();
  if (details && app.kind === "node" && !data.viewer.canRunNode)
    return (
      <Button size="sm" variant="outline" onClick={details}>
        需启用容器
      </Button>
    );
  const updating = canUpdate(app);
  const ready = !!app.installed && !app.installed.removed && !updating;
  const loading = installing === app.id;
  const text = ready ? "打开" : updating ? "更新" : details ? "安装" : "下载到桌面";
  // 陌生发布者、服务、容器和升级均需先展示实际来源与权限。
  const needsDetail =
    details &&
    !ready &&
    (updating || !app.official || app.kind === "node" || app.kind === "service");
  return (
    <Button
      className={cn(
        "min-w-16 rounded-full",
        details ? "h-8 bg-breeze px-3 text-[13px] text-brand hover:bg-blue-100" : "h-10 px-5",
        !details && ready && "bg-breeze text-brand hover:bg-blue-100",
      )}
      aria-label={`${text} ${app.name}`}
      disabled={!ready && busy}
      onClick={() => {
        if (ready) open(app.id);
        else if (needsDetail) details();
        else void install(app);
      }}
    >
      {loading ? (
        <LoaderCircle className="animate-spin" />
      ) : !details && !ready ? (
        <Download />
      ) : null}
      {loading ? "下载中" : text}
    </Button>
  );
}

function Details({ app, back }: { app: CatalogApp; back: () => void }) {
  const { data, change, remove, busy, open } = useDesktop();
  const active = app.installed && !app.installed.removed;
  const update = canUpdate(app);
  const pinned = app.installed?.pinned;
  const source = app.latest.url;
  const kind = app.kind;
  return (
    <div className="p-5 @2xl:p-7">
      <Button variant="ghost" className="mb-5 -ml-2 text-hint" onClick={back}>
        <ArrowLeft />
        返回坊市
      </Button>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <AppGlyph icon={app.icon} className="size-20 text-[60px]" day={new Date().getDate()} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-all text-xl font-semibold">{app.name}</h3>
            {!app.listed && (
              <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-800">已下架</span>
            )}
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-hint">
            {app.official && <ShieldCheck className="size-4 text-brand" />}
            <span className="max-w-44 truncate">{app.official ? "壶天官方" : app.author}</span>·{" "}
            {app.category}
          </p>
        </div>
        {(app.listed || active) && <Action app={app} />}
      </div>
      <p className="mb-5 text-sm leading-6 break-words text-slate-600">{app.description}</p>
      <div className="mb-6 grid grid-cols-3 gap-2 rounded-2xl border border-slate-100 bg-slate-50 py-4 text-center text-sm">
        {[
          ["类型", kinds[kind]],
          ["版本", `v${app.latest.version}`],
          ["下载大小", formatBytes(app.latest.bytes)],
        ].map(([name, value]) => (
          <div key={name} className="border-r last:border-0">
            <div className="mb-1 text-xs text-hint">{name}</div>
            <span className="font-medium">{value}</span>
          </div>
        ))}
      </div>
      {update && (
        <div className="mb-4 rounded-xl bg-blue-50 p-4 text-sm leading-6 text-blue-800">
          当前安装 v{app.installed?.version}，更新会重新启动应用窗口，请先保存工作。
          {app.installed?.url && <p className="break-all">当前地址 {app.installed.url}</p>}
          <Button variant="link" onClick={() => open(app.id)}>
            打开当前版本
          </Button>
        </div>
      )}
      <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <ShieldCheck className="size-4" />
        来源与运行权限
      </h4>
      <div className="space-y-2 text-sm leading-6 text-slate-600">
        {source && <p className="break-all font-mono text-xs text-brand">{source}</p>}
        <p>
          {kind === "service"
            ? "在独立网页窗口加载此地址，允许脚本和表单。仅向信任的服务输入信息，禁止嵌入的站点可用外部浏览器打开。"
            : kind === "native"
              ? "随壶天提供的应用，使用当前桌面的数据。"
              : kind === "html"
                ? "安装自包含的网页文件。在受限窗口中运行脚本，不能直接访问桌面数据。窗口关闭后，页面内临时内容会丢失。"
                : "在独立的 Podman 容器中运行 Node.js。无外部网络和宿主目录，5 分钟无请求后回收。只运行你信任的代码。"}{" "}
        </p>
        {kind === "node" && !data.viewer.canRunNode && (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
            当前账号未启用 Node.js 运行环境。可先下载，运行前需管理员授权。
            <button
              className="underline"
              type="button"
              onClick={() => open("settings", { section: "runtime" })}
            >
              检测运行环境
            </button>
          </p>
        )}
        <p className="break-all font-mono text-[11px] leading-5 text-hint">
          SHA-256　{app.latest.digest}
        </p>
      </div>
      {active && (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t pt-4">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void change({ action: "pin", id: app.id, pinned: !pinned })}
          >
            {pinned ? <PinOff /> : <Pin />}
            {pinned ? "从应用栏取消固定" : "固定到应用栏"}
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => remove(app)}>
            <Trash2 />
            卸载
          </Button>
        </div>
      )}
      <Community key={app.id} app={app} />
      {!app.listed && app.installed?.removed && (
        <Button className="mt-4" onClick={() => open("trash")}>
          <PackagePlus />
          从归墟恢复
        </Button>
      )}
      {!app.listed && !app.installed && app.owned && (
        <Button className="mt-4" onClick={() => open("publish", { section: "mine" })}>
          管理我的发布
        </Button>
      )}
    </div>
  );
}
