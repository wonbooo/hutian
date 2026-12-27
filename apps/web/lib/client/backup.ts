import { z } from "zod";
import { preferencesSchema } from "@/lib/hub";
import { flowKey, profileKey, shortcutKey, starKey, workspaceKey } from "@/lib/tools/preferences";
import { documentsBackup } from "@/lib/validation/backup";
import { api } from "./api";
import { downloadFile, fileName } from "./files";
import { entries, type LocalFile, modifyFiles } from "./storage";

const keys = (viewer: string) => ({
  profile: profileKey(viewer),
  workspace: workspaceKey(viewer),
  shortcuts: shortcutKey(viewer),
  powertoys: starKey(viewer, "powertoys"),
  devtoys: starKey(viewer, "devtoys"),
  flows: flowKey(viewer),
});
export function preferences(viewer: string) {
  const items = Object.entries(keys(viewer))
    .map(([name, key]) => [name, localStorage.getItem(key)])
    .filter(([, v]) => v != null);
  return preferencesSchema.parse(Object.fromEntries(items));
}
export function restorePreferences(viewer: string, raw: unknown) {
  const data = preferencesSchema.parse(raw);
  const before = preferences(viewer);
  function replace(next: typeof data) {
    for (const [field, key] of Object.entries(keys(viewer))) {
      const value = next[field as keyof typeof next];
      if (value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  }
  try {
    replace(data);
  } catch (error) {
    replace(before);
    throw error;
  }
}
const manifest = z.object({
  format: z.literal("hutian-backup/1"),
  preferences: preferencesSchema,
  documents: documentsBackup.optional(),
  files: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        parent: z.string().max(80),
        name: z.string().max(255),
        type: z.string().max(255),
        time: z.number(),
        folder: z.boolean(),
      }),
    )
    .max(4000),
});
const max = 100 * 1024 * 1024;
export async function backup(viewer: string, includeDocuments = false) {
  const { zipSync, strToU8 } = await import("fflate");
  const rows = (await entries(viewer)).filter((row) => !row.deleted);
  if (rows.reduce((n, row) => n + row.file.size, 0) > max)
    throw Error("文件超过 100 MB，请分批导出");
  const meta = manifest.parse({
    format: "hutian-backup/1",
    preferences: preferences(viewer),
    documents: includeDocuments ? await api("backup", undefined, viewer) : undefined,
    files: rows.map(({ id, parent, file, folder }) => ({
      id,
      parent: parent ?? "",
      name: file.name,
      type: file.type,
      time: file.lastModified,
      folder: !!folder,
    })),
  });
  const archive: Record<string, Uint8Array> = { "manifest.json": strToU8(JSON.stringify(meta)) };
  for (const [i, row] of rows.entries())
    archive[String(i)] = new Uint8Array(await row.file.arrayBuffer());
  const bytes = zipSync(archive, { level: 0 });
  downloadFile(
    new File([Uint8Array.from(bytes)], `hutian-${new Date().toISOString().slice(0, 10)}.zip`, {
      type: "application/zip",
    }),
  );
}
export async function unpack(file: File, viewer: string) {
  if (file.size > max + 8 * 1024 * 1024) throw Error("备份文件太大");
  const { unzipSync, strFromU8 } = await import("fflate");
  const names = new Set<string>();
  let total = 0;
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (row) => {
      total += row.originalSize;
      if (
        row.compression !== 0 ||
        row.size !== row.originalSize ||
        total > max + 6 * 1024 * 1024 ||
        names.size > 4000 ||
        names.has(row.name) ||
        !/^(\d{1,4}|manifest\.json)$/.test(row.name)
      )
        throw Error("无效的壶天备份");
      names.add(row.name);
      return true;
    },
  });
  const raw = archive["manifest.json"];
  if (!raw || raw.length > 6 * 1024 * 1024) throw Error("缺少有效备份清单");
  const meta = manifest.parse(JSON.parse(strFromU8(raw)));
  const ids = new Map(meta.files.map((row) => [row.id, crypto.randomUUID()]));
  const folders = new Map(
    meta.files.filter((row) => row.folder).map((row) => [row.id, row.parent]),
  );
  if (ids.size !== meta.files.length) throw Error("重复的文件编号");
  const root = crypto.randomUUID();
  const imported: LocalFile[] = meta.files.map((row, i) => {
    let cursor = row.parent;
    for (let depth = 0; cursor; depth++) {
      if (depth > 128 || !folders.has(cursor)) throw Error("备份目录结构无效");
      cursor = folders.get(cursor) ?? "";
    }
    const bytes = archive[String(i)];
    if (!bytes || bytes.byteLength > 20 * 1024 * 1024) throw Error("无法读取备份内容");
    return {
      viewer,
      id: ids.get(row.id) ?? crypto.randomUUID(),
      folder: row.folder,
      parent: ids.get(row.parent) ?? root,
      file: new File([Uint8Array.from(bytes)], fileName(row.name), {
        type: row.type,
        lastModified: row.time,
      }),
    };
  });
  return {
    count: imported.length,
    documents: meta.documents?.length ?? 0,
    async apply() {
      if (meta.documents?.length) await api("backup", meta.documents, viewer);
      if (imported.length) {
        const folder = {
          viewer,
          id: root,
          folder: true,
          file: new File([], `恢复的文件 ${new Date().toISOString().slice(0, 10)}`),
        };
        await modifyFiles(viewer, (rows) => rows.concat(folder, imported));
      }
      restorePreferences(viewer, meta.preferences);
    },
  };
}
