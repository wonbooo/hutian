import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Folder,
  Info,
  Keyboard,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from "lucide-react";
import { ContextMenu } from "radix-ui";
import { type DragEvent, type KeyboardEvent, useState } from "react";
import { type CatalogApp, canUpdate, installedApps } from "@/lib/market";
import { cn } from "@/lib/utils";
import { AppGlyph } from "./icon";
import { focusForeground, useKeyboard } from "./keyboard";
import { useDesktop } from "./state";

export function reorder(list: string[], from: string, to: string) {
  const items = [...list];
  if (!items.includes(from) || !items.includes(to)) return items;
  const target = items.indexOf(to);
  items.splice(items.indexOf(from), 1);
  items.splice(target, 0, from);
  return items;
}

function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
  if (
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.keyCode === 229 ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey
  )
    return;
  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
    return;
  const grid = event.currentTarget.parentElement;
  if (!grid) return;
  const buttons = Array.from(grid.querySelectorAll<HTMLButtonElement>(":scope > button"));
  const index = buttons.indexOf(event.currentTarget);
  const columns = buttons.findIndex((button) => button.offsetTop !== buttons[0]?.offsetTop);
  const step = columns > 0 ? columns : buttons.length;
  const target: Record<string, number> = {
    ArrowUp: index - step,
    ArrowDown: index + step,
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    Home: 0,
    End: buttons.length - 1,
  };
  event.preventDefault();
  const next = target[event.key];
  if (next !== undefined) buttons[next]?.focus();
}

export function Shortcuts({ day, add }: { day: number | undefined; add: () => void }) {
  const [group, setGroup] = useState("");
  const { data, open, change, busy, profile } = useDesktop();
  const { label, aria } = useKeyboard();
  const [dragged, setDragged] = useState<string>();
  const [over, setOver] = useState<string>();
  const local = installedApps(data.apps);
  const items = local.map((app) => app.id);
  const groups = Array.from(
    new Set(local.map((a) => profile.folders[a.id]).filter((v): v is string => !!v)),
  );
  const visible = local.filter((a) => (profile.folders[a.id] || "") === group);
  function move(from: string, to?: string) {
    if (!to || from === to || busy) return;
    void change({ action: "order", ids: reorder(items, from, to) });
  }
  function reset() {
    setDragged(undefined);
    setOver(undefined);
  }
  function drop(event: DragEvent<HTMLButtonElement>, id: string) {
    if (!dragged) return;
    event.preventDefault();
    move(dragged, id);
    reset();
  }
  const tile =
    "group flex min-w-0 flex-col items-center gap-2.5 rounded-2xl text-white transition focus-visible:ring-2 focus-visible:ring-white/70";
  const title =
    "desktop-text block w-full truncate px-0.5 text-center text-[14px] font-medium leading-5 max-[700px]:text-[13px]";
  const icon =
    "shortcut-icon transition duration-200 motion-safe:group-hover:-translate-y-1 motion-safe:group-active:scale-95";
  return (
    <nav className="desktop-shortcuts w-full shrink-0 px-2" aria-label="桌面应用">
      <button
        type="button"
        className={tile}
        title={label("app:market", "坊市")}
        aria-keyshortcuts={aria("app:market")}
        onKeyDown={moveFocus}
        onClick={(e) => {
          open("market");
          if (!e.detail) focusForeground();
        }}
      >
        <AppGlyph icon="market" className={icon} />
        <span className={title}>坊市</span>
      </button>
      {(group ? [""] : groups).map((name) => (
        <button
          type="button"
          key={name}
          className={tile}
          onKeyDown={moveFocus}
          onClick={() => setGroup(name)}
        >
          <span className={cn(icon, "desktop-glass grid place-items-center rounded-[23%]")}>
            <Folder className="size-[56%] fill-white/30" />
          </span>
          <span className={title}>{name || "返回桌面"}</span>
        </button>
      ))}
      {visible.map((app, i) => (
        <ContextMenu.Root key={app.id}>
          <ContextMenu.Trigger asChild>
            <button
              type="button"
              className={cn(
                tile,
                dragged === app.id && "opacity-45",
                over === app.id && "bg-white/25 ring-4 ring-white/25",
              )}
              draggable={!busy}
              onDragStart={(e) => {
                e.dataTransfer.setData("text/plain", app.id);
                e.dataTransfer.effectAllowed = "move";
                setDragged(app.id);
              }}
              onDragEnd={reset}
              onDragOver={(e) => {
                if (dragged) {
                  e.preventDefault();
                  setOver(app.id);
                }
              }}
              onDrop={(e) => drop(e, app.id)}
              title={label(`app:${app.id}`, app.name)}
              aria-keyshortcuts={aria(`app:${app.id}`)}
              onKeyDown={moveFocus}
              onClick={(e) => {
                open(app.id);
                if (!e.detail) focusForeground();
              }}
            >
              <span className="relative">
                <AppGlyph className={icon} icon={app.icon} day={day} />
                {canUpdate(app) && (
                  <span
                    className="absolute -top-1 -right-1 size-3.5 rounded-full border-2 border-white bg-blue-500"
                    role="img"
                    aria-label="有更新"
                  />
                )}
              </span>
              <span className={title}>{app.name}</span>
            </button>
          </ContextMenu.Trigger>
          <ShortcutMenu app={app} prev={visible[i - 1]?.id} next={visible[i + 1]?.id} move={move} />
        </ContextMenu.Root>
      ))}
      <button
        type="button"
        className={tile}
        title={label("add", "添加应用")}
        aria-keyshortcuts={aria("add")}
        onKeyDown={moveFocus}
        onClick={add}
      >
        <span
          className={cn(
            icon,
            "desktop-glass grid place-items-center rounded-[23%] border-dashed border-white/75 bg-white/12 text-white/95",
          )}
        >
          <Plus className="size-[55%]" strokeWidth={1.55} />
        </span>
        <span className={title}>添加应用</span>
      </button>
    </nav>
  );
}

