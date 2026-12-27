import type { Options, Output } from "./forms";

export function toBase64(bytes: Uint8Array) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 16384)
    text += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(text);
}

export function unbase64(value: string) {
  const s = value.replace(/\s+/g, "").replaceAll("-", "+").replaceAll("_", "/");
  if (
    !/^[a-zA-Z0-9+/]*={0,2}$/.test(s) ||
    s.length % 4 === 1 ||
    (s.includes("=") && s.length % 4 !== 0)
  )
    throw new Error("Base64 格式不正确，请检查字符和末尾填充");
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    throw new Error("无法解码这段 Base64");
  }
}
export function utf8(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("解码结果不是有效的 UTF-8 文本");
  }
}
export function integer(value: string | undefined, min: number, max: number) {
  if (!value || !/^\d+$/.test(value) || Number(value) < min || Number(value) > max)
    throw new Error(`请输入 ${min} 到 ${max} 的整数`);
  return Number(value);
}

export function numberBase(value: string, options: Options): Output {
  const radix = integer(options.from, 2, 36);
  const target = integer(options.to, 2, 36);
  let source = value.trim().toLowerCase();
  const sign = source.startsWith("-") ? -1n : 1n;
  source = source.replace(/^[+-]/, "");
  if (radix === 16) source = source.replace(/^0x/, "");
  if (radix === 2) source = source.replace(/^0b/, "");
  if (radix === 8) source = source.replace(/^0o/, "");
  if (!source.length || source.length > 4096) throw new Error("请输入 1 到 4096 位整数");
  let n = 0n;
  for (const ch of source) {
    const d = "0123456789abcdefghijklmnopqrstuvwxyz".indexOf(ch);
    if (d < 0 || d >= radix) throw new Error(`字符「${ch}」不属于 ${radix} 进制`);
    n = n * BigInt(radix) + BigInt(d);
  }
  n *= sign;
  const format = (base: number) => n.toString(base).toUpperCase();
  return {
    value: format(target),
    table: [["进制", "数值"], ...[2, 8, 10, 16].map((base) => [String(base), format(base)])],
  };
}

