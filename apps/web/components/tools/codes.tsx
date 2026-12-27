import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { download } from "@/lib/tools/files";
import { decodeImage, drawBitmap, encodeCanvas } from "@/lib/tools/images";
import { toBase64 } from "@/lib/tools/text";
import { cn } from "@/lib/utils";
import { BitmapPreview, ImageStage, WithBitmap } from "./image-source";
import {
  editorClass,
  explain,
  fieldClass,
  Hint,
  KeepFile,
  PasteButton,
  Problem,
  panelClass,
  panelHead,
  TextResult,
  Wait,
} from "./shared";

function ReadQR({ image }: { image: ImageBitmap }) {
  const [status, set] = useState<{ image: ImageBitmap; value?: string; error?: string }>();
  useEffect(() => {
    let active = true;
    async function scan() {
      const { default: jsQR } = await import("jsqr");
      if (!active) return;
      const canvas = document.createElement("canvas");
      const ctx = drawBitmap(canvas, image, 1800);
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = jsQR(data, width, height, { inversionAttempts: "attemptBoth" });
      if (result) set({ image, value: result.data });
      else set({ image, error: "未找到可识别的二维码，请尽量裁切到二维码附近并保留四周白边。" });
    }
    void scan().catch((e) => {
      if (active) set({ image, error: explain(e) });
    });
    return () => {
      active = false;
    };
  }, [image]);
  return (
    <div className="grid min-w-0 gap-3 @lg/work:grid-cols-2">
      <BitmapPreview small image={image} />
      {status?.image !== image ? (
        <Wait />
      ) : status.error ? (
        <Problem message={status.error} />
      ) : (
        <TextResult title="扫码结果" text={status.value ?? ""} rows={6} name="qr-content.txt" />
      )}
    </div>
  );
}

