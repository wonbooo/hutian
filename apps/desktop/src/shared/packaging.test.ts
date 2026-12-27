import { describe, expect, test } from "vitest";
import { desktopUrl, macSigning, packagePlan } from "../../scripts/packaging.mjs";

describe("桌面打包地址", () => {
  test("未配置服务时要求显式选择本地联调", () => {
    expect(() => desktopUrl({}, false)).toThrow("HUTIAN_DESKTOP_URL");
    expect(desktopUrl({ HUTIAN_DESKTOP_URL: "https://example.org" }, true)).toBe(
      "http://localhost:3000",
    );
  });

  test("单项配置覆盖旧配置，同时保留两项配置的兼容性", () => {
    const previous = {
      MAIN_VITE_HUTIAN_WEB_URL: "https://HUTIAN.example:443",
      RENDERER_VITE_HUTIAN_WEB_URL: "https://hutian.example/",
    };
    expect(desktopUrl(previous, false)).toBe("https://hutian.example/");
    expect(desktopUrl({ ...previous, HUTIAN_DESKTOP_URL: "https://new.example" }, false)).toBe(
      "https://new.example/",
    );
    expect(() =>
      desktopUrl({ MAIN_VITE_HUTIAN_WEB_URL: previous.MAIN_VITE_HUTIAN_WEB_URL }, false),
    ).toThrow();
    expect(() =>
      desktopUrl({ ...previous, RENDERER_VITE_HUTIAN_WEB_URL: "https://other.example" }, false),
    ).toThrow("必须一致");
  });

  test.each([
    "file:///tmp/shell.html",
    "javascript:alert(1)",
    "https:example.org",
    "https://user:password@example.org",
    "https://example.org/?token=private",
    "https://example.org/#fragment",
    "https://example.org\\app",
    "https://exam\nple.org",
  ])("拒绝将不合规的地址写入安装包 %s", (input) => {
    expect(() => desktopUrl({ HUTIAN_DESKTOP_URL: input }, false)).toThrow();
  });
});

describe("桌面打包平台", () => {
  test.each([
    ["darwin", "mac", "arm64"],
    ["linux", "linux", "x64"],
    ["win32", "win", "x64"],
  ] as const)("默认沿用宿主平台 %s 和 CPU 架构", (host, platform, arch) => {
    expect(packagePlan([], host, arch)).toEqual({
      platform,
      architectures: [arch],
      local: false,
      format: undefined,
    });
  });

  test("可以选择双架构或单独指定目标架构", () => {
    expect(packagePlan(["--linux", "--all"], "linux", "x64").architectures).toEqual([
      "x64",
      "arm64",
    ]);
    expect(packagePlan(["--mac", "--x64", "--dir"], "darwin", "arm64")).toMatchObject({
      platform: "mac",
      architectures: ["x64"],
      format: "dir",
    });
    expect(packagePlan(["--mac", "--zip", "--arm64", "--local"], "darwin", "x64")).toEqual({
      platform: "mac",
      architectures: ["arm64"],
      format: "zip",
      local: true,
    });
  });

  test.each(["win32", "linux"] as const)("在 %s 拒绝打包非原生的 Mac 安装包", (host) => {
    for (const options of [[], ["--zip"], ["--dir"]]) {
      expect(() => packagePlan(["--mac", ...options], host, "x64")).toThrow("GitHub Actions");
    }
  });

  test("拒绝混用平台、不可用的安装器和拼错的参数", () => {
    expect(() => packagePlan(["--mac", "--win"], "darwin", "arm64")).toThrow();
    expect(() => packagePlan(["--linux"], "win32", "x64")).toThrow("WSL");
    expect(() => packagePlan(["--zip"], "linux", "x64")).toThrow();
    expect(() => packagePlan(["--dir", "--zip"], "darwin", "x64")).toThrow();
    expect(() => packagePlan(["--amr64"], "linux", "x64")).toThrow();
    expect(() => packagePlan([], "linux", "arm")).toThrow();
  });

  test("macOS 缺少证书时使用临时签名，指定身份后要求 Developer ID", () => {
    expect(macSigning("linux", {})).toBeUndefined();
    expect(macSigning("mac", {})).toBe("adhoc");
    expect(macSigning("mac", { CSC_NAME: "Example Developer" })).toBe("developer-id");
    expect(macSigning("mac", { CSC_LINK: "certificate.p12" })).toBe("developer-id");
  });
});
