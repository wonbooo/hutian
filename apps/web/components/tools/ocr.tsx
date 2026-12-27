import { LoaderCircle, ScanText, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Worker as OcrWorker } from "tesseract.js";
import { AskButton } from "@/components/tools/ask";
import { Button } from "@/components/ui/button";
import { canvasContext } from "@/lib/tools/images";
import { bestText, cleanOutput, ocrScales, type Recognition } from "@/lib/tools/ocr";
import { cn } from "@/lib/utils";
import { BitmapPreview } from "./image-source";
import {
  CopyButton,
  editorClass,
  fieldClass,
  Hint,
  Problem,
  panelClass,
  panelHead,
  SaveText,
} from "./shared";

const statusNames: Record<string, string> = {
  "loading tesseract core": "载入识别引擎",
  "initializing tesseract": "初始化引擎",
  "loading language traineddata": "载入语言模型",
  "initializing api": "准备识别",
  "recognizing text": "识别文字",
};
export function Ocr({ image }: { image: ImageBitmap }) {
  const [language, choose] = useState("both");
  const [text, set] = useState("");
  const [clean, removeSpaces] = useState(true);
  const [progress, update] = useState("");
  const [error, fail] = useState("");
  const [confidence, score] = useState<number>();
  const [passes, count] = useState(0);
  const current = useRef(0);
  const engine = useRef<OcrWorker>(undefined);
  const timer = useRef<number>(undefined);
  useEffect(
    () => () => {
      current.current++;
      clearTimeout(timer.current);
      void engine.current?.terminate();
    },
    [],
  );
  function stop() {
    current.current++;
    clearTimeout(timer.current);
    void engine.current?.terminate();
    engine.current = undefined;
    update("");
  }
  async function recognize() {
    const job = ++current.current;
    fail("");
    update("正在准备");
    score(undefined);
    timer.current = window.setTimeout(() => {
      if (current.current !== job) return;
      fail("识别超时，已停止。可尝试先裁剪文字区域，或切换成单一语言。");
      stop();
    }, 90000);
    try {
      const { createWorker, OEM } = await import("tesseract.js");
      if (job !== current.current) return;
      const root = `${location.origin}/api/tool-assets`;
      let attempt = 0;
      const worker = await createWorker(
        language === "both" ? ["chi_sim", "eng"] : language,
        OEM.LSTM_ONLY,
        {
          workerPath: `${root}/worker.min.js`,
          workerBlobURL: false,
          corePath: root,
          langPath: root,
          logger: ({ status, progress }) => {
            if (job === current.current)
              update(
                `${attempt > 1 ? "复识 · " : ""}${statusNames[status] ?? "正在识别"} ${Math.floor(progress * 100)}%`,
              );
          },
          errorHandler: () => {
            if (job === current.current) {
              fail("无法启动识别引擎，请检查本机模型资源。");
              stop();
            }
          },
        },
      );
      if (job !== current.current) {
        await worker.terminate();
        return;
      }
      engine.current = worker;
      const target = document.createElement("canvas");
      let best: Recognition = { text: "", confidence: 0 };
      for (const scale of ocrScales(image.width, image.height)) {
        if (job !== current.current) return;
        attempt++;
        target.width = Math.max(1, Math.round(image.width * scale));
        target.height = Math.max(1, Math.round(image.height * scale));
        const context = canvasContext(target);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.fillStyle = "#fff";
        context.fillRect(0, 0, target.width, target.height);
        context.drawImage(image, 0, 0, target.width, target.height);
        const { data } = await worker.recognize(target);
        if (job !== current.current) return;
        best = bestText(best, { text: data.text, confidence: data.confidence });
        if (best.text.trim() && best.confidence >= 90) break;
      }
      count(attempt);
      set(clean ? cleanOutput(best.text) : best.text.trim());
      if (best.text.trim()) score(Math.round(best.confidence));
      else fail("未检测到文字。请尝试清晰、正向且对比度较高的图片。");
    } catch {
      if (job === current.current) fail("识别失败，请检查模型能否加载，或尝试裁剪图片后再识别。");
    } finally {
      if (job === current.current) stop();
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="识别语言"
          className={cn(fieldClass, "w-auto")}
          value={language}
          disabled={!!progress}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="both">简体中文 + 英文</option>
          <option value="chi_sim">简体中文</option>
          <option value="eng">英文</option>
        </select>
        {language !== "eng" && (
          <label className="flex items-center gap-1.5 text-xs text-hint">
            <input
              type="checkbox"
              className="accent-brand"
              disabled={!!progress}
              checked={clean}
              onChange={(e) => removeSpaces(e.target.checked)}
            />
            识别时清理汉字间空格
          </label>
        )}
        {progress ? (
          <>
            <span role="status" className="flex items-center gap-2 text-xs text-hint">
              <LoaderCircle className="size-4 animate-spin" />
              {progress}
            </span>
            <Button variant="outline" onClick={stop}>
              <Square />
              停止
            </Button>
          </>
        ) : (
          <Button onClick={() => void recognize()}>
            <ScanText />
            提取文字
          </Button>
        )}
      </div>
      <Hint>首次识别会从壶天加载所选语言的模型，图片在本机处理。识别结果可直接编辑。</Hint>
      <Problem message={error} />
      <div className="grid min-w-0 gap-3 @xl/work:grid-cols-2">
        <BitmapPreview image={image} />
        <div className={cn(panelClass, "flex flex-col")}>
          <div className={panelHead}>
            <span className="mr-auto">提取结果</span>
            <AskButton id="ocr" text={text} />
            <CopyButton text={text} />
            <SaveText text={text} name="ocr.txt" />
          </div>
          <textarea
            aria-label="提取结果"
            value={text}
            onChange={(e) => set(e.target.value)}
            className={cn(editorClass, "flex-1")}
            rows={11}
            placeholder="提取的文字会显示在这里"
          />
          {confidence !== undefined && (
            <p className="p-3 text-xs text-hint">
              识别置信度 {confidence}%{passes > 1 ? ` · 已比较 ${passes} 个尺寸` : ""} · 请核对原图
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
