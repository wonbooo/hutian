import type { Job, Options, Output } from "./forms";
import { integer, textActions } from "./text";

const unsafeNumber = "该数值超出安全整数范围，请把长编号改为字符串再转换";
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// 在支持 JSON source text access 的浏览器中原样保留数字字面量，避免格式化时改变订单号。
function parseJson(input: string, options?: Options): unknown {
  return JSON.parse(input, (_key: string, value: unknown, context?: { source?: string }) => {
    if (typeof value === "number") {
      if (options && context?.source && "rawJSON" in JSON && typeof JSON.rawJSON === "function")
        return JSON.rawJSON(context.source);
      if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
        throw new Error(unsafeNumber);
    }
    if (record(value) && options?.sort === "1")
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, value[key]]),
      );
    return value;
  });
}

const pretty = (value: unknown) => JSON.stringify(value, null, 2);
export function jsonFormat(input: string, o: Options) {
  const indent = o.mode === "min" ? 0 : o.mode === "tab" ? "\t" : o.mode === "4" ? 4 : 2;
  return { value: JSON.stringify(parseJson(input, o), null, indent), detail: "JSON 校验通过" };
}
export async function jsonQuery(input: string, o: Options) {
  const query = o.path?.trim();
  if (!query?.startsWith("$") || query.length > 2048)
    throw new Error("请填写以 $ 开头的 JSONPath 路径");
  const { JsonPathEval } = await import("@jsonjoy.com/json-path");
  const items = JsonPathEval.run(query, parseJson(input)).map((item) => item.data);
  return { value: pretty(items), detail: `命中 ${items.length} 项` };
}

export async function yamlConvert(input: string, o: Options) {
  const yaml = await import("yaml");
  if (o.mode !== "decode") return { value: yaml.stringify(parseJson(input), { lineWidth: 0 }) };
  const doc = yaml.parseDocument(input, { schema: "core", intAsBigInt: true, uniqueKeys: true });
  const error = doc.errors[0] ?? doc.warnings[0];
  if (error) throw error;
  const data: unknown = doc.toJS({ maxAliasCount: 20, mapAsMap: true });
  let entries = 0;
  // JSON 只接受字符串键，并且没有非有限数及循环引用。
  const value = JSON.stringify(
    data,
    (_key: string, v: unknown) => {
      if (++entries > 150000) throw new Error("文档嵌套或引用过多，请分段转换");
      if (typeof v === "bigint") {
        if (!Number.isSafeInteger(Number(v))) throw new Error(unsafeNumber);
        return Number(v);
      }
      if (typeof v === "number" && !Number.isFinite(v)) throw new Error("JSON 不支持非有限数");
      if (v instanceof Map) {
        for (const key of v.keys())
          if (typeof key !== "string") throw new Error("请将 YAML 的键改为字符串");
        return Object.fromEntries(v);
      }
      return v;
    },
    2,
  );
  return { value };
}