function ShortcutMenu({
  app,
  prev,
  next,
  move,
}: {
  app: CatalogApp;
  prev?: string;
  next?: string;
  move: (id: string, to?: string) => void;
}) {
  const { open, change, remove, profile, update, requestName } = useDesktop();
  const { edit, label } = useKeyboard();
  const pinned = app.installed?.pinned;
  return (
    <ContextMenu.Portal>
      <ContextMenu.Content className="menu-panel">
        <ContextMenu.Item className="menu-item" onSelect={() => open(app.id)}>
          <ExternalLink />
          打开
        </ContextMenu.Item>
        <ContextMenu.Item className="menu-item" onSelect={() => edit(`app:${app.id}`)}>
          <Keyboard />
          设置快捷键
          <span aria-hidden="true" className="ml-auto text-xs text-hint">
            {label(`app:${app.id}`)}
          </span>
        </ContextMenu.Item>
        <ContextMenu.Item className="menu-item" onSelect={() => open("market", { detail: app.id })}>
          <Info />
          应用详情
        </ContextMenu.Item>
        <ContextMenu.Item
          className="menu-item"
          onSelect={() => {
            requestName({
              title: "移入文件夹",
              initial: profile.folders[app.id],
              max: 24,
              allowEmpty: true,
              hint: "相同名称自动分组，留空移回桌面。",
              accept: (name) => update({ folders: { ...profile.folders, [app.id]: name } }),
            });
          }}
        >
          <Folder />
          移入文件夹…
        </ContextMenu.Item>
        <ContextMenu.Item
          className="menu-item"
          onSelect={() => void change({ action: "pin", id: app.id, pinned: !pinned })}
        >
          {pinned ? <PinOff /> : <Pin />}
          {pinned ? "从应用栏取消固定" : "固定到应用栏"}
        </ContextMenu.Item>
        <ContextMenu.Separator className="my-1 border-b" />
        <ContextMenu.Item
          disabled={!prev}
          className="menu-item"
          onSelect={() => move(app.id, prev)}
        >
          <ArrowLeft />
          前移
        </ContextMenu.Item>
        <ContextMenu.Item
          disabled={!next}
          className="menu-item"
          onSelect={() => move(app.id, next)}
        >
          <ArrowRight />
          后移
        </ContextMenu.Item>
        <ContextMenu.Separator className="my-1 border-b" />
        <ContextMenu.Item className="menu-item text-rose-600" onSelect={() => remove(app)}>
          <Trash2 />
          移至归墟
        </ContextMenu.Item>
      </ContextMenu.Content>
    </ContextMenu.Portal>
  );
}
