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
import { useRef, useState } from "react";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { message } from "@/lib/client/api";
import {
  applyFiles,
  archiveFiles,
  downloadFile as download,
  type FileCommand,
} from "@/lib/client/files";
import { entries, modifyFiles } from "@/lib/client/storage";
import { formatBytes, installedApps } from "@/lib/market";
import { type FileAction, fileActions, fileInput } from "@/lib/tools/open-with";

export function Files({ searchFor = "" }: { searchFor?: string }) {
  const {
    data: { viewer, apps },
    open,
    confirm,
    notify,
    requestName,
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
  const [parent, go] = useState("");
  const [trash, setTrash] = useState(false);
  const [term, search] = useState(searchFor);
  const [order, sort] = useState("name");
  const [selection, pick] = useState<string[]>([]);
  const [clipboard, clip] = useState<{ type: "copy" | "move"; ids: string[] }>();
  const files = useQuery({
    queryKey: [...key, "entries"],
    networkMode: "always",
    queryFn: () => entries(viewer.id),
  });
  const all = files.data ?? [];
  const current = all.find((row) => row.id === parent && !row.deleted);
  const shown = all
    .filter((row) => {
      if (!!row.deleted !== trash) return false;
      if (term) return row.file.name.toLowerCase().includes(term.toLowerCase());
      if (trash) return !all.some((p) => p.deleted && p.id === row.parent);
      return (row.parent ?? "") === (current?.id ?? "");
    })
    .sort(
      (a, b) =>
        Number(!!b.folder) - Number(!!a.folder) ||
        (order === "size"
          ? b.file.size - a.file.size
          : order === "date"
            ? b.file.lastModified - a.file.lastModified
            : a.file.name.localeCompare(b.file.name, "zh")),
    );
  function navigate(id: string, deleted = false) {
    go(id);
    setTrash(deleted);
    search("");
    pick([]);
  }
  const change = useMutation({
    networkMode: "always",
    mutationFn: (cmd: FileCommand) =>
      modifyFiles(viewer.id, (rows) => applyFiles(rows, viewer.id, current?.id ?? "", cmd)),
    onSuccess: (_, cmd) => {
      pick([]);
      if (cmd.type === "move") clip(undefined);
    },
    onError: (err) => notify(message(err), undefined, true),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const siblings = (id?: string) =>
    all
      .filter(
        (row) =>
          !row.deleted &&
          row.id !== id &&
          (row.parent || "") === (id ? all.find((r) => r.id === id)?.parent || "" : parent),
      )
      .map((r) => r.file.name);
  function add(files: File[]) {
    if (!trash) change.mutate({ type: "add", files });
  }
  function remove(ids: string[]) {
    confirm({
      title: trash ? "永久删除所选内容？" : "删除本机文件？",
      body: trash ? "此操作不能撤销。" : "所选内容将移入文件回收站。",
      label: "删除",
      onAccept: () => change.mutate({ type: trash ? "delete" : "trash", ids }),
    });
  }
  return (
    <fieldset
      disabled={change.isPending}
      aria-label="文件收纳区"
      className="min-h-full bg-white p-5 @md:p-7"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!change.isPending) add(Array.from(e.dataTransfer.files));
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
            add(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <Button disabled={trash || change.isPending} onClick={() => input.current?.click()}>
          <Upload />
          导入文件
        </Button>
      </div>
      <div className="flex gap-2 flex-wrap items-center mb-3 text-sm">
        <Button size="sm" variant="outline" onClick={() => navigate("")}>
          根目录
        </Button>
        {current && (
          <Button size="sm" variant="ghost" onClick={() => navigate(current.parent || "")}>
            上一级 · {current.file.name.slice(0, 18)}
          </Button>
        )}
        <Button
          size="sm"
          variant={trash ? "default" : "outline"}
          onClick={() => navigate("", true)}
        >
          文件回收站
        </Button>
        {!trash && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              requestName({
                title: "文件夹名称",
                used: siblings(),
                accept: (name) =>
                  change.mutate({ type: "add", folder: true, files: [new File([], name)] }),
              });
            }}
          >
            新建文件夹
          </Button>
        )}
        <input
          className="min-w-24 flex-1 rounded-lg border px-3 py-1.5"
          placeholder="搜索所有文件"
          value={term}
          onChange={(e) => {
            search(e.target.value);
            pick([]);
          }}
        />
        <select aria-label="排序" value={order} onChange={(e) => sort(e.target.value)}>
          <option value="name">名称</option>
          <option value="date">日期</option>
          <option value="size">大小</option>
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-hint">
        <label>
          <input
            type="checkbox"
            checked={!!shown.length && shown.every((r) => selection.includes(r.id))}
            onChange={(e) => pick(e.target.checked ? shown.map((row) => row.id) : [])}
          />{" "}
          全选 · {shown.length} 项
        </label>
        {selection.length > 0 && (
          <>
            {trash ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => change.mutate({ type: "restore", ids: selection })}
              >
                恢复
              </Button>
            ) : (
              <>
                {selection.length === 1 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const row = shown.find((r) => r.id === selection[0]);
                      if (!row) return;
                      requestName({
                        title: "新名称",
                        initial: row.file.name,
                        used: siblings(row.id),
                        accept: (name) => change.mutate({ type: "rename", id: row.id, name }),
                      });
                    }}
                  >
                    重命名
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => clip({ type: "copy", ids: selection })}
                >
                  复制
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => clip({ type: "move", ids: selection })}
                >
                  剪切
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void archiveFiles(all, selection).catch((e) =>
                      notify(message(e), undefined, true),
                    )
                  }
                >
                  打包 ZIP
                </Button>
              </>
            )}
            <Button size="sm" variant="destructive" onClick={() => remove(selection)}>
              删除所选
            </Button>
          </>
        )}
        {clipboard && !trash && (
          <Button size="sm" onClick={() => change.mutate(clipboard)}>
            粘贴 {clipboard.ids.length} 项
          </Button>
        )}
      </div>
      {files.isPending ? (
        <LoaderCircle className="mx-auto animate-spin" />
      ) : files.isError ? (
        <p>请检查浏览器是否允许本机存储。</p>
      ) : shown.length === 0 ? (
        trash || term ? (
          <p className="text-center py-10 text-hint text-sm">没有匹配的项目</p>
        ) : (
          <button
            type="button"
            className="flex min-h-60 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-blue-200 bg-blue-50/40 text-sm text-hint hover:bg-blue-50"
            onClick={() => input.current?.click()}
          >
            <FolderOpen className="size-12 text-blue-400" strokeWidth={1.25} />
            将文件拖到这里，或点击选择
          </button>
        )
      ) : (
        shown.map(({ id, file, folder }) => {
          const actions = fileActions(file, installed);
          return (
            <div className="flex items-center gap-2 border-b py-3 text-sm" key={id}>
              <input
                type="checkbox"
                aria-label={`选择 ${file.name}`}
                checked={selection.includes(id)}
                onChange={(e) =>
                  pick(e.target.checked ? [...selection, id] : selection.filter((v) => v !== id))
                }
              />
              {trash ? (
                <>
                  <span className="truncate flex-1">{file.name}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => change.mutate({ type: "restore", ids: [id] })}
                  >
                    恢复
                  </Button>
                </>
              ) : folder ? (
                <button
                  type="button"
                  className="flex min-w-0 gap-3 flex-1 text-left text-brand"
                  onClick={() => navigate(id)}
                >
                  <FolderOpen />
                  <span className="truncate">{file.name}</span>
                </button>
              ) : (
                <>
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
                  <Button
                    variant="ghost"
                    size="icon"
                    title="下载文件"
                    onClick={() => download(file)}
                  >
                    <Download />
                  </Button>
                </>
              )}
              <Button variant="ghost" size="icon" title="删除文件" onClick={() => remove([id])}>
                <Trash2 />
              </Button>
            </div>
          );
        })
      )}
    </fieldset>
  );
}
