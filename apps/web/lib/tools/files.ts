export const fileBatchLimit = 100;
export const batchBytes = 100 * 1024 * 1024;
export const fileTextLimit = 1024 * 1024;
export const imageTypes = "image/png,image/jpeg,image/webp,image/gif,image/bmp";
export function batchError(files: File[]) {
  if (files.length > fileBatchLimit) return "一次最多选择 100 个文件";
  if (files.reduce((sum, f) => sum + f.size, 0) > batchBytes) return "一次最多处理 100 MiB";
  return "";
}
export function splitName(name: string) {
  const dot = name.lastIndexOf(".");
  return dot <= 0
    ? { base: name, extension: "" }
    : { base: name.slice(0, dot), extension: name.slice(dot) };
}
export const renameDefaults = {
  find: "",
  replace: "",
  regex: false,
  matchCase: false,
  all: true,
  includeExt: false,
  prefix: "",
  suffix: "",
  number: true,
  start: 1,
  digits: 3,
  letter: "keep",
};
export type RenameSettings = typeof renameDefaults;
export type NamePreview = { name: string; issue: string };
const folded = (name: string) => name.normalize("NFC").toLocaleLowerCase("en-US");
export function nameIssue(name: string) {
  if (
    !name.trim() ||
    /[\\/:*?"<>|]|[ .]$/.test(name) ||
    Array.from(name).some((c) => c.charCodeAt(0) < 32)
  )
    return "名称为空、含非法字符或结尾有空格和点";
  if (
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ||
    ["__proto__", "prototype", "constructor"].includes(name)
  )
    return "保留名称";
  if (name.length > 255 || new TextEncoder().encode(name).length > 255) return "名称过长";
  return "";
}
export function renameFiles(names: string[], opts: RenameSettings): NamePreview[] {
  if (
    opts.number &&
    (!Number.isInteger(opts.start) ||
      opts.start < 0 ||
      opts.start > 999999 ||
      !Number.isInteger(opts.digits) ||
      opts.digits < 1 ||
      opts.digits > 8)
  )
    throw new Error("起始序号应为 0 至 999999，位数应为 1 至 8");
  if ([opts.find, opts.replace, opts.prefix, opts.suffix].some((v) => v.length > 256))
    throw new Error("请缩短替换规则");
  const pattern = opts.find
    ? new RegExp(
        opts.regex ? opts.find : opts.find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        (opts.matchCase ? "" : "i") + (opts.all ? "g" : ""),
      )
    : null;
  const seen = new Map<string, number>();
  const result = names.map((file, index) => {
    const { base, extension } = splitName(file);
    let value = opts.includeExt ? file : base;
    if (pattern)
      value = opts.regex
        ? value.replace(pattern, opts.replace)
        : value.replace(pattern, () => opts.replace);
    value =
      opts.letter === "upper"
        ? value.toUpperCase()
        : opts.letter === "lower"
          ? value.toLowerCase()
          : value;
    const parts = opts.includeExt ? splitName(value) : { base: value, extension };
    const counter = opts.number ? `_${String(opts.start + index).padStart(opts.digits, "0")}` : "";
    const name = opts.prefix + parts.base + opts.suffix + counter + parts.extension;
    const key = folded(name);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    return { name, issue: nameIssue(name) };
  });
  return result.map((row) => ({
    ...row,
    issue: row.issue || ((seen.get(folded(row.name)) ?? 0) > 1 ? "重名" : ""),
  }));
}
export function uniqueImageName(file: string, extension: string, seen: Set<string>) {
  const raw = splitName(file).base.replace(/[\\/:*?"<>|]/g, "_");
  const base = nameIssue(`${raw}.${extension}`) ? "image" : raw;
  let suffix = 1;
  let result = `${base}.${extension}`;
  while (seen.has(folded(result))) result = `${base}-${++suffix}.${extension}`;
  seen.add(folded(result));
  return result;
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function downloadText(value: string, name: string) {
  download(new Blob([value], { type: "text/plain;charset=utf-8" }), name);
}

export async function zipFiles(entries: { name: string; file: Blob }[], name: string) {
  const { zipSync } = await import("fflate");
  const data: Record<string, Uint8Array> = Object.create(null);
  const seen = new Set<string>();
  let size = 0;
  for (const entry of entries) {
    const issue = nameIssue(entry.name);
    if (issue || seen.has(folded(entry.name))) throw new Error(issue || "文件名重复");
    seen.add(folded(entry.name));
    size += entry.file.size;
    if (size > batchBytes) throw new Error("导出内容超过 100 MiB，请分批处理");
    data[entry.name] = new Uint8Array(await entry.file.arrayBuffer());
  }
  // 图片通常已经压缩，直接封装避免在主线程中再次压缩。
  const bytes = zipSync(data, { level: 0 });
  download(new Blob([bytes], { type: "application/zip" }), name);
}
