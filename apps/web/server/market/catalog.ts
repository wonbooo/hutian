import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { compareVersions } from "@/lib/validation/market";

import type { Database } from "@/server/db";
import { apps, desktops, installations, releases } from "@/server/db/schema";

type App = typeof apps.$inferInsert;
type Artifact = Pick<typeof releases.$inferInsert, "payload" | "format" | "url">;
type Preset = Pick<App, "id" | "name" | "description" | "icon" | "category" | "kind"> & {
  file?: string;
  version?: string;
  url?: string;
  initial?: boolean;
  pinned?: boolean;
};

export const presets: Preset[] = [
  {
    id: "files",
    name: "收纳",
    description: "在本机归档和下载文件",
    icon: "files",
    category: "效率",
    kind: "native",
    initial: true,
  },
  {
    id: "notes",
    name: "札记",
    description: "随手记录，自动保存多篇笔记",
    icon: "notes",
    category: "效率",
    kind: "native",
    initial: true,
    pinned: true,
  },
  {
    id: "calendar",
    name: "时辰",
    description: "月历和每天的日程",
    icon: "calendar",
    category: "生活",
    kind: "native",
    initial: true,
  },
  {
    id: "tasks",
    name: "待办清单",
    description: "整理今天要做的事",
    icon: "tasks",
    category: "效率",
    kind: "native",
    initial: true,
  },
  {
    id: "focus",
    name: "专注时钟",
    description: "一段不受打扰的番茄时间",
    icon: "focus",
    category: "效率",
    kind: "native",
    initial: true,
    pinned: true,
  },
  {
    id: "paint",
    name: "画板",
    description: "用不同的笔触与色彩自由涂画",
    icon: "paint",
    category: "创意",
    kind: "html",
    file: "paint.html",
    initial: true,
  },
  {
    id: "calculator",
    name: "计算器",
    description: "四则运算与百分比",
    icon: "calculator",
    category: "工具",
    kind: "native",
    initial: true,
  },
  {
    id: "world",
    name: "世界时钟",
    description: "查看此刻全球各地的时间",
    icon: "world",
    category: "生活",
    kind: "service",
    url: "/services/world.html",
    initial: true,
  },
  {
    id: "devtoys",
    name: "开发工具箱",
    description: "DevToys · 格式化、编码转换、差异对比、测试与生成工具",
    icon: "devtoys",
    category: "开发",
    kind: "native",
    initial: true,
  },
  {
    id: "powertoys",
    name: "效率工具箱",
    description: "PowerToys · 窗口分区、批量重命名、图片处理、取色与文字提取",
    icon: "powertoys",
    category: "效率",
    kind: "native",
    initial: true,
  },
  {
    id: "freellm",
    name: "FreeLLM",
    description: "AI 智能助手 · 多轮对话、写作润色、翻译和代码解释",
    icon: "freellm",
    category: "效率",
    kind: "native",
    initial: true,
  },
  {
    id: "palette",
    name: "拾色器",
    description: "挑选颜色，实时生成配色方案",
    icon: "palette",
    category: "创意",
    kind: "html",
    file: "palette.html",
  },
  {
    id: "convert",
    name: "单位换算",
    description: "换算长度、质量、温度和面积",
    icon: "ruler",
    category: "工具",
    kind: "html",
    file: "convert.html",
  },
  {
    id: "type",
    name: "文字工坊",
    description: "实时统计字数，整理空行和空格",
    icon: "type",
    category: "效率",
    kind: "html",
    file: "type.html",
  },
  {
    id: "node-demo",
    name: "时光邮戳",
    description: "使用 Node.js 在容器内为文字生成时间戳与编号",
    icon: "node",
    category: "开发",
    kind: "node",
    file: "stamp.cjs",
    version: "1.1.0",
  },
];

export function makeRelease(
  appId: string,
  version: string,
  { url, format, payload }: Artifact,
): typeof releases.$inferInsert {
  return {
    appId,
    version,
    url,
    format,
    payload,
    bytes: Buffer.byteLength(payload),
    digest: createHash("sha256").update(payload).digest("hex"),
  };
}

const initialVersion = "1.0.0";
export async function seedCatalog(db: Database) {
  const known = await db
    .select({ id: apps.id, version: apps.version })
    .from(apps)
    .where(
      inArray(
        apps.id,
        presets.map((app) => app.id),
      ),
    );
  const missing = presets.filter((app) => {
    const active = known.find((item) => item.id === app.id);
    return !active || compareVersions(app.version ?? initialVersion, active.version) > 0;
  });
  if (!missing.length) return;
  const artifacts = await Promise.all(
    missing.map(async ({ id, file, url, kind, version }) => {
      const payload = file
        ? await readFile(join(process.cwd(), "server/bundles", file), "utf8")
        : JSON.stringify({ id, url });
      return makeRelease(id, version ?? initialVersion, {
        url,
        format: kind === "html" ? "html" : kind === "node" ? "cjs" : null,
        payload,
      });
    }),
  );
  await db.transaction(async (tx) => {
    const added = await tx
      .insert(apps)
      .values(
        missing.map(({ id, name, description, kind, icon, category, version }) => ({
          id,
          name,
          description,
          kind,
          icon,
          category,
          isPublic: true,
          version: version ?? initialVersion,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: apps.id });
    await tx.insert(releases).values(artifacts).onConflictDoNothing();
    // 只有首次写入新内置应用的事务才补齐旧桌面。保留顺序、归墟和之后的卸载选择。
    for (const item of missing) {
      if (
        !["devtoys", "powertoys", "freellm"].includes(item.id) ||
        !added.some(({ id }) => id === item.id)
      )
        continue;
      await tx.execute(sql`
        with appended as (
          insert into ${installations} (user_id, app_id, version, position)
          select d.user_id, ${item.id}, ${item.version ?? initialVersion}, coalesce(max(i.position),-1)+1
          from ${desktops} d
          left join ${installations} i on i.user_id=d.user_id and i.removed_at is null
          group by d.user_id having count(i.app_id)<256
          on conflict do nothing returning user_id
        )
        update ${desktops} set revision=revision+1 where user_id in (select user_id from appended)
      `);
    }
    // 升级只推进官方目录指针，已安装者继续固定到原版本。
    for (const app of missing) {
      const active = known.find((item) => item.id === app.id);
      if (!active) continue;
      await tx
        .update(apps)
        .set({
          version: app.version ?? initialVersion,
          name: app.name,
          icon: app.icon,
          category: app.category,
          description: app.description,
        })
        .where(and(eq(apps.id, app.id), isNull(apps.ownerId), eq(apps.version, active.version)));
    }
  });
}

export function defaultInstalls(userId: string): (typeof installations.$inferInsert)[] {
  return presets
    .filter((app) => app.initial)
    .map((app, position) => ({
      userId,
      appId: app.id,
      version: app.version ?? initialVersion,
      position,
      pinned: !!app.pinned,
    }));
}

export const installKey = (userId: string, appId: string) =>
  and(eq(installations.userId, userId), eq(installations.appId, appId));
export const releaseKey = (id: string, version: string) =>
  and(eq(releases.appId, id), eq(releases.version, version));
