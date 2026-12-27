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

export type LocalFile = { id: string; viewer: string; file: File };
export function listFiles(viewer: string): Promise<LocalFile[]> {
  return transactStore("files", "readonly", (store) => store.index("viewer").getAll(viewer));
}
export function addFile(viewer: string, file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error("单个文件不能超过 20 MB");
  return transactStore("files", "readwrite", (store) =>
    store.add({ id: crypto.randomUUID(), viewer, file }),
  );
}
export function removeFile(id: string) {
  return transactStore("files", "readwrite", (store) => store.delete(id));
}

export async function transferFiles(previous: string, next: string) {
  const files = await listFiles(previous);
  await Promise.all(
    files.map((item) =>
      transactStore("files", "readwrite", (store) => store.put({ ...item, viewer: next })),
    ),
  );
}
