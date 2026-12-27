"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpFromLine,
  Bell,
  ChevronDown,
  CloudCheck,
  Grid2X2,
  Image as ImageIcon,
  Keyboard,
  LoaderCircle,
  Maximize,
  Minimize,
  Monitor,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  WifiOff,
  Workflow,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { desktopKey, loadDesktop, message, ServiceError } from "@/lib/client/api";
import { type DesktopState, isSystemApp, systemApps, utilities } from "@/lib/market";
import { isToolbox } from "@/lib/tools/catalog";
import { cn } from "@/lib/utils";
import { Wallpaper } from "./appearance";
import { Dock } from "./dock";
import { Brand } from "./icon";
import { KeyboardProvider, useKeyboard } from "./keyboard";
import { PointerOverlay } from "./pointer";
import { AddModal, Feedback, SearchModal } from "./popups";
import { ShortcutDialog } from "./shortcut-dialog";
import { Shortcuts } from "./shortcuts";
import {
  DesktopContext,
  forgetDesktop,
  sessionChannel,
  useDesktop,
  useDesktopModel,
} from "./state";
import { Widgets } from "./widgets";
import { AppWindow } from "./window";
import { WindowContent } from "./window-content";
import { appBase, foreground, useWindows } from "./windows";

export function Desktop() {
  const client = useQueryClient();
  useEffect(() => {
    if (!window.BroadcastChannel) return;
    const channel = new BroadcastChannel(sessionChannel);
    channel.onmessage = () => void forgetDesktop(client);
    return () => channel.close();
  }, [client]);
  const desktop = useQuery({
    queryKey: desktopKey,
    queryFn: loadDesktop,
    retry: (attempt, error) =>
      attempt < 1 &&
      (!(error instanceof ServiceError) ||
        error.status >= 500 ||
        (error.status === 429 && (error.retryAfter ?? Infinity) <= 15)),
    retryDelay: (_, error) =>
      error instanceof ServiceError && error.retryAfter ? error.retryAfter * 1000 + 600 : 1000,
    refetchOnWindowFocus: true,
  });
  return (
    <main className="desktop-canvas relative h-dvh overflow-hidden bg-desktop text-white select-none">
      <div
        data-wallpaper={desktop.data?.wallpaper ?? "moon"}
        className="wallpaper absolute inset-0 -z-20"
        aria-hidden="true"
      />
      <div
        aria-hidden="true"
        className="desktop-shade pointer-events-none absolute inset-0 -z-10"
      />
      {desktop.data ? (
        <Workspace
          key={desktop.data.viewer.id}
          data={desktop.data}
          syncing={desktop.isFetching}
          failed={desktop.isError}
        />
      ) : (
        <>
          <div className="flex h-(--bar-height) items-center gap-2 px-5">
            <Brand />
            <h1 className="font-semibold">壶天</h1>
          </div>
          <div className="absolute inset-0 grid place-items-center">
            {desktop.isError ? (
              <div
                role="alert"
                className="desktop-glass flex max-w-[90%] flex-col items-center gap-3 rounded-3xl p-8"
              >
                <WifiOff />
                <h2>暂时无法连接桌面</h2>
                <p className="text-sm">{message(desktop.error)}</p>
                <Button onClick={() => void desktop.refetch()}>
                  <RefreshCw />
                  重新连接
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <LoaderCircle className="size-8 animate-spin" aria-label="正在载入桌面" />
                {desktop.failureReason instanceof ServiceError &&
                  desktop.failureReason.status === 429 && (
                    <p role="status" className="text-sm">
                      当前访问较频繁，稍后将自动重试
                    </p>
                  )}
              </div>
            )}
          </div>
        </>
      )}
    </main>
  );
}

