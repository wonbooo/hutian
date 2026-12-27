import { useState } from "react";
import { useDesktop } from "@/components/desktop/state";
import { granted, grants, labels } from "@/lib/client/sdk";
import type { Release } from "@/lib/market";
export function PermissionPanel({ id, release }: { id: string; release: Release }) {
  const { data, notify } = useDesktop();
  const key = grants(data.viewer.id, id, release);
  const permissions = release.permissions ?? [];
  const [, refresh] = useState(0);
  if (!permissions.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 border-b bg-breeze px-4 py-2 text-xs">
      <strong>授权 v{release.version}</strong>
      {permissions.map((p) => (
        <label key={p} className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={granted(key, p)}
            onChange={(e) => {
              const next = permissions.filter((item) =>
                item === p ? e.target.checked : granted(key, item),
              );
              try {
                localStorage.setItem(key, JSON.stringify(next));
                refresh((n) => n + 1);
                notify("权限已更新，重新打开应用可重新读取数据");
              } catch {
                notify("保存授权失败", undefined, true);
              }
            }}
          />
          {labels[p]}
        </label>
      ))}
    </div>
  );
}