export function dateOutput(input: string, mode = "auto"): Output {
  const s = input.trim();
  const isNumber = /^-?\d+(?:\.\d+)?$/.test(s);
  const unit =
    mode === "auto"
      ? isNumber
        ? (s.replace(/^-/, "").split(".")[0]?.length ?? 0) > 10
          ? "ms"
          : "second"
        : "date"
      : mode;
  if (unit !== "date" && !isNumber) throw new Error("请输入有效的 Unix 时间戳");
  if (unit === "date") {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:$|[ T])/.exec(s);
    if (
      !m ||
      !Number(m[3]) ||
      Number(m[2]) < 1 ||
      Number(m[2]) > 12 ||
      Number(m[3]) > new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate()
    )
      throw new Error("请使用有效日期，如 2026-01-01 08:00:00");
  }
  const date =
    unit === "date"
      ? new Date(/^\d{4}-\d\d-\d\d$/.test(s) ? `${s}T00:00:00` : s)
      : new Date(Number(s) * (unit === "ms" ? 1 : 1000));
  if (!Number.isFinite(date.getTime())) throw new Error("日期或时间戳超出范围");
  return {
    value: [
      `本地时间    ${date.toLocaleString("zh-CN", { hourCycle: "h23" })}`,
      `UTC         ${date.toISOString()}`,
      `Unix 秒     ${Math.floor(date.getTime() / 1000)}`,
      `Unix 毫秒   ${date.getTime()}`,
    ].join("\n"),
    detail: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export function textActions(input: string, mode = "analyze") {
  const lines = input.split(/\r\n?|\n/);
  switch (mode) {
    case "dedupe":
      return Array.from(new Set(lines)).join("\n");
    case "sort":
    case "reverse": {
      const collator = new Intl.Collator("zh-CN", { numeric: true });
      return lines.sort((a, b) => (mode === "sort" ? 1 : -1) * collator.compare(a, b)).join("\n");
    }
    case "trim":
      return lines
        .map((s) => s.trim())
        .filter(Boolean)
        .join("\n");
    case "upper":
      return input.toUpperCase();
    case "lower":
      return input.toLowerCase();
    case "slug":
      return input
        .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
        .replaceAll("\u3000", " ");
    case "snake":
    case "camel":
    case "kebab":
      return lines
        .map((s) => {
          const words = s
            .replace(/([a-z\d])([A-Z])/g, "$1 $2")
            .toLowerCase()
            .split(/[^\p{L}\p{N}]+/u)
            .filter(Boolean);
          return mode === "camel"
            ? words.map((w, i) => (i ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join("")
            : words.join(mode === "snake" ? "_" : "-");
        })
        .join("\n");
    default: {
      const wordCount = Array.from(
        new Intl.Segmenter("zh-CN", { granularity: "word" }).segment(input),
      ).filter((piece) => piece.isWordLike).length;
      return [
        `字符       ${Array.from(input).length}`,
        `不计空白   ${Array.from(input.replace(/\s/g, "")).length}`,
        `分词       ${wordCount}`,
        `汉字       ${input.match(/\p{Script=Han}/gu)?.length ?? 0}`,
        `行数       ${input ? lines.length : 0}`,
        `UTF-8      ${new TextEncoder().encode(input).byteLength} 字节`,
      ].join("\n");
    }
  }
}

export function listActions(input: string, second: string, o: Options) {
  const set = (s: string) =>
    new Map(
      s
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((v) => [o.case === "1" ? v.toLowerCase() : v, v]),
    );
  const a = set(input),
    b = set(second);
  const common = Array.from(a.keys()).filter((key) => b.has(key));
  const left = Array.from(a.keys()).filter((key) => !b.has(key));
  const right = Array.from(b.keys()).filter((key) => !a.has(key));
  const ids =
    o.mode === "both"
      ? common
      : o.mode === "left"
        ? left
        : o.mode === "right"
          ? right
          : o.mode === "xor"
            ? [...left, ...right]
            : [...a.keys(), ...right];
  return {
    value: ids.map((key) => a.get(key) ?? b.get(key)).join("\n"),
    detail: `共 ${ids.length} 项 · 列表 A ${a.size} 项 · 列表 B ${b.size} 项`,
  };
}

export function jwtInfo(input: string) {
  const parts = input.trim().split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1]) throw new Error("需要由两个点分隔的 JWT");
  const parse = (part: string) => {
    const obj: unknown = JSON.parse(utf8(unbase64(part)));
    if (!obj || Array.isArray(obj) || typeof obj !== "object")
      throw new Error("JWT 内容应为 JSON 对象");
    return obj;
  };
  const header = parse(parts[0]),
    payload = parse(parts[1]);
  const times = Object.entries(payload)
    .filter(([key, v]) => ["exp", "nbf", "iat"].includes(key) && typeof v === "number")
    .map(([key, v]) => [key, new Date(Number(v) * 1000).toISOString()]);
  return {
    value: JSON.stringify({ header, payload }, null, 2),
    table: times.length ? [["时间字段", "UTC"], ...times] : undefined,
    detail: "未验证签名",
  };
}

export function regexResult(input: string, o: Options): Output {
  if (!o.pattern) throw new Error("请填写表达式");
  if (o.pattern.length > 2000 || input.length > 200000) throw new Error("表达式或输入过长");
  const re = new RegExp(o.pattern, o.flags ?? "");
  const matches: string[] = [];
  const marks: [number, number][] = [];
  let total = 0;
  for (const match of input.matchAll(
    new RegExp(re.source, re.global ? re.flags : `${re.flags}g`),
  )) {
    if (marks.length >= 1000) throw new Error("匹配超过 1000 处，请缩小范围");
    marks.push([match.index, match.index + match[0].length]);
    const row =
      `${marks.length}  [${match.index}–${match.index + match[0].length}]  ${JSON.stringify(match[0])}` +
      match
        .slice(1)
        .map((v, i) => `\n   $${i + 1}  ${JSON.stringify(v) ?? "未匹配"}`)
        .join("");
    total += row.length;
    if (total > 1024 * 1024) throw new Error("捕获内容过多，请缩小范围");
    matches.push(row);
    if (!re.global) break;
  }
  const replacement = o.replacement ?? "";
  if (
    replacement.length > 2048 ||
    (/\$['`]/.test(replacement) && marks.length * input.length > 1024 * 1024)
  )
    throw new Error("替换内容可能过长，请缩小范围");
  return {
    value:
      o.mode === "replace" ? input.replace(re, replacement) : matches.join("\n") || "没有匹配项",
    detail: `匹配 ${marks.length} 处`,
    marks,
  };
}

export async function textDiff(input: string, second: string, o: Options) {
  const { diffArrays } = await import("diff");
  const split = (s: string) => (s ? s.split(/\r?\n/) : []);
  const normalize = (s: string) => {
    const value = o.trim === "1" ? s.trim() : s;
    return o.case === "1" ? value.toLowerCase() : value;
  };
  const diffs = diffArrays(split(input), split(second), {
    comparator: (a, b) => normalize(a) === normalize(b),
    timeout: 1200,
    maxEditLength: 5000,
  });
  if (!diffs) throw new Error("差异较多，请分段对比");
  let add = 0,
    remove = 0;
  const lines = diffs.map((part) => {
    if (part.added) add += part.count;
    if (part.removed) remove += part.count;
    return part.value
      .map((line) => (part.added ? "+ " : part.removed ? "- " : "  ") + line)
      .join("\n");
  });
  return {
    value: lines.join("\n"),
    detail: add || remove ? `新增 ${add} 行 · 删除 ${remove} 行` : "两份文本相同",
  };
}
