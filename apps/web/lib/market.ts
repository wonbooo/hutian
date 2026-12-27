import { searchMatch } from "./search";
export const categories = ["效率", "创意", "工具", "生活", "开发"] as const;
export const publishIcons = [
  "planet",
  "bolt",
  "cloud",
  "leaf",
  "terminal",
  "cube",
  "star",
  "rocket",
  "web",
  "music",
] as const;
export const wallpapers = ["moon", "dawn", "ink"] as const;
export const kinds = {
  native: "内置应用",
  html: "HTML 软件",
  service: "在线服务",
  node: "Node.js",
};
export const systemApps = {
  market: { name: "坊市", description: "发现、安装与更新应用" },
  launchpad: { name: "星图", description: "浏览所有应用" },
  publish: { name: "发布中心", description: "注册服务与上架软件" },
  settings: { name: "设置", description: "桌面外观与账号" },
  flows: { name: "工作流", description: "编排、分享与安装自动化流程" },
  inbox: { name: "通知中心", description: "查看消息和更新" },
  trash: { name: "归墟", description: "恢复已移除的应用" },
} as const;
export type SystemAppId = keyof typeof systemApps;
export type AppIcon =
  | (typeof publishIcons)[number]
  | "notes"
  | "calendar"
  | "tasks"
  | "focus"
  | "calculator"
  | "files"
  | "paint"
  | "palette"
  | "world"
  | "ruler"
  | "type"
  | "node"
  | "devtoys"
  | "powertoys"
  | "freellm"
  | SystemAppId;
export type AppKind = keyof typeof kinds;
export type AppCategory = (typeof categories)[number];
export type Wallpaper = (typeof wallpapers)[number];

export const permissions = ["storage", "notify", "transfer"] as const;
export type Permission = (typeof permissions)[number];
export type Release = {
  permissions?: Permission[];
  version: string;
  url: string | null;
  format: "html" | "cjs" | "mjs" | null;
  bytes: number;
  digest: string;
};
export type CatalogApp = {
  id: string;
  name: string;
  kind: AppKind;
  category: AppCategory;
  description: string;
  icon: AppIcon;
  author: string;
  owned: boolean;
  official: boolean;
  listed: boolean;
  review?: string;
  isPublic: boolean;
  latest: Release;
  installed: (Release & { position: number; removed: boolean; pinned: boolean }) | null;
};
export type DesktopState = {
  viewer: {
    id: string;
    name: string;
    guest: boolean;
    canPublish: boolean;
    canRunNode: boolean;
    admin?: boolean;
    moderated?: boolean;
  };
  wallpaper: Wallpaper;
  revision: number;
  apps: CatalogApp[];
};

export function isSystemApp(id: string): id is SystemAppId {
  return Object.hasOwn(systemApps, id);
}

export function installedApps(apps: CatalogApp[]) {
  return apps
    .filter((app) => app.installed && !app.installed.removed)
    .sort((a, b) => (a.installed?.position ?? 0) - (b.installed?.position ?? 0));
}

export function canUpdate(app: CatalogApp) {
  return Boolean(
    app.listed &&
      app.installed &&
      !app.installed.removed &&
      app.latest.version !== app.installed.version,
  );
}

export function formatBytes(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

export function matches(
  app: Pick<CatalogApp, "name" | "description" | "kind" | "category" | "author">,
  term: string,
) {
  return searchMatch(
    app.name,
    [app.description, app.category, app.author, kinds[app.kind]].join(" "),
    term,
  );
}
