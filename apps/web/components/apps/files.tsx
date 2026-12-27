import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AppWindow,
  Download,
  FileText,
  FolderOpen,
  LoaderCircle,
  Trash2,
  Upload,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useRef } from "react";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { message } from "@/lib/client/api";
import { addFile, listFiles, removeFile } from "@/lib/client/storage";
import { formatBytes, installedApps } from "@/lib/market";
import { type FileAction, fileActions, fileInput } from "@/lib/tools/open-with";

function download(file: File) {
  const link = document.createElement("a");
  link.download = file.name;
  link.href = URL.createObjectURL(file);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function Files() {
  const {
    data: { viewer, apps },
    open,
    confirm,
    notify,
  } = useDesktop();
  const installed = new Set(installedApps(apps).map((app) => app.id));
  const input = useRef<HTMLInputElement>(null);
  async function select(action: FileAction, file: File) {
    try {
      const input = await fileInput(action.id, file);
      open(action.suite, { section: action.id, localInput: input });
    } catch (error) {
      notify(message(error), undefined, true);
    }
  }
  const key = ["files", viewer.id];
  const client = useQueryClient();
  const files = useQuery({ queryKey: key, queryFn: () => listFiles(viewer.id) });
  const change = useMutation({
    mutationFn: async (action: string | File[]) => {
      if (typeof action === "string") await removeFile(action);
      else for (const file of action) await addFile(viewer.id, file);
    },
    onError: (err) => notify(message(err), undefined, true),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  return (
    <fieldset
      aria-label="文件收纳区"
      className="min-h-full bg-white p-5 @md:p-7"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!change.isPending) change.mutate(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">本机文件</h3>
          <p className="mt-1 text-xs text-hint">只保存在当前浏览器。可拖入文件，每个最多 20 MB。</p>
        </div>
        <input
          type="file"
          className="hidden"
          multiple
          ref={input}
          onChange={(e) => {
            change.mutate(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <Button disabled={change.isPending} onClick={() => input.current?.click()}>
          <Upload />
          导入文件
        </Button>
      </div>
      {files.isPending ? (
        <LoaderCircle className="mx-auto animate-spin" />
      ) : files.isError ? (
        <p>请检查浏览器是否允许本机存储。</p>
      ) : files.data.length === 0 ? (
        <button
          type="button"
          className="flex min-h-60 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-blue-200 bg-blue-50/40 text-sm text-hint hover:bg-blue-50"
          onClick={() => input.current?.click()}
        >
          <FolderOpen className="size-12 text-blue-400" strokeWidth={1.25} />
          将文件拖到这里，或点击选择
        </button>
      ) : (
        files.data.map(({ id, file }) => {
          const actions = fileActions(file, installed);
          return (
            <div className="flex items-center gap-2 border-b py-3 text-sm" key={id}>
              <FileText className="mr-1 size-6 shrink-0 text-brand" />
              {installed.has("powertoys") ? (
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left hover:text-brand"
                  title={file.name}
                  aria-label={`速览 ${file.name}`}
                  onClick={() => open("powertoys", { section: "peek", localInput: { file } })}
                >
                  {file.name}
                </button>
              ) : (
                <span className="min-w-0 flex-1 truncate" title={file.name}>
                  {file.name}
                </span>
              )}
              <span className="text-xs text-hint">{formatBytes(file.size)}</span>
              {!!actions.length && (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="打开方式"
                      aria-label={`打开方式 ${file.name}`}
                    >
                      <AppWindow />
                    </Button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content
                      align="end"
                      sideOffset={4}
                      className="menu-panel max-h-[min(490px,70dvh)] overflow-y-auto"
                      onCloseAutoFocus={(e) => e.preventDefault()}
                    >
                      <DropdownMenu.Label className="max-w-60 truncate px-3 py-2 text-xs text-hint">
                        {file.name}
                      </DropdownMenu.Label>
                      {actions.map((action) => (
                        <DropdownMenu.Item
                          className="menu-item"
                          key={action.id}
                          onSelect={() => select(action, file)}
                        >
                          {action.name}
                        </DropdownMenu.Item>
                      ))}
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              )}
              <Button variant="ghost" size="icon" title="下载文件" onClick={() => download(file)}>
                <Download />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                title="删除文件"
                onClick={() =>
                  confirm({
                    title: "删除本机文件？",
                    body: `${file.name} 将从当前浏览器彻底删除。`,
                    label: "删除",
                    onAccept: () => change.mutate(id),
                  })
                }
              >
                <Trash2 />
              </Button>
            </div>
          );
        })
      )}
    </fieldset>
  );
}
