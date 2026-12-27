import { searchMatch } from "../search";
export type ToolboxId = "devtoys" | "powertoys";
export function isToolbox(id: string): id is ToolboxId {
  return id === "devtoys" || id === "powertoys";
}

function entry<const T extends string>(
  id: T,
  group: string,
  name: string,
  hint: string,
  aliases = "",
) {
  return { id, group, name, hint, aliases };
}

// 只包含检索元数据，解析器、图像引擎和识别模型均在打开对应工具后加载。
export const developerTools = [
  entry("json", "格式化", "JSON 格式化", "美化、压缩与校验 JSON", "json formatter minify"),
  entry("sql", "格式化", "SQL 格式化", "按数据库方言排版语句", "mysql postgres sqlite sql server"),
  entry("xml", "格式化", "XML 格式化", "缩进标签或紧凑输出", "xml formatter"),
  entry("timestamp", "转换", "时间戳转换", "Unix 秒、毫秒与本地时间", "date unix timestamp 日期"),
  entry("radix", "转换", "进制转换", "在 2 至 36 进制间换算", "base hex binary 八进制 整数"),
  entry("yaml", "转换", "JSON ↔ YAML", "双向转换配置文件", "yml yaml"),
  entry("csv", "转换", "JSON ↔ CSV", "表格预览与数据导出", "表格 excel tsv"),
  entry("cron", "转换", "Cron 解析", "查看计划说明与下次执行时间", "定时任务 cron 表达式"),
  entry("base64", "编码与解码", "Base64 文本", "Unicode 文本编码与还原", "base64url"),
  entry("url", "编码与解码", "URL 编解码", "处理网址、路径和查询参数", "uri percent 百分号"),
  entry("html", "编码与解码", "HTML 实体", "转义和还原特殊字符", "html entities"),
  entry("escape", "编码与解码", "字符串转义", "JSON 字符串与 Unicode 转义", "unescape escape"),
  entry("jwt", "编码与解码", "JWT 查看器", "读取头部、载荷与有效期", "token decode"),
  entry("gzip", "编码与解码", "Gzip 文本", "压缩为 Base64 或解压还原", "gzip 解压"),
  entry(
    "certificate",
    "编码与解码",
    "证书查看器",
    "解析 X.509 公钥证书",
    "pem crt der certificate",
  ),
  entry("qr", "编码与解码", "二维码", "生成二维码或从图片识别", "qr code 扫码"),
  entry("image64", "编码与解码", "Base64 图片", "图片与 Data URL 互转", "base64 image"),
  entry("diff", "文本", "文本对比", "按行标出新增与删除", "diff 比较 差异"),
  entry("lists", "文本", "列表对比", "求交集、并集和差集", "list comparer"),
  entry("text", "文本", "文本处理", "字数统计、去重、排序和大小写", "分析 utilities 字符 count"),
  entry("markdown", "文本", "Markdown 预览", "实时排版标题、列表和表格", "md gfm"),
  entry("uuid", "生成器", "UUID 生成器", "批量生成随机 UUID v4", "guid"),
  entry("password", "生成器", "密码生成器", "设置长度与字符范围", "password 随机口令"),
  entry(
    "hash",
    "生成器",
    "哈希校验",
    "计算文本或文件的 SHA 摘要",
    "hash sha256 sha384 sha512 校验和",
  ),
  entry("lorem", "生成器", "占位文本", "生成中英文排版样例", "lorem ipsum"),
  entry("regex", "测试", "正则测试", "实时匹配、捕获组与替换", "regex regexp 正则表达式"),
  entry("jsonpath", "测试", "JSONPath 查询", "按路径提取 JSON 数据", "json path"),
  entry("xsd", "测试", "XML / XSD 校验", "检查 XML 结构与本地架构", "schema validation"),
  entry("convert", "图像", "图片格式转换", "批量导出 PNG、JPEG 或 WebP", "jpg 转换器"),
  entry("vision", "图像", "色觉模拟", "预览图片在不同色觉下的效果", "色盲 色弱 accessibility"),
] as const;
export const efficiencyTools = [
  entry("zones", "桌面与窗口", "窗口分区", "双栏、三栏与网格排列", "FancyZones 平铺 分屏 布局"),
  entry("pin", "桌面与窗口", "窗口置顶", "让壶天窗口保持在上层", "Always On Top 固定"),
  entry("workspace", "桌面与窗口", "工作区", "保存并恢复一组窗口布局", "Workspaces 启动"),
  entry("awake", "桌面与窗口", "保持唤醒", "临时阻止屏幕自动熄灭", "Awake 常亮"),
  entry("rename", "文件与图像", "批量重命名", "预览替换、编号并打包副本", "PowerRename 批量改名"),
  entry("resize", "文件与图像", "图片缩放", "批量调整尺寸、格式与质量", "Image Resizer 压缩"),
  entry("peek", "文件与图像", "文件速览", "查看文本、图像和媒体文件", "peek 预览"),
  entry(
    "picker",
    "屏幕工具",
    "屏幕取色",
    "吸取屏幕或图片上的颜色",
    "color picker 拾色器 HEX RGB HSL",
  ),
  entry("ruler", "屏幕工具", "屏幕标尺", "在截图上拖动测量像素", "Screen Ruler 距离"),
  entry("ocr", "屏幕工具", "文字提取", "从截图、图片识别中英文", "ocr Text Extractor 提取文字"),
  entry("annotate", "屏幕工具", "截图标注", "裁剪、画笔、方框与箭头", "ZoomIt 涂鸦 批注 crop"),
  entry("mouse", "屏幕工具", "鼠标聚光灯", "定位指针、十字线或点击高亮", "mouse utilities 演示"),
  entry(
    "paste",
    "剪贴板与快捷键",
    "高级粘贴",
    "纯文本、Markdown 和 JSON",
    "Advanced Paste 剪贴板格式",
  ),
  entry(
    "shortcuts",
    "剪贴板与快捷键",
    "快捷键指南",
    "搜索命令、切换与排列窗口",
    "Shortcut Guide Run 命令面板",
  ),
] as const;

