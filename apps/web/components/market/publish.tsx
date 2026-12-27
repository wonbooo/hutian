"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpCircle,
  Box,
  Check,
  CheckCircle2,
  Cloud,
  CodeXml,
  FileCode2,
  LoaderCircle,
  LockKeyhole,
  PackageOpen,
  Plus,
  Upload,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { AppGlyph } from "@/components/desktop/icon";
import { useDesktop } from "@/components/desktop/state";
import type { Intent } from "@/components/desktop/windows";
import { Button } from "@/components/ui/button";
import { message } from "@/lib/client/api";
import { getPackage } from "@/lib/client/storage";
import { type CatalogApp, categories, formatBytes, kinds, publishIcons } from "@/lib/market";
import { cn } from "@/lib/utils";
import { maxPackageBytes, type PublishInput, publishSchema } from "@/lib/validation/market";

const modes = [
  { kind: "service", name: "注册服务", Icon: Cloud, caption: "登记网址" },
  { kind: "html", name: "上架软件", Icon: Box, caption: "单文件 HTML" },
  { kind: "node", name: "Node.js", Icon: CodeXml, caption: "HTTP 应用" },
] as const;

function isPublishable(app?: CatalogApp) {
  return app?.kind === "node" || app?.kind === "html" || app?.kind === "service";
}
function nextVersion(value?: string) {
  if (!value) return "1.0.0";
  const [major, minor, patch] = value.split(".").map(Number);
  if (major === undefined || minor === undefined || patch === undefined) return "";
  return patch < 9999
    ? [major, minor, patch + 1].join(".")
    : minor < 9999
      ? [major, minor + 1, 0].join(".")
      : [major + 1, 0, 0].join(".");
}
function initialIcon(app: CatalogApp | undefined, kind: PublishInput["kind"]) {
  return (
    publishIcons.find((icon) => icon === app?.icon) ??
    (kind === "service" ? "cloud" : kind === "node" ? "terminal" : "planet")
  );
}

