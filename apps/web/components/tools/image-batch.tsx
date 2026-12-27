import { Archive, Download, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/market";
import { batchBytes, batchError, download, uniqueImageName, zipFiles } from "@/lib/tools/files";
import {
  canvasContext,
  checkSize,
  encodeCanvas,
  type ImageFormat,
  type ResizeOptions,
  readBitmap,
  resizeCanvas,
  resizeGeometry,
} from "@/lib/tools/images";
import { cn } from "@/lib/utils";
import { boardClass, ImageDrop, WithBitmap } from "./image-source";
import { explain, fieldClass, Hint, KeepFile, Problem, panelClass } from "./shared";

function Preview({
  image,
  options,
  format,
}: {
  image: ImageBitmap;
  options: ResizeOptions;
  format: ImageFormat;
}) {
  const preview = useRef<HTMLCanvasElement>(null);
  const geometry = resizeGeometry(image.width, image.height, options);
  const { width, height, dx, dy, dw, dh } = geometry;
  useEffect(() => {
    const target = preview.current;
    if (!target) return;
    const scale = Math.min(900 / Math.max(width, height), 1);
    target.width = Math.max(1, Math.round(width * scale));
    target.height = Math.max(1, Math.round(height * scale));
    const ctx = canvasContext(target);
    if (format === "jpeg") {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, target.width, target.height);
    }
    ctx.drawImage(image, dx * scale, dy * scale, dw * scale, dh * scale);
  }, [image, width, height, dx, dy, dw, dh, format]);
  return (
    <div className="space-y-2">
      <div className={boardClass}>
        <canvas ref={preview} className="max-h-60 max-w-full" aria-label="输出预览" />
      </div>
      <p className="text-center text-xs text-hint tabular-nums">
        {image.width} × {image.height} → {width} × {height} px · {format.toUpperCase()}
      </p>
    </div>
  );
}
const resizeModes = [
  ["inside", "等比适应"],
  ["cover", "居中裁剪"],
  ["stretch", "拉伸填满"],
  ["original", "原始尺寸"],
] as const;
export function Batch({
  active,
  resize,
  initial,
}: {
  active: boolean;
  resize: boolean;
  initial?: File;
}) {
  const [files, set] = useState<File[]>(initial ? [initial] : []);
  const [index, select] = useState(0);
  const [format, choose] = useState<ImageFormat>(resize ? "jpeg" : "png");
  const [quality, setQuality] = useState(90);
  const [options, change] = useState<ResizeOptions>({
    width: 1280,
    height: 720,
    fit: resize ? "inside" : "original",
    upscale: false,
  });
  const [error, fail] = useState("");
  const [progress, update] = useState("");
  const [result, finish] = useState("");
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const current = files[index];
  const busy = !!progress;
  const seen = new Set<string>();
  const entries = files.map((file) => ({
    file,
    name: uniqueImageName(file.name, format === "jpeg" ? "jpg" : format, seen),
  }));
  const sized = options.fit !== "original";
  let issue = "";
  try {
    if (sized) checkSize(options.width, options.height);
  } catch (e) {
    issue = explain(e);
  }
  function replace(next: File[], index: number) {
    const problem = batchError(next);
    fail(problem);
    finish("");
    if (problem) return;
    set(next);
    select(index);
  }
  function configure(patch: Partial<ResizeOptions>) {
    finish("");
    fail("");
    change({ ...options, ...patch });
  }
  async function outputImage(file: File) {
    const img = await readBitmap(file);
    try {
      const canvas = resizeCanvas(img, options, format);
      const result = await encodeCanvas(canvas, `image/${format}`, quality / 100);
      canvas.width = 1;
      canvas.height = 1;
      return result;
    } finally {
      img.close();
    }
  }
  async function processImages() {
    const job = ++generation.current;
    update("正在处理");
    fail("");
    finish("");
    const collection: { name: string; file: Blob }[] = [];
    let total = 0;
    try {
      for (const { name, file } of entries) {
        if (generation.current !== job) return;
        update(`正在处理 ${collection.length + 1} / ${files.length}`);
        const output = await outputImage(file);
        total += output.size;
        if (total > batchBytes) throw new Error("处理结果超过 100 MiB，请降低质量或分批导出。");
        collection.push({ name, file: output });
      }
      if (generation.current !== job) return;
      if (collection.length === 1 && collection[0])
        download(collection[0].file, collection[0].name);
      else await zipFiles(collection, "hutian-images.zip");
      finish(`已导出 ${collection.length} 张图片 · ${formatBytes(total)}`);
    } catch (e) {
      fail(explain(e));
    } finally {
      if (generation.current === job) update("");
    }
  }
  return (
    <div className="space-y-3">
      <ImageDrop
        active={active}
        multiple
        selected={!!files.length}
        disabled={busy}
        change={(more) => replace([...files, ...more], files.length)}
      >
        {files.length > 0 && (
          <Button variant="ghost" onClick={() => replace([], 0)}>
            清空
          </Button>
        )}
      </ImageDrop>
      <Hint>
        最多 100 张，单张不超过 32 MiB，合计不超过 100 MiB。JPEG
        使用白色背景，导出时只保留图像像素。
      </Hint>
      <fieldset disabled={busy} className="space-y-3">
        {resize && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[13px] text-hint">
              模式
              <select
                className={cn(fieldClass, "w-auto")}
                value={options.fit}
                onChange={(e) => {
                  const selected = resizeModes.find(([key]) => key === e.target.value);
                  if (selected) configure({ fit: selected[0] });
                }}
              >
                {resizeModes.map(([key, label]) => (
                  <option value={key} key={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {sized && (
              <>
                <label className="flex items-center gap-2 text-[13px] text-hint">
                  宽
                  <input
                    className={cn(fieldClass, "w-20")}
                    type="number"
                    min={1}
                    max={12000}
                    value={options.width || ""}
                    onChange={(e) => configure({ width: Number(e.target.value) })}
                  />
                </label>
                <label className="flex items-center gap-2 text-[13px] text-hint">
                  高
                  <input
                    className={cn(fieldClass, "w-20")}
                    type="number"
                    min={1}
                    max={12000}
                    value={options.height || ""}
                    onChange={(e) => configure({ height: Number(e.target.value) })}
                  />
                </label>
              </>
            )}
            {options.fit === "inside" && (
              <label className="flex items-center gap-1.5 text-[13px]">
                <input
                  type="checkbox"
                  checked={options.upscale}
                  onChange={(e) => configure({ upscale: e.target.checked })}
                  className="accent-brand"
                />
                允许放大小图
              </label>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-[13px] text-hint">
            导出格式
            <select
              className={cn(fieldClass, "w-auto")}
              value={format}
              onChange={(e) => {
                finish("");
                const v = e.target.value;
                if (v === "jpeg" || v === "png" || v === "webp") choose(v);
              }}
            >
              <option value="jpeg">JPEG</option>
              <option value="png">PNG</option>
              <option value="webp">WebP</option>
            </select>
          </label>
          {format !== "png" && (
            <label className="flex items-center gap-2 text-[13px] text-hint">
              质量
              <input
                aria-label="图片质量"
                className="w-24 accent-brand"
                type="range"
                min={10}
                max={100}
                step={1}
                value={quality}
                onChange={(e) => {
                  finish("");
                  setQuality(Number(e.currentTarget.value));
                }}
              />
              {quality}%
            </label>
          )}
          {entries.length === 1 && entries[0] && current && (
            <KeepFile
              name={entries[0].name}
              produce={() => outputImage(current)}
              disabled={!!issue || busy}
            />
          )}
          <Button
            className="ml-auto"
            disabled={!files.length || !!issue}
            onClick={() => void processImages()}
          >
            {busy ? (
              <LoaderCircle className="animate-spin" />
            ) : files.length > 1 ? (
              <Archive />
            ) : (
              <Download />
            )}
            {progress || (files.length > 1 ? "下载 ZIP" : "下载图片")}
          </Button>
        </div>
      </fieldset>
      <Problem message={issue || error} />
      {result && (
        <p role="status" className="text-xs text-emerald-700">
          {result}
        </p>
      )}
      {current && (
        <div className="grid gap-3 @xl/work:grid-cols-[minmax(180px,2fr)_3fr]">
          <div className={cn(panelClass, "max-h-72 divide-y overflow-y-auto")}>
            {entries.map(({ file, name }, i) => (
              <div
                className={cn(
                  "flex items-center gap-1 p-2 text-[13px]",
                  i === index && "bg-breeze text-brand",
                )}
                key={name}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  title={file.name}
                  onClick={() => select(i)}
                >
                  <span className="block truncate">{file.name}</span>
                  <span className="block truncate text-[11px] text-hint">→ {name}</span>
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={busy}
                  aria-label={`移除${file.name}`}
                  onClick={() =>
                    replace(
                      files.filter((_, j) => i !== j),
                      0,
                    )
                  }
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>
          {!issue && (
            <WithBitmap file={current}>
              {(image) => <Preview image={image} options={options} format={format} />}
            </WithBitmap>
          )}
        </div>
      )}
    </div>
  );
}
