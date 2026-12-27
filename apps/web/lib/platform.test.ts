import { describe, expect, test } from "vitest";
import { applyFiles } from "./client/files";
import { granted, invokeStorage, namespace } from "./client/sdk";
import type { LocalFile } from "./client/storage";
import { flowSchema, transform } from "./flows";
import { searchMatch } from "./search";
import { developerTools, searchTools } from "./tools/catalog";
import { parsePackage } from "./validation/package";

describe("搜索", () => {
  test.each([
    ["坊市", "应用市场"],
    ["坊市", "软件中心"],
    ["札记", "记事本"],
    ["时辰", "日历"],
    ["专注时钟", "番茄钟"],
    ["截图标注", "截屏"],
    ["文字提取", "文字识别"],
    ["归墟", "回收站"],
    ["收纳", "文件管理"],
    ["FreeLLM", "ＡＩ助手"],
    ["坊市", "fangshi"],
    ["效率工具箱", "xlgjx"],
    ["FreeLLM", "frellm"],
  ])("%s · %s", (app, term) => expect(searchMatch(app, "", term)).toBe(true));
  test("中英文混排", () => {
    expect(searchTools(developerTools, "JSON格式化")[0]?.id).toBe("json");
    expect(searchTools(developerTools, "SQL格式化")[0]?.id).toBe("sql");
  });
});
test("分组移动和复制保持父子关系，不允许循环，支持回收恢复", () => {
  const folder = { id: "dir", viewer: "a", folder: true, file: new File([], "项目") };
  const note = { id: "note", viewer: "a", parent: "dir", file: new File(["文字"], "说明.txt") };
  const rows: LocalFile[] = [folder, note];
  expect(() => applyFiles(rows, "a", "dir", { type: "move", ids: ["dir"] })).toThrow();
  const copies = applyFiles(rows, "a", "", { type: "copy", ids: ["dir"] });
  expect(copies[3]?.parent).toBe(copies[2]?.id);
  const trash = applyFiles(copies, "a", "", { type: "trash", ids: ["dir"] });
  expect(trash.filter((row) => row.deleted)).toHaveLength(2);
  expect(
    applyFiles(trash, "a", "", { type: "restore", ids: ["dir"] }).some((row) => row.deleted),
  ).toBe(false);
  expect(applyFiles(trash, "a", "", { type: "delete", ids: ["dir"] })).toHaveLength(2);
});
test("工作流只解析声明式步骤，禁止暗中执行代码和中途发送", () => {
  expect(transform(" b \nb\na\na ", ["trim", "unique", "sort"])).toBe("a\nb\nb ");
  const base = { name: "工作流", format: "hutian-flow/1" };
  expect(flowSchema.safeParse({ ...base, steps: ["ask", "upper"] }).success).toBe(false);
  expect(flowSchema.safeParse({ ...base, steps: ["eval"] }).success).toBe(false);
  expect(flowSchema.safeParse({ ...base, steps: ["json", "save"] }).success).toBe(true);
});
test("校验多文件包和 SDK 权限，不允许跨应用读取数据", () => {
  const app = {
    format: "hutian/1",
    name: "演示",
    description: "测试",
    entry: "index.html",
    kind: "html",
    version: "1.0.0",
    permissions: ["storage"],
    files: { "index.html": "<script>/*{{file:app.js}}*/</script>", "app.js": "window.ok=true" },
  };
  expect(parsePackage(JSON.stringify(app)).content).toBe("<script>window.ok=true</script>");
  expect(() => parsePackage(JSON.stringify({ ...app, permissions: ["filesystem"] }))).toThrow();
  expect(() => parsePackage(JSON.stringify({ ...app, entry: "../secret.html" }))).toThrow();
  const store = namespace("a", "b");
  expect(granted(store, "notify")).toBe(false);
  invokeStorage(store, "info", "private");
  expect(invokeStorage(store, "info")).toBe("private");
  expect(invokeStorage(namespace("a", "c"), "info")).toBeNull();
  expect(invokeStorage(namespace("c", "b"), "info")).toBeNull();
  invokeStorage(store, "info", null);
  expect(invokeStorage(store, "info")).toBeNull();
});
