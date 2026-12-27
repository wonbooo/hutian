import { Camera, LoaderCircle, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/market";
import { imageTypes } from "@/lib/tools/files";
import { captureFrame, drawBitmap, readBitmap } from "@/lib/tools/images";
import { cn } from "@/lib/utils";
import { DropFiles, explain, Hint, Problem, Wait } from "./shared";

export function ImageDrop({
  active,
  selected,
  change,
  multiple = false,
  disabled = false,
  children,
}: {
  active: boolean;
  selected: boolean;
  change: (files: File[]) => void;
  multiple?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const [error, fail] = useState("");
  const [working, wait] = useState(false);
  const request = useRef<AbortController>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!active || working || disabled) return;
    function paste(event: ClipboardEvent) {
      if (
        event.defaultPrevented ||
        (event.target instanceof Element &&
          event.target.closest("input,textarea,[contenteditable]"))
      )
        return;
      const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
        imageTypes.split(",").includes(f.type),
      );
      if (files.length) {
        event.preventDefault();
        fail("");
        change(multiple ? files : files.slice(0, 1));
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [active, change, multiple, working, disabled]);
  async function capture() {
    wait(true);
    fail("");
    try {
      const controller = new AbortController();
      request.current = controller;
      change([await captureFrame(controller.signal)]);
    } catch (e) {
      fail(
        e instanceof DOMException ? "未获得屏幕画面，可以使用系统截图后粘贴到这里。" : explain(e),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="space-y-2">
      <DropFiles
        compact={selected}
        multiple={multiple}
        disabled={working || disabled}
        label={selected ? (multiple ? "添加图片" : "更换图片") : "选择图片"}
        accept={imageTypes}
        hint="可直接粘贴截图。支持 PNG、JPEG、WebP、GIF 和 BMP，动图取首帧。"
        onFiles={(files) => {
          fail("");
          change(files);
        }}
      >
        <Button
          type="button"
          variant="outline"
          disabled={working || disabled}
          onClick={() => void capture()}
          title="选择一个屏幕、窗口或标签页，只截取一帧"
        >
          {working ? <LoaderCircle className="animate-spin" /> : <Camera />}截取屏幕
        </Button>
        {children}
      </DropFiles>
      <Problem message={error} />
    </div>
  );
}

export function WithBitmap({
  file,
  children,
}: {
  file: File;
  children: (image: ImageBitmap) => ReactNode;
}) {
  const [loaded, set] = useState<{ file: File; image?: ImageBitmap; error?: string }>();
  useEffect(() => {
    let closed = false;
    let bitmap: ImageBitmap | undefined;
    void readBitmap(file)
      .then((image) => {
        if (closed) {
          image.close();
          return;
        }
        bitmap = image;
        set({ file, image });
      })
      .catch((error) => {
        if (!closed) set({ file, error: explain(error) });
      });
    return () => {
      closed = true;
      bitmap?.close();
    };
  }, [file]);
  if (!loaded || loaded.file !== file) return <Wait>正在读取图片…</Wait>;
  if (!loaded.image) return <Problem message={loaded.error} />;
  return <>{children(loaded.image)}</>;
}

export function ImageStage({
  active,
  children,
  initial,
}: {
  active: boolean;
  children: (image: ImageBitmap, file: File) => ReactNode;
  initial?: File;
}) {
  const [file, set] = useState<File | undefined>(initial);
  return (
    <div className="space-y-3">
      <ImageDrop selected={!!file} active={active} change={(list) => set(list[0])}>
        {file && (
          <Button type="button" variant="ghost" onClick={() => set(undefined)}>
            <X />
            清除
          </Button>
        )}
      </ImageDrop>
      {file && (
        <WithBitmap file={file}>
          {(image) => (
            <>
              <div className="flex min-w-0 gap-2 text-xs text-hint">
                <span className="min-w-0 truncate" title={file.name}>
                  {file.name}
                </span>
                <span className="ml-auto shrink-0 tabular-nums">
                  {image.width} × {image.height} px · {formatBytes(file.size)}
                </span>
              </div>
              {children(image, file)}
            </>
          )}
        </WithBitmap>
      )}
      {!file && (
        <Hint>
          使用屏幕截取时，每次都由你选择共享范围。获取一帧后即停止共享。单张图片不超过 32 MiB 和
          2400 万像素。
        </Hint>
      )}
    </div>
  );
}

export const boardClass =
  "grid min-w-0 place-items-center overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-2";
export function BitmapPreview({ image, small = false }: { image: ImageBitmap; small?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawBitmap(ref.current, image, small ? 720 : 1800);
  }, [image, small]);
  return (
    <div className={boardClass}>
      <canvas
        ref={ref}
        aria-label="图片预览"
        className={cn("h-auto max-w-full", small ? "max-h-48" : "max-h-[50dvh]")}
      />
    </div>
  );
}