function Workspace({
  data,
  syncing,
  failed,
}: {
  data: DesktopState;
  syncing: boolean;
  failed: boolean;
}) {
  const model = useDesktopModel(data);
  const [standalone] = useState(() => new URLSearchParams(location.search).get("standalone"));
  const [initial] = useState(() => data);
  useEffect(() => {
    if (!standalone) return;
    const app = initial.apps.find(
      (a) => a.id === standalone && a.installed && !a.installed.removed,
    );
    if (!isSystemApp(standalone) && !app) return;
    const store = useWindows.getState();
    store.clear();
    store.open(standalone);
    store.maximize(standalone);
  }, [initial, standalone]);
  const windows = useWindows((s) => s.windows);
  const [now, setNow] = useState(() => new Date());
  const [popup, setPopup] = useState<"add" | "search">();
  const client = useQueryClient();
  const top = foreground(windows);
  const [offline, disconnected] = useState(() => !navigator.onLine);
  useEffect(() => {
    function launch(event: Event) {
      if (!(event instanceof CustomEvent)) return;
      const id = event.detail;
      if (id === "search") setPopup("search");
      else if (id === "freellm" || id === "notes") {
        const has = data.apps.some((a) => a.id === id && a.installed && !a.installed.removed);
        if (has) useWindows.getState().open(id);
        else useWindows.getState().open("market", { detail: id });
      }
    }
    window.addEventListener("hutian-open", launch);
    return () => window.removeEventListener("hutian-open", launch);
  }, [data.apps]);
  useEffect(() => {
    // 其他页面可能已经卸载了置顶应用，移除对应窗口并恢复下层焦点。
    const installed = new Set(
      data.apps.filter((a) => a.installed && !a.installed.removed).map((a) => a.id),
    );
    for (const { id } of windows)
      if (!isSystemApp(appBase(id)) && !installed.has(appBase(id))) useWindows.getState().close(id);
  }, [windows, data.apps]);
  useEffect(() => {
    const timer = setInterval(
      () =>
        setNow((old) =>
          Math.floor(old.getTime() / 60000) === Math.floor(Date.now() / 60000) ? old : new Date(),
        ),
      1000,
    );
    const sync = () => {
      disconnected(false);
      void client.invalidateQueries({ queryKey: desktopKey });
    };
    const lost = () => disconnected(true);
    window.addEventListener("offline", lost);
    window.addEventListener("online", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", lost);
      useWindows.getState().clear();
    };
  }, [client]);
  const day = now.getDate();
  return (
    <DesktopContext.Provider value={model}>
      <Wallpaper now={now} />
      <KeyboardProvider show={setPopup}>
        <TopBar
          syncing={syncing || model.busy}
          failed={failed || offline}
          now={now}
          hasWindow={!!top}
          search={() => setPopup("search")}
        />
        <div className="absolute inset-x-0 top-(--bar-height) bottom-(--dock-bottom) overflow-x-hidden overflow-y-auto min-[701px]:max-[900px]:pl-(--dock-width)">
          <div className="flex min-h-full flex-col items-center pb-10">
            <Clock now={now} search={() => setPopup("search")} />
            <Widgets now={now} />
            <Shortcuts day={day} add={() => setPopup("add")} />
          </div>
        </div>
        <div className="pointer-events-none absolute inset-y-0 top-(--bar-height) right-0 bottom-(--dock-bottom) left-(--dock-width) z-20 isolate">
          {windows.map((item, index) => {
            const base = appBase(item.id);
            const system = isSystemApp(base) ? systemApps[base] : undefined;
            const app = data.apps.find((a) => a.id === base && a.installed && !a.installed.removed);
            const title = system?.name ?? app?.name;
            const name = title && base !== item.id ? `${title} · ${item.id.split("~")[1]}` : title;
            const icon = isSystemApp(base) ? base : app?.icon;
            if (!name || !icon) return null;
            return (
              <AppWindow
                item={item}
                name={name}
                icon={icon}
                index={index}
                key={item.id}
                active={top?.id === item.id}
                day={day}
              >
                <WindowContent
                  key={
                    isToolbox(base) || item.id === "freellm"
                      ? item.id
                      : `${item.revision}-${app?.installed?.version ?? ""}`
                  }
                  item={item}
                  app={app}
                  active={top?.id === item.id}
                />
              </AppWindow>
            );
          })}
        </div>
        <Dock apps={data.apps} day={day} tools={model.profile.pinnedTools} />
        {popup === "search" && <SearchModal close={() => setPopup(undefined)} />}
        {popup === "add" && <AddModal close={() => setPopup(undefined)} />}
        <PointerOverlay />
        <Feedback />
        <ShortcutDialog />
      </KeyboardProvider>
    </DesktopContext.Provider>
  );
}

