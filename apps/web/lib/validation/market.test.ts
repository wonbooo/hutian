import { describe, expect, test } from "vitest";
import {
  compareVersions,
  desktopAction,
  maxPackageBytes,
  publishSchema,
  serviceUrl,
  version,
} from "./market";
import { nodeCall } from "./runtime";

const input = {
  kind: "html",
  name: "计数器",
  description: "一个计数器",
  icon: "planet",
  category: "工具",
  version: "1.0.0",
  isPublic: false,
  url: "",
  filename: "app.html",
  content: "<!doctype html><p>记一次</p>",
};
describe("发布校验", () => {
  test.each([
    "https://mysite.example/path?a=1#p",
    "http://127.0.0.1:3000/",
    "http://localhost:4150",
    "http://[::1]:3150",
  ])("接受服务地址 %s", (url) => {
    expect(serviceUrl.safeParse(url).success).toBe(true);
  });
  test.each([
    "",
    "file:///tmp/test.html",
    "javascript:void(0)",
    "https://user:secret@foo.test",
    "https://exa mple.com",
    "data:text/html,hi",
    "http://mysite.example",
    "//example.com/path",
  ])("拒绝无效地址 %s", (url) => {
    expect(serviceUrl.safeParse(url).success).toBe(false);
  });
  test("本机服务只能注册到个人坊市", () => {
    const service = {
      ...input,
      kind: "service",
      content: "",
      filename: "",
      url: "http://localhost:8030",
    };
    expect(publishSchema.safeParse(service).success).toBe(true);
    expect(publishSchema.safeParse({ ...service, isPublic: true }).success).toBe(false);
  });
  test("分别接受内嵌 HTML 和 Node.js 入口，禁止混入额外字段", () => {
    expect(publishSchema.parse(input).content).toBe(input.content);
    for (const filename of ["server.mjs", "server.cjs", "server.js"]) {
      expect(
        publishSchema.safeParse({
          ...input,
          kind: "node",
          filename,
          content: "require('node:http')",
        }).success,
      ).toBe(true);
    }
    for (const override of [
      { kind: "native" },
      { ownerId: "other" },
      { filename: "app.exe" },
      { filename: "app.js" },
      { content: "not html" },
      { content: "<p>\0</p>" },
      { url: "https://example.test" },
    ]) {
      expect(publishSchema.safeParse({ ...input, ...override }).success).toBe(false);
    }
  });
  test("按 UTF-8 字节限制上传容量", () => {
    expect(
      publishSchema.safeParse({ ...input, content: `<p>${"x".repeat(maxPackageBytes - 3)}` })
        .success,
    ).toBe(true);
    expect(
      publishSchema.safeParse({
        ...input,
        content: `<p>${"字".repeat(Math.floor(maxPackageBytes / 3))}`,
      }).success,
    ).toBe(false);
  });
  test("版本号按数值比较，不接受前导零、脚本或预发布标记", () => {
    expect(compareVersions("1.10.0", "1.9.9999")).toBeGreaterThan(0);
    expect(compareVersions("2.0.0", "2.0.0")).toBe(0);
    expect(compareVersions("2.0.0", "2.0.1")).toBeLessThan(0);
    for (const value of ["1.01.0", "v1.0", "1.0.0-beta", "10000.0.0", "../file"])
      expect(version.safeParse(value).success).toBe(false);
    expect(
      desktopAction.safeParse({ action: "install", id: "other", version: "1.0.0" }).success,
    ).toBe(false);
  });
});

test("Node 调用只接受当前应用内的普通文本请求", () => {
  const sample = { path: "/data?a=1", method: "POST", contentType: "application/json", body: "{}" };
  expect(nodeCall.safeParse(sample).success).toBe(true);
  for (const override of [
    { path: "//other.test" },
    { path: "https://example.org" },
    { path: "/a\r\n" },
    { body: "a".repeat(65537) },
    { method: "CONNECT" },
    { headers: { Cookie: "x" } },
  ])
    expect(nodeCall.safeParse({ ...sample, ...override }).success).toBe(false);
});
