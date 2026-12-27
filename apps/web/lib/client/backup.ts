import { z } from "zod";
import { preferencesSchema } from "@/lib/hub";
import { flowKey, profileKey, shortcutKey, starKey, workspaceKey } from "@/lib/tools/preferences";
import { documentsBackup } from "@/lib/validation/backup";
import { api } from "./api";
import { downloadFile, fileName } from "./files";
import { digest, entries, type LocalFile, modifyFiles } from "./storage";
import { seal, unseal } from "./vault";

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
  privateData: z
    .array(z.object({ app: z.string().regex(/^[a-z0-9-]{1,64}$/), value: z.string().max(131072) }))
    .optional(),
  writing: z
    .array(
      z.object({
        slot: z.string().regex(/^(?:pad:[0-2]|studio:editor|workbench:notebook(?:~\d{1,6})?)$/),
        value: z.string().max(2000000),
      }),
    )
    .max(128)
    .optional(),
  conversation: z.string().max(2000000).optional(),
  batch: z
    .object({
      index: z.number().int().positive(),
      count: z.number().int().positive(),
      id: z.string().uuid(),
    })
    .optional(),
  files: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        parent: z.string().max(80),
        name: z.string().max(255),
        type: z.string().max(255),
        time: z.number(),
        folder: z.boolean(),
        hash: z.string().optional(),
      }),
    )
    .max(4000),
});
const max = 100 * 1024 * 1024;
export function partition(rows: LocalFile[], limit = max) {
  const groups: LocalFile[][] = [];
  const folders = new Map(rows.filter((r) => r.folder).map((r) => [r.id, r]));
  let current = new Map<string, LocalFile>(),
    size = 0;
  for (const row of rows) {
    const path = [row];
    let cursor = row;
    while (cursor.parent) {
      const parent = folders.get(cursor.parent);
      if (!parent || path.length > 128) throw Error("目录层级异常");
      path.push(parent);
      cursor = parent;
    }
    if (
      size + row.file.size > limit ||
      current.size + path.filter((v) => !current.has(v.id)).length > 4000
    ) {
      groups.push([...current.values()]);
      current = new Map();
      size = 0;
    }
    for (const part of path.reverse()) current.set(part.id, part);
    size += row.file.size;
  }
  if (current.size || !groups.length) groups.push([...current.values()]);
  return groups;
}
export async function backup(
  viewer: string,
  includeDocuments = false,
  password = "",
  includePrivate = false,
) {
  const batches = partition((await entries(viewer)).filter((r) => !r.deleted));
  const id = crypto.randomUUID();
  const shared = {
    preferences: preferences(viewer),
    documents: includeDocuments ? await api("backup", undefined, viewer) : undefined,
    privateData: includePrivate
      ? Object.keys(localStorage)
          .filter((k) => k.startsWith(`hutian:sdk:${viewer}:`) && k.split(":").length === 4)
          .map((k) => ({ app: k.split(":")[3], value: localStorage.getItem(k) }))
      : undefined,
    writing: includePrivate
      ? Object.keys(localStorage).flatMap((key) => {
          const [, namespace, owner, item] = key.split(":");
          if (owner !== viewer || key !== `hutian:${namespace}:${viewer}:${item}`) return [];
          const slot = `${namespace}:${item}`;
          if (!/^(?:pad:[0-2]|studio:editor|workbench:notebook(?:~\d{1,6})?)$/.test(slot))
            return [];
          return [{ slot, value: localStorage.getItem(key) ?? "" }];
        })
      : undefined,
    conversation: includePrivate
      ? (localStorage.getItem(`hutian:freellm:${viewer}`) ?? undefined)
      : undefined,
  };
  return batches.map((rows, index) => ({
    key: `${id}-${index}`,
    size: rows.reduce((n, r) => n + r.file.size, 0),
    async save() {
      downloadFile(await this.build());
    },
    async build() {
      const { zipSync, strToU8 } = await import("fflate");
      const archive: Record<string, Uint8Array> = {};
      const hashes: string[] = [];
      for (const [i, row] of rows.entries()) {
        const data = await row.file.arrayBuffer();
        archive[String(i)] = new Uint8Array(data);
        hashes.push(await digest(data));
      }
      const meta = manifest.parse({
        format: "hutian-backup/1",
        ...shared,
        batch: { index: index + 1, count: batches.length, id },
        files: rows.map(({ id, parent, file, folder }, i) => ({
          hash: hashes[i],
          id,
          parent: parent ?? "",
          name: file.name,
          type: file.type,
          time: file.lastModified,
          folder: !!folder,
        })),
      });
      archive["manifest.json"] = strToU8(JSON.stringify(meta));
      if (archive["manifest.json"].length > 6 * 1024 * 1024)
        throw Error("清单太大，请先单独导出应用数据");
      const bytes = Uint8Array.from(zipSync(archive, { level: 0 }));
      const payload = password ? await seal(bytes.buffer, password) : bytes;
      const suffix =
        batches.length === 1 ? "" : `-${id.slice(0, 6)}-${index + 1}-of-${batches.length}`;
      return new File(
        [payload],
        `hutian-${new Date().toISOString().slice(0, 10)}${suffix}.${password ? "htb" : "zip"}`,
        { type: password ? "application/octet-stream" : "application/zip" },
      );
    },
  }));
}
export async function unpack(file: File, viewer: string, password = "") {
  if (file.size > max + 8 * 1024 * 1024) throw Error("备份文件太大");
  const { unzipSync, strFromU8 } = await import("fflate");
  const names = new Set<string>();
  let total = 0;
  const archive = unzipSync(new Uint8Array(await unseal(file, password)), {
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
  for (const [i, row] of meta.files.entries()) {
    const bytes = archive[String(i)];
    if (!bytes || (row.hash && (await digest(Uint8Array.from(bytes).buffer)) !== row.hash))
      throw Error("备份文件校验失败");
  }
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
    batch: meta.batch,
    hasPrivate: !!(meta.privateData?.length || meta.conversation || meta.writing?.length),
    preview: meta.files.slice(0, 4).map((r) => r.name),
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
      for (const row of meta.privateData ?? []) {
        const key = `hutian:sdk:${viewer}:${row.app}`;
        if (localStorage.getItem(key) === null) {
          const obj = z.record(z.string(), z.string()).parse(JSON.parse(row.value));
          localStorage.setItem(key, JSON.stringify(obj));
        }
      }
      for (const { slot, value } of meta.writing ?? []) {
        const [namespace, item] = slot.split(":");
        const key = `hutian:${namespace}:${viewer}:${item}`;
        if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      }
      if (meta.conversation && localStorage.getItem(`hutian:freellm:${viewer}`) === null)
        localStorage.setItem(`hutian:freellm:${viewer}`, meta.conversation);
      restorePreferences(viewer, meta.preferences);
    },
  };
}
