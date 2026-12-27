import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api, desktopKey, hub, message } from "@/lib/client/api";
import { backup, preferences, restorePreferences, unpack } from "@/lib/client/backup";
import type { AccountInfo } from "@/lib/hub";
import { useDesktop } from "./state";

export function Manage() {
  const {
    data: { viewer },
    notify,
    confirm,
  } = useDesktop();
  const id = viewer.id;
  const [includeDocuments, include] = useState(false);
  function checkSaved() {
    for (const app of ["notes", "tasks", "calendar"]) {
      const draft = client.getQueryData<{ saved: number; changes: number }>(["document", id, app]);
      if (draft && draft.saved !== draft.changes) throw Error("请先完成文档保存，再操作备份");
    }
  }
  const client = useQueryClient();
  const [password, old] = useState("");
  const [next, replace] = useState("");
  const account = useQuery({
    queryKey: ["account", id],
    queryFn: () => hub<AccountInfo>(id, { action: "account" }),
    enabled: !viewer.guest,
  });
  const job = useMutation({
    mutationFn: (run: () => Promise<void>) => run(),
    onError: (e) => notify(message(e), undefined, true),
  });
  function restore(upload: () => void) {
    confirm({
      title: "应用偏好设置？",
      body: "当前的主题、分组、快捷键和工作流将被覆盖，完成后刷新桌面。请先保存所有工作。",
      label: "应用并刷新",
      onAccept: upload,
    });
  }
  async function refresh() {
    await account.refetch();
    await client.invalidateQueries({ queryKey: desktopKey });
  }
  const state = account.data;
  return (
    <fieldset disabled={job.isPending} className="grid gap-4 text-sm">
      <h3 className="font-semibold">本机备份</h3>
      <p className="text-hint text-xs leading-5">
        导出本机收纳文件、主题、分组、工作区、快捷键、工具收藏与工作流。备份不加密，请妥善保管。登录凭据、授权、AI
        对话、已删除的文件、应用私有数据与账号信息不在备份中。
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={includeDocuments}
          onChange={(e) => include(e.target.checked)}
        />
        包含已保存的札记、日程和待办（需要连接服务）
      </label>
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          onClick={() =>
            job.mutate(() => {
              if (includeDocuments) checkSaved();
              return backup(id, includeDocuments);
            })
          }
        >
          导出备份
        </Button>
        <label className="cursor-pointer rounded-lg border px-3 py-2">
          恢复备份
          <input
            className="sr-only"
            type="file"
            accept=".zip"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file)
                job.mutate(async () => {
                  const source = await unpack(file, id);
                  confirm({
                    title: `恢复 ${source.count} 个文件及桌面偏好？`,
                    body: `${source.documents ? "备份中的文档将合并到当前账号。" : ""}文件会放在根目录的新文件夹中。当前偏好将被替换并刷新桌面。`,
                    label: "恢复并刷新",
                    onAccept: () =>
                      job.mutate(async () => {
                        checkSaved();
                        await source.apply();
                        location.reload();
                      }),
                  });
                });
            }}
          />
        </label>
      </div>
      {viewer.guest ? (
        <p>注册后可管理设备、密码并同步偏好。</p>
      ) : (
        <>
          <h3 className="font-semibold border-t pt-4">账号同步</h3>
          <p className="text-xs text-hint">
            应用安装、排列、壁纸和内置文档跟随账号。手动同步包含桌面偏好、收藏及工作流，不上传收纳文件和
            AI 会话。
          </p>
          {account.error && <p>{message(account.error)}</p>}
          {state && (
            <>
              <p>
                {state.syncedAt
                  ? `上次上传 · ${new Date(state.syncedAt).toLocaleString()}`
                  : "尚未上传偏好"}
              </p>
              <div className="flex gap-2 flex-wrap">
                <Button
                  onClick={() =>
                    confirm({
                      title: "上传当前偏好？",
                      body: "将替换服务器上一次保存的偏好。",
                      label: "上传偏好",
                      onAccept: () =>
                        job.mutate(async () => {
                          await hub(id, {
                            action: "sync",
                            preferences: preferences(id),
                            previous: state.syncedAt,
                          });
                          await refresh();
                          notify("桌面偏好已上传");
                        }),
                    })
                  }
                >
                  上传偏好
                </Button>
                <Button
                  variant="outline"
                  disabled={!state.preferences}
                  onClick={() =>
                    restore(() =>
                      job.mutate(async () => {
                        restorePreferences(id, state.preferences);
                        location.reload();
                      }),
                    )
                  }
                >
                  从服务器恢复
                </Button>
                <Button variant="ghost" onClick={() => void refresh()}>
                  刷新状态
                </Button>
              </div>
              <h3 className="font-semibold pt-4 border-t">登录设备</h3>
              {state.devices.map((d) => (
                <div key={d.id} className="flex gap-3 items-center">
                  <div className="min-w-0 flex-1">
                    <p className="truncate" title={d.agent ?? ""}>
                      {d.agent ?? "未知客户端"}
                    </p>
                    <time className="text-xs text-hint">{new Date(d.time).toLocaleString()}</time>
                  </div>
                  {d.current ? (
                    "本设备"
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() =>
                        confirm({
                          title: "退出此设备？",
                          body: "该会话下次访问需要重新登录。",
                          label: "退出设备",
                          onAccept: () =>
                            job.mutate(async () => {
                              await hub(id, { action: "revoke", session: d.id });
                              await refresh();
                            }),
                        })
                      }
                    >
                      退出设备
                    </Button>
                  )}
                </div>
              ))}
            </>
          )}
          <form
            className="grid gap-3 border-t pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              job.mutate(async () => {
                await api("auth/change-password", {
                  currentPassword: password,
                  newPassword: next,
                  revokeOtherSessions: true,
                });
                old("");
                replace("");
                await refresh();
                notify("密码已更新，其他设备需重新登录");
              });
            }}
          >
            <h3 className="font-semibold">修改密码</h3>
            <input
              type="password"
              className="entry-field"
              required
              autoComplete="current-password"
              placeholder="当前密码"
              value={password}
              onChange={(e) => old(e.target.value)}
            />
            <input
              type="password"
              className="entry-field"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              placeholder="新密码，至少 8 位"
              value={next}
              onChange={(e) => replace(e.target.value)}
            />
            <Button type="submit" variant="outline">
              更新密码并退出其他设备
            </Button>
          </form>
        </>
      )}
    </fieldset>
  );
}
