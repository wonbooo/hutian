import { Check, Columns2, Copy, Minus, Pin, PinOff, Square, X } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { type PointerEvent, type ReactNode, useLayoutEffect, useRef } from "react";
import type { AppIcon } from "@/lib/market";
import { cn } from "@/lib/utils";
import { AppGlyph } from "./icon";
import { useKeyboard } from "./keyboard";
import { isZone, snapEdge, type Zone, zoneBounds, zoneNames } from "./layout";
import { useDesktop } from "./state";
import {
  appBase,
  type Bounds,
  canClone,
  defaultBounds,
  duplicate,
  fitBounds,
  useWindows,
  type WindowState,
} from "./windows";

function position(node: HTMLElement, bounds: Bounds) {
  for (const [key, value] of Object.entries(bounds))
    node.style.setProperty(`--win-${key}`, `${Math.round(value)}px`);
}

export function AppWindow({
  item,
  icon,
  name,
  active,
  children,
  index,
  day,
}: {
  item: WindowState;
  icon: AppIcon;
  name: string;
  active: boolean;
  children: ReactNode;
  index: number;
  day: number | undefined;
}) {
  const ref = useRef<HTMLElement>(null);
  const bounds = useRef<Bounds | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const origin = useRef<{
    x: number;
    y: number;
    resize: boolean;
    rect: Bounds;
    moved?: boolean;
    preview?: Zone;
  } | null>(null);
  const { requestClose: close, dirty, notify } = useDesktop();
  const { focus, minimize, maximize, pin, place, remember } = useWindows.getState();
  const { id } = item;
  const { label: shortcut, aria } = useKeyboard();
  useLayoutEffect(() => {
    const node = ref.current;
    const parent = node?.parentElement;
    if (!node || !parent) return;
    const apply = () => {
      const { clientWidth: width, clientHeight: height } = parent;
      if (!width || !height) return;
      if (origin.current) return;
      bounds.current = item.zone
        ? zoneBounds(item.zone, width, height)
        : item.bounds
          ? fitBounds(item.bounds, width, height)
          : defaultBounds(id, width, height, index);
      if (!item.bounds && !item.zone && window.innerWidth > 700) remember(id, bounds.current);
      position(node, bounds.current);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [id, index, item.zone, item.bounds, remember]);
  useLayoutEffect(() => {
    ref.current?.style.setProperty("--win-z", String(item.layer));
  }, [item.layer]);
  function start(event: PointerEvent<HTMLElement>, resize = false) {
    if (item.full || event.button !== 0 || !bounds.current || window.innerWidth <= 700) return;
    // 菜单通过 Portal 挂在 body，事件仍会沿 React 树冒泡，避免截获菜单项点击。
    if (
      event.target instanceof Element &&
      (!event.currentTarget.contains(event.target) || event.target.closest("button"))
    )
      return;
    origin.current = { x: event.clientX, y: event.clientY, resize, rect: bounds.current };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLElement>) {
    const from = origin.current;
    const node = ref.current;
    const parent = node?.parentElement;
    if (!from || !node || !parent) return;
    const dx = event.clientX - from.x,
      dy = event.clientY - from.y;
    if (!from.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    from.moved = true;
    const rect = from.rect;
    const width = parent.clientWidth,
      height = parent.clientHeight;
    const next = from.resize
      ? {
          ...rect,
          width: Math.min(width - rect.x, rect.width + dx),
          height: Math.min(height - rect.y, rect.height + dy),
        }
      : { ...rect, x: rect.x + dx, y: rect.y + dy };
    if (!from.resize && ghost.current) {
      const box = parent.getBoundingClientRect();
      const edge = snapEdge(event.clientX - box.left, event.clientY - box.top, width, height);
      from.preview = edge;
      ghost.current.hidden = !edge;
      if (edge) position(ghost.current, zoneBounds(edge, width, height));
    }
    bounds.current = fitBounds(next, width, height);
    position(node, bounds.current);
  }
  function stop() {
    const drag = origin.current;
    origin.current = null;
    if (ghost.current) ghost.current.hidden = true;
    if (!drag?.moved || !bounds.current) return;
    if (drag.preview) {
      if (drag.preview === item.zone && ref.current) {
        bounds.current = drag.rect;
        position(ref.current, drag.rect);
      }
      place(id, drag.preview);
    } else remember(id, bounds.current);
  }
  const controls = [
    { label: "最小化", Icon: Minus, action: minimize, keys: aria("minimize") },
    {
      label: item.full ? "还原" : "最大化",
      Icon: item.full ? Copy : Square,
      action: maximize,
      keys: aria("maximize"),
    },
    { label: "关闭", Icon: X, action: close, keys: aria("close") },
  ];
  return (
    <>
      <div
        ref={ghost}
        hidden
        aria-hidden="true"
        className="app-window window-preview pointer-events-none rounded-2xl border-2 border-blue-300 bg-blue-200/35 backdrop-blur-sm"
      />
      <section
        onInputCapture={(e) => {
          if (
            e.target instanceof HTMLTextAreaElement ||
            (id === "publish" && e.target instanceof HTMLInputElement) ||
            (e.target instanceof HTMLElement && e.target.isContentEditable)
          ) {
            if (["publish", "devtoys", "powertoys", "flows"].includes(appBase(id)))
              dirty.current.add(id);
          }
        }}
        ref={ref}
        role="dialog"
        aria-label={name}
        tabIndex={-1}
        data-window-id={id}
        data-active={active}
        data-full={item.full}
        data-pinned={!!item.pinned}
        data-zone={item.zone}
        hidden={item.hidden}
        onPointerDownCapture={() => focus(id)}
        onFocusCapture={() => focus(id)}
        className={cn(
          "app-window pointer-events-auto flex flex-col overflow-hidden rounded-[20px] border border-white/80 bg-slate-50 text-ink shadow-window outline-none",
          !active && "brightness-[.97]",
        )}
      >
        <div
          role="toolbar"
          aria-label={`${name}窗口控制`}
          className="window-bar flex h-12 shrink-0 touch-none items-center gap-2.5 border-b border-slate-200/75 bg-white/90 pr-2 pl-4 select-none min-[701px]:cursor-grab min-[701px]:active:cursor-grabbing"
          onPointerDown={(e) => start(e)}
          onPointerMove={move}
          onLostPointerCapture={stop}
          onDoubleClick={(e) => {
            if (
              window.innerWidth > 700 &&
              e.target instanceof Element &&
              e.currentTarget.contains(e.target) &&
              !e.target.closest("button")
            )
              maximize(id);
          }}
        >
          <AppGlyph icon={icon} className="size-6" day={day} />
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</h2>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              className={cn(
                "grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 max-[700px]:hidden",
                item.pinned && "bg-breeze text-brand",
              )}
              title={shortcut("pin", item.pinned ? "取消置顶" : "窗口置顶")}
              aria-keyshortcuts={active ? aria("pin") : undefined}
              aria-label={(item.pinned ? "取消置顶" : "置顶") + name}
              aria-pressed={!!item.pinned}
              onClick={() => pin(id)}
            >
              {item.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
            </button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger
                title="窗口分区"
                aria-label={`排列${name}`}
                className={cn(
                  "grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 max-[700px]:hidden",
                  item.zone && "text-brand",
                )}
              >
                <Columns2 className="size-4" />
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className="menu-panel max-h-[min(520px,80dvh)] overflow-y-auto"
                  sideOffset={8}
                  align="end"
                  onCloseAutoFocus={(e) => e.preventDefault()}
                >
                  {canClone(id) && (
                    <DropdownMenu.Item
                      className="menu-item"
                      onSelect={() => duplicate(id, item.intent.section)}
                    >
                      新建同类窗口
                    </DropdownMenu.Item>
                  )}
                  {window.hutianDesktop && (
                    <DropdownMenu.Item
                      className="menu-item"
                      onSelect={() =>
                        void window.hutianDesktop
                          ?.detach(appBase(id))
                          .catch(() => notify("无法打开独立窗口", undefined, true))
                      }
                    >
                      在独立窗口打开
                    </DropdownMenu.Item>
                  )}
                  <DropdownMenu.Item className="menu-item" onSelect={() => place(id)}>
                    自由窗口{!item.zone && <Check className="ml-auto" />}
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className="my-1 border-b" />
                  {Object.entries(zoneNames).map(([zone, label]) => (
                    <DropdownMenu.Item
                      key={zone}
                      className="menu-item"
                      onSelect={() => {
                        if (isZone(zone)) place(id, zone);
                      }}
                    >
                      {label}
                      {(zone === "left" || zone === "right") && (
                        <span aria-hidden="true" className="ml-auto pl-3 text-xs text-hint">
                          {shortcut(zone)}
                        </span>
                      )}
                      {item.zone === zone && <Check className="ml-auto" />}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {controls.map(({ label, Icon, action, keys }) => (
              <button
                type="button"
                key={label}
                title={label}
                aria-keyshortcuts={active ? keys : undefined}
                aria-label={label + name}
                className={cn(
                  "grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-ink",
                  action === close && "hover:bg-rose-500 hover:text-white",
                  action === maximize && "max-[700px]:hidden",
                )}
                onClick={() => action(id)}
              >
                <Icon className={action === maximize ? "size-3.5" : "size-4.5"} />
              </button>
            ))}
          </div>
        </div>
        <div className="relative min-h-0 flex-1 overflow-auto overscroll-contain">{children}</div>
        {!item.full && (
          <div
            className="absolute right-0 bottom-0 size-4 cursor-nwse-resize touch-none max-[700px]:hidden"
            aria-hidden="true"
            onPointerDown={(e) => start(e, true)}
            onPointerMove={move}
            onLostPointerCapture={stop}
          >
            <svg className="size-4 text-slate-400/60" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 12 12 3M8 12l4-4" stroke="currentColor" />
            </svg>
          </div>
        )}
      </section>
    </>
  );
}
