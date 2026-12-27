import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { api, message } from "@/lib/client/api";
import { digest, entries, type LocalFile, modifyFiles } from "@/lib/client/storage";

type Shared = {
  id: string;
  name: string;
  folder: string;
  revision: number;
  size: number;
  digest: string;
  updated: string;
};
type Content = Shared & { type: string; path: string[]; content: string };
export function Transfers() {
  const {
    data: { viewer },
    notify,
    confirm,
  } = useDesktop();
  const id = viewer.id;
  const client = useQueryClient();
  const cancel = useRef(false);
  const [term, filter] = useState("");
  const [progress, set] = useState("");
  const remote = useQuery({
    queryKey: ["sharing", id],
    queryFn: () => api<Shared[]>("files", { action: "list" }, id),
    enabled: !viewer.guest,
  });
  const job = useMutation({
    mutationFn: (run: () => Promise<void>) => run(),
    onMutate: () => {
      cancel.current = false;
    },
    onSuccess: () => notify(cancel.current ? "已停止，已传输的文件将保留" : "传输完成"),
    onError: (e) => notify(message(e), undefined, true),
    onSettled: () => {
      set("");
      void remote.refetch();
      void client.invalidateQueries({ queryKey: ["files", id] });
    },
  });
  async function send() {
    const all = await entries(id);
    const folders = new Map(all.filter((r) => r.folder).map((r) => [r.id, r]));
    const shared = new Map(remote.data?.map((r) => [r.id, r]));
    const batch = all.filter((r) => !r.deleted && !r.folder);
    for (const [i, r] of batch.entries()) {
      if (cancel.current) break;
      set(`上传 ${i + 1}/${batch.length} · ${r.file.name}`);
      const hash = await digest(await r.file.arrayBuffer());
      const prev = shared.get(r.id);
      const path: string[] = [];
      let parent = r.parent;
      while (parent) {
        const folder = folders.get(parent);
        if (!folder || path.length >= 128) throw Error("目录无效");
        path.unshift(folder.file.name);
        parent = folder.parent;
      }
      const folder = JSON.stringify(path);
      const known = prev ?? r.received;
      if (known?.digest === hash && known.name === r.file.name && known.folder === folder) continue;
      const content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(r.file);
      });
      await api(
        "files",
        {
          action: "put",
          id: r.id,
          name: r.file.name,
          digest: hash,
          revision: prev?.revision ?? 0,
          type: r.file.type,
          path,
          content,
        },
        id,
      );
    }
  }
  async function receive() {
    const local = await entries(id);
    const received = new Set(
      local
        .filter((r) => !r.deleted && !r.folder)
        .map((r) => (r.received ? `${r.received.id}:${r.received.revision}` : r.id)),
    );
    const rows = (remote.data ?? []).filter(
      (r) => !received.has(r.id) && !received.has(`${r.id}:${r.revision}`),
    );
    for (const [i, row] of rows.entries()) {
      if (cancel.current) break;
      set(`下载 ${i + 1}/${rows.length} · ${row.name}`);
      await get(row);
    }
  }
  async function get(row: Shared) {
    const data = await api<Content>("files", { action: "get", id: row.id }, id);
    const bytes = Uint8Array.from(atob(data.content), (c) => c.charCodeAt(0));
    if ((await digest(bytes.buffer)) !== row.digest || data.revision !== row.revision)
      throw Error("文件已更改，请刷新重试");
    await modifyFiles(id, (rows) => {
      const next = rows.slice();
      let parent: string = "";
      for (const name of data.path) {
        const existing = next.find(
          (f) => f.folder && !f.deleted && f.file.name === name && (f.parent || "") === parent,
        );
        if (existing) parent = existing.id;
        else {
          const folder: LocalFile = {
            id: crypto.randomUUID(),
            viewer: id,
            parent,
            file: new File([], name),
            folder: true,
          };
          next.push(folder);
          parent = folder.id;
        }
      }
      const siblings = new Set(
        next.filter((f) => !f.deleted && (f.parent || "") === parent).map((f) => f.file.name),
      );
      let name = data.name;
      for (let n = 1; siblings.has(name); n++) {
        const prefix = `副本 ${n} `;
        name = prefix + data.name.slice(0, 255 - prefix.length);
      }
      const file = new File([bytes], name, {
        type: data.type,
      });
      return next.concat({
        id: crypto.randomUUID(),
        viewer: id,
        parent,
        file,
        received: {
          id: row.id,
          revision: data.revision,
          name,
          folder: JSON.stringify(data.path),
          digest: data.digest,
        },
      });
    });
  }
  if (viewer.guest) return null;
  return (
    <section className="space-y-3 border-t pt-4">
      {job.isPending && (
        <Button
          size="sm"
          onClick={() => {
            cancel.current = true;
            set("当前文件完成后停止");
          }}
        >
          停止传输
        </Button>
      )}
      <fieldset disabled={job.isPending} className="space-y-3">
        <h3 className="font-semibold">设备间传输 · 同一服务账号</h3>
        <p className="text-xs text-hint">
          自行选择上传时才同步活动文件。总配额 256
          MiB，不会同步删除。其他设备在此领取，遇到重名会保留副本。
        </p>
        <p>
          已用 {((remote.data ?? []).reduce((sum, row) => sum + row.size, 0) / 1048576).toFixed(2)}{" "}
          MiB · {remote.data?.length ?? 0} 个文件
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!remote.data}
            onClick={() =>
              confirm({
                title: "增量上传收纳文件？",
                body: "新增和变化的文件会传到当前服务器，替换自己之前上传的同一文件。请确认没有敏感内容。",
                label: "确认上传",
                onAccept: () => job.mutate(send),
              })
            }
          >
            增量上传
          </Button>
          <Button
            variant="outline"
            disabled={!remote.data?.length}
            onClick={() =>
              confirm({
                title: "接收未领取的版本？",
                body: "从当前服务器下载尚未领取的文件。新版本另存为副本，原件不会被替换。",
                label: "开始接收",
                onAccept: () => job.mutate(receive),
              })
            }
          >
            增量接收
          </Button>
          <Button variant="outline" onClick={() => void remote.refetch()}>
            刷新列表
          </Button>
        </div>
        {progress || (remote.error && message(remote.error))}
        {!!remote.data?.length && (
          <input
            className="entry-field"
            placeholder="筛选服务器文件"
            value={term}
            onChange={(e) => filter(e.target.value)}
          />
        )}
        {remote.data
          ?.filter((row) => row.name.toLowerCase().includes(term.toLowerCase()))
          .map((row) => (
            <div key={row.id} className="flex items-center gap-2">
              <span className="flex-1 truncate">
                {row.name} · 第 {row.revision} 版 · {(row.size / 1048576).toFixed(2)} MiB
              </span>
              <Button size="sm" onClick={() => job.mutate(() => get(row))}>
                保存副本
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  confirm({
                    title: "删除服务器副本？",
                    body: row.name,
                    label: "删除",
                    onAccept: () =>
                      job.mutate(async () => {
                        await api(
                          "files",
                          { action: "delete", id: row.id, revision: row.revision },
                          id,
                        );
                      }),
                  })
                }
              >
                移除
              </Button>
            </div>
          ))}
      </fieldset>
    </section>
  );
}
