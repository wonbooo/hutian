import { z } from "zod";
import { categories, permissions, publishIcons } from "@/lib/market";
import { maxPackageBytes, publishSchema, version } from "./market";

const path = z.string().regex(/^(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)+$/);
const schema = z
  .object({
    format: z.literal("hutian/1"),
    name: z.string(),
    description: z.string(),
    category: z.enum(categories).default("工具"),
    icon: z.enum(publishIcons).default("cube"),
    version,
    kind: z.enum(["html", "node"]),
    entry: path,
    permissions: z.array(z.enum(permissions)).max(3).default([]),
    files: z.record(path, z.string()),
  })
  .strict();
export function parsePackage(text: string) {
  if (new TextEncoder().encode(text).length > maxPackageBytes) throw Error("软件包不能超过 1 MB");
  const parsed = schema.safeParse(JSON.parse(text));
  if (!parsed.success) throw Error("无效的 hutian/1 清单，请检查入口、权限和文件名");
  const { entry, files, format: _, ...meta } = parsed.data;
  const read = (name: string) => {
    const file = files[name];
    if (!Object.hasOwn(files, name) || typeof file !== "string") throw Error(`缺少文件 ${name}`);
    return file;
  };
  if (Object.keys(files).length > 128) throw Error("每包最多 128 个文件");
  let bytes = 0;
  const content =
    meta.kind === "html"
      ? read(entry).replace(
          /(?:\/\*\s*)?\{\{file:([\w./-]+)\}\}(?:\s*\*\/)?/g,
          (_, key: string) => {
            const body = read(key);
            bytes += body.length;
            if (bytes > maxPackageBytes) throw Error("文件展开后超过 1 MB");
            return body;
          },
        )
      : read(entry);
  return publishSchema.parse({ ...meta, filename: entry, content, url: "", isPublic: false });
}
