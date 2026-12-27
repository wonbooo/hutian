import { useEffect, useState } from "react";
import { z } from "zod";
import { type DesktopState, isSystemApp } from "@/lib/market";
import { profileKey } from "@/lib/tools/preferences";
import { type SavedWindow, savedWindow } from "./layout";
import { appBase, useWindows, type WindowState } from "./windows";

export const profileSchema = z.object({
  pinnedTools: z
    .array(
      z.enum([
        "monitor",
        "clipboard",
        "studio",
        "sources",
        "knowledge",
        "http",
        "notebook",
        "flows",
      ]),
    )
    .max(6)
    .transform((v) => Array.from(new Set(v)))
    .default([]),
  largeWidgets: z
    .array(z.enum(["agenda", "pad", "recent", "actions", "health", "ask"]))
    .max(6)
    .default([]),
  scenery: z.array(z.string().max(80)).length(3).default(["", "", ""]),
  interval: z.enum(["off", "hour", "day"]).default("off"),
  tint: z.enum(["default", "sky", "forest", "sunset"]).default("default"),
  widgets: z
    .array(z.enum(["agenda", "pad", "recent", "actions", "health", "ask"]))
    .max(6)
    .transform((v) => Array.from(new Set(v)))
    .default([]),
  compact: z.boolean().default(false),
  motion: z.boolean().default(true),
  glass: z.boolean().default(true),
  theme: z.enum(["light", "dark", "auto"]).default("light"),
  folders: z.record(z.string().regex(/^[\w-]+$/), z.string().trim().max(24)).default({}),
  resume: z.boolean().default(false),
  current: z.number().int().min(0).max(2).default(0),
  names: z.array(z.string().trim().min(1).max(20)).length(3).default(["日常", "工作", "专注"]),
  layouts: z.array(z.array(savedWindow).max(32)).length(3).default([[], [], []]),
});
type Profile = z.output<typeof profileSchema>;
export function readProfile(viewer: string) {
  try {
    return profileSchema.parse(JSON.parse(localStorage.getItem(profileKey(viewer)) || "{}"));
  } catch {
    return profileSchema.parse({});
  }
}
function capture(windows: WindowState[]) {
  return windows
    .filter((w) => !w.hidden)
    .sort((a, b) => a.layer - b.layer)
    .slice(-32)
    .map(({ id, full, pinned, zone, bounds, intent }) => ({
      id,
      full,
      pinned: !!pinned,
      zone,
      bounds,
      section: intent.section?.slice(0, 40),
    }));
}
function restore(data: DesktopState, layout: SavedWindow[], cold = false) {
  const store = useWindows.getState();
  const rows = Array.from(new Map(layout.map((row) => [row.id, row])).values()).filter(
    (w) =>
      isSystemApp(appBase(w.id)) ||
      data.apps.some(
        (a) =>
          a.id === appBase(w.id) &&
          a.installed &&
          !a.installed.removed &&
          (!cold || a.kind === "native" || a.kind === "html"),
      ),
  );
  if (!rows.length)
    useWindows.setState({
      desktopSnapshot: [],
      windows: store.windows.map((w) => ({ ...w, hidden: true })),
    });
  else
    store.restore(
      rows.map((row) =>
        store.windows.some((w) => w.id === row.id) ? { ...row, section: undefined } : row,
      ),
    );
}
export function useProfile(data: DesktopState, warning: (text: string) => void) {
  const viewer = data.viewer.id;
  const [profile, set] = useState(() => readProfile(viewer));
  const [initial] = useState(() => data);
  function update(patch: Partial<Profile>) {
    const layouts = profile.layouts.slice();
    if (patch.resume ?? profile.resume)
      layouts[profile.current] = capture(useWindows.getState().windows);
    const next = profileSchema.safeParse({ ...profile, layouts, ...patch });
    if (!next.success) {
      warning("请输入有效的桌面名称或分组名称");
      return;
    }
    set(next.data);
    try {
      localStorage.setItem(profileKey(viewer), JSON.stringify(next.data));
    } catch {
      warning("存储空间不足，偏好仅在此页面生效");
    }
  }
  function switchDesk(current: number) {
    if (current === profile.current) return;
    const layouts = profile.layouts.slice();
    layouts[profile.current] = capture(useWindows.getState().windows);
    update({ layouts, current });
    restore(data, layouts[current] ?? []);
  }
  useEffect(() => {
    if (!window.matchMedia) return;
    document.documentElement.classList.toggle("no-motion", !profile.motion);
    document.documentElement.classList.toggle("compact-desk", profile.compact);
    document.documentElement.classList.toggle("solid-glass", !profile.glass);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () =>
      document.documentElement.classList.toggle(
        "dark",
        profile.theme === "dark" || (profile.theme === "auto" && media.matches),
      );
    sync();
    media.addEventListener("change", sync);
    return () => {
      media.removeEventListener("change", sync);
      document.documentElement.classList.remove("dark");
    };
  }, [profile.theme, profile.motion, profile.compact, profile.glass]);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("standalone")) return;
    const pref = readProfile(initial.viewer.id);
    if (pref.resume) restore(initial, pref.layouts[pref.current] ?? [], true);
    return useWindows.subscribe((state, old) => {
      if (state.windows === old.windows) return;
      const current = readProfile(initial.viewer.id);
      if (!current.resume) return;
      current.layouts[current.current] = capture(state.windows);
      try {
        localStorage.setItem(profileKey(initial.viewer.id), JSON.stringify(current));
      } catch {
        /* 已写入的布局仍能使用 */
      }
    });
  }, [initial]);
  return { profile, update, switchDesk };
}
