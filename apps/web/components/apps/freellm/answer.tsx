import { ArrowUpRight, CodeXml, Sparkles } from "lucide-react";
import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useDesktop } from "@/components/desktop/state";
import { CopyButton } from "@/components/tools/shared";
import { Button } from "@/components/ui/button";
import { installedApps } from "@/lib/market";
import { fileTextLimit } from "@/lib/tools/files";
import { cn } from "@/lib/utils";

export function AssistantMark({ large = false }: { large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-grid shrink-0 place-items-center bg-linear-to-br from-teal-400 via-teal-500 to-cyan-700 text-white shadow-sm ring-1 ring-teal-900/5",
        large ? "size-14 rounded-[20px] shadow-lg shadow-teal-700/15" : "size-8 rounded-xl",
      )}
    >
      <Sparkles className={large ? "size-8" : "size-4"} strokeWidth={1.85} />
    </span>
  );
}
const codeTools = new Map([
  ["json", "json"],
  ["xml", "xml"],
  ["sql", "sql"],
  ["csv", "csv"],
  ["yaml", "yaml"],
  ["yml", "yaml"],
  ["markdown", "markdown"],
  ["md", "markdown"],
]);
export function ViewInTools({ text, language = "markdown" }: { text: string; language?: string }) {
  const { data, open } = useDesktop();
  const id = codeTools.get(language);
  if (
    !id ||
    !text ||
    text.length > 65536 ||
    !installedApps(data.apps).some((app) => app.id === "devtoys")
  )
    return null;
  const title = id === "markdown" ? "在 Markdown 中预览" : "用开发工具箱打开";
  return (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      title={title}
      aria-label={title}
      onClick={() => {
        const file = new File([text], `FreeLLM.${language === "markdown" ? "md" : language}`, {
          type: "text/plain",
        });
        if (file.size <= fileTextLimit)
          open("devtoys", { section: id, localInput: { file, text } });
      }}
    >
      <ArrowUpRight />
    </Button>
  );
}

import { flowSchema, operators } from "@/lib/flows";

function ToolProposal({ text }: { text: string }) {
  const { open, confirm } = useDesktop();
  let flow: import("@/lib/flows").Flow;
  try {
    flow = flowSchema.parse(JSON.parse(text));
  } catch {
    return <span>计划无效</span>;
  }
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() =>
        confirm({
          title: "检查 AI 工具计划",
          body: `${flow.steps.map((step) => operators[step]).join(" → ")}。打开后选择输入并手动运行。`,
          label: "打开工作流",
          onAccept: () => open("flows", { flow }),
        })
      }
    >
      预览工具计划
    </Button>
  );
}
export const Answer = memo(function Answer({ text }: { text: string }) {
  const { open } = useDesktop();
  return (
    <div className="min-w-0 space-y-2.5 text-sm leading-7 wrap-anywhere text-slate-800 [&_blockquote]:border-l-2 [&_blockquote]:border-teal-300 [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:bg-slate-50 [&_th]:p-2 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          // 生成内容一律只作为文字与排版，禁止加载远程图片和自动打开链接。
          img: ({ alt }) => <span className="text-hint">〔图片 · {alt || "未命名"}〕</span>,
          a: ({ children }) => <span className="text-teal-700 underline">{children}</span>,
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">{children}</table>
            </div>
          ),
          pre: ({ node, children }) => {
            const code = node?.children[0];
            if (code?.type !== "element") return <pre className="overflow-x-auto">{children}</pre>;
            const token = code.children[0];
            const text = token?.type === "text" ? token.value.replace(/\n$/, "") : "";
            const language = String(code.properties.className ?? "")
              .replace(/^language-/, "")
              .toLowerCase();
            return (
              <div className="my-3 min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex items-center gap-1 border-b border-slate-200 px-3 py-1 text-xs text-hint">
                  <CodeXml className="mr-1 size-4" />
                  <span className="mr-auto truncate">{language || "代码"}</span>
                  {language === "hutian-flow" && <ToolProposal text={text} />}
                  {language === "html" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => open("publish", { section: "html", html: text })}
                    >
                      转到发布中心
                    </Button>
                  )}
                  <ViewInTools language={language} text={text} />
                  <CopyButton compact text={text} label="复制代码" />
                </div>
                <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-6 [&_code]:bg-transparent [&_code]:p-0">
                  {children}
                </pre>
              </div>
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
