import {
  Activity,
  Bell,
  Bolt,
  BookOpen,
  Box,
  ClipboardList,
  Cloud,
  CodeXml,
  Compass,
  FilePen,
  Globe,
  Leaf,
  Music2,
  Orbit,
  Palette,
  PanelsTopLeft,
  Radio,
  Rocket,
  Ruler,
  Settings,
  Sparkle,
  Terminal,
  Trash2,
  Type,
  Workflow,
} from "lucide-react";
import { useId } from "react";
import type { AppIcon } from "@/lib/market";
import { cn } from "@/lib/utils";

export function Brand() {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className="size-8">
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 8c-6 0-9 7-4 11-11 6-6 17 6 17s17-11 6-17c5-5 1-11-4-11h-4ZM18 8c0-5 5-5 5-5M13 19h10" />
      </g>
      <path
        fill="currentColor"
        d="M32 4q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8ZM18 21q.8 5.5 5.5 6.5Q19 28 18 34q-.8-5.5-5.5-6.5Q17 27 18 21Z"
      />
    </svg>
  );
}

const symbols = {
  monitor: [Activity, "sea"],
  clipboard: [ClipboardList, "jade"],
  studio: [PanelsTopLeft, "black"],
  knowledge: [BookOpen, "violet"],
  sources: [Radio, "sky"],
  http: [Globe, "peach"],
  notebook: [FilePen, "jade"],
  flows: [Workflow, "violet"],
  inbox: [Bell, "sky"],
  planet: [Orbit, "violet"],
  bolt: [Bolt, "peach"],
  cloud: [Cloud, "sky"],
  leaf: [Leaf, "jade"],
  terminal: [Terminal, "black"],
  cube: [Box, "sea"],
  star: [Sparkle, "peach"],
  rocket: [Rocket, "violet"],
  web: [Globe, "sea"],
  music: [Music2, "pink"],
  palette: [Palette, "pink"],
  ruler: [Ruler, "jade"],
  type: [Type, "sea"],
  node: [CodeXml, "jade"],
  settings: [Settings, "metal"],
  trash: [Trash2, "ice"],
} as const;
const bases = {
  market: "blue",
  devtoys: "violet",
  powertoys: "peach",
  freellm: "jade",
  launchpad: "paper",
  publish: "violet",
  notes: "paper",
  calendar: "paper",
  files: "sky",
  tasks: "paper",
  focus: "pink",
  paint: "paper",
  calculator: "black",
  world: "sea",
} as const;

function isIllustration(icon: AppIcon): icon is keyof typeof bases {
  return Object.hasOwn(bases, icon);
}
const nine = ["coral", "gold", "jade", "sky", "blue", "violet", "pink", "jade", "slate"];
const rows = [0, 1, 2] as const;

