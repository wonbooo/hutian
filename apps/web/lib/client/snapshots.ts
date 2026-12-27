import { backup } from "./backup";
export type Snapshot = { date: number; viewer: string; id: string; reason: string; files: File[] };
async function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("hutian-snapshots", 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore("history", { keyPath: "id" });
      store.createIndex("viewer", "viewer");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function snapshots(viewer: string, add?: Snapshot, remove?: string) {
  const db = await open();
  try {
    return await new Promise<Snapshot[]>((resolve, reject) => {
      const tx = db.transaction("history", add || remove ? "readwrite" : "readonly");
      const store = tx.objectStore("history");
      const items = store.index("viewer").getAll(viewer);
      let next: Snapshot[] = [];
      items.onsuccess = () => {
        const rows: Snapshot[] = items.result;
        if (remove && rows.some((r) => r.id === remove)) store.delete(remove);
        if (add && add.viewer === viewer) {
          store.add(add);
          rows.push(add);
        }
        next = rows.filter((r) => r.id !== remove).sort((a, b) => b.date - a.date);
        if (add) for (const row of next.splice(3)) store.delete(row.id);
      };
      tx.oncomplete = () => resolve(next);
      tx.onabort = () => reject(tx.error ?? Error("本机快照写入失败"));
    });
  } finally {
    db.close();
  }
}
export const policyKey = (viewer: string) => `hutian:snapshots:${viewer}`;
export async function captureSnapshot(viewer: string, reason: string) {
  const parts = await backup(viewer, true, "", true);
  const files: File[] = [];
  for (const part of parts) files.push(await part.build());
  await snapshots(viewer, { id: crypto.randomUUID(), viewer, date: Date.now(), reason, files });
}
export async function schedule(viewer: string) {
  const interval = localStorage.getItem(policyKey(viewer));
  if (interval !== "daily" && interval !== "weekly") return;
  const last = (await snapshots(viewer))[0];
  if (!last || Date.now() - last.date > 86400000 * (interval === "daily" ? 1 : 7))
    await captureSnapshot(viewer, "定时备份");
}
