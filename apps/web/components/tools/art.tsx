import {
  ALargeSmall,
  ArrowRightLeft,
  BadgeCheck,
  Binary,
  Blocks,
  Braces,
  CalendarClock,
  ClipboardPaste,
  Clock3,
  CodeXml,
  Coffee,
  Columns2,
  Crop,
  Database,
  FileArchive,
  FileDiff,
  FileScan,
  FileSearch,
  FileText,
  FileType2,
  Hash,
  Images,
  Keyboard,
  Link2,
  ListFilter,
  LockKeyhole,
  type LucideIcon,
  Maximize2,
  MousePointer2,
  Palette,
  Image as Photo,
  Pin,
  Pipette,
  QrCode,
  Regex,
  Replace,
  Ruler,
  ScanLine,
  ShieldCheck,
  SquareCode,
  Table2,
  TextQuote,
  Type,
  Wallpaper,
} from "lucide-react";
import type { Tool, ToolId } from "@/lib/tools/catalog";
import { cn } from "@/lib/utils";

const icons: Record<ToolId, LucideIcon> = {
  json: Braces,
  sql: Database,
  xml: CodeXml,
  timestamp: Clock3,
  radix: Binary,
  yaml: FileText,
  csv: Table2,
  cron: CalendarClock,
  base64: ArrowRightLeft,
  url: Link2,
  html: SquareCode,
  escape: TextQuote,
  jwt: ShieldCheck,
  gzip: FileArchive,
  certificate: BadgeCheck,
  qr: QrCode,
  image64: Photo,
  diff: FileDiff,
  lists: ListFilter,
  text: ALargeSmall,
  markdown: FileType2,
  uuid: Blocks,
  password: LockKeyhole,
  hash: Hash,
  lorem: Type,
  regex: Regex,
  jsonpath: FileSearch,
  xsd: FileScan,
  convert: Images,
  vision: Palette,
  zones: Columns2,
  pin: Pin,
  workspace: Wallpaper,
  awake: Coffee,
  rename: Replace,
  resize: Maximize2,
  peek: FileSearch,
  picker: Pipette,
  ruler: Ruler,
  ocr: ScanLine,
  annotate: Crop,
  mouse: MousePointer2,
  paste: ClipboardPaste,
  shortcuts: Keyboard,
};
const color: Record<string, string> = {
  格式化: "bg-indigo-50 text-indigo-600",
  转换: "bg-teal-50 text-teal-700",
  编码与解码: "bg-sky-50 text-sky-700",
  图像: "bg-pink-50 text-pink-600",
  文本: "bg-amber-50 text-amber-700",
  生成器: "bg-violet-50 text-violet-600",
  测试: "bg-rose-50 text-rose-600",
  桌面与窗口: "bg-orange-50 text-orange-600",
  文件与图像: "bg-indigo-50 text-indigo-600",
  屏幕工具: "bg-teal-50 text-teal-700",
  剪贴板与快捷键: "bg-sky-50 text-sky-700",
};
export function ToolIcon({ tool, small = false }: { tool: Tool; small?: boolean }) {
  const Icon = icons[tool.id];
  if (small) return <Icon className="size-4 shrink-0" strokeWidth={1.8} />;
  return (
    <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", color[tool.group])}>
      <Icon strokeWidth={1.85} className="size-[21px]" />
    </span>
  );
}

export function Illustration({ dev }: { dev: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 264 160"
      className="pointer-events-none absolute right-0 bottom-0 hidden h-full w-auto @lg/work:block"
    >
      <ellipse cx="150" cy="130" rx="83" ry="13" fill={dev ? "#7e7bec" : "#ec9559"} opacity=".12" />
      <circle cx="155" cy="90" r="94" fill="white" opacity=".25" />
      <circle cx="155" cy="90" r="74" fill="white" opacity=".38" />
      <path
        d="M207 3Q210 18 222 19Q210 21 207 34Q204 21 192 19Q205 17 207 3ZM39 82Q41 92 51 95Q41 96 39 108Q37 96 27 95Q37 92 39 82Z"
        fill="white"
      />
      <circle cx="238" cy="54" r="4" fill={dev ? "#8b80fc" : "#fd975e"} />
      <circle cx="67" cy="38" r="5" fill={dev ? "#ffc275" : "#159e96"} />
      {dev ? (
        <g>
          <g transform="rotate(-8 137 85)">
            <rect
              x="81"
              y="33"
              width="134"
              height="96"
              rx="15"
              fill="#968bf5"
              transform="translate(1 5)"
            />
            <rect x="81" y="33" width="134" height="96" rx="15" fill="#fdfdff" />
            <rect x="87" y="54" width="122" height="69" rx="9" fill="#41419d" />
            <circle cx="95" cy="44" r="3" fill="#ff957c" />
            <circle cx="105" cy="44" r="3" fill="#ffd17c" />
            <circle cx="115" cy="44" r="3" fill="#66dabc" />
            <g strokeWidth="5" strokeLinecap="round">
              <path d="M107 71h14M133 71h28" stroke="#b197fc" />
              <path d="M116 82h29M133 93h24" stroke="#68e0cb" />
              <path d="M107 105h19M155 82h35" stroke="#ffdc80" />
            </g>
          </g>
          <g transform="rotate(9 199 115)">
            <rect x="166" y="92" width="65" height="48" rx="12" fill="#5348c1" />
            <rect x="166" y="88" width="65" height="48" rx="12" fill="#7564ee" />
            <path
              d="m187 104-9 8 9 8m23-16 9 8-9 8m-9-21-6 26"
              stroke="white"
              strokeWidth="4"
              strokeLinecap="round"
              fill="none"
              strokeLinejoin="round"
            />
          </g>
        </g>
      ) : (
        <g>
          <g transform="rotate(-9 141 82)">
            <rect x="90" y="30" width="104" height="104" rx="19" fill="#f2b89b" />
            <rect x="90" y="25" width="104" height="104" rx="19" fill="#fff" />
            <rect x="98" y="33" width="41" height="40" rx="11" fill="#ff9156" />
            <rect x="145" y="33" width="41" height="40" rx="11" fill="#ffcb68" />
            <rect x="98" y="80" width="41" height="40" rx="11" fill="#55c9b9" />
            <rect x="145" y="80" width="41" height="40" rx="11" fill="#ffbdac" />
          </g>
          <path
            d="m183 85 50 23-21 5 13 19-12 8-14-21-13 16Z"
            stroke="#fff"
            strokeWidth="5"
            strokeLinejoin="round"
            fill="#484886"
          />
          <path
            d="M75 74 58 62m19 29-21 5m30-39-2-17"
            stroke="#ff945a"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </g>
      )}
    </svg>
  );
}
