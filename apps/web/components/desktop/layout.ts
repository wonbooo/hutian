import { z } from "zod";
import { bySuite, isToolbox } from "@/lib/tools/catalog";
import type { WindowState } from "./windows";

export const zoneNames = {
  left: "左半屏",
  right: "右半屏",
  first: "左侧三分之一",
  middle: "中间三分之一",
  last: "右侧三分之一",
  wideLeft: "左侧三分之二",
  wideRight: "右侧三分之二",
  topLeft: "左上角",
  topRight: "右上角",
  bottomLeft: "左下角",
  bottomRight: "右下角",
} as const;
export type Zone = keyof typeof zoneNames;
export const arrangements = [
  { name: "双栏", cells: ["left", "right"] },
  { name: "主次栏", cells: ["wideLeft", "last"] },
  { name: "三栏", cells: ["first", "middle", "last"] },
  { name: "四宫格", cells: ["topLeft", "topRight", "bottomLeft", "bottomRight"] },
] as const satisfies readonly { name: string; cells: readonly Zone[] }[];

const grid: Record<Zone, [number, number, number, number]> = {
  left: [0, 0, 3, 2],
  right: [3, 0, 6, 2],
  first: [0, 0, 2, 2],
  middle: [2, 0, 4, 2],
  last: [4, 0, 6, 2],
  wideLeft: [0, 0, 4, 2],
  wideRight: [2, 0, 6, 2],
  topLeft: [0, 0, 3, 1],
  topRight: [3, 0, 6, 1],
  bottomLeft: [0, 1, 3, 2],
  bottomRight: [3, 1, 6, 2],
};
export function zoneBounds(zone: Zone, width: number, height: number) {
  const [left, top, right, bottom] = grid[zone];
  const gap = width < 780 ? 2 : 4;
  const x = Math.round((width * left) / 6) + gap,
    y = Math.round((height * top) / 2) + gap;
  return {
    x,
    y,
    width: Math.max(1, Math.round((width * right) / 6) - x - gap),
    height: Math.max(1, Math.round((height * bottom) / 2) - y - gap),
  };
}
export function isZone(value: string): value is Zone {
  return Object.hasOwn(zoneNames, value);
}
export function snapEdge(x: number, y: number, width: number, height: number): Zone | undefined {
  if (x > 16 && x < width - 16) return;
  if (y < height * 0.2) return x <= 16 ? "topLeft" : "topRight";
  if (y > height * 0.8) return x <= 16 ? "bottomLeft" : "bottomRight";
  return x <= 16 ? "left" : "right";
}

const dimension = z.number().min(0).max(100000);
export const savedWindow = z.object({
  id: z.string().min(1).max(100),
  full: z.boolean(),
  pinned: z.boolean(),
  zone: z.custom<Zone>((v) => typeof v === "string" && isZone(v)).optional(),
  bounds: z
    .object({
      x: dimension,
      y: dimension,
      width: dimension.positive(),
      height: dimension.positive(),
    })
    .optional(),
  section: z.string().max(40).optional(),
});
export type SavedWindow = z.infer<typeof savedWindow>;
export const workspaceSchema = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(36),
      windows: z
        .array(savedWindow)
        .min(1)
        .max(32)
        .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length),
    }),
  )
  .max(12);
export type Workspaces = z.infer<typeof workspaceSchema>;
export function snapshot(windows: WindowState[]): SavedWindow[] {
  return windows
    .filter((w) => !w.hidden && w.id !== "powertoys")
    .sort((a, b) => a.layer - b.layer)
    .map((w) => ({
      id: w.id,
      full: w.full,
      pinned: !!w.pinned,
      zone: w.zone,
      bounds: w.bounds,
      section: isToolbox(w.id)
        ? bySuite[w.id].find((tool) => tool.id === w.intent.section)?.id
        : undefined,
    }));
}