function toTable(data: unknown) {
  if (!Array.isArray(data) || !data.length || !data.every(record))
    throw new Error("请提供非空 JSON 对象数组");
  const keys = new Set<string>();
  for (const row of data) {
    for (const k of Object.keys(row)) keys.add(k);
    if (keys.size > 512 || data.length * keys.size > 150000)
      throw new Error("表格超过 512 列或 15 万个单元格，请分批转换");
  }
  const head = Array.from(keys);
  const rows = data.map((row) =>
    head.map((key) => {
      const v: unknown = Object.hasOwn(row, key) ? row[key] : null;
      return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    }),
  );
  return [head, ...rows];
}
function validateTable(table: string[][]) {
  const labels = table[0];
  if (!labels?.length || labels.some((h) => !h.trim()) || new Set(labels).size !== labels.length)
    throw new Error("请使用唯一、非空的列名作为第一行");
  if (labels.length > 512 || labels.length * table.length > 150000)
    throw new Error("表格过大，请分批转换");
  const wrong = table.findIndex((row) => row.length !== labels.length);
  if (wrong >= 0) throw new Error(`第 ${wrong + 1} 行列数与第一行不一致`);
  return labels;
}
export async function tableConvert({ id, input, options: o }: Job): Promise<Output> {
  const mode = o.mode;
  const paste = id === "paste";
  if (paste) {
    if (mode === "plain") return { value: input };
    if (mode === "trim") return { value: textActions(input, "trim") };
    if (mode === "join") return { value: input.trim().replace(/\s+/g, " ") };
    if (mode === "quote")
      return {
        value: input
          .split(/\r?\n/)
          .map((v) => `> ${v}`)
          .join("\n"),
      };
    if (mode === "code") {
      let width = 3;
      for (const match of input.matchAll(/`{3,}/g)) width = Math.max(width, match[0].length + 1);
      const fence = "`".repeat(width);
      return { value: [fence, input, fence].join("\n") };
    }
  }
  const { default: papa } = await import("papaparse");
  const isJson = paste ? /^\s*[[{]/.test(input) : mode === "encode";
  let table: string[][];
  if (isJson) {
    const obj = parseJson(input);
    if (paste && mode === "json") return { value: pretty(obj) };
    table = toTable(paste && record(obj) ? [obj] : obj);
  } else {
    const delimiter = paste ? (input.includes("\t") ? "\t" : ",") : (o.separator ?? ",");
    const result = papa.parse<string[]>(input, { delimiter, skipEmptyLines: true });
    const error = result.errors[0];
    if (error) throw new Error(`表格解析失败 · ${error.message}`);
    table = result.data;
  }
  const labels = validateTable(table);
  const rows = table.slice(1);
  let value: string;
  if (mode === "decode" || mode === "json") {
    value = pretty(
      rows.map((row) => Object.fromEntries(labels.map((label, i) => [label, row[i]]))),
    );
  } else if (mode === "markdown") {
    const line = (cells: string[]) =>
      "| " +
      cells
        .map((v) => v.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replace(/\r?\n/g, "<br>"))
        .join(" | ") +
      " |";
    value = [line(labels), line(labels.map(() => "---")), ...rows.map(line)].join("\n");
  } else {
    value = papa.unparse(table, {
      delimiter: o.separator ?? ",",
      escapeFormulae: o.safe !== "0",
      newline: "\r\n",
    });
  }
  return {
    value,
    table: table.slice(0, 51).map((row) => row.slice(0, 16)),
    detail: `${rows.length} 行 × ${labels.length} 列${rows.length > 50 || labels.length > 16 ? " · 部分预览" : ""}`,
  };
}

export async function sqlFormat(input: string, o: Options) {
  const { format } = await import("sql-formatter");
  const lang = o.dialect;
  const language =
    lang === "mysql" ||
    lang === "postgresql" ||
    lang === "sqlite" ||
    lang === "transactsql" ||
    lang === "plsql" ||
    lang === "bigquery"
      ? lang
      : "sql";
  return {
    value: format(input, {
      language,
      keywordCase:
        o.keywords === "lower" ? "lower" : o.keywords === "preserve" ? "preserve" : "upper",
      tabWidth: integer(o.indent, 1, 8),
    }),
  };
}
export function checkXml(xml: string) {
  if (
    /<!\s*(?:DOCTYPE|ENTITY)\b|<\s*(?:[\w.-]+:)?(?:include|import|redefine)\b[^>]*\b(?:schemaLocation|href)\s*=|<\?xml-stylesheet\b/i.test(
      xml,
    )
  )
    throw new Error("此工具不支持 DTD、外部实体、样式表与外部架构引用");
}
export async function xmlFormat(input: string, o: Options) {
  checkXml(input);
  const { default: format } = await import("xml-formatter");
  return {
    value: format(input, {
      indentation: o.mode === "min" ? "" : o.mode === "tab" ? "\t" : o.mode === "4" ? "    " : "  ",
      collapseContent: true,
      lineSeparator: o.mode === "min" ? "" : "\n",
      strictMode: true,
      throwOnFailure: true,
    }),
  };
}

export async function cronPreview(input: string, o: Options, from = new Date()) {
  const expr = input.trim().replace(/\s+/g, " ");
  if (!/^[^ ]+( [^ ]+){4,5}$/.test(expr) || /\bH\b/.test(expr))
    throw new Error("请输入 5 段或 6 段 Cron 表达式，不含随机占位符");
  const tz = o.zone === "local" ? Intl.DateTimeFormat().resolvedOptions().timeZone : o.zone;
  const { CronExpressionParser } = await import("cron-parser");
  const parser = CronExpressionParser.parse(expr, { tz, currentDate: from });
  const format = new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "full",
    timeStyle: "medium",
    hourCycle: "h23",
    timeZone: tz,
  });
  const rows = Array.from({ length: integer(o.count, 1, 30) }, () =>
    format.format(parser.next().toDate()),
  );
  const { default: cronstrue } = await import("cronstrue/i18n");
  let detail = tz;
  try {
    detail = cronstrue.toString(expr, {
      locale: "zh_CN",
      use24HourTimeFormat: true,
      verbose: true,
    });
  } catch {
    /* 以 cron-parser 计算的时间为准 */
  }
  return { value: rows.join("\n"), detail, info: `下次执行时间 · ${tz}` };
}
