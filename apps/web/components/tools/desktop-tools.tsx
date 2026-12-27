import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  Check,
  Coffee,
  Crosshair,
  FolderOpen,
  MousePointerClick,
  MousePointerSquareDashed,
  Pin,
  PinOff,
  Play,
  Save,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AppGlyph } from "@/components/desktop/icon";
import { useKeyboard } from "@/components/desktop/keyboard";
import {
  arrangements,
  isZone,
  snapshot,
  type Workspaces,
  workspaceSchema,
  zoneNames,
} from "@/components/desktop/layout";
import { ShortcutPanel } from "@/components/desktop/shortcut-panel";
import { useDesktop } from "@/components/desktop/state";
import { type PointerMode, useWindows } from "@/components/desktop/windows";
import { Button } from "@/components/ui/button";
import { type DesktopState, isSystemApp, systemApps } from "@/lib/market";
import { workspaceKey } from "@/lib/tools/preferences";
import { cn } from "@/lib/utils";
import { fieldClass, Hint, Problem, panelClass } from "./shared";

function appInfo(data: DesktopState, id: string) {
  if (isSystemApp(id)) return { name: systemApps[id].name, icon: id, kind: "system" };
  return data.apps.find((a) => a.id === id && a.installed && !a.installed.removed);
}
function SmallScreenNote() {
  return (
    <p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900 min-[701px]:hidden">
      窄屏下窗口全屏显示，分区和置顶效果会在屏幕宽度大于 700 像素时生效。
    </p>
  );
}
function WindowList({ pin }: { pin: boolean }) {
  const { data, open } = useDesktop();
  const windows = useWindows((s) => s.windows);
  const { label } = useKeyboard();
  const { pin: toggle, place, arrange } = useWindows.getState();
  const [order, setOrder] = useState<string[]>();
  const [preset, setPreset] = useState(0);
  const selected = arrangements[preset] ?? arrangements[0];
  const choices = windows.filter((w) => w.id !== "powertoys");
  const ids = (order ?? choices.map((w) => w.id)).filter((id) => choices.some((w) => w.id === id));
  function pick(id: string) {
    setOrder(ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id]);
  }
  return (
    <div className="space-y-4">
      <SmallScreenNote />
      {!pin && (
        <>
          <div className="grid grid-cols-2 gap-3 @xl/work:grid-cols-4">
            {arrangements.map((p, index) => (
              <button
                key={p.name}
                type="button"
                onClick={() => setPreset(index)}
                aria-pressed={preset === index}
                className={cn(
                  "rounded-2xl border p-3 text-sm transition hover:border-blue-400",
                  preset === index ? "border-brand bg-breeze text-brand" : "border-slate-200",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mx-auto mb-3 grid aspect-[1.85] max-w-40 gap-1",
                    index === 0
                      ? "grid-cols-2"
                      : index === 1
                        ? "grid-cols-[2fr_1fr]"
                        : index === 2
                          ? "grid-cols-3"
                          : "grid-cols-2 grid-rows-2",
                  )}
                >
                  {p.cells.map((cell, i) => (
                    <span
                      key={cell}
                      className={cn(
                        "grid place-items-center rounded-md text-xs",
                        preset === index ? "bg-blue-500/80 text-white" : "bg-slate-100 text-hint",
                      )}
                    >
                      {i + 1}
                    </span>
                  ))}
                </span>
                {p.name}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Hint>按勾选顺序放入分区。只排列前 {selected.cells.length} 个选中的窗口。</Hint>
            <Button disabled={!ids.length} onClick={() => arrange(ids, selected.cells)}>
              应用布局
              <ArrowRight />
            </Button>
          </div>
        </>
      )}
      {pin ? (
        <Hint>
          置顶窗口会显示在其他壶天窗口上方，最小化或取消置顶即可让出空间。
          {label("pin") && `快捷键为 ${label("pin")}。`}
        </Hint>
      ) : (
        <div className="flex items-center justify-between">
          <strong className="text-sm font-medium">窗口顺序</strong>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setOrder(ids.length ? [] : choices.map((w) => w.id))}
          >
            {ids.length ? "清空选择" : "全选"}
          </Button>
        </div>
      )}
      <div className={cn(panelClass, "divide-y divide-slate-100")}>
        {(pin ? windows : choices).map((w) => {
          const app = appInfo(data, w.id);
          if (!app) return null;
          const pos = ids.indexOf(w.id);
          return (
            <div key={w.id} className="flex min-w-0 flex-wrap items-center gap-3 p-3">
              {!pin && (
                <button
                  type="button"
                  aria-label={`选择${app.name}`}
                  aria-pressed={pos >= 0}
                  onClick={() => pick(w.id)}
                  className={cn(
                    "grid size-6 place-items-center rounded-lg border text-xs",
                    pos >= 0 ? "border-brand bg-brand text-white" : "border-slate-300",
                  )}
                >
                  {pos >= 0 ? pos + 1 : ""}
                </button>
              )}
              <AppGlyph icon={app.icon} className="size-9" day={new Date().getDate()} />
              <div className="min-w-16 flex-1 truncate">
                <strong className="block truncate text-sm font-medium">{app.name}</strong>
                <span className="text-xs text-hint">
                  {w.hidden
                    ? "已最小化"
                    : w.full
                      ? "最大化"
                      : w.zone
                        ? zoneNames[w.zone]
                        : "自由窗口"}
                </span>
              </div>
              {pin ? (
                <Button
                  size="sm"
                  variant={w.pinned ? "default" : "outline"}
                  aria-pressed={!!w.pinned}
                  onClick={() => toggle(w.id)}
                >
                  {w.pinned ? (
                    <>
                      <PinOff />
                      取消置顶
                    </>
                  ) : (
                    <>
                      <Pin />
                      置顶
                    </>
                  )}
                </Button>
              ) : (
                <select
                  aria-label={`${app.name}的位置`}
                  className={cn(fieldClass, "w-32")}
                  value={w.zone ?? ""}
                  onChange={(e) => place(w.id, isZone(e.target.value) ? e.target.value : undefined)}
                >
                  <option value="">自由窗口</option>
                  {Object.entries(zoneNames).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
        {!choices.length && (
          <div className="flex flex-col items-center gap-3 p-7 text-sm text-hint">
            打开其他应用后，在这里管理窗口
            <Button variant="outline" onClick={() => open("launchpad")}>
              <FolderOpen />
              打开星图
            </Button>
          </div>
        )}
      </div>
      {!pin && (
        <Hint>也可拖动标题栏靠近桌面左、右边缘，松开后贴靠。将窗口拖离分区恢复自由移动。</Hint>
      )}
    </div>
  );
}

const workspaceForm = z.object({
  name: z.string().trim().min(1, "请填写工作区名称").max(36, "名称最多 36 个字符"),
});
function WorkspacePanel() {
  const { data, confirm, notify } = useDesktop();
  const windows = useWindows((s) => s.windows);
  const current = snapshot(windows);
  const key = workspaceKey(data.viewer.id);
  const [saved, set] = useState<Workspaces>(() => {
    try {
      const parsed = workspaceSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "[]"));
      return parsed.success ? parsed.data : [];
    } catch {
      return [];
    }
  });
  const {
    handleSubmit,
    register,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(workspaceForm), defaultValues: { name: "" } });
  function write(next: Workspaces) {
    try {
      localStorage.setItem(key, JSON.stringify(workspaceSchema.parse(next)));
      set(next);
      reset();
    } catch {
      notify("无法保存，请检查浏览器是否允许本地存储。", undefined, true);
    }
  }
  function create({ name }: { name: string }) {
    if (!current.length) return;
    const exists = saved.some((w) => w.name === name);
    if (!exists && saved.length >= 12) {
      notify("最多保存 12 个工作区", undefined, true);
      return;
    }
    if (current.length > 32) {
      notify("工作区最多保存 32 个窗口", undefined, true);
      return;
    }
    const save = () => write([{ name, windows: current }, ...saved.filter((w) => w.name !== name)]);
    if (exists)
      confirm({
        title: `覆盖工作区「${name}」？`,
        body: "这会用当前可见窗口替换已保存的布局。",
        label: "覆盖",
        onAccept: save,
      });
    else save();
  }
  function restore(space: Workspaces[number]) {
    const available = space.windows.filter((w) => w.id !== "powertoys" && appInfo(data, w.id));
    if (!available.length) {
      notify("这个工作区的应用已被移除，请先恢复安装。", undefined, true);
      return;
    }
    const launch = () => {
      useWindows.getState().restore(available);
      notify(
        available.length === space.windows.length
          ? `已恢复「${space.name}」`
          : `已恢复 ${available.length} 个窗口，已跳过移除的应用`,
      );
    };
    const external = available
      .map((w) => appInfo(data, w.id))
      .filter((app) => app && app.kind !== "system" && app.kind !== "native");
    if (external.length)
      confirm({
        title: "打开工作区中的已安装软件？",
        body: `会一并启动 ${external.map((a) => a?.name).join("、")}。在线服务可能会连接外部站点，Node.js 应用沿用当前账号的运行权限。`,
        label: "打开工作区",
        onAccept: launch,
      });
    else launch();
  }
  return (
    <div className="space-y-4">
      <form
        className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4"
        onSubmit={handleSubmit(create)}
      >
        <h4 className="text-sm font-semibold">保存当前布局 · {current.length} 个窗口</h4>
        <Hint>
          只保存当前可见窗口的位置、置顶与最大化状态，排除效率工具箱。恢复时会最小化其他窗口，跳过已卸载的应用。
        </Hint>
        <div className="flex flex-wrap gap-2">
          {current.map((w) => (
            <span
              className="max-w-full truncate rounded-lg border bg-white px-2.5 py-1 text-xs"
              key={w.id}
            >
              {appInfo(data, w.id)?.name}
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            {...register("name")}
            maxLength={36}
            className={fieldClass}
            placeholder="如，开发与调试"
            aria-label="工作区名称"
          />
          <Button type="submit" disabled={!current.length} className="h-9">
            <Save />
            保存布局
          </Button>
        </div>
        <Problem message={errors.name?.message} />
      </form>
      <h4 className="text-sm font-semibold">我的工作区</h4>
      {!saved.length && <Hint>当前设备还没有保存的工作区。</Hint>}
      {saved.map((space) => (
        <div key={space.name} className={cn(panelClass, "flex flex-wrap items-center gap-3 p-4")}>
          <div className="min-w-28 flex-1">
            <div className="truncate text-sm font-semibold">{space.name}</div>
            <p className="mt-1 text-xs leading-5 break-all text-hint">
              {space.windows.map((w) => appInfo(data, w.id)?.name ?? "已卸载").join(" · ")}
            </p>
          </div>
          <Button onClick={() => restore(space)}>
            <Play />
            恢复
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`删除工作区${space.name}`}
            onClick={() =>
              confirm({
                title: `删除工作区「${space.name}」？`,
                body: "已安装应用与窗口中的内容会保留。",
                label: "删除布局",
                onAccept: () => write(saved.filter((w) => w !== space)),
              })
            }
          >
            <Trash2 />
          </Button>
        </div>
      ))}
    </div>
  );
}

function Awake() {
  const [minutes, setMinutes] = useState(30);
  const [status, setStatus] = useState("未开启");
  const [working, wait] = useState(false);
  const [enabled, toggle] = useState(false);
  const handle = useRef<WakeLockSentinel | null>(null);
  const timer = useRef<number>(undefined);
  const request = useRef(0);
  const supported = typeof navigator !== "undefined" && !!navigator.wakeLock;
  useEffect(
    () => () => {
      request.current++;
      window.clearTimeout(timer.current);
      void handle.current?.release().catch(() => {});
    },
    [],
  );
  function stop(status: string) {
    request.current++;
    window.clearTimeout(timer.current);
    const lock = handle.current;
    handle.current = null;
    void lock?.release().catch(() => {});
    toggle(false);
    setStatus(status);
  }
  async function start() {
    const index = ++request.current;
    wait(true);
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (index !== request.current) {
        await lock.release();
        return;
      }
      handle.current = lock;
      lock.addEventListener(
        "release",
        () => {
          if (handle.current === lock) stop("系统已释放屏幕唤醒，需要时可重新开启");
        },
        { once: true },
      );
      toggle(true);
      if (minutes) {
        setStatus(`保持至 ${new Date(Date.now() + minutes * 60000).toLocaleTimeString("zh-CN")}`);
        timer.current = window.setTimeout(() => stop("定时已结束"), minutes * 60000);
      } else setStatus("保持至手动关闭或系统释放");
    } catch {
      if (index === request.current) setStatus("系统没有授予屏幕唤醒请求，请检查权限与节电模式。");
    } finally {
      if (index === request.current) wait(false);
    }
  }
  return (
    <div className={cn(panelClass, "flex flex-col items-center gap-4 p-7 text-center")}>
      <div
        className={cn(
          "grid size-16 place-items-center rounded-2xl",
          enabled ? "bg-emerald-100 text-emerald-700" : "bg-orange-50 text-orange-600",
        )}
      >
        <Coffee className="size-8" />
      </div>
      <strong role="status" className="text-base font-medium">
        {supported ? status : "当前环境不支持屏幕唤醒"}
      </strong>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <select
          className={cn(fieldClass, "w-auto")}
          aria-label="常亮时长"
          disabled={working || enabled}
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
        >
          {[15, 30, 60, 120, 0].map((n) => (
            <option key={n} value={n}>
              {n ? `${n} 分钟` : "持续开启"}
            </option>
          ))}
        </select>
        <Button
          disabled={!supported || working}
          onClick={() => (enabled ? stop("已关闭") : void start())}
        >
          {enabled ? "停止唤醒" : "保持屏幕常亮"}
        </Button>
      </div>
      <div className="max-w-md">
        <Hint>
          通过浏览器申请屏幕常亮。关闭效率工具箱会释放请求，切到后台或进入节电模式时系统也可能自动释放。
        </Hint>
      </div>
    </div>
  );
}
const pointerModes = [
  ["spotlight", "聚光灯", "突出指针周围的区域", MousePointerSquareDashed],
  ["crosshair", "十字线", "用贯穿桌面的辅助线定位", Crosshair],
  ["click", "点击高亮", "点击时短暂显示圆环", MousePointerClick],
] as const;
function Pointer() {
  const pointer = useWindows((s) => s.pointer);
  const set = (mode: PointerMode) => useWindows.getState().setPointer(mode);
  return (
    <div className="space-y-3">
      <Hint>
        在壶天桌面内使用，按 Esc 或关闭效率工具箱退出。内嵌网页内部的指针事件可能无法读取。
      </Hint>
      {pointerModes.map(([mode, name, info, Icon]) => (
        <button
          type="button"
          key={mode}
          aria-pressed={pointer === mode}
          className={cn(
            panelClass,
            "flex w-full items-center gap-4 p-4 text-left transition hover:border-brand",
            pointer === mode && "border-brand bg-breeze",
          )}
          onClick={() => set(pointer === mode ? "off" : mode)}
        >
          <Icon className="size-6 text-brand" />
          <span className="flex-1">
            <span className="block font-medium">{name}</span>
            <span className="text-xs text-hint">{info}</span>
          </span>
          {pointer === mode && <Check className="size-4 text-brand" />}
        </button>
      ))}
      <Button variant="outline" onClick={() => set("off")} disabled={pointer === "off"}>
        关闭指针效果
      </Button>
    </div>
  );
}

export default function DesktopTools({
  id,
}: {
  id: "zones" | "pin" | "workspace" | "awake" | "mouse" | "shortcuts";
}) {
  switch (id) {
    case "zones":
    case "pin":
      return <WindowList pin={id === "pin"} />;
    case "workspace":
      return <WorkspacePanel />;
    case "awake":
      return <Awake />;
    case "mouse":
      return <Pointer />;
    case "shortcuts":
      return <ShortcutPanel />;
  }
}
