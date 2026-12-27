import { z } from "zod";
import { transferToolPreferences } from "@/lib/tools/preferences";
import { mergeDocuments } from "@/lib/validation/backup";
import { type AppDocument, documentSchema } from "@/lib/validation/market";
import { transferFiles } from "./storage";

const record = z.object({ document: documentSchema, revision: z.number().int(), time: z.number() });
type Id = AppDocument["appId"];
const key = (viewer: string, id: Id) => `hutian:draft:${viewer}:${id}`;
export function remember(viewer: string, document: AppDocument, revision: number) {
  localStorage.setItem(
    key(viewer, document.appId),
    JSON.stringify({ document, revision, time: Date.now() }),
  );
}
export function draftFor(viewer: string, id: Id) {
  try {
    const draft = record.parse(JSON.parse(localStorage.getItem(key(viewer, id)) || "null"));
    if (draft.document.appId === id) return draft;
  } catch {
    return;
  }
}
export function forget(viewer: string, document: AppDocument) {
  const current = draftFor(viewer, document.appId);
  if (current && JSON.stringify(current.document) === JSON.stringify(document))
    localStorage.removeItem(key(viewer, document.appId));
}
export function recover(viewer: string, document: AppDocument, revision: number) {
  const draft = draftFor(viewer, document.appId);
  if (!draft) return;
  if (JSON.stringify(draft.document) === JSON.stringify(document)) {
    forget(viewer, document);
    return;
  }
  if (draft.revision === revision)
    return { document: draft.document, revision, changes: 1, saved: 0, failed: true };
  try {
    const merged = mergeDocuments(document, draft.document);
    remember(viewer, merged, revision);
    return {
      document: merged,
      revision,
      changes: 1,
      saved: 0,
      failed: true,
      merged: true,
    };
  } catch {
    return {
      document: draft.document,
      revision: draft.revision,
      changes: 1,
      saved: 0,
      failed: true,
    };
  }
}
export const pendingMigration = (id: string) => `hutian:migrate:${id}`;
export async function migrate(previous: string, next: string) {
  if (previous === next) return;
  localStorage.setItem(pendingMigration(next), previous);
  const moved = transferToolPreferences(previous, next);
  // Only data moves. Grants, which have version and digest suffixes, must be approved again.
  for (const prefix of [
    "sdk",
    "draft",
    "studio",
    "pad",
    "desk",
    "knowledge",
    "sources",
    "workbench",
  ]) {
    const from = `hutian:${prefix}:${previous}:`;
    for (const old of Object.keys(localStorage)) {
      if (!old.startsWith(from)) continue;
      const suffix = old.slice(from.length);
      if (!suffix || suffix.includes(":")) continue;
      const fresh = `hutian:${prefix}:${next}:${suffix}`;
      const value = localStorage.getItem(old);
      if (value === null) continue;
      if (localStorage.getItem(fresh) === null) localStorage.setItem(fresh, value);
      if (localStorage.getItem(fresh) !== value)
        throw Error("迁移时检测到同名数据，保留了原始副本");
      localStorage.removeItem(old);
    }
  }
  await transferFiles(previous, next);
  if (!moved) throw Error("偏好尚未迁移完成，请清理本机可用空间后重试");
  localStorage.removeItem(pendingMigration(next));
}