function TopBar({
  syncing,
  failed,
  now,
  hasWindow,
  search,
}: {
  syncing: boolean;
  failed: boolean;
  now: Date;
  hasWindow: boolean;
  search: () => void;
}) {
  const { data, open, notify, profile, switchDesk, unread, readAll } = useDesktop();
  const [full, setFull] = useState(false);
  const client = useQueryClient();
  const reveal = useWindows.getState().reveal;
  const restore = useWindows((s) => s.desktopSnapshot.length > 0);
  const { label } = useKeyboard();
  const revealName = restore ? "恢复窗口" : "显示桌面";
  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const menuButton =
    "flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg px-2.5 text-[13px] font-medium text-white/95 transition hover:bg-white/16";
  const control =
    "grid size-8 place-items-center rounded-lg text-white/95 transition hover:bg-white/16 [&_svg]:size-[17px]";
  return (
    <header className="absolute inset-x-0 top-0 z-50 flex h-(--bar-height) items-center justify-between border-b border-white/12 bg-glass px-1 shadow-xs backdrop-blur-xl sm:px-5">
      <div className="flex items-center gap-1">
        <h1 className="mr-1.5">
          <button
            type="button"
            onClick={reveal}
            className="flex items-center gap-1.5 rounded-lg font-semibold tracking-widest"
            title={label("reveal", revealName)}
          >
            <Brand />
            壶天
          </button>
        </h1>
        <span className="mx-1 h-3.5 w-px bg-white/25 max-[480px]:hidden" />
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className={cn(menuButton, "max-w-24")} title="切换桌面">
            <span className="truncate">{profile.names[profile.current]}</span>
            <ChevronDown className="size-3.5 opacity-75" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className="menu-panel max-h-[82dvh] overflow-y-auto"
              sideOffset={8}
              align="start"
            >
              <DropdownMenu.Label className="px-3 py-1 text-xs text-hint">
                切换桌面
              </DropdownMenu.Label>
              {profile.names.map((name, i) => (
                <DropdownMenu.Item
                  className="menu-item"
                  key={i.toString() + name}
                  onSelect={() => switchDesk(i)}
                >
                  <Monitor />
                  {name}
                  {profile.current === i ? " ✓" : ""}
                </DropdownMenu.Item>
              ))}
              <DropdownMenu.Separator className="my-1 border-b" />
              {Object.entries(utilities).map(([id, item]) => (
                <DropdownMenu.Item key={id} className="menu-item" onSelect={() => open(id)}>
                  <Grid2X2 />
                  {item.name}
                </DropdownMenu.Item>
              ))}
              <DropdownMenu.Item className="menu-item" onSelect={() => open("flows")}>
                <Workflow />
                工作流
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="menu-item"
                onSelect={() => open("market", { section: "installed" })}
              >
                <Grid2X2 />
                管理应用
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu-item" onSelect={reveal}>
                <Monitor />
                {revealName}
                <span aria-hidden="true" className="ml-auto pl-4 text-xs text-hint">
                  {label("reveal")}
                </span>
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu-item" onSelect={() => open("launchpad")}>
                <Grid2X2 />
                打开星图
                <span aria-hidden="true" className="ml-auto pl-4 text-xs text-hint">
                  {label("app:launchpad")}
                </span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="menu-item"
                onSelect={() => open("settings", { section: "appearance" })}
              >
                <ImageIcon />
                更换壁纸
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="menu-item"
                onSelect={() => open("settings", { section: "shortcuts" })}
              >
                <Keyboard />
                快捷键设置
                <span aria-hidden="true" className="ml-auto pl-4 text-xs text-hint">
                  {label("help")}
                </span>
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu-item" onSelect={() => open("settings")}>
                <Settings2 />
                桌面设置
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <button
          type="button"
          className={cn(menuButton, "max-[460px]:hidden")}
          onClick={() => open("market")}
        >
          坊市
        </button>
        <button type="button" className={menuButton} onClick={() => open("publish")}>
          <ArrowUpFromLine aria-label="发布中心" className="size-4 min-[481px]:hidden" />
          <span className="max-[480px]:hidden">发布中心</span>
        </button>
      </div>
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        <button
          className={cn(control, "relative")}
          title="通知中心"
          type="button"
          onClick={() => {
            readAll();
            open("inbox");
          }}
        >
          <Bell />
          {unread && <span className="absolute right-1 top-1 size-2 bg-amber-400 rounded-full" />}
        </button>
        {failed && <span className="text-xs">离线</span>}
        {hasWindow && (
          <time className="mr-1 text-[13px] font-medium tabular-nums max-[620px]:hidden">
            {clockText(now)}
          </time>
        )}
        <button
          type="button"
          className={cn(control, "max-[520px]:hidden")}
          title={failed ? "连接中断，重新同步" : syncing ? "正在同步" : "已同步，点击刷新"}
          aria-label="刷新桌面"
          onClick={() => void client.invalidateQueries({ queryKey: desktopKey })}
        >
          {failed ? (
            <WifiOff />
          ) : syncing ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <CloudCheck />
          )}
        </button>
        <button
          type="button"
          className={cn(control, "min-[601px]:hidden", hasWindow && "min-[601px]:grid")}
          title="搜索"
          onClick={search}
        >
          <Search />
        </button>
        <button
          type="button"
          className={cn(control, "max-[600px]:hidden")}
          aria-label={full ? "退出全屏" : "全屏"}
          title={full ? "退出全屏" : "全屏"}
          onClick={async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen();
              else await document.documentElement.requestFullscreen();
            } catch {
              notify("当前环境暂不支持全屏", undefined, true);
            }
          }}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
        <button
          type="button"
          className={control}
          title="桌面设置"
          onClick={() => open("settings", { section: "appearance" })}
        >
          <SlidersHorizontal />
        </button>
        <span className="mx-1 h-3.5 w-px bg-white/25" />
        <button
          type="button"
          title="账号与登录"
          className="flex items-center gap-2 rounded-lg py-1 pl-1 hover:bg-white/15"
          onClick={() => open("settings", { section: "account" })}
        >
          <span className="size-7 rounded-full border border-white/70 bg-[url('/wallpapers/moon.webp')] bg-size-[auto_185%] bg-position-[78%_47%] shadow-sm" />
          <span className="max-w-24 truncate text-[13px] font-medium max-[420px]:hidden">
            {data.viewer.name}
          </span>
          <ChevronDown className="mr-0.5 size-3.5 opacity-80 max-[440px]:hidden" />
        </button>
      </div>
    </header>
  );
}

