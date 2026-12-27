import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { message } from "@/lib/client/api";

export function Environment() {
  const host = window.hutianDesktop;
  const config = useQuery({
    queryKey: ["environment"],
    queryFn: () => host?.configuration() ?? null,
    enabled: !!host,
    retry: false,
  });
  const [name, setName] = useState("Ollama");
  const [url, address] = useState("http://127.0.0.1:11434/v1");
  const [models, change] = useState("");
  const [token, key] = useState("");
  const job = useMutation({
    mutationFn: (run: () => Promise<string>) => run(),
    onSuccess: () => {
      key("");
      void config.refetch();
    },
  });
  if (!host || !config.data)
    return <p>请联系服务管理员配置运行环境。本机安装包可在主窗口管理模型与容器。</p>;
  const { providers, active, image } = config.data;
  return (
    <fieldset disabled={job.isPending} className="grid gap-3 rounded-2xl border p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-ink">本机模型网关</h3>
        <Button variant="outline" onClick={() => void host.updates()}>
          检查客户端更新
        </Button>
      </div>
      {providers.map((source) => (
        <div className="flex items-center gap-2" key={source.name}>
          <button
            type="button"
            className="min-w-0 flex-1 truncate text-left"
            onClick={() => {
              setName(source.name);
              address(source.url);
              change(source.models);
              key("");
            }}
          >
            {active === source.name ? "✓ " : ""}
            {source.name} · {source.models}
          </button>
          <Button size="sm" onClick={() => job.mutate(() => host.provider(source, "", "activate"))}>
            设为默认
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => job.mutate(() => host.provider(source, "", "remove"))}
          >
            删除
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {[
          ["Ollama", "http://127.0.0.1:11434/v1"],
          ["LM Studio", "http://127.0.0.1:1234/v1"],
          ["FreeLLM", "http://127.0.0.1:3911/v1"],
          ["自定义", "https://"],
        ].map(([label, endpoint]) => (
          <Button
            key={label}
            size="sm"
            variant="outline"
            onClick={() => {
              setName(label ?? "");
              address(endpoint ?? "");
              key("");
              change("");
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <input
        aria-label="网关名称"
        className="entry-field"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        aria-label="网关地址"
        className="entry-field"
        value={url}
        onChange={(e) => {
          address(e.target.value);
          key("");
        }}
      />
      <input
        aria-label="模型列表"
        className="entry-field"
        placeholder="模型 ID，逗号分隔，第一个为默认"
        value={models}
        onChange={(e) => change(e.target.value)}
      />
      <input
        aria-label="网关密钥"
        autoComplete="off"
        type="password"
        className="entry-field"
        value={token}
        onChange={(e) => key(e.target.value)}
        placeholder="API Key（可选，保存时留空会清空原密钥）"
      />
      <div className="flex gap-2">
        <Button
          variant="outline"
          onClick={() =>
            job.mutate(() =>
              host.provider({ name, url, models: models || "default" }, token, "test"),
            )
          }
        >
          测试连接
        </Button>
        <Button
          onClick={() => job.mutate(() => host.provider({ name, url, models }, token, "save"))}
        >
          保存并启用
        </Button>
      </div>
      <h3 className="font-semibold text-ink">Node.js 容器</h3>
      <p className="break-all text-xs">
        {image ||
          "先安装并启动非特权 Podman，再下载 Node 24 镜像。Windows 和 Mac 请先启动 Podman 虚拟机。"}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => job.mutate(() => host.engine(true))}>
          {image ? "更新镜像" : "下载镜像并启用"}
        </Button>
        {image && (
          <Button variant="outline" onClick={() => job.mutate(() => host.engine(false))}>
            停用
          </Button>
        )}
        <a
          className="text-brand"
          href="https://podman.io/docs/installation"
          target="_blank"
          rel="noreferrer"
        >
          安装指引 ↗
        </a>
      </div>
      <p role="status" className="break-all text-brand">
        {job.isPending ? "处理中…" : job.error ? message(job.error) : job.data}
      </p>
    </fieldset>
  );
}
