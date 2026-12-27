import { suites, type ToolboxId } from "./catalog";

export const profileKey = (id: string) => `hutian:profile:${id}`;
export const flowKey = (id: string) => `hutian:flows:${id}`;
export const starKey = (viewer: string, suite: ToolboxId) => `hutian:tools:${viewer}:${suite}`;
export const conversationKey = (viewer: string) => `hutian:freellm:${viewer}`;
export const shortcutKey = (viewer: string) => `hutian:shortcuts:${viewer}`;
export const workspaceKey = (viewer: string) => `hutian:workspace:${viewer}`;

// 仅当当前访客原地注册新账号时迁移，登录既有账号没有此步骤。
export function transferToolPreferences(previous: string, next: string) {
  if (previous === next) return true;
  let complete = true;
  const keys = [
    profileKey,
    flowKey,
    workspaceKey,
    shortcutKey,
    conversationKey,
    ...suites.map((suite) => (viewer: string) => starKey(viewer, suite)),
  ];
  for (const key of keys) {
    try {
      const value = localStorage.getItem(key(previous));
      if (value === null || localStorage.getItem(key(next)) !== null) continue;
      localStorage.setItem(key(next), value);
      localStorage.removeItem(key(previous));
    } catch {
      // 账号注册不受存储空间影响，保留旧值以便重试。
      complete = false;
    }
  }
  return complete;
}
