import { Sparkles } from "lucide-react";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { installedApps } from "@/lib/market";
import { bySuite, type ToolId } from "@/lib/tools/catalog";
import { maxQuestion } from "@/lib/validation/freellm";

const prompts: Partial<Record<ToolId, string>> = {
  json: "解释这份 JSON 的结构和主要字段。",
  jsonpath: "解释这份 JSONPath 查询结果。",
  sql: "解释下面的 SQL，说明它如何处理数据。",
  xml: "解释下面的 XML 结构。",
  yaml: "解释下面的配置内容。",
  csv: "请总结下列表格数据的要点，不要自行补充数据。",
  cron: "解释这个执行计划，说明它的触发时间。",
  diff: "用中文总结这些文本差异。",
  text: "帮我梳理下面的文字，提取重点。",
  markdown: "请检查这段 Markdown 的条理和表达，给出改进建议。",
  paste: "请帮我整理这段文字。",
  ocr: "请整理这段识别文字，标注可能存在的错字，保留原始数字。",
};
export function AskButton({ id, text }: { id: ToolId; text: string }) {
  const { data, open, notify } = useDesktop();
  const prompt = prompts[id];
  if (!prompt || !installedApps(data.apps).some((app) => app.id === "freellm")) return null;
  const source =
    [...bySuite.devtoys, ...bySuite.powertoys].find((t) => t.id === id)?.name ?? "工具箱";
  function prepare() {
    const question = `${prompt}\n\n${text}`;
    if (question.length > maxQuestion) {
      notify("内容过长，请选取需要的部分，复制到 FreeLLM 中提问。", undefined, true);
      return;
    }
    open("freellm", { assistantDraft: { source, question } });
  }
  return (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      disabled={!text.trim()}
      title="交给 FreeLLM · 先编辑，确认后发送"
      aria-label="交给 FreeLLM"
      className="text-teal-700 hover:bg-teal-50"
      onClick={prepare}
    >
      <Sparkles />
    </Button>
  );
}