export type Tool = (typeof developerTools)[number] | (typeof efficiencyTools)[number];
export type ToolId = Tool["id"];
export const bySuite: Record<ToolboxId, readonly Tool[]> = {
  devtoys: developerTools,
  powertoys: efficiencyTools,
};
export const suites: ToolboxId[] = ["devtoys", "powertoys"];

export function searchTools(tools: readonly Tool[], query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  function score(tool: Tool) {
    const name = tool.name.toLowerCase();
    return terms.reduce(
      (sum, word) =>
        sum +
        (name === word
          ? 0
          : name.startsWith(word)
            ? 1
            : name.includes(word)
              ? 2
              : tool.aliases.toLowerCase().includes(word)
                ? 3
                : 4),
      0,
    );
  }
  return tools
    .filter((t) => searchMatch(t.name, [t.aliases, t.group, t.hint].join(" "), query))
    .sort((a, b) => score(a) - score(b));
}
export function detectText(value: string): ToolId[] {
  const text = value.trim();
  if (!text) return [];
  if (/^[[{]/.test(text)) {
    if (text.length > 65536)
      return text.startsWith("[") ? ["json", "csv", "jsonpath"] : ["json", "yaml", "jsonpath"];
    try {
      const result = JSON.parse(text);
      return Array.isArray(result) ? ["json", "csv", "jsonpath"] : ["json", "yaml", "jsonpath"];
    } catch {
      return ["json"];
    }
  }
  if (/^-----BEGIN CERTIFICATE-----/.test(text)) return ["certificate"];
  if (/^data:image\//i.test(text)) return ["image64"];
  if (/^[\w-]+\.[\w-]+\.[\w-]*$/.test(text) && text.startsWith("eyJ")) return ["jwt"];
  if (/^-?(\d{10}|\d{13})$/.test(text)) return ["timestamp"];
  if (/^(select|with|insert|update|alter|delete|create|drop)\b/i.test(text)) return ["sql"];
  if (/^<\??[\w:_-]+[^>]*>/.test(text)) return ["xml", "html"];
  if (/^(?:https?:\/\/)|%[0-9a-f]{2}/i.test(text)) return ["url", "qr"];
  if (/^[a-z0-9+/\-_]{8,}={0,2}$/i.test(text) && text.length % 4 === 0) return ["base64"];
  if (/^#{1,6} |^[-*] /m.test(text)) return ["markdown"];
  if (/^[^\n,]+,[^\n]+\n/.test(text)) return ["csv"];
  if (/^[\w-]+:\s/m.test(text)) return ["yaml"];
  return ["text", "base64", "hash"];
}
