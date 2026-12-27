"use client";

import { House } from "lucide-react";
import { useRef, useState } from "react";
import {
  type AppIcon,
  type CatalogApp,
  installedApps,
  isSystemApp,
  systemApps,
} from "@/lib/market";
import { cn } from "@/lib/utils";
import { AppGlyph } from "./icon";
import { appBase, foreground, useWindows } from "./windows";

type DockItem = { id: string; name: string; icon: AppIcon | "desktop" };
export function calculateDockScale(distance: number) {
  return 1 + 0.55 * Math.exp(-0.5 * (distance / 84) ** 2);
}

export function Dock({
  apps = [],
  day,
  tools = [],
}: {
  apps?: CatalogApp[];
  day?: number;
  tools?: string[];
}) {
  const windows = useWindows((s) => s.windows);
  const top = foreground(windows);
  const running = windows.map((w) => w.id);
  const items = installedApps(apps)
    .filter((app) => app.installed?.pinned || running.includes(app.id))
    .sort((a, b) => running.indexOf(b.id) - running.indexOf(a.id));
  const groups: DockItem[][] = [
    [
      { id: "desktop", name: "桌面", icon: "desktop" },
      { id: "launchpad", ...systemApps.launchpad, icon: "launchpad" },
      { id: "market", ...systemApps.market, icon: "market" },
      { id: "publish", ...systemApps.publish, icon: "publish" },
    ],
    [
      ...items,
      ...tools.flatMap((id) =>
        isSystemApp(id) ? [{ id, name: systemApps[id].name, icon: id }] : [],
      ),
      ...running
        .filter((id) => !tools.includes(id))
        .flatMap((id) => {
          const base = appBase(id);
          const app = isSystemApp(base)
            ? { icon: base, name: systemApps[base].name }
            : apps.find((a) => a.id === base);
          if (
            !app ||
            items.some((a) => a.id === id) ||
            ["launchpad", "market", "publish", "settings", "trash"].includes(id)
          )
            return [];
          return [
            { id, name: app.name + (id === base ? "" : ` · ${id.split("~")[1]}`), icon: app.icon },
          ];
        }),
    ],
    [
      { id: "settings", ...systemApps.settings, icon: "settings" },
      { id: "trash", ...systemApps.trash, icon: "trash" },
    ],
  ];
  const [hover, setHover] = useState<string | null>(null);
  const ref = useRef<HTMLElement>(null);
  const compact = groups.flat().length > 10;
  const onSelect = (id: string) => {
    const { open, minimize, reveal } = useWindows.getState();
    if (id === "desktop") reveal();
    else if (top?.id === id) minimize(id);
    else open(id);
  };
  function magnify(y?: number) {
    const nodes = ref.current?.querySelectorAll<HTMLElement>(".dock-icon");
    if (!nodes) return;
    const reduce =
      typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion:reduce)").matches;
    for (const el of nodes) {
      const box = el.parentElement?.getBoundingClientRect();
      if (!box) continue;
      const delta = box.y + box.height / 2 - (y ?? 0);
      const scale =
        y === undefined || reduce || window.innerWidth <= 700 ? 1 : calculateDockScale(delta * 1.6);
      el.style.setProperty("--dock-scale", String(1 + (scale - 1) * 0.74));
      el.style.setProperty("--dock-shift", `${Math.sign(delta) * (scale - 1) * 14}px`);
    }
  }
  return (
    <aside
      ref={ref}
      aria-label="壶天应用栏"
      className="absolute inset-y-0 left-0 z-40 flex w-(--dock-width) items-center justify-center pt-(--bar-height) max-[700px]:inset-x-0 max-[700px]:top-auto max-[700px]:h-(--dock-bottom) max-[700px]:w-full max-[700px]:pt-0"
    >
      <nav
        className="desktop-glass flex max-h-[calc(100dvh-70px)] flex-col items-center gap-1.5 rounded-[23px] px-2 py-2.5 max-[700px]:max-w-[94vw] max-[700px]:flex-row max-[700px]:overflow-x-auto max-[700px]:px-2.5 max-[700px]:py-2"
        onPointerMove={(e) => {
          if (e.pointerType !== "touch") magnify(e.clientY);
        }}
        onPointerLeave={() => {
          magnify();
          setHover(null);
        }}
        aria-label="应用"
      >
        {groups.map(
          (group, idx) =>
            group.length > 0 && (
              <div
                key={["system", "apps", "tools"][idx]}
                className={cn(
                  "flex shrink-0 flex-col items-center gap-1 max-[700px]:flex-row",
                  idx > 0 &&
                    "border-t border-white/30 pt-1.5 max-[700px]:border-t-0 max-[700px]:border-l max-[700px]:pt-0 max-[700px]:pl-1.5",
                  idx === 1 &&
                    compact &&
                    "min-h-0 shrink overflow-y-auto max-[700px]:shrink-0 max-[700px]:overflow-visible",
                )}
              >
                {group.map((item) => {
                  const active = (top?.id ?? "desktop") === item.id;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      aria-label={item.name}
                      title={item.name}
                      aria-pressed={active}
                      className={cn(
                        "group relative grid size-[clamp(34px,6.4vh,48px)] shrink-0 place-items-center rounded-2xl outline-none max-[700px]:size-[clamp(32px,9.3vw,44px)]",
                        idx === 1 && compact && "size-10",
                      )}
                      onPointerEnter={(e) => {
                        if (e.pointerType !== "touch") setHover(item.id);
                      }}
                      onClick={() => onSelect(item.id)}
                      onFocus={(e) => {
                        if (e.target.matches(":focus-visible")) {
                          setHover(item.id);
                          magnify(e.currentTarget.getBoundingClientRect().y + 20);
                        }
                      }}
                      onBlur={() => {
                        setHover(null);
                        magnify();
                      }}
                    >
                      <span className="dock-icon grid size-[91%] place-items-center text-[40px]">
                        {item.icon === "desktop" ? (
                          <span
                            className={cn(
                              "grid size-full place-items-center rounded-[25%] border border-white/20 bg-white/15 text-white",
                              active && "bg-white/28",
                            )}
                          >
                            <House className="size-[56%]" strokeWidth={1.85} />
                          </span>
                        ) : (
                          <AppGlyph icon={item.icon} className="size-full" day={day} />
                        )}
                      </span>
                      {(running.includes(item.id) || active) && (
                        <span
                          className={cn(
                            "absolute top-1/2 -left-1.5 size-1 -translate-y-1/2 rounded-full bg-white/75 max-[700px]:-bottom-1 max-[700px]:left-1/2 max-[700px]:top-auto max-[700px]:translate-y-0",
                            active && "h-3 bg-white max-[700px]:h-1 max-[700px]:w-2.5",
                          )}
                        />
                      )}
                      {hover === item.id && (
                        <span className="pointer-events-none absolute top-1/2 left-[calc(100%+24px)] z-50 -translate-y-1/2 rounded-lg border border-white/30 bg-desktop/80 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow-panel backdrop-blur-lg max-[700px]:hidden">
                          {item.name}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ),
        )}
      </nav>
    </aside>
  );
}
