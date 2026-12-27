import { Eraser, FlaskConical } from "lucide-react";
import { useDeferredValue, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AskButton } from "@/components/tools/ask";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CopyButton,
  editorClass,
  Hint,
  PasteButton,
  Problem,
  panelClass,
  panelHead,
  SaveText,
} from "./shared";

const example =
  `# 壶天手记

把 **灵感** 和 ` +
  "`代码`" +
  ` 写在一起。

- [x] 整理工具
- [ ] 发布新版本

| 项目 | 状态 |
| --- | --- |
| 本地预览 | 可用 |
| 远程图片 | 关闭 |

> 文字会随输入实时排版。
`;
export default function Markdown({ initial }: { initial?: string }) {
  const [value, set] = useState(initial ?? "");
  const content = useDeferredValue(value);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Hint>支持表格、任务列表和代码块。已停用嵌入 HTML、外部链接跳转和远程图片加载。</Hint>
        <Button size="sm" variant="outline" onClick={() => set(example)}>
          <FlaskConical />
          示例
        </Button>
      </div>
      <div className="grid min-w-0 gap-3 @xl/work:grid-cols-2">
        <div className={panelClass}>
          <div className={panelHead}>
            <span className="mr-auto">Markdown</span>
            <PasteButton compact onText={set} />
            <SaveText text={value} name="note.md" />
            <Button aria-label="清空" variant="ghost" size="icon-sm" onClick={() => set("")}>
              <Eraser />
            </Button>
          </div>
          <textarea
            aria-label="Markdown 输入"
            rows={18}
            className={editorClass}
            value={value}
            onChange={(e) => set(e.target.value)}
            placeholder="输入 Markdown 文本…"
            spellCheck={false}
          />
        </div>
        <div className={panelClass}>
          <div className={panelHead}>
            <span className="mr-auto">预览</span>
            <AskButton id="markdown" text={value} />
            <CopyButton text={value} label="复制源码" />
          </div>
          <article
            aria-label="Markdown 预览"
            className={cn(
              "max-h-[600px] space-y-3 overflow-auto p-4 text-sm leading-6 wrap-anywhere [&_blockquote]:border-l-2 [&_blockquote]:border-blue-400 [&_blockquote]:bg-slate-50 [&_blockquote]:p-3 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_h1]:mb-4 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h3]:text-lg [&_h4]:font-bold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:bg-slate-100 [&_pre]:p-3 [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:bg-slate-100 [&_th]:p-2 [&_ul]:list-disc [&_ul]:pl-5",
              content !== value && "opacity-70",
            )}
          >
            {content.length > 65536 ? (
              <Problem message="单次预览最多 65,536 个字符，请分段处理。" />
            ) : !content ? (
              <Hint>排版结果会显示在这里</Hint>
            ) : (
              <ReactMarkdown
                skipHtml
                remarkPlugins={[remarkGfm]}
                components={{
                  img: ({ alt }) => <span className="text-hint">〔图片 · {alt || "未命名"}〕</span>,
                  a: ({ children }) => <span className="text-brand underline">{children}</span>,
                }}
              >
                {content}
              </ReactMarkdown>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