function MakeQR({ initial }: { initial?: string }) {
  const [text, set] = useState(initial ?? "");
  const [level, choose] = useState<"L" | "M" | "Q" | "H">("M");
  const [size, resize] = useState(512);
  const [error, fail] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, finish] = useState("");
  const key = JSON.stringify([text, level, size]);
  useEffect(() => {
    if (!text) return;
    let active = true;
    async function draw() {
      if (new TextEncoder().encode(text).byteLength > 2953)
        throw new Error("内容过长，请缩短到 2953 字节以内");
      const { default: QR } = await import("qrcode");
      if (!active || !canvas.current) return;
      await QR.toCanvas(canvas.current, text, {
        width: size,
        margin: 4,
        errorCorrectionLevel: level,
      });
      if (active) {
        finish(key);
        fail("");
      }
    }
    const timer = window.setTimeout(
      () =>
        void draw().catch((e) => {
          if (active) {
            finish("");
            fail(
              e instanceof Error && e.message.includes("过长")
                ? e.message
                : "无法编码，请缩短输入或降低纠错等级。",
            );
          }
        }),
      200,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, text, size, level]);
  async function save() {
    if (!canvas.current) return;
    try {
      download(await encodeCanvas(canvas.current), "hutian-qr.png");
    } catch (error) {
      fail(explain(error));
    }
  }
  return (
    <div className="grid min-w-0 gap-4 @xl/work:grid-cols-2">
      <div className="space-y-3">
        <div className={panelClass}>
          <div className={panelHead}>
            <span className="mr-auto">二维码内容</span>
            <PasteButton onText={set} />
          </div>
          <textarea
            aria-label="二维码内容"
            maxLength={6000}
            className={editorClass}
            rows={7}
            value={text}
            onChange={(e) => set(e.target.value)}
            placeholder="输入文本或网址…"
          />
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-hint">
          <label>
            尺寸
            <select
              value={size}
              className={cn(fieldClass, "mt-1")}
              onChange={(e) => resize(Number(e.target.value))}
            >
              {[256, 512, 1024, 2048].map((n) => (
                <option key={n} value={n}>
                  {n} px
                </option>
              ))}
            </select>
          </label>
          <label>
            纠错等级
            <select
              value={level}
              className={cn(fieldClass, "mt-1")}
              onChange={(e) => {
                const l = e.target.value;
                if (l === "L" || l === "M" || l === "Q" || l === "H") choose(l);
              }}
            >
              <option value="L">L · 低</option>
              <option value="M">M · 中</option>
              <option value="Q">Q · 较高</option>
              <option value="H">H · 高</option>
            </select>
          </label>
        </div>
        <Problem message={text ? error : ""} />
      </div>
      <div
        className={cn(panelClass, "flex min-h-64 flex-col items-center justify-center gap-4 p-5")}
      >
        <canvas
          ref={canvas}
          hidden={!text || key !== done}
          className="h-auto max-w-full border"
          aria-label="二维码预览"
        />
        {(!text || done !== key) && <Hint>输入内容后生成二维码</Hint>}
        <div className="flex items-center gap-2">
          <KeepFile
            name="hutian-qr.png"
            disabled={!text || done !== key}
            produce={() => {
              if (!canvas.current) throw new Error("二维码尚未生成");
              return encodeCanvas(canvas.current);
            }}
          />
          <Button disabled={!text || done !== key} onClick={() => void save()}>
            <Download />
            下载 PNG
          </Button>
        </div>
      </div>
    </div>
  );
}
function EncodeImage({ file }: { file: File }) {
  const [status, set] = useState<{ file: File; text?: string; error?: string }>();
  const [raw, toggle] = useState(false);
  useEffect(() => {
    let active = true;
    async function encode() {
      if (file.size > 8 * 1024 * 1024) throw new Error("图片编码最多 8 MiB，请先缩放图片。");
      const text = toBase64(new Uint8Array(await file.arrayBuffer()));
      if (active) set({ file, text });
    }
    void encode().catch((error) => {
      if (active) set({ file, error: explain(error) });
    });
    return () => {
      active = false;
    };
  }, [file]);
  if (status?.file !== file) return <Wait />;
  if (status.error) return <Problem message={status.error} />;
  return (
    <div className="min-w-0 space-y-2">
      <label className="flex items-center gap-2 text-xs text-hint">
        <input
          type="checkbox"
          checked={raw}
          onChange={(e) => toggle(e.target.checked)}
          className="accent-brand"
        />
        只输出 Base64
      </label>
      <TextResult
        text={(raw ? "" : `data:${file.type};base64,`) + (status.text ?? "")}
        name="base64.txt"
        rows={6}
      />
    </div>
  );
}
function DecodeImage({ initial }: { initial?: string }) {
  const [text, set] = useState(initial ?? "");
  const [result, save] = useState<{ value: string; file?: File; error?: string }>();
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => {
      try {
        save({ value: text, file: decodeImage(text) });
      } catch (error) {
        save({ value: text, error: explain(error) });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [text]);
  const file = result?.value === text ? result.file : undefined;
  return (
    <div className="space-y-3">
      <div className={panelClass}>
        <div className={panelHead}>
          <span className="mr-auto">图片编码</span>
          <PasteButton onText={set} />
        </div>
        <textarea
          className={editorClass}
          aria-label="图片编码"
          value={text}
          onChange={(e) => set(e.target.value)}
          spellCheck={false}
          rows={6}
          placeholder="输入图片的 Data URL 或 Base64…"
        />
      </div>
      {file ? (
        <WithBitmap file={file}>
          {(img) => (
            <div className="space-y-3">
              <BitmapPreview image={img} />
              <KeepFile name={file.name} produce={() => file} />
              <Button onClick={() => download(file, file.name)}>
                <Download />
                下载图片
              </Button>
            </div>
          )}
        </WithBitmap>
      ) : (
        result?.value === text && <Problem message={result.error} />
      )}
      <Hint>支持 PNG、JPEG、WebP、BMP 与 GIF。按文件内容检查格式，解码后不超过 8 MiB。</Hint>
    </div>
  );
}

export function Codes({
  qr,
  active,
  initial,
  file,
}: {
  qr: boolean;
  active: boolean;
  initial?: string;
  file?: File;
}) {
  const [decode, toggle] = useState(qr ? !!file : !!initial);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          aria-pressed={!decode}
          variant={!decode ? "default" : "outline"}
          onClick={() => toggle(false)}
        >
          {qr ? "生成二维码" : "图片转编码"}
        </Button>
        <Button
          aria-pressed={decode}
          variant={decode ? "default" : "outline"}
          onClick={() => toggle(true)}
        >
          {qr ? "识别二维码" : "编码转图片"}
        </Button>
      </div>
      <div hidden={decode}>
        {qr ? (
          <MakeQR initial={initial} />
        ) : (
          <ImageStage active={active && !decode} initial={file}>
            {(image, file) => (
              <div className="space-y-3">
                <BitmapPreview small image={image} />
                <EncodeImage file={file} />
              </div>
            )}
          </ImageStage>
        )}
      </div>
      <div hidden={!decode}>
        {qr ? (
          <ImageStage active={active && decode} initial={file}>
            {(image) => <ReadQR image={image} />}
          </ImageStage>
        ) : (
          <DecodeImage initial={initial} />
        )}
      </div>
    </div>
  );
}
