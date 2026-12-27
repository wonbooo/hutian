"use client";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { message } from "@/lib/client/api";
import { downloadFile } from "@/lib/client/files";
import { addFile } from "@/lib/client/storage";
import {
  type Flow,
  flowSchema,
  library,
  librarySchema,
  operators,
  type Step,
  transform,
} from "@/lib/flows";
import { flowKey } from "@/lib/tools/preferences";

export default function Flows({
  proposal,
  selected,
  text,
}: {
  proposal?: Flow;
  selected?: string;
  text?: string;
}) {
  const {
    data: { viewer, apps },
    notify,
    open,
    confirm,
    dirty,
  } = useDesktop();
  const client = useQueryClient();
  const [items, list] = useState(() => library(viewer.id));
  const [flow, edit] = useState<Flow>(
    proposal ??
      items.find((f) => f.name === selected) ?? {
        format: "hutian-flow/1",
        name: "清理重复行",
        steps: ["trim", "lines", "unique"],
      },
  );
  const [input, write] = useState(text ?? "");
  const [output, show] = useState("");
  const [error, fail] = useState("");
  function change(next: Flow) {
    dirty.current.add("flows");
    edit(next);
    show("");
    fail("");
  }
  function move(i: number, j: number) {
    const steps = flow.steps.slice();
    const [item] = steps.splice(i, 1);
    if (item && j >= 0) steps.splice(j, 0, item);
    change({ ...flow, steps });
  }
  function persist(next: Flow[]) {
    try {
      localStorage.setItem(flowKey(viewer.id), JSON.stringify(librarySchema.parse(next)));
      list(next);
      if (!input) dirty.current.delete("flows");
      notify("工作流库已更新");
    } catch {
      fail("无法保存，最多 40 条工作流，请检查存储空间");
    }
  }
  function valid() {
    const parsed = flowSchema.safeParse(flow);
    if (!parsed.success) {
      fail("请填写名称并添加 1 到 20 步。保存和传递只能放在最后。");
      return;
    }
    return parsed.data;
  }
  function save(next: Flow) {
    const run = () => {
      persist([next, ...items.filter((item) => item.name !== next.name)]);
      edit(next);
    };
    if (items.some((item) => item.name === next.name))
      confirm({ title: "覆盖同名工作流？", body: next.name, label: "覆盖", onAccept: run });
    else run();
  }
  async function install(file?: File) {
    if (!file) return;
    try {
      if (file.size > 8192) throw Error();
      const next = flowSchema.parse(JSON.parse(await file.text()));
      confirm({
        title: `安装「${next.name}」？`,
        body: `${next.steps.map((s) => operators[s]).join(" → ")}。安装后手动运行。`,
        label: "安装工作流",
        onAccept: () => save(next),
      });
    } catch {
      fail("请选择有效的 .flow.json 文件，工作流仅支持内置步骤。");
    }
  }
  async function run() {
    const next = valid();
    if (!next) return;
    fail("");
    show("");
    try {
      const value = transform(input, next.steps);
      show(value);
      const target = next.steps.at(-1);
      if (target === "save") {
        await addFile(viewer.id, new File([value], "workflow.txt", { type: "text/plain" }));
        void client.invalidateQueries({ queryKey: ["files", viewer.id] });
        notify("结果已保存", "files");
      } else if (target === "ask" || target === "tool") {
        const id = target === "ask" ? "freellm" : "devtoys";
        if (!apps.some((app) => app.id === id && app.installed && !app.installed.removed)) {
          open("market", { detail: id });
          return;
        }
        if (target === "ask") {
          if (value.length > 4000) throw Error("内容超过 4000 字，请缩短后发送");
          open(id, { assistantDraft: { source: next.name, question: value } });
        } else
          open(id, {
            section: "text",
            localInput: { file: new File([value], "workflow.txt"), text: value },
          });
      }
    } catch (e) {
      fail(message(e));
    }
  }
  return (
    <div className="min-h-full bg-white p-4 space-y-4 text-sm">
      <div className="flex items-center gap-2 flex-wrap">
        <input
          aria-label="工作流名称"
          className="entry-field flex-1 min-w-32"
          maxLength={36}
          value={flow.name}
          onChange={(e) => change({ ...flow, name: e.target.value })}
        />
        <Button
          variant="outline"
          onClick={() => {
            const v = valid();
            if (v) save(v);
          }}
        >
          保存工作流
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            const v = valid();
            if (v)
              downloadFile(
                new File([JSON.stringify(v, null, 2)], `${v.name}.flow.json`, {
                  type: "application/json",
                }),
              );
          }}
        >
          分享文件
        </Button>
        <label className="rounded-lg border px-3 py-2 cursor-pointer">
          安装工作流
          <input
            type="file"
            className="sr-only"
            accept=".json"
            onChange={(e) => {
              void install(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {!!items.length && (
        <div className="flex flex-wrap gap-2">
          {items.map((item) => (
            <span key={item.name} className="inline-flex rounded-lg bg-breeze">
              <Button variant="ghost" size="sm" onClick={() => change(item)}>
                {item.name}
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`移除${item.name}`}
                onClick={() =>
                  confirm({
                    title: "移除工作流？",
                    body: item.name,
                    label: "移除",
                    onAccept: () => persist(items.filter((i) => i !== item)),
                  })
                }
              >
                <Trash2 />
              </Button>
            </span>
          ))}
        </div>
      )}
      <div className="grid gap-4 @lg:grid-cols-[1fr_1fr]">
        <div className="space-y-2">
          <strong>处理步骤</strong>
          {flow.steps.map((id, i) => (
            <div
              key={`${id}-${flow.steps.slice(0, i).filter((s) => s === id).length}`}
              className="flex items-center gap-1 rounded-xl bg-breeze px-2 py-1.5"
            >
              <span className="rounded-full bg-brand text-white text-center text-xs size-5 leading-5">
                {i + 1}
              </span>
              <span className="flex-1">{operators[id]}</span>
              <Button
                aria-label="上移"
                variant="ghost"
                size="icon-sm"
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp />
              </Button>
              <Button
                aria-label="下移"
                variant="ghost"
                size="icon-sm"
                disabled={i === flow.steps.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                aria-label="删除步骤"
                variant="ghost"
                size="icon-sm"
                onClick={() => move(i, -1)}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <select
            aria-label="添加步骤"
            className="entry-field w-full"
            value=""
            disabled={flow.steps.length >= 20}
            onChange={(e) => change({ ...flow, steps: [...flow.steps, e.target.value as Step] })}
          >
            <option disabled value="">
              ＋ 添加步骤
            </option>
            {Object.entries(operators).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <p className="text-xs text-hint">传递和保存放在最后。AI 内容交给你检查后再发送。</p>
        </div>
        <div className="grid gap-2">
          <label className="text-hint cursor-pointer">
            从文本文件载入
            <input
              type="file"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file && file.size < 500000) write(await file.text());
                else fail("请选择 500 KB 以内的文本文件");
              }}
            />
          </label>
          <textarea
            aria-label="工作流输入"
            className="min-h-32 rounded-xl border p-3"
            value={input}
            placeholder="输入或粘贴文本"
            onChange={(e) => write(e.target.value)}
          />
          <Button onClick={() => void run()}>运行工作流</Button>
          {error && (
            <p role="alert" className="text-rose-600">
              {error}
            </p>
          )}
          <textarea
            readOnly
            aria-label="工作流结果"
            className="min-h-28 rounded-xl border p-3"
            value={output}
            placeholder="结果"
          />
          {output && (
            <Button
              variant="outline"
              onClick={() => downloadFile(new File([output], "result.txt"))}
            >
              下载结果
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
