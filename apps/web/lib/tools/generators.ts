import type { Job, Options } from "./forms";
import { integer } from "./text";

function index(size: number) {
  const limit = 256 - (256 % size);
  const b = new Uint8Array(1);
  do {
    crypto.getRandomValues(b);
  } while ((b[0] ?? 256) >= limit);
  return (b[0] ?? 0) % size;
}
function pick(source: string) {
  return source.charAt(index(source.length));
}
export function password(o: Options) {
  const groups = Object.entries({
    lower: "abcdefghijklmnopqrstuvwxyz",
    upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    digits: "0123456789",
    symbols: "!@#$%&*+-=?_.,:;()[]{}",
  })
    .filter(([key]) => o[key] === "1")
    .map(([, s]) => (o.avoid === "1" ? s.replace(/[ilIoO01]/g, "") : s));
  if (!groups.length) throw new Error("至少选择一类字符");
  const chars = groups.join("");
  const size = integer(o.length, 4, 256);
  const result = groups.map(pick);
  while (result.length < size) result.push(pick(chars));
  for (let i = size - 1; i > 0; i--) {
    const j = index(i + 1);
    const tmp = result[j] ?? "";
    result[j] = result[i] ?? "";
    result[i] = tmp;
  }
  return result.join("");
}
const chinese = [
  "山间起了薄雾，湖水倒映远处的灯。",
  "纸鸢掠过山脊，风把云吹向西边。",
  "推开窗，松枝上落着细雨。",
  "沿着石阶向上走，可以看见整座城。",
  "渡口停着一叶小舟。",
  "日落后，长街上的铺子次第亮起灯火。",
  "一卷书，一壶茶，足以消磨午后时光。",
  "月色明亮，桥下有鱼游过。",
];
const english = [
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
  "Sed posuere lectus in urna feugiat, ut viverra arcu luctus.",
  "Pellentesque vitae tellus eu nunc porttitor scelerisque.",
  "Nullam dignissim urna nec turpis egestas, et laoreet odio pretium.",
  "Maecenas consequat felis vel mauris tincidunt tempor.",
  "Aliquam non nisl sed velit condimentum ullamcorper.",
];
export function generate({ id, options: o }: Job) {
  const count = integer(o.count, 1, id === "lorem" ? 50 : id === "uuid" ? 500 : 100);
  const values = Array.from({ length: count }, (_, i) => {
    if (id === "password") return password(o);
    if (id === "uuid") {
      const value =
        o.compact === "1" ? crypto.randomUUID().replaceAll("-", "") : crypto.randomUUID();
      return o.upper === "1" ? value.toUpperCase() : value;
    }
    const source = o.lang === "en" ? english : chinese;
    return Array.from(
      { length: integer(o.size, 1, 12) },
      (_, j) => source[(i + j) % source.length],
    ).join(o.lang === "en" ? " " : "");
  });
  return { value: values.join(id === "lorem" ? "\n\n" : "\n") };
}
export function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
}
export async function hashData({ options: o, input, file }: Job) {
  const bytes = file ? await file.arrayBuffer() : new TextEncoder().encode(input);
  const digest = hex(await crypto.subtle.digest(o.algorithm ?? "SHA-256", bytes));
  const compare = o.compare?.replace(/\s+/g, "").toLowerCase();
  return {
    value: o.upper === "1" ? digest.toUpperCase() : digest,
    detail: `${bytes.byteLength.toLocaleString()} 字节`,
    info: compare ? (compare === digest ? "摘要一致" : "摘要不一致") : undefined,
  };
}
