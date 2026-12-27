import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  FolderPlus,
  LoaderCircle,
  Upload,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { addFile, listFiles } from "@/lib/client/storage";
import { formatBytes } from "@/lib/market";
import { batchError, downloadText } from "@/lib/tools/files";
import { cn } from "@/lib/utils";

export const fieldClass = "entry-field h-9 rounded-lg px-2.5 py-1.5 text-[13px]";
export const editorClass =
  "block w-full min-w-0 resize-y bg-transparent p-3.5 font-mono text-[13px] leading-[1.75] break-words text-ink outline-none placeholder:text-slate-400";
export const panelClass = "min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white";
export const panelHead =
  "flex min-h-11 flex-wrap items-center gap-1.5 border-b border-slate-100 px-3 text-[13px] font-medium";
export function explain(error: unknown) {
  return error instanceof Error ? error.message : "处理失败，请检查输入";
}
export function Problem({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-rose-100 bg-rose-50 p-3 text-[13px] leading-5 break-all whitespace-pre-wrap text-rose-800"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      {message}
    </div>
  );
}
export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-5 text-hint">{children}</p>;
}
export function Wait({ children = "处理中…" }: { children?: ReactNode }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-5 text-sm text-hint">
      <LoaderCircle className="size-4 animate-spin" />
      {children}
    </div>
  );
}
export function CopyButton({
  text,
  label = "复制",
  title,
  compact = false,
}: {
  text: string;
  label?: string;
  title?: string;
  compact?: boolean;
}) {
  const { notify } = useDesktop();
  const [copied, set] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      set(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => set(false), 1600);
    } catch {
      notify("无法写入剪贴板，请选中结果后按 Ctrl / ⌘ + C", undefined, true);
    }
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size={compact ? "icon-sm" : "sm"}
      title={title ?? label}
      aria-label={label}
      disabled={!text}
      onClick={() => void copy()}
    >
      {copied ? <Check className="text-emerald-600" /> : <Copy />}
      {!compact && (copied ? "已复制" : label)}
    </Button>
  );
}
export function KeepFile({
  name,
  produce,
  disabled = false,
}: {
  name: string;
  produce: () => Blob | Promise<Blob>;
  disabled?: boolean;
}) {
  const {
    data: { viewer, apps },
    notify,
  } = useDesktop();
  const client = useQueryClient();
  const save = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const blob = await produce();
      await addFile(viewer.id, new File([blob], name, { type: blob.type }));
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["files", viewer.id] });
      notify("已存入本机收纳", "files");
    },
    onError: (error) => notify(explain(error), undefined, true),
  });
  if (!apps.some((app) => app.id === "files" && app.installed && !app.installed.removed))
    return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      title="存入本机收纳"
      aria-label="存入本机收纳"
      disabled={disabled || save.isPending}
      onClick={() => save.mutate()}
    >
      {save.isPending ? <LoaderCircle className="animate-spin" /> : <FolderPlus />}
    </Button>
  );
}
export function SaveText({
  text,
  name,
  allowStore = true,
}: {
  text: string;
  name: string;
  allowStore?: boolean;
}) {
  return (
    <>
      {allowStore && (
        <KeepFile
          name={name}
          disabled={!text}
          produce={() => new Blob([text], { type: "text/plain;charset=utf-8" })}
        />
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title="下载结果"
        aria-label="下载结果"
        disabled={!text}
        onClick={() => downloadText(text, name)}
      >
        <Download />
      </Button>
    </>
  );
}
export function PasteButton({
  onText,
  label = "粘贴",
  compact = false,
}: {
  onText: (text: string) => void;
  label?: string;
  compact?: boolean;
}) {
  const { notify } = useDesktop();
  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) onText(text);
      else notify("剪贴板里没有文本");
    } catch {
      notify("请在输入区域直接按 Ctrl / ⌘ + V 粘贴", undefined, true);
    }
  }
  return (
    <Button
      type="button"
      size={compact ? "icon-sm" : "sm"}
      variant="ghost"
      title={label}
      aria-label={label}
      onClick={() => void paste()}
    >
      <ClipboardPaste />
      {!compact && label}
    </Button>
  );
}
export function TextResult({
  text,
  name = "result.txt",
  title = "结果",
  rows = 7,
}: {
  text: string;
  name?: string;
  title?: string;
  rows?: number;
}) {
  return (
    <div className={panelClass}>
      <div className={panelHead}>
        <span className="mr-auto">{title}</span>
        <CopyButton text={text} />
        <SaveText text={text} name={name} />
      </div>
      <textarea
        readOnly
        className={editorClass}
        value={text}
        rows={rows}
        aria-label={title}
        placeholder="处理结果会显示在这里"
      />
    </div>
  );
}