// 色板与高光由全局主题提供。图案用同一个坐标系，在桌面、应用栏和窗口标题中等比缩放。
export function AppGlyph({
  icon,
  className,
  day,
}: {
  icon: AppIcon;
  className?: string;
  day?: number;
}) {
  const clip = useId();
  const art = (() => {
    switch (icon) {
      case "freellm":
        return (
          <g className="app-detail">
            <path
              fill="white"
              d="M35 11c-15 0-26 10-26 23 0 7 3 13 9 17l-2 9q-.5 2 2 1l11-5c2 .3 4 .5 6 .5 16 0 27-9.6 27-22.5C62 21 51 11 35 11Z"
            />
            <path
              d="M34 18q2 13 15 15-13 2-15 15-2-13-15-15 13-2 15-15"
              className="fill-glyph-jade"
            />
            <path
              d="M51 14q1.2 6.5 8 8-6.8 1.5-8 8-1.2-6.5-8-8 6.8-1.5 8-8"
              className="fill-glyph-sky"
            />
          </g>
        );
      case "devtoys":
        return (
          <g className="app-detail">
            <rect x="10" y="14" width="52" height="44" rx="8" fill="white" />
            <rect x="13" y="24" width="46" height="31" rx="5" fill="var(--color-desktop)" />
            <circle cx="18" cy="19.5" r="2" className="fill-glyph-coral" />
            <circle cx="24" cy="19.5" r="2" className="fill-glyph-gold" />
            <circle cx="30" cy="19.5" r="2" className="fill-glyph-jade" />
            <g
              fill="none"
              stroke="white"
              strokeWidth="3.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m27 33-7 6.5 7 6.5m18-13 7 6.5-7 6.5" />
              <path d="m39.5 30-7 19" stroke="var(--color-glyph-yellow)" />
            </g>
          </g>
        );
      case "powertoys":
        return (
          <g className="app-detail" fill="white">
            <rect x="11" y="12" width="23" height="22" rx="5" />
            <rect x="38" y="12" width="23" height="22" rx="5" opacity=".75" />
            <rect x="11" y="38" width="23" height="22" rx="5" opacity=".75" />
            <path d="M49 34q2 12 15 15-13 2-15 15-2-13-15-15 13-3 15-15Z" />
          </g>
        );
      case "market":
        return (
          <>
            <path
              d="M24 29v-4a12 12 0 0 1 24 0v4"
              fill="none"
              stroke="white"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M17 28q.5-3.5 4-3.5h30q3.5 0 4 3.5l3 27a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5Z"
              fill="white"
              className="app-detail"
            />
            <path
              d="M36 30c1.5 7.1 4.9 10.4 12 12-7.1 1.6-10.5 4.9-12 12-1.6-7.1-4.9-10.4-12-12 7.1-1.6 10.4-4.9 12-12Z"
              className="fill-glyph-blue"
            />
          </>
        );
      case "launchpad":
        return nine.map((color, i) => (
          <rect
            key={color + i.toString()}
            x={12 + (i % 3) * 17.5}
            y={12 + Math.floor(i / 3) * 17.5}
            width="13"
            height="13"
            rx="4.5"
            data-swatch={color}
          />
        ));
      case "publish":
        return (
          <>
            <path
              fill="white"
              d="M9 34 60 12c1.1-.5 2.3.7 1.8 1.8L43 61l-11-18Z"
              className="app-detail"
            />
            <path className="fill-glyph-violet" d="m24 47 31-28-24 33-10 6Z" />
            <path fill="white" opacity=".78" d="m22 45 32-25-27 30-6 8Z" />
          </>
        );
      case "notes":
        return (
          <>
            <path d="M0 0h72v20H0Z" className="fill-glyph-gold" />
            <path
              d="M0 19.5h72"
              fill="none"
              stroke="white"
              strokeDasharray="2 1.5"
              strokeWidth="1.4"
            />
            <path
              d="M12 32h48M12 43h37M12 54h25"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              className="text-glyph-line"
            />
            <g transform="translate(53 42) rotate(36)" className="app-detail">
              <rect
                x="-4.7"
                y="-19"
                rx="3.5"
                width="9.4"
                height="34"
                className="fill-glyph-yellow"
              />
              <path d="M-4.7 14H4.7L0 24Z" className="fill-glyph-peach" />
              <path d="M-2 20h4l-2 4Z" className="fill-glyph-ink" />
              <rect x="-4.8" y="-19" width="9.6" height="7" rx="2.8" className="fill-glyph-coral" />
              <path fill="white" d="M-4.8-13h9.6v2.5h-9.6Z" />
            </g>
          </>
        );
      case "calendar":
        return (
          <>
            <path d="M0 0h72v21H0Z" className="fill-glyph-coral" />
            <path
              d="M20 5v7m32-7v7"
              stroke="white"
              strokeOpacity=".95"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <text
              textAnchor="middle"
              x="36"
              y="59"
              fontSize="36"
              fontWeight="550"
              letterSpacing="-1.4"
              className="fill-glyph-ink"
            >
              {day ?? "日"}
            </text>
          </>
        );
      case "files":
        return (
          <>
            <path
              fill="white"
              fillOpacity=".78"
              d="M7 23q0-4 4-4h16l6 6h28q4 0 4 4v23q0 4-4 4H11q-4 0-4-4Z"
            />
            <rect
              x="12"
              y="24"
              width="48"
              height="28"
              rx="3"
              fill="white"
              className="app-detail"
              transform="rotate(-5 36 36)"
            />
            <path
              className="fill-glyph-folder app-detail"
              d="m6 34 2 19q0 5 5 5h46q5 0 5-5l2-19q0-4-4-4H10q-4 0-4 4Z"
            />
            <path
              fill="none"
              stroke="white"
              strokeWidth="1.8"
              strokeOpacity=".6"
              d="M8 32q1-1.5 3-1.5h50q2 0 3 1.5"
            />
          </>
        );
      case "tasks":
        return rows.map((i) => (
          <g key={i} transform={`translate(0 ${i * 16.5})`}>
            <circle cx="19" cy="19" r="6.6" data-swatch={["jade", "sky", "gold"][i]} />
            <path
              d="m16 19 2.1 2.1 4.1-4.3"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path
              d="M33 19h23"
              strokeWidth="4"
              strokeLinecap="round"
              stroke="currentColor"
              className="text-glyph-line"
            />
          </g>
        ));
      case "focus":
        return (
          <>
            <g fill="white" className="app-detail">
              <rect x="29" y="8" width="14" height="5" rx="2.5" />
              <rect x="34" y="11" width="4" height="7" rx="1" />
              <circle cx="36" cy="39" r="22.6" />
            </g>
            <circle
              cx="36"
              cy="39"
              r="17"
              stroke="currentColor"
              className="text-glyph-coral/45"
              strokeWidth="2.7"
              strokeDasharray="1 3.45"
              fill="none"
            />
            <path d="M36 22a17 17 0 0 1 15.9 23L36 39Z" className="fill-glyph-coral" />
            <circle cx="36" cy="39" r="3" className="fill-glyph-coral" />
          </>
        );
      case "paint":
        return (
          <>
            <g transform="rotate(-25 36 36)">
              <path
                d="M10 38C8 22 21 11 37 11c20 0 28 17 23 28-6 11-17 2-19 11-2 7-5 12-14 10-10-2-16-12-17-22Z"
                className="fill-glyph-peach app-detail"
              />
              <circle fill="white" cx="29" cy="47" r="5" />
              <circle cx="20" cy="32" r="5" data-swatch="coral" />
              <circle cx="31" cy="22" r="5" data-swatch="gold" />
              <circle cx="45" cy="24" r="5" data-swatch="jade" />
              <circle cx="51" cy="35" r="5" data-swatch="blue" />
            </g>
            <g transform="translate(51 43) rotate(34)" className="app-detail">
              <path d="m-4 4 2-33q.2-5 3-3l3 36Z" className="fill-glyph-ink" />
              <path d="M-4 0h8v9h-8Z" fill="white" />
              <path d="M-3 8h6q8 11-7 16 3-5 0-8t1-8Z" className="fill-glyph-blue" />
            </g>
          </>
        );
      case "calculator":
        return (
          <>
            <rect x="11" y="10" rx="5" width="50" height="13" fill="white" fillOpacity=".28" />
            {rows.map((i) => (
              <g key={i} transform={`translate(0 ${i * 12})`}>
                <rect x="11" y="28" rx="4" width="13" height="9" fill="white" fillOpacity=".85" />
                <rect x="29" y="28" rx="4" width="13" height="9" fill="white" fillOpacity=".85" />
              </g>
            ))}
            <rect x="47" y="28" rx="5" width="14" height="9" className="fill-glyph-gold" />
            <rect x="47" y="40" rx="5" width="14" height="21" className="fill-glyph-gold" />
            <path stroke="white" strokeWidth="2" strokeLinecap="round" d="M51 50.5h6m-3-3v6" />
          </>
        );
      case "world":
        return (
          <>
            <circle
              cx="36"
              cy="36"
              r="25"
              stroke="white"
              strokeWidth="2.8"
              fill="white"
              fillOpacity=".08"
            />
            <path
              d="M11 36h50M16 21q20 8 40 0M16 51q20-8 40 0M36 11c-20 8-20 42 0 50 20-8 20-42 0-50Z"
              fill="none"
              stroke="white"
              strokeWidth="1.8"
              strokeOpacity=".72"
            />
            <circle cx="49" cy="49" r="15" fill="white" className="app-detail" />
            <path
              d="M49 40v9l6 4"
              stroke="currentColor"
              strokeWidth="3.1"
              strokeLinecap="round"
              className="text-glyph-ink"
              fill="none"
            />
          </>
        );
      default: {
        const [Icon] = symbols[icon] ?? [Compass];
        return (
          <Icon
            x={13}
            y={13}
            width={46}
            height={46}
            strokeWidth={icon === "settings" ? 2.2 : 1.8}
            className={cn(
              "app-detail text-white",
              (icon === "settings" || icon === "trash") && "text-glyph-slate",
            )}
          />
        );
      }
    }
  })();
  const tone = isIllustration(icon) ? bases[icon] : symbols[icon][1];
  return (
    <span className={cn("app-glyph", className)} data-tone={tone} aria-hidden="true">
      <svg aria-hidden="true" viewBox="0 0 72 72" className="block size-full overflow-visible">
        <defs>
          <clipPath id={clip}>
            <rect width="72" height="72" rx="16" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>{art}</g>
      </svg>
    </span>
  );
}
