import {
  ArrowLeftRight,
  Clock3,
  Eraser,
  File,
  FlaskConical,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useDesktop } from "@/components/desktop/state";
import { AskButton } from "@/components/tools/ask";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/market";
import { detectText, type ToolId } from "@/lib/tools/catalog";
import { fileTextLimit } from "@/lib/tools/files";
import { defaults, type Field, type FormSpec, type Job, type Output } from "@/lib/tools/forms";
import { runTask } from "@/lib/tools/tasks";
import { cn } from "@/lib/utils";
import {
  CopyButton,
  editorClass,
  FileButton,
  fieldClass,
  Hint,
  PasteButton,
  Problem,
  panelClass,
  panelHead,
  SaveText,
  Wait,
} from "./shared";

function initialJob(id: ToolId, spec: FormSpec, input = ""): Job {
  const options = defaults(spec);
  if (
    input &&
    (((id === "csv" || id === "yaml") && !/^\s*[[{]/.test(input)) ||
      (id === "base64" && detectText(input)[0] === "base64") ||
      (id === "url" && /%[\da-f]{2}/i.test(input)))
  )
    options.mode = "decode";
  return { id, input, second: "", options };
}
function Option({
  field,
  value,
  set,
}: {
  field: Field;
  value: string;
  set: (value: string) => void;
}) {
  const { type, choices, key, label } = field;
  const control = useId();
  if (type === "check")
    return (
      <label className="flex h-9 cursor-pointer items-center gap-2 text-[13px] whitespace-nowrap">
        <input
          type="checkbox"
          className="size-4 rounded accent-brand"
          checked={value === "1"}
          onChange={(e) => set(e.target.checked ? "1" : "0")}
        />
        {label}
      </label>
    );
  return (
    <label
      htmlFor={control}
      className={cn(
        "flex min-w-0 items-center gap-2 text-[13px] whitespace-nowrap",
        type === "text" && key !== "flags" && "min-w-[min(190px,100%)] flex-1",
      )}
    >
      <span className="text-hint">{label}</span>
      {choices ? (
        <select
          id={control}
          value={value}
          onChange={(e) => set(e.target.value)}
          className={cn(fieldClass, "w-auto max-w-full")}
        >
          {choices.map(([v, title]) => (
            <option key={v} value={v}>
              {title}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={control}
          type={type ?? "text"}
          min={field.min}
          max={field.max}
          className={cn(fieldClass, type === "number" || key === "flags" ? "w-20" : "font-mono")}
          value={value}
          onChange={(e) => set(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          maxLength={2048}
        />
      )}
    </label>
  );
}
export function DataTable({ rows }: { rows: string[][] }) {
  const [head, ...body] = rows;
  return (
    <div className="max-h-60 overflow-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full border-collapse text-left text-xs">
        <thead className="sticky top-0 bg-slate-100 text-hint">
          <tr>
            {head?.map((h) => (
              <th className="max-w-80 px-3 py-2 font-medium break-all" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Object.entries(body).map(([i, row]) => (
            <tr key={i} className="border-t border-slate-100 even:bg-slate-50/40">
              {Object.entries(row).map(([j, column]) => (
                <td key={j} className="max-w-80 px-3 py-2 font-mono break-all whitespace-pre-wrap">
                  {column}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Highlights({ marks, text }: { marks: [number, number][]; text: string }) {
  return (
    <section
      aria-label="匹配高亮"
      className="max-h-40 overflow-auto rounded-xl border bg-white p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap"
    >
      {marks.map(([start, end], i) => (
        <span key={start}>
          {text.slice(marks[i - 1]?.[1] ?? 0, start)}
          <mark className="rounded-sm bg-amber-200 text-ink">{text.slice(start, end) || "▏"}</mark>
        </span>
      ))}
      {text.slice(marks.at(-1)?.[1])}
    </section>
  );
}
function DiffView({ value }: { value: string }) {
  const lines = value.split("\n");
  if (lines.length > 3000)
    return <textarea className={editorClass} rows={12} readOnly aria-label="结果" value={value} />;
  return (
    <section
      aria-label="差异结果"
      className="max-h-96 overflow-auto py-2 font-mono text-[13px] leading-6 whitespace-pre-wrap"
    >
      {Object.entries(lines).map(([i, v]) => (
        <span
          key={i}
          className={cn(
            "block min-h-6 px-3 break-all",
            v.startsWith("+ ") && "bg-emerald-50 text-emerald-800",
            v.startsWith("- ") && "bg-rose-50 text-rose-800",
          )}
        >
          {v}
        </span>
      ))}
    </section>
  );
}
type Result = { job: Job; output?: Output; error?: string };
export function TextWorkbench({
  id,
  spec,
  initial,
  initialFile,
}: {
  id: ToolId;
  spec: FormSpec;
  initial?: string;
  initialFile?: File;
}) {
  const [job, update] = useState(() => {
    const first = initialJob(id, spec, initial);
    if (spec.file && initialFile) first.file = initialFile;
    if (id === "csv" && initialFile?.name.toLowerCase().endsWith(".tsv"))
      first.options.separator = "\t";
    return first;
  });
  const [result, save] = useState<Result>();
  const { notify } = useDesktop();
  const { file, options, input, second } = job;
  const show = !!(spec.generator || file || input || second || id === "hash");
  const resultReady = result?.job === job;
  const busy = show && !resultReady;
  const output = resultReady ? result.output : undefined;
  const val = output?.value ?? "";
  const dual = !!spec.secondary;
  const mode = options.mode;
  const swap =
    spec.fields?.some((f) => f.key === "mode" && f.choices?.some(([v]) => v === "decode")) ||
    id === "radix";
  const extension =
    (mode === "decode" && (id === "yaml" || id === "csv")) || mode === "json"
      ? "json"
      : id === "csv" && options.separator === "\t"
        ? "tsv"
        : mode === "markdown"
          ? "md"
          : mode === "csv"
            ? "csv"
            : (spec.extension ?? "txt");
  useEffect(() => {
    if (!show) return;
    let stop: (() => void) | undefined;
    const timer = setTimeout(
      () => {
        stop = runTask({ type: "text", job }, (r) => {
          if (r.type === "text") save({ job, output: r.output });
          if (r.type === "error") save({ job, error: r.message });
        });
      },
      spec.generator ? 50 : 260,
    );
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [job, show, spec.generator]);
  function setText(value: string, other = false) {
    update((prev) => ({
      ...prev,
      file: undefined,
      ...(other ? { second: value } : { input: value }),
    }));
  }
  async function importFile(selected: File[], other: boolean) {
    const file = selected[0];
    if (!file) return;
    if (spec.file) {
      update((prev) => ({ ...prev, file, input: "" }));
      return;
    }
    if (file.size > fileTextLimit) {
      notify("文本文件最多 1 MiB", undefined, true);
      return;
    }
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      setText(text, other);
    } catch {
      notify("请选择 UTF-8 文本文件", undefined, true);
    }
  }
  function reverse() {
    const next = { ...options };
    if (id === "radix") {
      next.from = options.to ?? "10";
      next.to = options.from ?? "16";
    } else next.mode = mode === "decode" ? "encode" : "decode";
    update({ ...job, input: val, options: next });
  }
  function editor(other: boolean) {
    const title = other
      ? spec.secondary?.label
      : id === "lists"
        ? "列表 A"
        : id === "diff"
          ? "原文"
          : id === "xsd"
            ? "XML 文本"
            : "输入";
    return (
      <div
        className={cn(
          panelClass,
          "flex flex-col focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-100",
        )}
      >
        <div className={panelHead}>
          <span className="mr-auto">{title}</span>
          <PasteButton compact onText={(text) => setText(text, other)} />
          <FileButton
            accept={spec.file}
            label={other ? "打开第二个文件" : "打开文件"}
            onFiles={(files) => void importFile(files, other)}
          />
          <Button
            size="icon-sm"
            variant="ghost"
            title={`清空${title}`}
            aria-label={`清空${title}`}
            onClick={() => setText("", other)}
          >
            <Eraser />
          </Button>
        </div>
        {file ? (
          <div className="m-3 flex items-center gap-2 rounded-xl bg-breeze p-3 text-sm text-brand">
            <File className="size-5" />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <span className="text-xs">{formatBytes(file.size)}</span>
            <Button variant="ghost" size="icon" aria-label="移除文件" onClick={() => setText("")}>
              <X />
            </Button>
          </div>
        ) : (
          <textarea
            data-keyboard-focus=""
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={title}
            className={cn(editorClass, "flex-1")}
            rows={dual ? 6 : 13}
            value={other ? second : input}
            onChange={(e) => setText(e.target.value, other)}
            placeholder={
              other ? `粘贴或输入${title}` : (spec.placeholder ?? "在此输入、粘贴，或载入示例…")
            }
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                (e.ctrlKey || e.metaKey) &&
                !e.altKey &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault();
                if (!e.repeat) update({ ...job });
              }
            }}
          />
        )}
        {!file && (
          <span className="px-3 pb-2 text-right text-[11px] text-hint tabular-nums">
            {(other ? second : input).length.toLocaleString()} 字符
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {spec.fields
          ?.filter((f) => f.key !== "replacement" || mode === "replace")
          .map((field) => (
            <Option
              key={field.key}
              field={field}
              value={options[field.key] ?? ""}
              set={(value) => update({ ...job, options: { ...options, [field.key]: value } })}
            />
          ))}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {id === "timestamp" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => update({ ...job, input: String(Date.now()), options: { mode: "ms" } })}
            >
              <Clock3 />
              现在
            </Button>
          )}
          {spec.sample && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                update({
                  ...initialJob(id, spec),
                  input: spec.sample,
                  second: spec.secondary?.sample ?? "",
                })
              }
            >
              <FlaskConical />
              示例
            </Button>
          )}
          {swap && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!val}
              title="将结果作为输入，切换转换方向"
              onClick={reverse}
            >
              <ArrowLeftRight />
              反向
            </Button>
          )}
          {spec.generator ? (
            <Button type="button" onClick={() => update({ ...job })}>
              <RefreshCw />
              重新生成
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={() => update({ ...job })} disabled={!show}>
              <Play />
              运行
            </Button>
          )}
        </div>
      </div>
      {spec.help && <Hint>{spec.help}</Hint>}
      <div className={cn("grid min-w-0 gap-3", !spec.generator && "@xl/work:grid-cols-2")}>
        {!spec.generator && editor(false)}
        {spec.secondary && editor(true)}
        <div className={cn(panelClass, "flex flex-col", dual && "@xl/work:col-span-2")}>
          <div className={panelHead}>
            <span className="mr-auto">结果</span>
            <AskButton id={id} text={val} />
            <CopyButton text={val} label="复制结果" />
            <SaveText
              allowStore={id !== "password" && id !== "jwt"}
              text={val}
              name={`hutian-${id}.${extension}`}
            />
          </div>
          {busy ? (
            <Wait />
          ) : resultReady && result.error ? (
            <div className="p-3">
              <Problem message={result.error} />
            </div>
          ) : id === "diff" && val ? (
            <DiffView value={val} />
          ) : (
            <textarea
              readOnly
              aria-label="结果"
              rows={dual || spec.generator ? 7 : 13}
              spellCheck={false}
              className={cn(editorClass, "flex-1 bg-slate-50/40")}
              value={val}
              placeholder={output ? "没有结果" : "输入后自动处理"}
            />
          )}
          {output && (
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 bg-slate-50/40 px-3 pb-2 text-[11px] text-hint">
              <span
                className={cn(
                  "break-words",
                  output.info === "摘要不一致" ? "text-rose-600" : "text-emerald-700",
                )}
              >
                {output.info ?? output.detail}
              </span>
              <span className="ml-auto tabular-nums">{val.length.toLocaleString()} 字符</span>
            </div>
          )}
        </div>
      </div>
      {output?.detail && output.info && <Hint>{output.detail}</Hint>}
      {!!output?.marks?.length && <Highlights marks={output.marks} text={input} />}
      {output?.table && <DataTable rows={output.table} />}
    </div>
  );
}