export function Publisher({ intent }: { intent: Intent }) {
  const { data } = useDesktop();
  const [section, setSection] = useState(intent.section === "mine" ? "mine" : "new");
  const [editing, edit] = useState<string>();
  const [published, success] = useState<string>();
  const owned = data.apps.filter((app) => app.owned);
  const created = owned.find((app) => app.id === published);
  function go(next: string, id?: string) {
    edit(id);
    success(undefined);
    setSection(next);
  }
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex shrink-0 items-center gap-5 border-b px-5 text-sm @lg:px-8">
        {[
          ["new", editing ? "发布新版" : "新建应用"],
          ["mine", "我的发布"],
        ].map(([key, label]) => (
          <button
            type="button"
            key={key}
            className={cn(
              "flex h-12 items-center gap-2 border-b-2 border-transparent font-medium text-hint",
              section === key && "border-brand text-brand",
            )}
            onClick={() => go(key ?? "new")}
          >
            {label}
            {key === "mine" && (
              <span className="rounded-full bg-slate-100 px-2 text-xs leading-5">
                {owned.length}
              </span>
            )}
          </button>
        ))}
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        key={section + (editing ?? "") + (published ?? "")}
      >
        {created ? (
          <Published app={created} go={go} />
        ) : section === "mine" ? (
          <Owned apps={owned} go={go} />
        ) : (
          <PublishForm
            bundle={!editing ? intent.bundle : undefined}
            initial={intent.section}
            html={!editing ? intent.html : undefined}
            app={owned.find((app) => app.id === editing)}
            onSuccess={success}
            cancel={() => go("mine")}
          />
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className="mb-1.5 block text-[13px] font-medium" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

function PublishForm({
  bundle,
  html,
  initial,
  app,
  onSuccess,
  cancel,
}: {
  bundle?: PublishInput;
  html?: string;
  initial?: string;
  app?: CatalogApp;
  onSuccess: (id: string) => void;
  cancel: () => void;
}) {
  const { publish, busy, data, open, dirty } = useDesktop();
  const defaultKind = modes.find((mode) => mode.kind === (app?.kind ?? initial))?.kind ?? "service";
  const {
    control,
    register,
    handleSubmit,
    getValues,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<PublishInput>({
    resolver: zodResolver(publishSchema),
    defaultValues: {
      id: app?.id,
      name: app?.name ?? "",
      description: app?.description ?? "",
      category: app?.category ?? "工具",
      isPublic: app?.isPublic ?? false,
      version: nextVersion(app?.latest.version),
      kind: defaultKind,
      icon: initialIcon(app, defaultKind),
      url: app?.latest.url ?? "",
      filename: html ? "generated.html" : "",
      content: html ?? "",
      permissions: [],
      ...bundle,
    },
  });
  const [kind, icon, filename, url, requested] = useWatch({
    control,
    name: ["kind", "icon", "filename", "url", "permissions"],
  });
  const [reading, setReading] = useState(false);
  const readingId = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const node = kind === "node";
  const sample = data.apps.find((item) => item.id === (node ? "node-demo" : "convert"));
  function setFile(label: string, content: string) {
    setValue("permissions", []);
    setValue("filename", label);
    setValue("content", content);
    clearErrors(["filename", "content"]);
  }
  function select(next: PublishInput["kind"]) {
    if (kind === next || app) return;
    readingId.current++;
    setReading(false);
    setValue("kind", next);
    setValue("icon", initialIcon(undefined, next));
    setValue("url", "");
    setFile("", "");
    clearErrors();
  }
  async function read(file?: File) {
    if (!file) return;
    const id = ++readingId.current;
    setReading(true);
    setFile("", "");
    try {
      if (file.size > maxPackageBytes) throw new Error("文件不能超过 1 MB");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      if (readingId.current !== id) return;
      if (file.name.toLowerCase().endsWith(".hutian")) {
        const { parsePackage } = await import("@/lib/validation/package");
        const pkg = parsePackage(text);
        if (readingId.current !== id) return;
        if (app && (app.kind !== pkg.kind || app.name !== pkg.name))
          throw Error("名称或类型与当前应用不同");
        setFile(pkg.filename, pkg.content);
        setValue("kind", pkg.kind);
        setValue("name", pkg.name);
        setValue("description", pkg.description);
        setValue("version", pkg.version);
        setValue("icon", pkg.icon);
        setValue("category", pkg.category);
        setValue("permissions", pkg.permissions);
      } else setFile(file.name, text);
      dirty.current.add("publish");
    } catch (error) {
      if (readingId.current === id)
        setError("content", {
          message: error instanceof TypeError ? "请选择 UTF-8 文本文件" : message(error),
        });
    } finally {
      if (readingId.current === id) setReading(false);
    }
  }
  const example = useMutation({
    mutationFn: async () => {
      const id = ++readingId.current;
      if (!sample) throw new Error("示例暂不可用");
      const bytes = await getPackage(data.viewer.id, sample.id, sample.latest);
      return { text: new TextDecoder().decode(bytes), sample, id };
    },
    onSuccess: ({ sample, text, id }) => {
      if (id !== readingId.current) return;
      setFile(`${sample.id}.${sample.latest.format}`, text);
      if (!getValues("name") && !app) {
        setValue("name", node ? "我的邮戳" : "我的换算器");
        setValue("description", sample.description);
      }
    },
    onError: (error) => setError("content", { message: message(error) }),
  });
  async function submit(values: PublishInput) {
    const result = await publish(values);
    if (result) {
      dirty.current.delete("publish");
      onSuccess(result.id);
    }
  }
  return (
    <form
      className="mx-auto max-w-3xl space-y-4 px-5 py-5 @lg:px-8"
      noValidate
      onSubmit={handleSubmit(submit)}
    >
      {app ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-breeze p-3 text-[13px] text-brand">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="返回我的发布"
            type="button"
            onClick={cancel}
          >
            <ArrowLeft />
          </Button>
          当前版本 v{app.latest.version} · 发布后，已安装用户可选择更新。
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5">
          {modes.map((mode) => (
            <button
              type="button"
              disabled={example.isPending}
              key={mode.kind}
              aria-pressed={kind === mode.kind}
              onClick={() => select(mode.kind)}
              className={cn(
                "flex flex-col items-center gap-2 rounded-2xl border border-slate-200 px-2 py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 @lg:flex-row @lg:gap-3 @lg:px-4 @lg:text-left",
                kind === mode.kind &&
                  "border-brand/60 bg-breeze/70 text-brand ring-1 ring-brand/15 hover:bg-breeze",
              )}
            >
              <mode.Icon className="size-5 shrink-0" />
              <span>
                {mode.name}
                <small className="mt-0.5 hidden text-xs font-normal text-hint @lg:block">
                  {mode.caption}
                </small>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 @lg:grid-cols-[2fr_1fr_1fr]">
        <div className="col-span-2 @lg:col-span-1">
          <Field label="应用名称" htmlFor="pub-name" error={errors.name?.message}>
            <input
              id="pub-name"
              {...register("name")}
              readOnly={!!app}
              className="entry-field read-only:bg-slate-100"
              placeholder={kind === "service" ? "例如 团队文档" : "为应用取个名字"}
              maxLength={16}
            />
          </Field>
        </div>
        <Field label="分类" htmlFor="pub-category">
          <select className="entry-field" id="pub-category" {...register("category")}>
            {categories.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label="版本号" htmlFor="pub-version" error={errors.version?.message}>
          <input
            id="pub-version"
            {...register("version")}
            className="entry-field"
            autoComplete="off"
          />
        </Field>
      </div>
      <Field label="一句话介绍" htmlFor="pub-description" error={errors.description?.message}>
        <input
          id="pub-description"
          {...register("description")}
          className="entry-field"
          maxLength={100}
          placeholder="这个应用可以做什么？"
        />
      </Field>
      {kind === "service" ? (
        <Field label="服务地址" htmlFor="pub-url" error={errors.url?.message}>
          <input
            id="pub-url"
            className="entry-field"
            placeholder="https://example.com/app"
            type="url"
            {...register("url")}
          />
          <p className="mt-2 text-xs leading-5 text-hint">
            支持 HTTPS 或 localhost。已部署的 Node.js 服务也可接入，请确认服务允许嵌入。
          </p>
          {url && URL.canParse(url) && new URL(url).search && (
            <p className="mt-1 text-xs text-amber-700">
              网址会随应用分发，请移除访问令牌等敏感参数。
            </p>
          )}
        </Field>
      ) : (
        <Field
          label={node ? "Node.js 入口文件" : "HTML 软件包"}
          htmlFor="pub-file"
          error={errors.content?.message ?? errors.filename?.message}
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="pub-file"
              ref={input}
              className="sr-only"
              type="file"
              accept={node ? ".js,.mjs,.cjs,.hutian" : ".html,.htm,.hutian"}
              onChange={(e) => {
                void read(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={example.isPending}
              className="flex min-w-48 flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-brand/40 bg-breeze/40 p-3 text-sm text-brand hover:bg-breeze"
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void read(e.dataTransfer.files[0]);
              }}
            >
              {filename ? (
                <FileCode2 className="size-4 shrink-0" />
              ) : (
                <Upload className="size-4 shrink-0" />
              )}
              <span className="truncate">
                {reading ? "正在读取…" : filename || "选择或拖入文件 · 最大 1 MB"}
              </span>
            </button>
            <Button
              variant="outline"
              type="button"
              disabled={example.isPending || reading}
              onClick={() => example.mutate()}
            >
              使用示例
            </Button>
          </div>
          <p className="mt-2 text-xs leading-5 text-hint">
            支持多文件 .hutian 应用包。
            {requested?.length ? `申请权限 ${requested.join("、")}。` : ""}
            {node
              ? "支持 .cjs、.js（CommonJS）或 .mjs。将依赖打入单文件，监听 process.env.PORT，GET / 返回自包含 HTML。"
              : "上传 UTF-8 单个 .html 文件，样式、脚本、图片需内嵌。运行时限制外部请求。"}{" "}
            请勿包含密钥。
          </p>
          <div className="mt-1 flex flex-wrap items-start gap-x-4 gap-y-1 text-xs leading-5">
            {sample && (
              <a
                className="text-brand hover:underline"
                download
                href={`/api/market/${sample.id}?version=${sample.latest.version}`}
              >
                下载示例源码
              </a>
            )}
            {node && (
              <details className="min-w-36 flex-1">
                <summary className="cursor-pointer text-brand">如何打包多文件项目</summary>
                <div className="mt-2 rounded-xl bg-slate-50 p-3 text-hint">
                  <p>在项目中装好依赖，再从壶天仓库根目录指定入口和输出文件，上传生成的 .cjs。</p>
                  <code className="my-1.5 block select-text break-all text-ink">
                    pnpm pack:node examples/node/entry.mjs dist/clock.cjs
                  </code>
                  <p>
                    运行时提供 Node.js 24，网页可用 <code>{'fetch("/api/clock")'}</code>{" "}
                    访问自己的服务。容器不联网，不能临时安装依赖，关窗清空临时数据。
                  </p>
                </div>
              </details>
            )}
          </div>
          {node && !data.viewer.canRunNode && (
            <p className="text-xs text-amber-700">
              当前账号可发布，运行需管理员启用非特权 Podman。
            </p>
          )}
        </Field>
      )}
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">桌面图标</legend>
        <div className="flex flex-wrap gap-2.5">
          {publishIcons.map((choice, i) => (
            <button
              type="button"
              aria-label={`图标 ${i + 1}`}
              aria-pressed={choice === icon}
              key={choice}
              onClick={() => setValue("icon", choice)}
              className={cn(
                "relative rounded-[14px] p-1 transition hover:bg-breeze",
                choice === icon && "ring-2 ring-brand",
              )}
            >
              <AppGlyph className="size-9" icon={choice} />
              {choice === icon && (
                <Check
                  className="absolute -right-1 -bottom-1 size-4 rounded-full bg-brand p-0.5 text-white"
                  strokeWidth={3}
                />
              )}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-4 border-t pt-4">
        <div className="min-w-40 flex-1">
          {data.viewer.canPublish ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                className="size-4 accent-brand"
                type="checkbox"
                disabled={app?.isPublic}
                {...register("isPublic")}
              />
              公开到所有人的坊市
            </label>
          ) : (
            <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-hint">
              <LockKeyhole className="size-3.5" />
              仅发布到个人坊市
              {data.viewer.guest && (
                <button
                  type="button"
                  className="text-brand"
                  onClick={() => open("settings", { section: "account" })}
                >
                  注册账号
                </button>
              )}
            </span>
          )}
        </div>
        <Button
          size="lg"
          className="h-10 rounded-xl px-6"
          type="submit"
          disabled={busy || isSubmitting || reading || example.isPending}
        >
          {busy ? <LoaderCircle className="animate-spin" /> : <ArrowUpCircle />}
          {app ? "发布新版" : kind === "service" ? "注册并上架" : "上架到坊市"}
        </Button>
      </div>
    </form>
  );
}

function Published({ app, go }: { app: CatalogApp; go: (tab: string) => void }) {
  const { open, install, busy } = useDesktop();
  if (app.review === "pending")
    return (
      <div className="text-center p-10">
        <h3 className="font-semibold mb-4">{app.name} 已提交审核</h3>
        <Button onClick={() => go("mine")}>我的发布</Button>
      </div>
    );
  const current = app.installed && !app.installed.removed;
  const ready = current && app.installed?.version === app.latest.version;
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-5 py-14 text-center">
      <div className="relative">
        <AppGlyph className="size-20" icon={app.icon} />
        <CheckCircle2 className="absolute -right-2 -bottom-2 size-8 rounded-full bg-white text-emerald-500" />
      </div>
      <h3 className="mt-1 text-xl font-semibold">{app.name} 已上架</h3>
      <p className="text-sm text-hint">
        {app.isPublic ? "公开坊市" : "个人坊市"} · v{app.latest.version} ·{" "}
        {formatBytes(app.latest.bytes)}
      </p>
      <Button
        size="lg"
        className="mt-3 h-10 w-full rounded-xl"
        disabled={busy}
        onClick={() => {
          if (ready) open(app.id);
          else void install(app);
        }}
      >
        {busy && <LoaderCircle className="animate-spin" />}
        {ready ? "打开应用" : current ? "更新到桌面" : "下载到桌面"}
      </Button>
      <div className="flex gap-3">
        <Button variant="link" onClick={() => open("market", { detail: app.id })}>
          在坊市查看
        </Button>
        <Button variant="link" onClick={() => go("mine")}>
          管理我的发布
        </Button>
      </div>
    </div>
  );
}

function Owned({ apps, go }: { apps: CatalogApp[]; go: (tab: string, id?: string) => void }) {
  const { open, change, confirm, busy, data } = useDesktop();
  if (!apps.length)
    return (
      <div className="flex min-h-72 flex-col items-center justify-center gap-4 text-sm text-hint">
        <PackageOpen className="size-10 text-slate-300" />
        还没有发布过应用
        <Button onClick={() => go("new")}>
          <Plus />
          新建应用
        </Button>
      </div>
    );
  return (
    <div className="p-5">
      {apps.map((app) => (
        <article className="flex flex-wrap items-center gap-3 border-b py-4" key={app.id}>
          <AppGlyph icon={app.icon} className="size-12" />
          <div className="min-w-36 flex-1">
            <h3 className="truncate text-sm font-semibold">
              {app.name}{" "}
              <span className="text-xs font-normal text-hint">v{app.latest.version}</span>
            </h3>
            <p className="mt-1 text-xs text-hint">
              {kinds[app.kind]} · {app.isPublic ? "公开" : "个人"} ·{" "}
              {app.review === "pending"
                ? "审核中"
                : app.review === "rejected"
                  ? "审核未通过"
                  : app.listed
                    ? "已上架"
                    : "已下架"}
            </p>
          </div>
          <div className="flex gap-1.5">
            <Button variant="ghost" onClick={() => open("market", { detail: app.id })}>
              查看
            </Button>
            {isPublishable(app) && (!app.isPublic || data.viewer.canPublish) && (
              <Button variant="outline" onClick={() => go("new", app.id)}>
                发布新版
              </Button>
            )}
            <Button
              disabled={
                busy ||
                app.review === "pending" ||
                app.review === "rejected" ||
                (!app.listed && app.isPublic && !data.viewer.canPublish)
              }
              variant={app.listed ? "destructive" : "default"}
              onClick={() => {
                const toggle = () =>
                  void change(
                    { action: "listing", id: app.id, listed: !app.listed },
                    app.listed ? "应用已下架" : "应用已上架",
                  );
                if (app.listed)
                  confirm({
                    title: `下架「${app.name}」？`,
                    body: "下架后无法新安装，已经安装的用户仍能使用原版本。",
                    label: "确认下架",
                    onAccept: toggle,
                  });
                else toggle();
              }}
            >
              {app.listed ? "下架" : "重新上架"}
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}
