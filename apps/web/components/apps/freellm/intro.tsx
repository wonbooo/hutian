import {
  ArrowUpRight,
  BookOpenText,
  Braces,
  Languages,
  PenLine,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CopyButton } from "@/components/tools/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FreeLlmInfo } from "@/lib/validation/freellm";
import { AssistantMark } from "./answer";

const ideas = [
  {
    name: "整理思路",
    detail: "提炼要点与待办",
    icon: BookOpenText,
    color: "bg-teal-50 text-teal-700",
    prompt:
      "把这段记录整理成行动清单，列出负责人和时间。\n\n周三前小林整理需求，周四上午小周组织评审。",
  },
  {
    name: "解释代码",
    detail: "读懂一段程序",
    icon: Braces,
    color: "bg-indigo-50 text-indigo-600",
    prompt:
      "逐行解释这段 JavaScript，并给出执行结果。\n\nconst prices = [8, 12, 20];\nconst total = prices.reduce((sum, price) => sum + price, 0);",
  },
  {
    name: "中英互译",
    detail: "保留原文语气",
    icon: Languages,
    color: "bg-sky-50 text-sky-700",
    prompt:
      "把下面这句话翻译成自然的英文，保持礼貌和简洁。\n\n我们已经收到你的反馈，明天下午会给你答复。",
  },
  {
    name: "润色文案",
    detail: "让文字更清晰",
    icon: PenLine,
    color: "bg-amber-50 text-amber-700",
    prompt:
      "请帮我把这段话改得简洁、友好。\n\n本次版本已支持在桌面里同时打开多个应用，也可以把最常用的几个窗口布局保存起来。",
  },
];
export function Intro({ choose }: { choose: (s: string) => void }) {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-xl flex-col items-center justify-center py-6">
      <div className="relative isolate mb-5">
        <span className="absolute -inset-x-14 -inset-y-6 -z-10 rounded-full bg-linear-to-r from-teal-100 via-cyan-50 to-sky-100 opacity-80 blur-xl" />
        <Sparkles aria-hidden="true" className="absolute -top-2 -right-6 size-4 text-teal-500" />
        <span className="absolute bottom-1 -left-5 size-1.5 rounded-full bg-sky-300" />
        <AssistantMark large />
      </div>
      <h2 className="text-center text-xl font-semibold tracking-tight text-slate-900 @md/chat:text-[26px]">
        今天想聊点什么？
      </h2>
      <p className="mt-2 mb-7 text-center text-[13px] leading-6 text-hint">
        从一个问题开始，或选个示例试试。
      </p>
      <div className="grid w-full grid-cols-1 gap-2.5 @sm/chat:grid-cols-2">
        {ideas.map(({ name, detail, icon: Icon, color, prompt }) => (
          <button
            key={name}
            type="button"
            aria-label={name}
            onClick={() => choose(prompt)}
            className="group flex min-w-0 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-3 text-left transition hover:border-teal-300 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-teal-500 @md/chat:gap-3 @md/chat:px-3.5"
          >
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", color)}>
              <Icon className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block text-sm font-medium text-ink">{name}</strong>
              <span className="mt-0.5 block text-xs leading-5 text-hint">{detail}</span>
            </span>
            <ArrowUpRight className="hidden size-4 shrink-0 text-slate-300 group-hover:text-teal-600 @md/chat:block" />
          </button>
        ))}
      </div>
    </div>
  );
}

import { useDesktop } from "@/components/desktop/state";
export function Setup({ info, refresh }: { info?: FreeLlmInfo; refresh: () => void }) {
  const { open } = useDesktop();
  return (
    <div className="m-auto max-w-md px-6 py-10">
      <AssistantMark large />
      <h3 className="mt-5 text-xl font-semibold">
        {info?.state === "missing"
          ? "连接 FreeLLM"
          : info?.state === "restricted"
            ? "当前账号未开通"
            : "暂时无法读取连接状态"}
      </h3>
      {info?.state === "missing" ? (
        <>
          <p className="mt-3 text-sm leading-6 text-hint">
            <button
              type="button"
              className="mb-3 block rounded-lg bg-brand px-4 py-2 text-white"
              onClick={() => open("settings", { section: "runtime" })}
            >
              打开运行环境
            </button>
            安装版请在本机主窗口添加网关。源码部署的管理员可以在壶天项目根目录启动本机网关。需要无特权
            Podman，首次启动会下载镜像和约 523 MB 的模型。
          </p>
          <div className="my-3 flex items-center justify-between rounded-xl border bg-slate-50 p-3">
            <code className="text-sm">pnpm freellm:up</code>
            <CopyButton compact label="复制启动命令" text="pnpm freellm:up" />
          </div>
          <p className="text-sm leading-6 text-hint">
            已有服务可以在服务端配置 FREELLM_BASE_URL、FREELLM_API_KEY 和
            FREELLM_MODELS，重启壶天后再刷新。请勿把密钥发到对话框。
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm leading-6 text-hint">
          {info?.state === "restricted"
            ? "请使用有权限的账号，或联系管理员开通 FreeLLM。"
            : "请检查网络连接并确认仍已登录。"}
        </p>
      )}
      <Button variant="outline" className="mt-5" onClick={refresh}>
        <RefreshCw />
        重新检查
      </Button>
    </div>
  );
}
export function DataHint({ local }: { local: boolean }) {
  return (
    <p className="mt-2 flex items-start justify-center gap-1 px-1 text-center text-[11px] leading-4 text-hint">
      <ShieldCheck className="mt-px size-3.5 shrink-0" />
      <span>
        只发送你的提问与近期对话至{local ? "本机网关" : "已配置的网关"}
        ，网关可能转发给模型服务。请勿输入密钥。
      </span>
    </p>
  );
}
