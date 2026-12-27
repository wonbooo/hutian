import {
  Archive,
  ArrowDown,
  ArrowUp,
  Download,
  File as FileIcon,
  LoaderCircle,
  Trash2,
  X,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/market";
import {
  batchError,
  download,
  fileTextLimit,
  imageTypes,
  type NamePreview,
  type RenameSettings,
  renameDefaults,
  zipFiles,
} from "@/lib/tools/files";
import { runTask } from "@/lib/tools/tasks";
import { cn } from "@/lib/utils";
import {
  CopyButton,
  DropFiles,
  explain,
  fieldClass,
  Hint,
  Problem,
  panelClass,
  Wait,
} from "./shared";

function FilePreview({ file }: { file: File }) {
  const [source, set] = useState<{ file: File; url?: string; text?: string; error?: string }>();
  const type = file.type.split(";")[0] ?? "";
  const image = imageTypes.split(",").includes(type);
  const audio = [
    "audio/mpeg",
    "audio/wav",
    "audio/ogg",
    "audio/mp4",
    "audio/webm",
    "audio/flac",
  ].includes(type);
  const video = ["video/webm", "video/mp4", "video/ogg"].includes(type);
  useEffect(() => {
    if (image || audio || video) {
      const url = URL.createObjectURL(file);
      const timer = window.setTimeout(() => set({ file, url }), 0);
      return () => {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
      };
    }
    let current = true;
    if (file.size > fileTextLimit) {
      const timer = window.setTimeout(
        () =>
          set({
            file,
            error: "文本预览最多 1 MiB，支持 PNG、JPEG、WebP、GIF、BMP 和常见音视频格式。",
          }),
        0,
      );
      return () => window.clearTimeout(timer);
    }
    void file
      .arrayBuffer()
      .then((bytes) => {
        if (!current) return;
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        if (text.includes("\0")) throw new Error("非文本文件");
        set({ file, text });
      })
      .catch(() => {
        if (current) set({ file, error: "无法预览此类型。文本文件需要使用 UTF-8 编码。" });
      });
    return () => {
      current = false;
    };
  }, [file, image, audio, video]);
  function fail() {
    set({ file, error: "浏览器无法解码该媒体文件，请检查文件格式。" });
  }
  if (!source || source.file !== file) return <Wait />;
  if (source.error) return <Problem message={source.error} />;
  if (source.text !== undefined)
    return (
      <div className={panelClass}>
        <div className="flex items-center justify-between border-b px-3 py-1">
          <Hint>UTF-8 · {source.text.length.toLocaleString()} 字符</Hint>
          <CopyButton text={source.text} />
        </div>
        <pre className="max-h-[55dvh] overflow-auto p-4 font-mono text-[13px] break-all whitespace-pre-wrap">
          {source.text || "空文件"}
        </pre>
      </div>
    );
  if (audio)
    return (
      <audio controls className="w-full" src={source.url} onError={fail}>
        <track kind="captions" />
      </audio>
    );
  if (video)
    return (
      <video
        controls
        playsInline
        className="max-h-[55dvh] w-full rounded-xl bg-black"
        src={source.url}
        onError={fail}
      >
        <track kind="captions" />
      </video>
    );
  // 预览本机临时 URL，不交给服务端图片优化器。
  return source.url ? (
    <div className="relative h-[50dvh] w-full">
      <Image
        unoptimized
        fill
        src={source.url}
        alt={file.name}
        className="rounded-xl object-contain"
        onError={fail}
      />
    </div>
  ) : null;
}
function Peek({ initial }: { initial?: File }) {
  const [file, set] = useState<File | undefined>(initial);
  return (
    <div className="space-y-4">
      <DropFiles
        label={file ? "重新选择" : "选择文件"}
        compact={!!file}
        onFiles={(files) => set(files[0])}
        hint="仅本机打开图片、文本和音视频，单文件不超过 100 MiB。"
      />
      {file && (
        <>
          <div className="flex min-w-0 items-center gap-2">
            <FileIcon className="size-5 text-brand" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium" title={file.name}>
              {file.name}
            </span>
            <span className="text-xs text-hint">{formatBytes(file.size)}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="下载副本"
              onClick={() => download(file, file.name)}
            >
              <Download />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="关闭预览"
              onClick={() => set(undefined)}
            >
              <X />
            </Button>
          </div>
          <FilePreview file={file} />
          <Hint>文本按原文显示，HTML 和脚本会作为纯文本打开。</Hint>
        </>
      )}
    </div>
  );
}

const checkboxes = [
  ["regex", "正则表达式"],
  ["matchCase", "区分大小写"],
  ["all", "全部匹配"],
  ["includeExt", "替换扩展名"],
  ["number", "自动编号"],
] as const;
type Request = { files: File[]; settings: RenameSettings };
function Rename({ initial }: { initial?: File }) {
  const [request, set] = useState<Request>({
    files: initial ? [initial] : [],
    settings: renameDefaults,
  });
  const { files, settings } = request;
  const [preview, save] = useState<{ request: Request; rows?: NamePreview[]; error?: string }>();
  const [processing, busy] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    if (!files.length) return;
    let stop: (() => void) | undefined;
    const timer = setTimeout(() => {
      stop = runTask({ type: "rename", names: files.map((f) => f.name), settings }, (response) => {
        if (response.type === "rename") save({ request, rows: response.rows });
        if (response.type === "error") save({ request, error: response.message });
      });
    }, 180);
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [request, files, settings]);
  const rows = preview?.request === request ? preview.rows : undefined;
  const canDownload = !!rows?.length && !rows.some((row) => row.issue);
  function setFiles(next: File[]) {
    const error = batchError(next);
    fail(error);
    if (!error) set({ ...request, files: next });
  }
  function change(patch: Partial<RenameSettings>) {
    fail("");
    set({ ...request, settings: { ...settings, ...patch } });
  }
  function move(i: number, step: number) {
    const target = files[i];
    if (!target) return;
    const next = files.slice();
    next.splice(i, 1);
    next.splice(i + step, 0, target);
    setFiles(next);
  }
  async function exportFiles() {
    if (!rows || !canDownload) return;
    busy(true);
    fail("");
    try {
      await zipFiles(
        files.map((file, i) => ({ name: rows[i]?.name ?? "", file })),
        "hutian-renamed.zip",
      );
    } catch (e) {
      fail(explain(e));
    } finally {
      busy(false);
    }
  }
  function field(
    key: "find" | "replace" | "prefix" | "suffix",
    label: string,
    placeholder: string,
  ) {
    return (
      <label className="flex min-w-0 flex-col gap-1.5 text-xs text-hint">
        {label}
        <input
          value={settings[key]}
          placeholder={placeholder}
          className={fieldClass}
          maxLength={256}
          onChange={(e) => change({ [key]: e.target.value })}
        />
      </label>
    );
  }
  return (
    <div className="space-y-4">
      <DropFiles
        multiple
        compact={!!files.length}
        label={files.length ? "添加文件" : "选择文件"}
        disabled={processing}
        onFiles={(more) => setFiles([...files, ...more])}
        hint="一次最多 100 个文件，合计不超过 100 MiB。原文件会保留。"
      >
        {!!files.length && (
          <Button variant="ghost" onClick={() => setFiles([])}>
            清空
          </Button>
        )}
      </DropFiles>
      <fieldset className="space-y-3" disabled={processing}>
        <div className="grid grid-cols-1 gap-3 @sm/work:grid-cols-2">
          {field("find", "查找", settings.regex ? "例如 IMG_(\\d+)" : "原名称中的文字")}
          {field("replace", "替换为", settings.regex ? "例如 照片-$1" : "留空表示删除匹配内容")}
          {field("prefix", "前缀", "可选")}
          {field("suffix", "后缀", "可选")}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
          {checkboxes.map(([key, title]) => (
            <label className="flex items-center gap-1.5" key={key}>
              <input
                type="checkbox"
                className="size-4 accent-brand"
                checked={settings[key]}
                onChange={(e) => change({ [key]: e.target.checked })}
              />
              {title}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {settings.number && (
            <>
              <label className="flex items-center gap-2 text-xs whitespace-nowrap text-hint">
                起始序号
                <input
                  className={cn(fieldClass, "w-20")}
                  type="number"
                  min={0}
                  max={999999}
                  value={settings.start}
                  onChange={(e) => change({ start: Number(e.target.value) })}
                />
              </label>
              <label className="flex items-center gap-2 text-xs whitespace-nowrap text-hint">
                位数
                <input
                  className={cn(fieldClass, "w-16")}
                  type="number"
                  min={1}
                  max={8}
                  value={settings.digits}
                  onChange={(e) => change({ digits: Number(e.target.value) })}
                />
              </label>
            </>
          )}
          <select
            value={settings.letter}
            className={cn(fieldClass, "w-auto")}
            aria-label="大小写"
            onChange={(e) => change({ letter: e.target.value })}
          >
            <option value="keep">保留大小写</option>
            <option value="lower">转小写</option>
            <option value="upper">转大写</option>
          </select>
          <Button variant="outline" size="sm" onClick={() => change(renameDefaults)}>
            重置规则
          </Button>
        </div>
      </fieldset>
      <Problem message={error || (preview?.request === request ? preview.error : "")} />
      {!!files.length && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-medium">预览 · {files.length} 个文件</h4>
            <Button disabled={!canDownload || processing} onClick={() => void exportFiles()}>
              {processing ? <LoaderCircle className="animate-spin" /> : <Archive />}下载 ZIP 副本
            </Button>
          </div>
          {preview?.request !== request ? (
            <Wait />
          ) : (
            rows && (
              <div className={cn(panelClass, "max-h-80 divide-y overflow-auto")}>
                {rows.map(({ name, issue }, i) => {
                  const file = files[i];
                  if (!file) return null;
                  return (
                    <div
                      key={`${file.name}-${file.lastModified}-${String(i + 1)}`}
                      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto] items-center gap-2 p-2.5 text-xs"
                    >
                      <span className="break-all text-hint">{file.name}</span>
                      <div
                        className={cn("break-all", issue ? "text-rose-600" : "text-emerald-700")}
                      >
                        {name}
                        {issue && <p>{issue}</p>}
                      </div>
                      <div className="flex">
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          disabled={!i || processing}
                          aria-label="上移"
                          onClick={() => move(i, -1)}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          disabled={i === files.length - 1 || processing}
                          aria-label="下移"
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          disabled={processing}
                          aria-label={`移除${file.name}`}
                          onClick={() => setFiles(files.filter((_, j) => j !== i))}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
          <Hint>通过上下箭头调整编号顺序。名称重复或不符合文件名规则时不能打包。</Hint>
        </>
      )}
    </div>
  );
}
export default function FileTools({ id, initial }: { id: "rename" | "peek"; initial?: File }) {
  return id === "rename" ? <Rename initial={initial} /> : <Peek initial={initial} />;
}
