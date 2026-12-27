import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { desktopKey, hub, message } from "@/lib/client/api";
import { labels } from "@/lib/client/sdk";
import type { AppInfo, Moderation } from "@/lib/hub";
import type { CatalogApp } from "@/lib/market";
import { PermissionPanel } from "./grants";

export function Community({ app }: { app: CatalogApp }) {
  const { data, notify, change, confirm, busy } = useDesktop();
  const { viewer } = data;
  const [comment, type] = useState("");
  const [rating, rate] = useState(5);
  const detail = useQuery({
    queryKey: ["hub", viewer.id, app.id, app.latest.version],
    enabled: app.listed,
    queryFn: () => hub<AppInfo>(viewer.id, { action: "detail", id: app.id }),
    retry: false,
  });
  const submit = useMutation({
    mutationFn: () => hub(viewer.id, { action: "rate", id: app.id, rating, comment }),
    onSuccess: () => {
      type("");
      void detail.refetch();
      notify("评价已保存");
    },
    onError: (e) => notify(message(e), undefined, true),
  });
  const info = detail.data;
  const active = app.installed && !app.installed.removed;
  return (
    <section className="mt-5 grid gap-3 text-sm">
      <PermissionPanel id={app.id} release={app.latest} />
      {app.installed && app.installed.version !== app.latest.version && (
        <PermissionPanel id={app.id} release={app.installed} />
      )}
      {detail.isError && (
        <button type="button" onClick={() => void detail.refetch()}>
          详情暂不可用 · 重试
        </button>
      )}
      {info && active && info.versions.length > 1 && (
        <details>
          <summary className="cursor-pointer font-semibold">
            版本历史 · {info.versions.length}
          </summary>
          {info.versions.map((v) => (
            <div key={v.version} className="flex flex-wrap items-center gap-3 py-2 border-b">
              <span className="flex-1">
                v{v.version} · {v.digest.slice(0, 10)} {v.url}{" "}
                {v.permissions?.map((p) => labels[p]).join("、")}
              </span>
              {v.version === app.installed?.version ? (
                "正在使用"
              ) : (
                <Button
                  variant="outline"
                  disabled={busy}
                  size="sm"
                  onClick={() =>
                    confirm({
                      title: `切换到 v${v.version}？`,
                      body: "将关闭应用并重新验证软件包。请先保存工作，旧版本可能无法识别新数据。",
                      label: "切换版本",
                      onAccept: () =>
                        void change(
                          {
                            action: "install",
                            id: app.id,
                            version: v.version,
                            digest: v.digest,
                            rollback: true,
                          },
                          `已切换至 v${v.version}`,
                          app.id,
                        ),
                    })
                  }
                >
                  切换版本
                </Button>
              )}
            </div>
          ))}
        </details>
      )}
      {info && app.isPublic && (
        <>
          <h3 className="font-semibold">
            用户评价 ·{" "}
            {info.total ? `${info.average.toFixed(1)} / 5（${info.total} 人）` : "暂无评分"}
          </h3>
          {!app.owned && !viewer.guest && active ? (
            <form
              className="flex gap-2 flex-wrap"
              onSubmit={(e) => {
                e.preventDefault();
                submit.mutate();
              }}
            >
              <select
                aria-label="评分"
                value={rating}
                onChange={(e) => rate(Number(e.target.value))}
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option value={n} key={n}>
                    {n} 星
                  </option>
                ))}
              </select>
              <input
                placeholder="分享使用体验"
                className="border rounded-lg min-w-32 flex-1 px-3 py-1"
                maxLength={500}
                value={comment}
                onChange={(e) => type(e.target.value)}
              />
              <Button disabled={submit.isPending} type="submit">
                {info.comments.some((c) => c.mine) ? "更新评价" : "发表评价"}
              </Button>
            </form>
          ) : (
            !app.owned && <p className="text-xs text-hint">登录并安装后可评分和评论。</p>
          )}
          {info.comments.map((c) => (
            <p key={c.key} className="border-t pt-2 break-words">
              <strong>
                {c.author} · {c.rating} 星
              </strong>
              　{c.comment}
            </p>
          ))}
        </>
      )}
    </section>
  );
}
export function Admin() {
  const {
    data: { viewer },
    notify,
    confirm,
  } = useDesktop();
  const client = useQueryClient();
  const queue = useQuery({
    queryKey: ["queue", viewer.id],
    queryFn: () => hub<Moderation>(viewer.id, { action: "queue" }),
  });
  const [source, show] = useState<{ id: string; payload: string }>();
  const review = useMutation({
    mutationFn: ({ id, version, approve }: { id: string; version: string; approve: boolean }) =>
      hub(viewer.id, { action: "review", id, version, approve }),
    onSuccess: () => {
      show(undefined);
      void queue.refetch();
      void client.invalidateQueries({ queryKey: desktopKey });
      notify("已记录审核决定");
    },
    onError: (e) => notify(message(e), undefined, true),
  });
  return (
    <div className="space-y-4 text-sm">
      <h3 className="font-semibold">公开应用审核</h3>
      <Button variant="outline" onClick={() => void queue.refetch()}>
        刷新队列
      </Button>
      {queue.error && <p>{message(queue.error)}</p>}
      {queue.data?.length === 0 && <p>还没有社区发布。</p>}
      {queue.data?.map((app) => (
        <article key={app.id} className="space-y-2 rounded-xl border p-4 break-all">
          <strong>
            {app.name} v{app.version} · {app.kind} · {app.author}
          </strong>
          <p>{app.description}</p>
          <p className="text-hint">
            {app.review === "pending" ? "待审核" : app.review === "approved" ? "已批准" : "已拒绝"}{" "}
            · {app.permissions.join("、") || "无 SDK 权限"}
          </p>
          <code className="text-xs">{app.digest}</code>
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const x = await hub<{ payload: string }>(viewer.id, {
                    action: "source",
                    id: app.id,
                    version: app.version,
                  });
                  show({ id: app.digest, payload: x.payload });
                } catch (e) {
                  notify(message(e), undefined, true);
                }
              }}
            >
              查看源码
            </Button>
            {[true, false].map((approve) => (
              <Button
                variant={approve ? "default" : "destructive"}
                disabled={review.isPending}
                key={String(approve)}
                onClick={() =>
                  confirm({
                    title: `${approve ? "批准" : "拒绝"}「${app.name}」？`,
                    body: "此操作影响公开上架和新安装，不删除已有安装。",
                    label: "确认审核",
                    onAccept: () => review.mutate({ id: app.id, version: app.version, approve }),
                  })
                }
              >
                {approve ? "批准上架" : "拒绝并下架"}
              </Button>
            ))}
          </div>
          {source?.id === app.digest && (
            <pre className="max-h-72 overflow-auto rounded-lg bg-slate-100 p-4 text-xs select-text">
              {source.payload}
            </pre>
          )}
        </article>
      ))}
    </div>
  );
}
