import type { LocalFile } from "./storage";
export type FileCommand =
  | { type: "add"; files: File[]; folder?: boolean }
  | { type: "rename"; id: string; name: string }
  | { type: "copy" | "move" | "trash" | "delete" | "restore"; ids: string[] };

export function fileName(name: string) {
  const clean = name.trim();
  if (!clean || clean.length > 255 || [".", ".."].includes(clean) || /[\\/\0]/.test(clean))
    throw Error("请输入有效的文件名");
  return clean;
}
function renamed(file: File, name: string) {
  return new File([file], fileName(name), { type: file.type, lastModified: file.lastModified });
}
export function family(rows: LocalFile[], ids: string[]) {
  const selected = new Set(ids);
  const children = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.parent) continue;
    const list = children.get(row.parent) ?? [];
    list.push(row.id);
    children.set(row.parent, list);
  }
  for (const id of selected) for (const child of children.get(id) ?? []) selected.add(child);
  return selected;
}
export function applyFiles(
  rows: LocalFile[],
  viewer: string,
  parent: string,
  command: FileCommand,
) {
  if (parent && !rows.some((r) => r.id === parent && r.folder && !r.deleted))
    throw Error("目标目录已不存在，请返回根目录");
  if (command.type === "add") {
    const added = command.files.map((file) => {
      fileName(file.name);
      if (file.size > 20 * 1024 * 1024) throw Error("单个文件不能超过 20 MB");
      return { viewer, file, parent, folder: !!command.folder, id: crypto.randomUUID() };
    });
    return rows.concat(added);
  }
  if (command.type === "rename")
    return rows.map((row) =>
      row.id === command.id ? { ...row, file: renamed(row.file, command.name) } : row,
    );
  const selected = family(rows, command.ids);
  if ((command.type === "copy" || command.type === "move") && selected.has(parent))
    throw Error("无法将文件夹放入自身或子目录");
  if (command.type === "delete") return rows.filter((row) => !row.deleted || !selected.has(row.id));
  if (command.type === "copy") {
    const ids = new Map([...selected].map((id) => [id, crypto.randomUUID()]));
    return rows.concat(
      rows
        .filter((row) => selected.has(row.id) && !row.deleted)
        .map((row) => {
          const nested = ids.get(row.parent ?? "");
          return {
            ...row,
            received: undefined,
            id: ids.get(row.id) ?? crypto.randomUUID(),
            parent: nested ?? parent,
            file:
              !nested && parent === (row.parent ?? "")
                ? renamed(row.file, `副本 ${row.file.name}`)
                : row.file,
          };
        }),
    );
  }
  return rows.map((row) => {
    if (!selected.has(row.id)) return row;
    if (command.type === "move")
      return !row.deleted && !selected.has(row.parent || "") ? { ...row, parent } : row;
    if (command.type === "restore")
      return {
        ...row,
        deleted: false,
        parent:
          row.parent &&
          rows.some(
            (other) => other.id === row.parent && (!other.deleted || selected.has(other.id)),
          )
            ? row.parent
            : "",
      };
    return row.deleted ? row : { ...row, deleted: true };
  });
}
export function downloadFile(file: File) {
  const link = document.createElement("a");
  link.download = file.name;
  link.href = URL.createObjectURL(file);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export async function archiveFiles(rows: LocalFile[], ids: string[]) {
  const chosen = family(rows, ids);
  const files = rows.filter((row) => chosen.has(row.id) && !row.deleted);
  if (files.reduce((size, item) => size + item.file.size, 0) > 100 * 1024 * 1024)
    throw Error("每次压缩最多 100 MB");
  const { zipSync } = await import("fflate");
  const archive: Record<string, Uint8Array> = Object.create(null);
  const paths = new Map<string, string>();
  const byId = new Map(files.map((row) => [row.id, row]));
  function addPath(row: LocalFile): string {
    const old = paths.get(row.id);
    if (old) return old;
    const parent = byId.get(row.parent ?? "");
    const base = parent ? addPath(parent) : "";
    const name = fileName(row.file.name) + (row.folder ? "/" : "");
    let path = base + name;
    let n = 1;
    while (path in archive) path = `${base}(${++n}) ${name}`;
    archive[path] = new Uint8Array();
    paths.set(row.id, path);
    return path;
  }
  for (const row of files) archive[addPath(row)] = new Uint8Array(await row.file.arrayBuffer());
  downloadFile(
    new File([Uint8Array.from(zipSync(archive, { level: 1 }))], "收纳.zip", {
      type: "application/zip",
    }),
  );
}