function clockText(now: Date) {
  return now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
function lunarDay(now: Date) {
  const formatter = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
    month: "long",
    day: "numeric",
  });
  if (formatter.resolvedOptions().calendar !== "chinese") return "";
  const parts = formatter.formatToParts(now);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  const month = parts.find((part) => part.type === "month")?.value;
  if (!month || !day) return "";
  const ten = ["初", "十", "廿"][Math.floor(day / 10)];
  const date =
    day === 10
      ? "初十"
      : day === 20
        ? "二十"
        : day === 30
          ? "三十"
          : ten + "一二三四五六七八九".charAt((day % 10) - 1);
  return `农历${month.replace("十一月", "冬月").replace("十二月", "腊月")}${date}`;
}
function Clock({ now, search }: { now: Date; search: () => void }) {
  const lunar = lunarDay(now);
  const { label } = useKeyboard();
  return (
    <div className="desktop-clock flex w-full shrink-0 flex-col items-center">
      <time className="text-[clamp(68px,min(11.5vh,10vw),112px)] leading-none font-[260] tracking-[-0.045em] text-white tabular-nums text-shadow-[0_3px_22px_rgb(18_34_85_/_15%)]">
        {clockText(now)}
      </time>
      <p className="mt-2.5 flex items-center gap-2 text-[15px] font-medium tracking-wide text-white/95 text-shadow-sm max-[700px]:text-sm">
        <span>
          {now.getMonth() + 1}月{now.getDate()}日
        </span>
        <span>{now.toLocaleDateString("zh-CN", { weekday: "long" })}</span>
        {lunar && (
          <>
            <span className="mx-1 size-1 rounded-full bg-white/65" />
            <span>{lunar}</span>
          </>
        )}
      </p>
      <button
        type="button"
        onClick={search}
        className="desktop-glass mt-[clamp(20px,4vh,42px)] flex h-[46px] w-[min(80vw,420px)] items-center gap-3 rounded-full pr-3.5 pl-5 text-sm font-normal text-white/90 transition hover:border-white/55 hover:bg-white/24 max-[700px]:h-11"
      >
        <Search className="size-[18px]" strokeWidth={2.1} />
        <span className="flex-1 text-left">搜索应用、工具和服务</span>
        {label("search") && (
          <kbd className="flex items-center gap-1 rounded-md border border-white/25 bg-white/10 px-1.5 py-0.5 font-sans text-[11px] text-white/90 max-[700px]:hidden">
            {label("search")}
          </kbd>
        )}
      </button>
    </div>
  );
}
