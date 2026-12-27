import type { ToolId } from "./catalog";

export type Field = {
  key: string;
  label: string;
  initial: string;
  choices?: readonly (readonly [string, string])[];
  type?: "check" | "number" | "text";
  min?: number;
  max?: number;
};
export type FormSpec = {
  sample: string;
  fields?: Field[];
  secondary?: { label: string; sample: string };
  generator?: boolean;
  help?: string;
  file?: string;
  extension?: string;
  placeholder?: string;
};
const choice = (
  key: string,
  label: string,
  choices: readonly (readonly [string, string])[],
  initial = choices[0]?.[0] ?? "",
): Field => ({ key, label, initial, choices });
const mode = (choices: readonly (readonly [string, string])[]) => choice("mode", "操作", choices);
const numeric = (key: string, label: string, initial: number, min: number, max: number): Field => ({
  key,
  label,
  type: "number",
  initial: String(initial),
  min,
  max,
});
const check = (key: string, label: string, initial = false): Field => ({
  key,
  label,
  type: "check",
  initial: initial ? "1" : "0",
});
const field = (key: string, label: string, initial: string): Field => ({
  key,
  label,
  type: "text",
  initial,
});
const codec = mode([
  ["encode", "编码"],
  ["decode", "解码"],
]);
const indent = mode([
  ["2", "缩进 2 格"],
  ["4", "缩进 4 格"],
  ["tab", "Tab 缩进"],
  ["min", "压缩"],
]);
const text = "你好，壶天 👋";
const fruits = '[{"name":"苹果","qty":3},{"name":"梨","qty":5}]';
const xml = '<book lang="zh"><title>月下泛舟</title><pages>128</pages></book>';
export const forms: Partial<Record<ToolId, FormSpec>> = {
  json: {
    sample: '{"name":"壶天","tools":["JSON","Base64"],"ready":true}',
    fields: [indent, check("sort", "按键名排序")],
    extension: "json",
  },
  sql: {
    sample:
      "select u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id group by u.name having count(o.id) > 1 order by orders desc;",
    fields: [
      choice("dialect", "方言", [
        ["sql", "通用 SQL"],
        ["mysql", "MySQL"],
        ["postgresql", "PostgreSQL"],
        ["sqlite", "SQLite"],
        ["transactsql", "SQL Server"],
        ["plsql", "PL/SQL"],
        ["bigquery", "BigQuery"],
      ]),
      choice("keywords", "关键字", [
        ["upper", "大写"],
        ["lower", "小写"],
        ["preserve", "保留原样"],
      ]),
      numeric("indent", "缩进", 2, 1, 8),
    ],
    extension: "sql",
    help: "仅在本地排版，不连接数据库。",
  },
  xml: {
    sample: xml,
    fields: [indent],
    extension: "xml",
    help: "保留文本内容。仅支持不含外部实体和 DTD 的 XML。",
  },
  yaml: {
    sample: '{"app":"壶天","version":"1.0.0","ports":[3000,8080]}',
    fields: [
      mode([
        ["encode", "JSON → YAML"],
        ["decode", "YAML → JSON"],
      ]),
    ],
    extension: "yaml",
  },
  csv: {
    sample: fruits,
    fields: [
      mode([
        ["encode", "JSON → 表格"],
        ["decode", "表格 → JSON"],
      ]),
      choice("separator", "分隔符", [
        [",", "逗号 CSV"],
        ["\t", "制表符 TSV"],
        [";", "分号"],
      ]),
      check("safe", "防公式注入", true),
    ],
    extension: "csv",
    help: "JSON 需要对象数组，表格首行应为唯一列名，导入时保留前导零。",
  },
  timestamp: {
    sample: "1735689600000",
    fields: [
      mode([
        ["auto", "自动识别"],
        ["second", "Unix 秒"],
        ["ms", "Unix 毫秒"],
        ["date", "日期时间"],
      ]),
    ],
    help: "支持 Unix 秒、毫秒和 ISO 日期。无时区的日期时间按当前设备时区解析。",
  },
  radix: {
    sample: "FF",
    fields: [numeric("from", "原进制", 16, 2, 36), numeric("to", "目标进制", 10, 2, 36)],
    help: "输入正负整数，支持大整数和常见的 0x、0b、0o 前缀。",
  },
  cron: {
    sample: "0 9 * * 1-5",
    fields: [
      choice("zone", "时区", [
        ["local", "本地时区"],
        ["Asia/Shanghai", "中国标准时间"],
        ["UTC", "UTC"],
        ["America/New_York", "纽约"],
        ["Europe/London", "伦敦"],
      ]),
      numeric("count", "预览次数", 5, 1, 30),
    ],
    help: "使用 5 段或含秒的 6 段表达式。仅预览时间，不创建计划任务。",
  },
  base64: {
    sample: text,
    fields: [
      codec,
      choice("format", "字母表", [
        ["base64", "Base64"],
        ["url", "Base64URL"],
      ]),
    ],
  },
  html: { sample: '<span title="示例">湖 & 山</span>', fields: [codec] },
  url: {
    sample: "湖上月 & day=1",
    fields: [
      codec,
      choice("format", "范围", [
        ["component", "参数值"],
        ["uri", "完整 URL"],
        ["form", "表单字段"],
      ]),
    ],
  },
  escape: {
    sample: '他说 "你好"。\n第二行 🌙',
    fields: [
      mode([
        ["encode", "JSON 转义"],
        ["unicode", "Unicode 转义"],
        ["decode", "反转义"],
      ]),
    ],
  },
  gzip: {
    sample: "壶天桌面 · ".repeat(20),
    fields: [
      mode([
        ["encode", "压缩 → Base64"],
        ["decode", "Base64 → 解压"],
      ]),
    ],
  },
  jwt: {
    sample:
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJodXRpYW4iLCJpYXQiOjE3MzU2ODk2MDAsImV4cCI6MTc2NzIyNTYwMH0.example",
    help: "仅解码展示，不验证签名。请勿根据此处显示的声明授予权限。",
    extension: "json",
  },
  certificate: {
    sample: "",
    file: ".crt,.cer,.der,.pem",
    placeholder: "粘贴 PEM 或 Base64 格式的公钥证书，或选择 DER / CRT 文件。",
    help: "显示 X.509 证书信息，不验证信任链。请勿导入私钥。",
  },
  hash: {
    sample: text,
    fields: [
      choice("algorithm", "算法", [
        ["SHA-256", "SHA-256"],
        ["SHA-384", "SHA-384"],
        ["SHA-512", "SHA-512"],
      ]),
      check("upper", "大写输出"),
      field("compare", "对照摘要", ""),
    ],
    file: "*",
    help: "可输入文本或选择单个文件计算摘要，文件在本机读取。",
  },
  regex: {
    sample: "发票 INV-2025-001，收据 INV-2026-002",
    fields: [
      field("pattern", "表达式", "INV-(\\d{4})-(\\d+)"),
      field("flags", "修饰符", "g"),
      mode([
        ["match", "匹配"],
        ["replace", "替换"],
      ]),
      field("replacement", "替换为", "订单-$2"),
    ],
    help: "使用 JavaScript 正则语法，无需两端斜线。替换支持 $1、$2 等捕获组。",
  },
  jsonpath: {
    sample: fruits,
    fields: [field("path", "查询路径", "$[*].name")],
    extension: "json",
    help: "支持通配、下标、切片与条件过滤。示例 $[?@.qty > 3].name",
  },
  diff: {
    sample: "春水初生\n山有木兮\n明月入怀",
    secondary: { label: "修改后", sample: "春水初生\n山间晚风\n明月入怀\n一叶轻舟" },
    fields: [check("trim", "忽略行首尾空格"), check("case", "忽略大小写")],
  },
  lists: {
    sample: "上海\n北京\n西安",
    secondary: { label: "列表 B", sample: "北京\n武汉\n西安" },
    fields: [
      mode([
        ["both", "交集"],
        ["all", "并集"],
        ["left", "仅 A"],
        ["right", "仅 B"],
        ["xor", "对称差集"],
      ]),
      check("case", "忽略大小写"),
    ],
  },
  text: {
    sample: "Hutian Studio\nHello World\nHello World\n  风吹麦浪  ",
    fields: [
      mode([
        ["analyze", "字数统计"],
        ["dedupe", "按行去重"],
        ["sort", "正序"],
        ["reverse", "倒序"],
        ["trim", "清理空格和空行"],
        ["upper", "大写"],
        ["lower", "小写"],
        ["snake", "下划线命名"],
        ["camel", "小驼峰命名"],
        ["kebab", "短横线命名"],
        ["slug", "全角转半角"],
      ]),
    ],
  },
  xsd: {
    sample: "<price>42</price>",
    secondary: {
      label: "XSD 架构（可选）",
      sample:
        '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">\n  <xs:element name="price" type="xs:integer"/>\n</xs:schema>',
    },
    help: "支持本地 XML / XSD 文本，不加载外部文件和 DTD。",
  },
  uuid: {
    sample: "",
    generator: true,
    fields: [
      numeric("count", "数量", 5, 1, 500),
      check("upper", "大写"),
      check("compact", "去掉连字符"),
    ],
  },
  password: {
    sample: "",
    generator: true,
    fields: [
      numeric("length", "长度", 20, 4, 256),
      numeric("count", "数量", 1, 1, 100),
      check("lower", "小写", true),
      check("upper", "大写", true),
      check("digits", "数字", true),
      check("symbols", "符号", true),
      check("avoid", "排除易混字符", true),
    ],
    help: "使用浏览器随机源生成。关闭窗口后不保留密码，请按需复制。",
  },
  lorem: {
    sample: "",
    generator: true,
    fields: [
      choice("lang", "语言", [
        ["zh", "中文"],
        ["en", "Lorem ipsum"],
      ]),
      numeric("count", "段落", 3, 1, 50),
      numeric("size", "每段句数", 4, 1, 12),
    ],
  },
  paste: {
    sample: fruits,
    fields: [
      mode([
        ["plain", "纯文本"],
        ["trim", "清理空行"],
        ["join", "合并为一行"],
        ["json", "转换为 JSON"],
        ["markdown", "Markdown 表格"],
        ["quote", "引用块"],
        ["code", "代码块"],
        ["csv", "CSV 表格"],
      ]),
    ],
    help: "点击粘贴或按 Ctrl / ⌘ + V 输入纯文本。支持 JSON 对象数组、CSV 或从表格复制的制表符文本。",
  },
};
export const defaults = (spec: FormSpec) =>
  Object.fromEntries((spec.fields ?? []).map((f) => [f.key, f.initial]));
export type Options = Record<string, string>;
export type Job = { id: ToolId; input: string; second: string; options: Options; file?: File };
export type Output = {
  value: string;
  detail?: string;
  table?: string[][];
  marks?: [number, number][];
  info?: string;
};
