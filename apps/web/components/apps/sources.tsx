import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { api, message } from "@/lib/client/api";
import { fetchSource, proof, subscriptions, verifySource } from "@/lib/client/sources";

type Developer = { name: string; publicKey: string; verified: boolean; id: string };
export default function Sources() {
  const {
    data: { viewer },
    open,
    notify,
    confirm,
  } = useDesktop();
  const storage = `hutian:sources:${viewer.id}:feeds`;
  const [items, list] = useState(() => {
    try {
      return subscriptions.parse(JSON.parse(localStorage.getItem(storage) ?? "[]"));
    } catch {
      return [];
    }
  });
  const [url, address] = useState("");
  const [raw, text] = useState("");
  const developers = useQuery({
    queryKey: ["developers", viewer.id],
    queryFn: () => api<Developer[]>("developers", { action: "list" }, viewer.id),
  });
  const job = useMutation({
    mutationFn: async (input: unknown) => api("developers", input, viewer.id),
    onSuccess: () => {
      notify("已提交开发者资料");
      void developers.refetch();
    },
    onError: (e) => notify(message(e), undefined, true),
  });
  const reader = useMutation({
    mutationFn: async (source: { url: string; file?: File }) => {
      if (source.file && source.file.size > 16777216) throw Error("文件过大");
      const feed = source.file
        ? await verifySource(await source.file.text())
        : await fetchSource(source.url, items.find((i) => i.url === source.url)?.publicKey);
      return { ...feed, url: source.url };
    },
  });
  const feed = reader.data;
  const trusted = developers.data?.find((d) => d.publicKey === feed?.publicKey && d.verified);
  function persist(next: typeof items) {
    try {
      localStorage.setItem(storage, JSON.stringify(subscriptions.parse(next)));
      list(next);
    } catch {
      notify("最多订阅 32 个源，请检查本机空间");
    }
  }
  return (
    <div className="space-y-4 p-5 text-sm">
      <div className="flex items-center gap-2">
        <Button variant="outline" onClick={() => open("market")}>
          本机与官方坊市
        </Button>
        <label className="cursor-pointer text-brand">
          打开签名目录
          <input
            type="file"
            accept=".json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) reader.mutate({ url: "", file });
            }}
          />
        </label>
      </div>
      <div className="flex gap-2">
        <input
          value={url}
          onChange={(e) => address(e.target.value)}
          placeholder="社区或企业源 HTTPS 地址"
          className="entry-field flex-1"
        />
        <Button disabled={reader.isPending} onClick={() => reader.mutate({ url: url.trim() })}>
          校验目录
        </Button>
      </div>
      {items.map((i) => (
        <div key={i.url} className="flex items-center gap-2">
          <button
            type="button"
            className="flex-1 truncate text-left text-brand"
            onClick={() => reader.mutate({ url: i.url })}
          >
            {i.name} · {i.url}
          </button>
          <Button size="sm" variant="ghost" onClick={() => persist(items.filter((r) => r !== i))}>
            取消订阅
          </Button>
        </div>
      ))}
      {reader.error && <p role="alert">{message(reader.error)}</p>}
      {feed && (
        <div className="space-y-3 rounded-xl border p-4">
          <strong>
            {feed.name} · {trusted ? `已认证开发者 ${trusted.name}` : "签名有效，作者未经认证"}
          </strong>
          <p className="select-text break-all font-mono text-xs">{feed.publicKey}</p>
          {feed.url && !items.some((i) => i.url === feed.url) && (
            <Button
              size="sm"
              onClick={() =>
                persist([...items, { name: feed.name, url: feed.url, publicKey: feed.publicKey }])
              }
            >
              信任此公钥并订阅
            </Button>
          )}
          {feed.apps.map((bundle) => (
            <div
              key={bundle.name + bundle.version + bundle.kind}
              className="flex items-center gap-3"
            >
              <div className="flex-1">
                <strong>
                  {bundle.name} · {bundle.version}
                </strong>
                <p className="text-xs text-hint">
                  {bundle.kind} · {bundle.description}
                </p>
              </div>
              <Button
                variant="outline"
                onClick={() =>
                  confirm({
                    title: "导入个人坊市？",
                    body: "请核对来源和权限，下一步可以在发布中心检查并确认。",
                    label: "检查应用",
                    onAccept: () => open("publish", { section: bundle.kind, bundle }),
                  })
                }
              >
                导入
              </Button>
            </div>
          ))}
        </div>
      )}
      <details className="space-y-3 border-t pt-4">
        <summary className="cursor-pointer font-semibold">开发者认证</summary>
        <p className="select-text break-all">账号 ID · {viewer.id}</p>
        <p>使用 pnpm source proof 生成此账号的公钥证明。只粘贴证明 JSON，请勿提交私钥。</p>
        <textarea
          className="entry-field"
          aria-label="公钥证明"
          value={raw}
          onChange={(e) => text(e.target.value)}
        />
        <Button
          disabled={viewer.guest || job.isPending}
          onClick={() => {
            try {
              job.mutate({ action: "register", ...proof.parse(JSON.parse(raw)) });
            } catch {
              notify("证明无效", undefined, true);
            }
          }}
        >
          提交认证
        </Button>
        {developers.data?.map((d) => (
          <div key={d.id} className="space-y-2 break-all border-t py-2">
            <p>
              {d.name} · {d.verified ? "已认证" : "待核验"}
            </p>
            <code className="select-text">{d.publicKey}</code>
            {viewer.admin && d.id !== viewer.id && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  job.mutate({
                    action: "review",
                    publicKey: d.publicKey,
                    id: d.id,
                    verified: !d.verified,
                  })
                }
              >
                {d.verified ? "撤销" : "认证"}
              </Button>
            )}
          </div>
        ))}
      </details>
    </div>
  );
}
