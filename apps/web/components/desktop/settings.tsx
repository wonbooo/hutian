"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Cloud,
  CodeXml,
  Image as ImageIcon,
  Keyboard,
  LoaderCircle,
  LogOut,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Admin } from "@/components/market/community";
import { Button } from "@/components/ui/button";
import { api, hub, message, ServiceError } from "@/lib/client/api";
import { migrate } from "@/lib/client/recovery";
import type { Diagnostic } from "@/lib/hub";
import { type Wallpaper, wallpapers } from "@/lib/market";
import { cn } from "@/lib/utils";
import { loginSchema } from "@/lib/validation/market";
import { Appearance } from "./appearance";
import { Environment } from "./environment";
import { useKeyboard } from "./keyboard";
import { Manage } from "./manage";
import { ShortcutPanel } from "./shortcut-panel";
import { forgetDesktop, sessionChannel, useDesktop } from "./state";
import { widgetNames } from "./widgets";

const names: Record<Wallpaper, string> = { moon: "月照平湖", dawn: "晴空纸鸢", ink: "夜泊" };
const sections = [
  { id: "appearance", name: "桌面外观", Icon: ImageIcon },
  { id: "shortcuts", name: "快捷键", Icon: Keyboard },
  { id: "account", name: "我的账号", Icon: UserRound },
  { id: "manage", name: "同步与备份", Icon: Cloud },
  { id: "runtime", name: "运行环境", Icon: CodeXml },
];

export function Settings({ initial }: { initial?: string }) {
  const { data, busy, change, profile, update, requestName } = useDesktop();
  const { label } = useKeyboard();
  const [section, setSection] = useState(initial ?? "appearance");
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-b px-1 py-2 @md:px-3 @md:py-3">
        {data.viewer.admin && (
          <Button variant="outline" onClick={() => setSection("admin")}>
            审核后台
          </Button>
        )}
        {sections.map(({ id, name, Icon }) => (
          <button
            type="button"
            key={id}
            aria-pressed={id === section}
            className={cn(
              "flex items-center gap-2 rounded-xl px-1.5 py-2 text-[13px] text-hint hover:bg-slate-100 @md:px-3 @md:text-sm @xl:px-4",
              id === section && "bg-breeze font-medium text-brand hover:bg-breeze",
            )}
            onClick={() => setSection(id)}
          >
            <Icon className="hidden size-4 @md:block" />
            {name}
          </button>
        ))}
      </div>
      <div
        className={cn(
          "min-h-0 flex-1 overflow-auto",
          section === "shortcuts" ? "p-3 @md:p-5" : "p-5 @md:p-7",
        )}
      >
        {section === "manage" ? (
          <Manage />
        ) : section === "admin" && data.viewer.admin ? (
          <Admin />
        ) : section === "shortcuts" ? (
          <ShortcutPanel />
        ) : section === "account" ? (
          <Account />
        ) : section === "runtime" ? (
          <Runtime />
        ) : (
          <>
            <h3 className="mb-3 font-semibold">主题</h3>
            <div className="flex gap-2 mb-4">
              {(["light", "dark", "auto"] as const).map((theme, i) => (
                <Button
                  key={theme}
                  aria-pressed={profile.theme === theme}
                  variant={profile.theme === theme ? "default" : "outline"}
                  onClick={() => update({ theme })}
                >
                  {["浅色", "深色", "跟随系统"][i]}
                </Button>
              ))}
            </div>
            <h3 className="mb-3 font-semibold">多桌面</h3>
            <div className="mb-3 grid grid-cols-3 gap-2">
              {profile.names.map((name, i) => (
                <Button
                  key={i.toString() + name}
                  variant="outline"
                  title="重命名桌面"
                  onClick={() => {
                    requestName({
                      title: "桌面名称",
                      max: 20,
                      initial: name,
                      used: profile.names.filter((_, j) => j !== i),
                      accept: (next) =>
                        update({ names: profile.names.map((old, j) => (i === j ? next : old)) }),
                    });
                  }}
                >
                  <span className="truncate">{name} · 改名</span>
                </Button>
              ))}
            </div>
            <label className="mb-5 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={profile.resume}
                onChange={(e) => update({ resume: e.target.checked })}
              />
              启动时恢复窗口布局（在线服务与容器除外）
            </label>
            <h3 className="my-3 font-semibold">桌面组件</h3>
            <div className="mb-4 grid grid-cols-2 gap-2 @lg:grid-cols-3">
              {profile.widgets
                .concat(
                  (Object.keys(widgetNames) as (keyof typeof widgetNames)[]).filter(
                    (k) => !profile.widgets.includes(k),
                  ),
                )
                .map((k) => (
                  <label key={k} className="rounded-xl border p-2 text-sm">
                    <input
                      type="checkbox"
                      checked={profile.widgets.includes(k)}
                      onChange={(e) =>
                        update({
                          widgets: e.target.checked
                            ? [...profile.widgets, k]
                            : profile.widgets.filter((id) => id !== k),
                        })
                      }
                    />{" "}
                    {widgetNames[k]}
                  </label>
                ))}
            </div>
            <div className="mb-5 flex flex-wrap gap-3 text-sm">
              <label>
                <input
                  type="checkbox"
                  checked={profile.compact}
                  onChange={(e) => update({ compact: e.target.checked })}
                />{" "}
                紧凑图标
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={profile.motion}
                  onChange={(e) => update({ motion: e.target.checked })}
                />{" "}
                过渡动画
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={profile.glass}
                  onChange={(e) => update({ glass: e.target.checked })}
                />{" "}
                毛玻璃
              </label>
            </div>
            <Appearance />
            <h3 className="mb-4 font-semibold">选择壁纸</h3>
            <div className="grid grid-cols-2 gap-4 @md:grid-cols-3">
              {wallpapers.map((wall) => (
                <button
                  disabled={busy}
                  type="button"
                  key={wall}
                  aria-pressed={data.wallpaper === wall}
                  onClick={() => {
                    update({
                      tint: "default",
                      interval: "off",
                      scenery: profile.scenery.map((v, i) => (i === profile.current ? "" : v)),
                    });
                    void change({ action: "wallpaper", wallpaper: wall });
                  }}
                >
                  <span
                    className={cn(
                      "relative block aspect-[1.55] rounded-xl",
                      data.wallpaper === wall && "ring-2 ring-brand ring-offset-2",
                    )}
                  >
                    <span className="wallpaper absolute inset-0 rounded-xl" data-wallpaper={wall} />
                    {data.wallpaper === wall && (
                      <Check
                        className="absolute right-2 bottom-2 size-5 rounded-full bg-brand p-1 text-white"
                        strokeWidth={3}
                      />
                    )}
                  </span>
                  <span className="mt-2 block text-[13px] text-hint">{names[wall]}</span>
                </button>
              ))}
            </div>
            <h3 className="mt-7 mb-3 font-semibold">桌面操作</h3>
            <dl className="space-y-3 text-sm text-hint">
              <div className="flex justify-between gap-4">
                <dt>搜索应用、工具和服务</dt>
                <dd>{label("search") || "已停用"}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>固定、排序或卸载</dt>
                <dd>右键或长按图标</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>移动或放大窗口</dt>
                <dd>拖动或双击标题栏</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>窗口左右分区</dt>
                <dd>
                  {label("left") || "已停用"} / {label("right") || "已停用"}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>切换窗口置顶</dt>
                <dd>{label("pin") || "已停用"}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>显示桌面 / 恢复窗口</dt>
                <dd>{label("reveal") || "点击左上角的壶天"}</dd>
              </div>
            </dl>
          </>
        )}
      </div>
    </div>
  );
}