type FileProps = {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  label?: string;
  disabled?: boolean;
};
function usePicker({ onFiles, multiple, accept, disabled }: FileProps) {
  const input = useRef<HTMLInputElement>(null);
  const { notify } = useDesktop();
  const select = (files: File[]) => {
    if (disabled || !files.length) return;
    const error = batchError(files);
    if (error) {
      notify(error, undefined, true);
      return;
    }
    if (!multiple && files.length > 1) {
      notify("请一次选择一个文件", undefined, true);
      return;
    }
    const types = accept?.split(",").filter((t) => t && t !== "*") ?? [];
    if (
      types.length &&
      files.some(
        (file) =>
          !types.some((t) =>
            t.startsWith(".") ? file.name.toLowerCase().endsWith(t) : file.type === t,
          ),
      )
    ) {
      notify("文件类型不支持，请检查格式", undefined, true);
      return;
    }
    onFiles(files);
  };
  return {
    select,
    pick: () => input.current?.click(),
    input: (
      <input
        ref={input}
        className="hidden"
        type="file"
        aria-label="选择本机文件"
        disabled={disabled}
        accept={accept === "*" ? undefined : accept}
        multiple={multiple}
        onChange={(e) => {
          select(Array.from(e.currentTarget.files ?? []));
          e.currentTarget.value = "";
        }}
      />
    ),
  };
}
export function FileButton(props: FileProps) {
  const { input, pick } = usePicker(props);
  return (
    <>
      {input}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={props.label ?? "打开文件"}
        title={props.label ?? "打开文件"}
        disabled={props.disabled}
        onClick={pick}
      >
        <FileUp />
      </Button>
    </>
  );
}

function StorageMenu({
  select,
  disabled,
}: {
  select: (files: File[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const {
    data: { viewer },
  } = useDesktop();
  const files = useQuery({
    networkMode: "always",
    queryKey: ["files", viewer.id],
    queryFn: () => listFiles(viewer.id),
    enabled: open,
  });
  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          <FolderOpen />
          从收纳选择
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="menu-panel max-h-72 max-w-[min(90vw,24rem)] overflow-y-auto"
          sideOffset={5}
        >
          {files.isPending ? (
            <Wait />
          ) : files.isError ? (
            <div className="p-3 text-xs text-hint">无法读取本机收纳</div>
          ) : files.data.length ? (
            files.data.map(({ id, file }) => (
              <DropdownMenu.Item className="menu-item" key={id} onSelect={() => select([file])}>
                <span className="mr-auto truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-hint">{formatBytes(file.size)}</span>
              </DropdownMenu.Item>
            ))
          ) : (
            <div className="p-3 text-xs text-hint">收纳中还没有文件</div>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function DropFiles({
  hint,
  children,
  compact = false,
  ...props
}: FileProps & { hint?: string; children?: ReactNode; compact?: boolean }) {
  const { input, pick, select } = usePicker(props);
  const [dragging, drag] = useState(false);
  return (
    <fieldset
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-dashed border-blue-200 bg-blue-50/40",
        compact ? "px-3 py-2.5" : "min-h-44 flex-col justify-center gap-3 p-5",
        dragging && "bg-blue-100",
      )}
      disabled={props.disabled}
      onDragOver={(e) => {
        e.preventDefault();
        drag(true);
      }}
      onDragLeave={() => drag(false)}
      onDrop={(e) => {
        e.preventDefault();
        drag(false);
        select(Array.from(e.dataTransfer.files));
      }}
    >
      {input}
      {!compact && (
        <div className="mb-0.5 flex flex-col items-center gap-1.5 text-center">
          <div className="mb-1 rounded-2xl border border-blue-100 bg-white p-3 text-brand shadow-xs">
            <Upload className="size-6" strokeWidth={1.6} />
          </div>
          <span className="text-sm font-medium">
            {props.multiple ? "将文件拖到这里" : "将文件拖到这里，或点击选择"}
          </span>
          {hint && <Hint>{hint}</Hint>}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button type="button" onClick={pick}>
          <FileUp />
          {props.label ?? "选择文件"}
        </Button>
        <StorageMenu select={select} disabled={props.disabled} />
        {children}
      </div>
    </fieldset>
  );
}
