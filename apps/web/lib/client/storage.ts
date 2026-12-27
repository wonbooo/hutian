import type { Release } from "@/lib/market";
import { ServiceError } from "./api";

function openStorage(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("hutian", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("packages");
      const files = request.result.createObjectStore("files", { keyPath: "id" });
      files.createIndex("viewer", "viewer");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transactStore<T>(
  store: "packages" | "files",
  mode: IDBTransactionMode,
  task: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await openStorage();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = task(tx.objectStore(store));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? new Error("本机存储失败"));
    });
  } finally {
    db.close();
  }
}

export async function digest(data: ArrayBuffer) {
  if (!crypto.subtle) throw new Error("下载校验需要 HTTPS 或 localhost");
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(bytes, (item) => item.toString(16).padStart(2, "0")).join("");
}

export async function getPackage(viewer: string, id: string, release: Release) {
  const key = [viewer, id, release.digest];
  const cached: unknown = await transactStore("packages", "readonly", (store) =>
    store.get(key),
  ).catch(() => null);
  if (
    cached instanceof ArrayBuffer &&
    cached.byteLength === release.bytes &&
    (await digest(cached)) === release.digest
  )
    return cached;
  const response = await fetch(
    `/api/market/${encodeURIComponent(id)}?version=${encodeURIComponent(release.version)}`,
    { headers: { "X-Hutian-Viewer": viewer }, cache: "no-store" },
  );
  if (!response.ok) throw new ServiceError("下载失败，请刷新坊市后重试", response.status);
  const data = await response.arrayBuffer();
  if (data.byteLength !== release.bytes || (await digest(data)) !== release.digest)
    throw new Error("文件校验失败，已停止安装");
  // 隐私模式可能拒绝持久化，已校验的内容仍可用于本次运行。
  await transactStore("packages", "readwrite", (store) => store.put(data, key)).catch(
    () => undefined,
  );
  return data;
}

export function dropPackage(viewer: string, id: string, release: Release) {
  return transactStore("packages", "readwrite", (store) =>
    store.delete([viewer, id, release.digest]),
  ).catch(() => undefined);
}

export type LocalFile = {
  id: string;
  viewer: string;
  file: File;
  parent?: string;
  folder?: boolean;
  deleted?: boolean;
  received?: { id: string; revision: number; name: string; folder: string; digest: string };
};
export function entries(viewer: string): Promise<LocalFile[]> {
  return transactStore("files", "readonly", (store) => store.index("viewer").getAll(viewer));
}
export async function listFiles(viewer: string) {
  return (await entries(viewer)).filter((item) => !item.folder && !item.deleted);
}
export function addFile(viewer: string, file: File) {
  if (file.size > 20 * 1024 * 1024) throw Error("单个文件不能超过 20 MB");
  return transactStore("files", "readwrite", (store) =>
    store.add({ id: crypto.randomUUID(), viewer, file }),
  );
}
// 在同一事务内校验所有权与父目录，再提交整组变更。
export async function modifyFiles(viewer: string, change: (rows: LocalFile[]) => LocalFile[]) {
  const db = await openStorage();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      const store = tx.objectStore("files");
      const request = store.index("viewer").getAll(viewer);
      request.onsuccess = () => {
        try {
          const rows: LocalFile[] = request.result;
          const old = new Map(rows.map((row) => [row.id, row]));
          const next = change(rows);
          const kept = new Set(next.map((row) => row.id));
          for (const row of rows) if (!kept.has(row.id)) store.delete(row.id);
          for (const row of next) {
            if (!old.has(row.id)) store.add(row);
            else if (old.get(row.id) !== row) store.put(row);
          }
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
      tx.onabort = () => reject(tx.error ?? Error("文件保存失败"));
      tx.oncomplete = () => resolve();
    });
  } finally {
    db.close();
  }
}
export async function transferFiles(previous: string, next: string) {
  if (previous !== next)
    await modifyFiles(previous, (rows) => rows.map((row) => ({ ...row, viewer: next })));
}