function Runtime() {
  const { data, open } = useDesktop();
  const probe = useQuery({
    queryKey: ["probe", data.viewer.id],
    queryFn: () => hub<Diagnostic>(data.viewer.id, { action: "runtime" }),
    retry: false,
  });
  return (
    <div className="space-y-4 text-sm leading-6 text-hint">
      <h3 className="font-semibold text-ink">当前账号的权限</h3>
      <div className="divide-y rounded-2xl border px-4">
        {[
          ["个人坊市", "已启用"],
          ["公开上架", data.viewer.canPublish ? "已启用" : "未授权"],
          ["Node.js 容器", data.viewer.canRunNode ? "已授权" : "未启用"],
        ].map(([key, value]) => (
          <div className="flex items-center justify-between py-2.5" key={key}>
            <span>{key}</span>
            <strong className="font-medium text-ink">{value}</strong>
          </div>
        ))}
      </div>
      <div className="rounded-xl bg-breeze p-4">
        <h3 className="font-semibold text-ink">运行检测</h3>
        {probe.data && (
          <>
            <p>Podman · {probe.data.node}</p>
            <p>FreeLLM · {probe.data.assistant}</p>
          </>
        )}
        {probe.error && <p>{message(probe.error)}</p>}
        <Button
          variant="outline"
          className="mt-2"
          disabled={probe.isFetching}
          onClick={() => void probe.refetch()}
        >
          {probe.isFetching ? "检测中…" : "重新检测"}
        </Button>
      </div>
      <Environment />
      <p>
        桌面客户端可通过系统托盘启用全局快捷键。Ctrl / ⌘ + Alt + 空格打开搜索，A 呼出助手，N
        打开札记。
      </p>
      <p>已部署的网页服务可以直接注册网址。自包含 HTML 应用在受限的网页窗口内打开。</p>
      <p>
        Node.js 需要服务器启用非特权 Podman。请上传已打包的单文件 HTTP 服务，监听 3000
        端口，在根路径返回网页。关闭窗口会回收容器，容器里的临时文件不会保留。
      </p>
      <Button variant="outline" onClick={() => open("publish")}>
        前往发布中心
      </Button>
    </div>
  );
}

