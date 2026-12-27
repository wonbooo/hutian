import { Download, Pipette } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { download } from "@/lib/tools/files";
import {
  canvasContext,
  colorCodes,
  colorFromHex,
  drawBitmap,
  encodeCanvas,
  pointInImage,
} from "@/lib/tools/images";
import { simulate, type VisionMode } from "@/lib/tools/vision";
import { cn } from "@/lib/utils";
import { boardClass, ImageStage } from "./image-source";
import { CopyButton, explain, Hint, Problem, panelClass } from "./shared";

declare global {
  interface Window {
    EyeDropper?: new () => {
      open: (options?: { signal?: AbortSignal }) => Promise<{ sRGBHex: string }>;
    };
  }
}

function SampleCanvas({
  image,
  onColor,
}: {
  image: ImageBitmap;
  onColor: (value: string) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, show] = useState("");
  useEffect(() => {
    if (ref.current) drawBitmap(ref.current, image);
  }, [image]);
  function sample(x: number, y: number) {
    const canvas = ref.current;
    if (!canvas) return;
    const p = pointInImage(x, y, canvas.getBoundingClientRect(), image.width, image.height, true);
    const point = canvasContext(canvas).getImageData(p.x, p.y, 1, 1);
    const [r = 0, g = 0, b = 0, a = 255] = point.data;
    return { color: colorCodes(r, g, b).hex, alpha: Math.round((a * 100) / 255) };
  }
  return (
    <div className="space-y-2">
      <p className="text-center font-mono text-xs text-hint">{hover || "点击图片中的像素取色"}</p>
      <div className={boardClass}>
        <canvas
          ref={ref}
          aria-label="图片取色"
          className="max-h-[52dvh] max-w-full cursor-crosshair touch-none"
          onPointerMove={(e) => {
            const s = sample(e.clientX, e.clientY);
            if (s) show(`${s.color} · 不透明度 ${s.alpha}%`);
          }}
          onPointerLeave={() => show("")}
          onPointerDown={(e) => {
            const s = sample(e.clientX, e.clientY);
            if (s) onColor(s.color);
          }}
        />
      </div>
    </div>
  );
}
export function Picker({ active, initial }: { active: boolean; initial?: File }) {
  const [hex, set] = useState("#3962ED");
  const [history, remember] = useState<string[]>([]);
  const [error, fail] = useState("");
  const codes = colorFromHex(hex);
  const controller = useRef<AbortController>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  function select(value: string) {
    const color = value.toUpperCase();
    set(color);
    remember((old) => [color, ...old.filter((v) => v !== color)].slice(0, 10));
  }
  async function pick() {
    fail("");
    if (!window.EyeDropper) {
      fail("当前浏览器不支持屏幕取色。请导入图片或截图后点选颜色。");
      return;
    }
    try {
      const current = new AbortController();
      controller.current = current;
      const { sRGBHex } = await new window.EyeDropper().open({ signal: current.signal });
      select(sRGBHex);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        fail("无法读取屏幕颜色，请使用图片取色。");
    }
  }
  return (
    <div className="space-y-4">
      <div className={cn(panelClass, "flex flex-wrap items-center gap-4 p-4")}>
        <div className="flex flex-col items-center gap-2">
          <input
            type="color"
            aria-label="选择颜色"
            className="h-20 w-28 cursor-pointer rounded-xl border-0 bg-transparent p-0"
            value={hex}
            onChange={(e) => select(e.target.value)}
          />
          <Button onClick={() => void pick()}>
            <Pipette />
            屏幕取色
          </Button>
        </div>
        <div className="min-w-[min(220px,100%)] flex-1 space-y-1.5">
          {Object.entries(codes).map(([label, value]) => (
            <div key={label} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-1">
              <span className="w-8 text-xs font-semibold text-hint uppercase">{label}</span>
              <code className="flex-1 text-[13px] break-all">{value}</code>
              <CopyButton compact text={value} label={`复制 ${label.toUpperCase()}`} />
            </div>
          ))}
        </div>
      </div>
      <Problem message={error} />
      {!!history.length && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-hint">
          本次取色
          {history.map((value) => (
            <button
              key={value}
              type="button"
              className="overflow-hidden rounded-md border"
              onClick={() => set(value)}
              title={value}
              aria-label={value}
            >
              <svg width="26" height="26" aria-hidden="true">
                <rect width="26" height="26" fill={value} />
              </svg>
            </button>
          ))}
        </div>
      )}
      <ImageStage active={active} initial={initial}>
        {(image) => <SampleCanvas image={image} onColor={select} />}
      </ImageStage>
    </div>
  );
}

const modes = { protan: "红色觉缺失", deutan: "绿色觉缺失", tritan: "蓝色觉缺失", gray: "灰度" };
function Compare({ image }: { image: ImageBitmap }) {
  const [mode, set] = useState<VisionMode>("deutan");
  const [error, fail] = useState("");
  const before = useRef<HTMLCanvasElement>(null);
  const after = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!before.current || !after.current) return;
    drawBitmap(before.current, image, 1440);
    const ctx = drawBitmap(after.current, image, 1440);
    const pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    simulate(pixels.data, mode);
    ctx.putImageData(pixels, 0, 0);
  }, [mode, image]);
  async function save() {
    try {
      if (after.current) download(await encodeCanvas(after.current), `vision-${mode}.png`);
    } catch (e) {
      fail(explain(e));
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(["protan", "deutan", "tritan", "gray"] as const).map((m) => (
          <Button
            key={m}
            variant={m === mode ? "default" : "outline"}
            aria-pressed={m === mode}
            onClick={() => set(m)}
          >
            {modes[m]}
          </Button>
        ))}
        <Button className="ml-auto" variant="outline" onClick={() => void save()}>
          <Download />
          下载预览
        </Button>
      </div>
      <div className="grid gap-3 @lg/work:grid-cols-2">
        <div className={boardClass}>
          <span className="mb-2 text-xs text-hint">原图</span>
          <canvas ref={before} className="max-h-[45dvh] max-w-full" aria-label="原图" />
        </div>
        <div className={boardClass}>
          <span className="mb-2 text-xs text-hint">{modes[mode]}</span>
          <canvas ref={after} className="max-h-[45dvh] max-w-full" aria-label="模拟效果" />
        </div>
      </div>
      <Hint>
        基于 Machado 等人的色觉模拟矩阵进行近似预览，仅用于设计检查。预览长边最高 1440 像素。
      </Hint>
      <Problem message={error} />
    </div>
  );
}
export function Vision({ active, initial }: { active: boolean; initial?: File }) {
  return (
    <ImageStage active={active} initial={initial}>
      {(image) => <Compare image={image} />}
    </ImageStage>
  );
}
