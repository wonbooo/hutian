import { z } from "zod";
import { type AppDocument, documentSchema } from "./market";

export const documentsBackup = z
  .array(documentSchema)
  .max(3)
  .refine((values) => new Set(values.map((v) => v.appId)).size === values.length);
export function mergeDocuments(current: AppDocument, backup: AppDocument) {
  if (current.appId !== backup.appId) throw Error("备份类型不匹配");
  if (backup.appId === "calendar" && current.appId === "calendar") {
    const data = { ...current.data };
    for (const [date, text] of Object.entries(backup.data)) {
      const existing = data[date];
      if (!text || existing === text || existing?.endsWith(`\n${text}`)) continue;
      data[date] = existing ? `${existing}\n${text}` : text;
    }
    return documentSchema.parse({ appId: "calendar", data });
  }
  if (current.appId === "calendar" || backup.appId === "calendar") throw Error("无效的日程");
  const combined = [...current.data];
  for (const item of backup.data) {
    const previous = combined.find((row) => row.id === item.id);
    if (!previous) combined.push(item);
    else if (JSON.stringify(previous) !== JSON.stringify(item)) {
      const already = combined.some(
        (row) =>
          row.text === item.text &&
          ("done" in row ? row.done : null) === ("done" in item ? item.done : null),
      );
      if (!already) combined.push({ ...item, id: crypto.randomUUID() });
    }
  }
  return documentSchema.parse({ appId: current.appId, data: combined });
}
