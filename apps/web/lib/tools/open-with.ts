import { bySuite, suites, type ToolboxId, type ToolId } from "./catalog";
import { fileTextLimit, imageTypes } from "./files";

// 仅从已安装的工具箱中提供与文件相符的入口。文件和原文都不进工作区持久化。
export function fileActions(
  file: Pick<File, "name" | "type" | "size">,
  installed: ReadonlySet<string>,
) {
  const actions: ToolId[] = ["peek"];
  const name = file.name.toLowerCase();
  const text = file.size <= fileTextLimit;
  const image = imageTypes.split(",").includes(file.type);
  if (image)
    actions.push(
      "ocr",
      "qr",
      "annotate",
      "resize",
      "picker",
      "ruler",
      "convert",
      "image64",
      "vision",
    );
  else if (/\.(crt|cer|der|pem)$/.test(name)) actions.push("certificate");
  else if (text) {
    if (name.endsWith(".json")) actions.push("json", "jsonpath", "csv", "yaml");
    if (/\.(csv|tsv)$/.test(name)) actions.push("csv");
    if (/\.ya?ml$/.test(name)) actions.push("yaml");
    if (name.endsWith(".sql")) actions.push("sql");
    if (name.endsWith(".xml")) actions.push("xml", "xsd");
    if (/\.(md|markdown)$/.test(name)) actions.push("markdown");
    if (file.type.startsWith("text/") || /\.(txt|log|md|json|xml|sql|ya?ml|csv|tsv)$/.test(name))
      actions.push("text", "diff", "regex");
  }
  actions.push("hash", "rename");
  return actions.flatMap((id) =>
    suites
      .filter((s) => installed.has(s))
      .flatMap((s) => {
        const tool = bySuite[s].find((t) => t.id === id);
        return tool ? [{ suite: s, id, name: tool.name }] : [];
      }),
  );
}

export type LocalInput = { file: File; text?: string };
export async function fileInput(id: ToolId, file: File): Promise<LocalInput> {
  if (
    ![
      "json",
      "jsonpath",
      "csv",
      "yaml",
      "sql",
      "xml",
      "xsd",
      "markdown",
      "text",
      "diff",
      "regex",
    ].includes(id)
  )
    return { file };
  if (file.size > fileTextLimit) throw new Error("可处理的文本文件不能超过 1 MiB。");
  try {
    return {
      file,
      text: new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()),
    };
  } catch {
    throw new Error("请先将文本转换成 UTF-8 编码。");
  }
}
export type FileAction = { id: ToolId; suite: ToolboxId; name: string };
