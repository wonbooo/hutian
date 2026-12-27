import { pinyin } from "pinyin-pro";

const aliases = new Map(
  Object.entries({
    坊市: "应用商店 应用市场 软件中心 安装 下载 store market",
    星图: "应用列表 启动台 launchpad",
    归墟: "回收站 垃圾桶 trash",
    收纳: "文件 文件管理器 资源管理器 files",
    札记: "笔记 文本编辑 记事本 notes",
    时辰: "日历 月历 calendar",
    专注时钟: "番茄钟 计时器 倒计时 pomodoro",
    截图标注: "截屏 屏幕截图 screenshot",
    文字提取: "文字识别 图片转文字 ocr",
    FreeLLM: "AI 助手 大模型 聊天 人工智能 chatgpt",
    设置: "偏好设置 settings",
    发布中心: "上架 注册服务 开发者",
    工作流: "流程 自动化 workflow",
    通知中心: "消息 通知",
    待办清单: "任务 todo 提醒事项",
  }),
);
const cache = new Map<string, string[]>();
function clean(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}
function index(name: string) {
  const previous = cache.get(name);
  if (previous) return previous;
  const entries = [name, ...(aliases.get(name)?.split(" ") ?? [])];
  const list = entries.flatMap((value) => {
    if (!/\p{Script=Han}/u.test(value)) return [clean(value)];
    const syllables = pinyin(value, { toneType: "none", type: "array" });
    return [clean(value), clean(syllables.join("")), clean(syllables.map((x) => x[0]).join(""))];
  });
  if (cache.size >= 1024) cache.clear();
  cache.set(name, list);
  return list;
}
function near(key: string, word: string) {
  if (key.includes(word)) return true;
  if (word.length < 3 || !/^[a-z0-9]+$/.test(word) || word.length > 64) return false;
  let pos = 0;
  for (const c of key) if (c === word[pos] && ++pos === word.length) return true;
  if (word.length < 4 || Math.abs(key.length - word.length) > 1) return false;
  let i = 0;
  while (i < key.length && key[i] === word[i]) i++;
  return (
    key.slice(i + Number(key.length >= word.length)) ===
    word.slice(i + Number(word.length >= key.length))
  );
}
export function searchMatch(name: string, extra: string, query: string) {
  if (!query.trim()) return true;
  const raw = clean([name, aliases.get(name), extra].join(" "));
  return query
    .trim()
    .split(/\s+/)
    .every((part) => {
      const word = clean(part);
      return raw.includes(word) || index(name).some((k) => near(k, word));
    });
}
