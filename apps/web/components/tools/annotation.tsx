import {
  ArrowUpRight,
  Crop,
  Download,
  PenLine,
  Redo2,
  RotateCcw,
  Square,
  Undo2,
} from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { download } from "@/lib/tools/files";
import {
  canvasContext,
  encodeCanvas,
  type Point,
  pointInImage,
  selection,
} from "@/lib/tools/images";
import { cn } from "@/lib/utils";
import { boardClass } from "./image-source";
import { CopyButton, explain, Hint, KeepFile, Problem } from "./shared";

const modes = [
  ["pen", "画笔", PenLine],
  ["box", "方框", Square],
  ["arrow", "箭头", ArrowUpRight],
  ["crop", "裁剪", Crop],
] as const;
type PaintMode = (typeof modes)[number][0] | "ruler";
type Mark = {
  mode: PaintMode;
  start: Point;
  end: Point;
  path: Point[];
  width: number;
  color: string;
};
function cropArea(image: ImageBitmap, marks: Mark[]) {
  const crop = marks.findLast((mark) => mark.mode === "crop");
  if (crop) return selection(crop.start, crop.end);
  return { x: 0, y: 0, width: image.width, height: image.height };
}
function paint(ctx: CanvasRenderingContext2D, mark: Mark) {
  const { start: a, end: b, width, mode, color } = mark;
  const rect = selection(a, b);
  ctx.save();
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  if (mode === "crop" || mode === "ruler") {
    ctx.save();
    ctx.fillStyle = "rgba(37,99,235,.15)";
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    ctx.setLineDash([width * 3, width * 2]);
    ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
    if (mode === "ruler") {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      for (const p of [a, b]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, width * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (mode === "box") ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
  else if (mode === "pen") {
    ctx.moveTo(a.x, a.y);
    for (const p of mark.path) ctx.lineTo(p.x, p.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (!mark.path.length) {
      ctx.beginPath();
      ctx.arc(a.x, a.y, width / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const length = Math.min(rect.length * 0.6, width * 5);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    for (const offset of [-0.5, 0.5])
      ctx.lineTo(b.x - length * Math.cos(angle + offset), b.y - length * Math.sin(angle + offset));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
function render(
  target: HTMLCanvasElement,
  image: ImageBitmap,
  marks: Mark[],
  pending?: Mark,
  full = false,
) {
  const rect = cropArea(image, marks);
  const s = full ? 1 : Math.min(1, 1800 / Math.max(rect.width, rect.height));
  const width = Math.max(1, Math.round(rect.width * s)),
    height = Math.max(1, Math.round(rect.height * s));
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  const ctx = canvasContext(target);
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.scale(width / rect.width, height / rect.height);
  ctx.translate(-rect.x, -rect.y);
  ctx.drawImage(
    image,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
  );
  for (const mark of marks) if (mark.mode !== "crop") paint(ctx, mark);
  if (pending) paint(ctx, pending);
  ctx.restore();
}
function distance(mark: Mark) {
  const { x, y, width, height, length } = selection(mark.start, mark.end);
  return `X ${x} · Y ${y} · 宽 ${width} px · 高 ${height} px · 距离 ${length.toFixed(1)} px`;
}
export function Annotation({ image, ruler }: { image: ImageBitmap; ruler: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const current = useRef<{ mark: Mark; pointer: number }>(undefined);
  const [mode, select] = useState<PaintMode>(ruler ? "ruler" : "box");
  const [color, choose] = useState("#f43f5e");
  const [width, resize] = useState(Math.min(30, Math.max(2, Math.round(image.width / 240))));
  const [error, fail] = useState("");
  const [history, save] = useState<Mark[]>([]);
  const [position, move] = useState(0);
  const [measurement, measure] = useState("");
  const marks = history.slice(0, position);
  const rect = cropArea(image, marks);
  useEffect(() => {
    if (ref.current) render(ref.current, image, history.slice(0, position), current.current?.mark);
  }, [image, history, position]);
  function coords(e: PointerEvent<HTMLCanvasElement>) {
    const p = pointInImage(
      e.clientX,
      e.clientY,
      e.currentTarget.getBoundingClientRect(),
      rect.width,
      rect.height,
    );
    return { x: p.x + rect.x, y: p.y + rect.y };
  }
  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (current.current || e.button !== 0 || !e.isPrimary) return;
    const start = coords(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    current.current = {
      mark: {
        mode,
        start,
        end: start,
        path: [],
        color,
        width:
          ruler || mode === "crop"
            ? Math.max(1, (rect.width / e.currentTarget.clientWidth) * 2)
            : width,
      },
      pointer: e.pointerId,
    };
  }
  function drag(e: PointerEvent<HTMLCanvasElement>) {
    const action = current.current;
    if (!action || action.pointer !== e.pointerId) return;
    const mark = action.mark;
    mark.end = coords(e);
    if (mark.mode === "pen" && mark.path.length < 6000) mark.path.push(mark.end);
    render(e.currentTarget, image, marks, mark);
    if (ruler) measure(distance(mark));
  }
  function up(e: PointerEvent<HTMLCanvasElement>) {
    const action = current.current;
    if (!action || action.pointer !== e.pointerId) return;
    drag(e);
    current.current = undefined;
    const { mark } = action;
    const area = selection(mark.start, mark.end);
    if (
      (area.length === 0 && mode !== "pen") ||
      (mode === "crop" && (!area.width || !area.height))
    ) {
      render(e.currentTarget, image, marks);
      if (ruler) measure(marks[0] ? distance(marks[0]) : "");
      return;
    }
    if (marks.length >= 100) {
      fail("暂时最多保留 100 条标注，请撤销或导出后再继续。");
      render(e.currentTarget, image, marks);
      return;
    }
    fail("");
    const next = ruler ? [mark] : [...marks, mark];
    save(next);
    move(next.length);
    if (mode === "crop") select("box");
  }
  function cancel(e: PointerEvent<HTMLCanvasElement>) {
    if (!current.current) return;
    current.current = undefined;
    render(e.currentTarget, image, marks);
    if (ruler) measure(marks[0] ? distance(marks[0]) : "");
  }
  const outputName = ruler ? "hutian-ruler.png" : "hutian-annotated.png";
  function prepare() {
    const canvas = document.createElement("canvas");
    render(canvas, image, marks, undefined, true);
    return encodeCanvas(canvas);
  }
  async function exportImage() {
    try {
      download(await prepare(), outputName);
    } catch (e) {
      fail(explain(e));
    }
  }
  function reset() {
    save([]);
    move(0);
    measure("");
    fail("");
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {!ruler && (
          <>
            {modes.map(([id, label, Icon]) => (
              <Button
                key={id}
                size="sm"
                variant={mode === id ? "default" : "outline"}
                aria-pressed={mode === id}
                onClick={() => select(id)}
              >
                <Icon />
                {label}
              </Button>
            ))}
            <input
              type="color"
              aria-label="标注颜色"
              className="h-7 w-9 cursor-pointer rounded"
              value={color}
              onChange={(e) => choose(e.target.value)}
            />
            <label className="flex items-center gap-1 text-xs text-hint">
              <input
                type="range"
                aria-label="线宽"
                min={1}
                max={40}
                className="w-20 accent-brand"
                value={width}
                onChange={(e) => resize(Number(e.target.value))}
              />
              {width}px
            </label>
            <Button
              variant="ghost"
              size="icon-sm"
              title="撤销"
              aria-label="撤销"
              disabled={!position}
              onClick={() => move(position - 1)}
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title="重做"
              aria-label="重做"
              disabled={position === history.length}
              onClick={() => move(position + 1)}
            >
              <Redo2 />
            </Button>
          </>
        )}
        <Button variant="ghost" size="sm" disabled={!history.length} onClick={reset}>
          <RotateCcw />
          重置
        </Button>
        <div className="ml-auto">
          <KeepFile name={outputName} disabled={ruler && !measurement} produce={prepare} />
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={ruler && !measurement}
          onClick={() => void exportImage()}
        >
          <Download />
          导出 PNG
        </Button>
      </div>
      <Problem message={error} />
      {ruler ? (
        <div className="flex items-center gap-2 rounded-xl bg-breeze px-3 py-2 text-[13px] text-brand tabular-nums">
          <span className="mr-auto" role="status">
            {measurement || "在图片上按住并拖动，按原图像素测量"}
          </span>
          <CopyButton text={measurement} compact label="复制测量结果" />
        </div>
      ) : (
        <Hint>
          {mode === "crop"
            ? "拖出选区，松开后立即裁剪。可撤销。"
            : "按住并拖动开始标注，导出保留原始像素。"}{" "}
          当前输出 {rect.width} × {rect.height} px
        </Hint>
      )}
      <div className={cn(boardClass, "select-none")}>
        <canvas
          ref={ref}
          className="max-h-[60dvh] max-w-full cursor-crosshair touch-none"
          aria-label={ruler ? "测量区域" : "标注画布"}
          onPointerDown={down}
          onPointerMove={drag}
          onPointerUp={up}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
        />
      </div>
    </div>
  );
}
