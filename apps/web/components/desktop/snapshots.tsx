import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { message } from "@/lib/client/api";
import { downloadFile } from "@/lib/client/files";
import { captureSnapshot, policyKey, snapshots } from "@/lib/client/snapshots";
import { useDesktop } from "./state";
export function Snapshots() {
  const {
    data: { viewer },
    notify,
    confirm,
  } = useDesktop();
  const id = viewer.id;
  const list = useQuery({ queryKey: ["snapshots", id], queryFn: () => snapshots(id) });
  const task = useMutation({
    mutationFn: async (remove: string) => {
      if (remove) await snapshots(id, undefined, remove);
      else await captureSnapshot(id, "手动快照");
    },
    onSuccess: () => void list.refetch(),
    onError: (e) => notify(message(e), undefined, true),
  });
  return (
    <fieldset className="space-y-3 border-t pt-4" disabled={task.isPending}>
      <h3 className="font-semibold">本机恢复点</h3>
      <p className="text-xs text-hint">
        在本机保留最近三次明文备份，包含收纳、偏好、已保存文档、应用独立数据及已保存对话。定时任务在桌面打开期间执行，开启后恢复与更新前也会尝试创建。下载后通过「恢复备份」导入。
      </p>
      <div className="flex gap-2">
        <select
          className="rounded-lg border px-2"
          aria-label="自动备份"
          defaultValue={localStorage.getItem(policyKey(id)) ?? "off"}
          onChange={(e) => localStorage.setItem(policyKey(id), e.target.value)}
        >
          <option value="off">关闭自动备份</option>
          <option value="daily">每天</option>
          <option value="weekly">每周</option>
        </select>
        <Button variant="outline" onClick={() => task.mutate("")}>
          {task.isPending ? "处理中…" : "立即创建快照"}
        </Button>
      </div>
      {list.data?.map((item) => (
        <div className="flex flex-wrap items-center gap-2" key={item.id}>
          {item.reason} · {new Date(item.date).toLocaleString()}
          {item.files.map((file, i) => (
            <Button key={file.name} size="sm" onClick={() => downloadFile(file)}>
              下载卷 {i + 1}
            </Button>
          ))}
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              confirm({
                title: "删除此恢复点？",
                body: "仅删除这份本机备份",
                label: "删除",
                onAccept: () => task.mutate(item.id),
              })
            }
          >
            删除
          </Button>
        </div>
      ))}
    </fieldset>
  );
}