type Credentials = z.infer<typeof loginSchema>;
function Account() {
  const {
    data: { viewer },
    confirm,
  } = useDesktop();
  const [mode, setMode] = useState<Credentials["mode"]>("sign-up");
  const client = useQueryClient();
  const {
    register,
    handleSubmit,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<Credentials>({
    resolver: zodResolver(loginSchema),
    defaultValues: { mode: "sign-up", name: "", email: "", password: "" },
  });
  const auth = useMutation({
    mutationFn: async (input: Credentials | undefined) => {
      if (!input) await api("auth/sign-out", {});
      else {
        const { name, email, password } = input;
        const result = await api<{ user: { id: string } }>(
          `auth/${input.mode}/email`,
          input.mode === "sign-up" ? { email, password, name } : { email, password },
        );
        if (input.mode === "sign-up") {
          await migrate(viewer.id, result.user.id).catch(() => {
            sessionStorage.setItem("hutian-migration-warning", result.user.id);
          });
        }
      }
    },
    onSuccess: async () => {
      if (window.BroadcastChannel) {
        const channel = new BroadcastChannel(sessionChannel);
        channel.postMessage("changed");
        channel.close();
      } else await forgetDesktop(client);
    },
  });
  function submit(input: Credentials) {
    if (input.mode === "sign-up") auth.mutate(input);
    else
      confirm({
        title: "切换到已有账号？",
        body: "登录后会清除当前访客的桌面、个人发布和笔记。若要保留这些内容，请改为注册新账号。",
        label: "确认切换",
        onAccept: () => auth.mutate(input),
      });
  }
  const signup = mode === "sign-up";
  const error =
    auth.error instanceof ServiceError
      ? auth.error.status === 429
        ? auth.error.message
        : signup
          ? "注册失败，请检查邮箱是否已使用，或稍后重试"
          : "邮箱或密码错误，请重试"
      : message(auth.error);
  return (
    <div className="mx-auto max-w-md text-sm">
      {viewer.guest ? (
        <form noValidate className="space-y-3" onSubmit={handleSubmit(submit)}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold">
              {signup ? "注册并保存访客桌面" : "登录已有账号"}
            </h3>
            <button
              type="button"
              className="text-brand"
              onClick={() => {
                const next = signup ? "sign-in" : "sign-up";
                setValue("mode", next);
                setMode(next);
                clearErrors();
                auth.reset();
              }}
            >
              {signup ? "已有账号，去登录" : "创建新账号"}
            </button>
          </div>
          <p className="mb-4 text-xs leading-5 text-hint">
            {signup
              ? "访客身份依赖当前浏览器的会话。注册后可在其他设备登录，收纳文件仍仅在本机保存。"
              : "登录将切换到该账号的桌面，访客数据不会合并。"}
          </p>
          {signup && (
            <label className="block">
              昵称
              <input
                {...register("name")}
                autoComplete="nickname"
                maxLength={24}
                className="entry-field mt-1.5"
              />
            </label>
          )}
          <label className="block">
            邮箱
            <input
              {...register("email")}
              autoComplete="email"
              type="email"
              className="entry-field mt-1.5"
            />
          </label>
          <label className="block">
            密码
            <input
              {...register("password")}
              autoComplete={signup ? "new-password" : "current-password"}
              type="password"
              className="entry-field mt-1.5"
              placeholder="至少 8 位"
            />
          </label>
          {(errors.name || errors.email || errors.password || auth.isError) && (
            <p role="alert" className="text-xs text-rose-600">
              {errors.name?.message ?? errors.email?.message ?? errors.password?.message ?? error}
            </p>
          )}
          <Button
            disabled={auth.isPending}
            type="submit"
            size="lg"
            className="mt-2 h-10 w-full rounded-xl"
          >
            {auth.isPending && <LoaderCircle className="animate-spin" />}
            {signup ? "注册账号" : "登录"}
          </Button>
        </form>
      ) : (
        <div className="space-y-4">
          <span className="wallpaper block size-16 rounded-full bg-position-[76%_center]" />
          <h3 className="text-lg font-semibold break-all">{viewer.name}</h3>
          <p className="text-xs break-all text-hint">用户 ID　{viewer.id}</p>
          <p className="leading-6 text-hint">
            安装记录、桌面排列、发布和壶天文档跟随账号。收纳文件保存在当前浏览器。
          </p>
          {auth.isError && <p className="text-rose-600">退出失败，请重试</p>}
          <Button
            disabled={auth.isPending}
            variant="outline"
            onClick={() =>
              confirm({
                title: "退出当前账号？",
                body: "当前窗口将关闭。请先确认工作已保存。",
                label: "退出登录",
                onAccept: () => auth.mutate(undefined),
              })
            }
          >
            <LogOut />
            退出登录
          </Button>
        </div>
      )}
    </div>
  );
}
