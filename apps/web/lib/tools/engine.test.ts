// @vitest-environment node
import { expect, test } from "vitest";
import {
  bySuite,
  detectText,
  developerTools,
  efficiencyTools,
  searchTools,
  type ToolId,
} from "./catalog";
import { checkXml, cronPreview } from "./data";
import { runJob } from "./engine";
import { nameIssue, renameDefaults, renameFiles, uniqueImageName } from "./files";
import { defaults, forms, type Options } from "./forms";
import { unbase64 } from "./text";

function run(id: ToolId, input?: string, options: Options = {}, second?: string) {
  const spec = forms[id];
  if (!spec) throw new Error("缺少配置");
  return runJob({
    id,
    input: input ?? spec.sample,
    second: second ?? spec.secondary?.sample ?? "",
    options: { ...defaults(spec), ...options },
  });
}
test("工具标识唯一，关键词和主动粘贴匹配正确", () => {
  expect(developerTools).toHaveLength(30);
  expect(efficiencyTools).toHaveLength(14);
  expect(
    new Set(
      Object.values(bySuite)
        .flat()
        .map((t) => t.id),
    ).size,
  ).toBe(44);
  expect(searchTools(developerTools, "JSON")[0]?.id).toBe("json");
  expect(searchTools(efficiencyTools, "PowerRename")[0]?.id).toBe("rename");
  expect(detectText('[{"id":1}]')).toEqual(["json", "csv", "jsonpath"]);
  expect(detectText(forms.jwt?.sample ?? "")).toContain("jwt");
  expect(detectText("1735689600")).toContain("timestamp");
  expect(detectText("SELECT * FROM t")).toContain("sql");
});
for (const id of ["base64", "gzip", "url", "html", "escape", "yaml"] as const)
  test(`${id} 可以往返转换`, async () => {
    const input =
      id === "yaml" ? '{"id":"0001","name":"中文","date":"2026-04-08"}' : "你好 🌈\n\"<h1>&'%#=?/+";
    const result = await run(id, input);
    const back = await run(id, result.value, { mode: "decode" });
    if (id === "yaml") expect(JSON.parse(back.value)).toEqual(JSON.parse(input));
    else expect(back.value).toBe(input);
  });
test("处理表单、Base64URL 以及代理对", async () => {
  expect((await run("url", "A+B C", { format: "form" })).value).toBe("A%2BB+C");
  const text = "👨‍👨‍👦 你好";
  const encoded = await run("base64", text, { format: "url" });
  expect(encoded.value).not.toMatch(/[+/=]/);
  expect((await run("base64", encoded.value, { mode: "decode" })).value).toBe(text);
  expect(
    (
      await run("escape", (await run("escape", text, { mode: "unicode" })).value, {
        mode: "decode",
      })
    ).value,
  ).toBe(text);
  expect(() => unbase64("!@%")).toThrow();
});
test("JSON 排序、校验和无损长整数，拒绝转换时的溢出", async () => {
  const input = '{"z":[{"b":1,"a":2}],"n":12345678901234567890}';
  if ("rawJSON" in JSON)
    expect((await run("json", input, { sort: "1", mode: "min" })).value).toBe(
      '{"n":12345678901234567890,"z":[{"a":2,"b":1}]}',
    );
  else await expect(run("json", input)).rejects.toThrow("安全整数");
  await expect(run("json", "{invalid}")).rejects.toThrow();
  await expect(run("yaml", input)).rejects.toThrow("安全整数");
  await expect(run("yaml", "a: 1\na: 2", { mode: "decode" })).rejects.toThrow();
  await expect(run("yaml", "a: 12345678901234567890", { mode: "decode" })).rejects.toThrow();
});
test("表格列并集、首零与嵌入逗号，防止公式直接执行", async () => {
  const value = '[{"id":"001","v":"=1+2"},{"age":2,"v":"a,b"}]';
  const csv = (await run("csv", value)).value;
  expect(csv).toContain("'=1+2");
  const parsed = await run("csv", csv, { mode: "decode" });
  expect(parsed.table).toEqual([
    ["id", "v", "age"],
    ["001", "'=1+2", ""],
    ["", "a,b", "2"],
  ]);
  await expect(run("csv", "a,a\n1,2", { mode: "decode" })).rejects.toThrow("唯一");
  await expect(run("csv", "a,b\n1", { mode: "decode" })).rejects.toThrow("列数");
  expect((await run("paste", "名称\t年龄\n甲|乙\t20", { mode: "markdown" })).value).toContain(
    "| 甲\\|乙 | 20 |",
  );
  expect(JSON.parse((await run("paste", "id\tx\n01\t2", { mode: "json" })).value)).toEqual([
    { id: "01", x: "2" },
  ]);
});
test("格式化 SQL 和 XML，仅处理本地输入", async () => {
  expect((await run("sql")).value).toContain("SELECT");
  expect((await run("xml")).value).toContain("\n  <title>");
  expect(() => checkXml('<!DOCTYPE x [<!ENTITY test "hi">]>')).toThrow("DTD");
  expect(() => checkXml('<xs:include schemaLocation="a.xsd"/>')).toThrow("外部");
});
test("JSONPath 使用解释器处理索引、通配和条件", async () => {
  expect(JSON.parse((await run("jsonpath")).value)).toEqual(["苹果", "梨"]);
  expect(
    JSON.parse((await run("jsonpath", undefined, { path: "$[?@.qty > 3].name" })).value),
  ).toEqual(["梨"]);
});
test("明确时区和固定时刻预览 Cron", async () => {
  const result = await cronPreview(
    "0 9 * * 1-5",
    { count: "2", zone: "Asia/Shanghai" },
    new Date("2026-03-06T02:00:00Z"),
  );
  expect(result.value).toContain("3月9日");
  expect(result.value).toContain("09:00:00");
  expect(result.value.split("\n")).toHaveLength(2);
  expect(result.detail).toMatch(/[\u4e00-\u9fa5]/);
});
test("日期与任意进制大整数边界", async () => {
  expect((await run("timestamp", "0")).value).toContain("1970-01-01T00:00:00.000Z");
  await expect(run("timestamp", "2025-02-29")).rejects.toThrow("有效日期");
  expect((await run("radix", "-0xFFFFFFFFFFFFFFFF")).value).toBe("-18446744073709551615");
  await expect(run("radix", "0b2", { from: "2" })).rejects.toThrow("进制");
});
test("JWT 只查看元信息，哈希可比较预期结果", async () => {
  expect(JSON.parse((await run("jwt")).value).payload.sub).toBe("hutian");
  const sha = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  expect(await run("hash", "abc", { compare: sha })).toMatchObject({
    value: sha,
    info: "摘要一致",
  });
  expect((await run("hash", "xyz", { compare: sha })).info).toBe("摘要不一致");
});
test("生成器遵循数量、可用字符组与长度", async () => {
  const codes = (await run("password", "", { length: "23", count: "10" })).value.split("\n");
  for (const code of codes) {
    expect(code).toHaveLength(23);
    expect(code).toMatch(/[A-Z]/);
    expect(code).toMatch(/[a-z]/);
    expect(code).toMatch(/\d/);
    expect(code).toMatch(/[^a-z0-9]/i);
    expect(code).not.toMatch(/[ilIoO01]/);
  }
  await expect(
    run("password", "", { digits: "0", symbols: "0", upper: "0", lower: "0" }),
  ).rejects.toThrow();
  expect((await run("uuid")).value.split("\n")[0]).toMatch(/^[a-f0-9]{8}-\w{4}-4/);
  expect((await run("lorem")).value.split("\n\n")).toHaveLength(3);
});
test("对比文本与列表、正则捕获、命名格式和统计", async () => {
  expect((await run("diff")).detail).toBe("新增 2 行 · 删除 1 行");
  expect((await run("diff", "ALiCe  ", { trim: "1", case: "1" }, "alice")).detail).toContain(
    "相同",
  );
  expect((await run("lists")).value).toBe("北京\n西安");
  expect((await run("regex")).marks).toHaveLength(2);
  expect((await run("regex", undefined, { mode: "replace" })).value).toContain("订单-002");
  expect((await run("text", "someText TITLE", { mode: "snake" })).value).toBe("some_text_title");
  expect((await run("text", "测试123")).value).toMatch(/汉字\s+2/);
  await expect(run("text", "a".repeat(1048577))).rejects.toThrow("最多");
});
test("重命名预览保留扩展名、支持捕获与无效名称标记", () => {
  const opts = { ...renameDefaults, find: "file-(\\d+)", replace: "照片$1", regex: true };
  expect(renameFiles(["file-7.JPG", "file-8.png"], opts)).toEqual([
    { name: "照片7_001.JPG", issue: "" },
    { name: "照片8_002.png", issue: "" },
  ]);
  expect(
    renameFiles(["a.txt", "A.TXT"], { ...renameDefaults, number: false }).every(
      (row) => !!row.issue,
    ),
  ).toBe(true);
  for (const name of ["abc/def.txt", "..", "aux.jpg", "nul", "test ", "__proto__", "d:\\foo", "a*"])
    expect(nameIssue(name)).toBeTruthy();
  const seen = new Set<string>();
  expect(uniqueImageName("abc.jpeg", "webp", seen)).toBe("abc.webp");
  expect(uniqueImageName("ABC.png", "webp", seen)).toBe("ABC-2.webp");
});

test("收纳只向已安装且匹配格式的工具传递文件，工作区之外不保存文件", async () => {
  const { fileActions, fileInput } = await import("./open-with");
  const file = new File(['{"id":1}'], "test.json", { type: "application/json" });
  const dev = fileActions(file, new Set(["devtoys"]));
  expect(dev.map((t) => t.id)).toEqual(expect.arrayContaining(["json", "csv", "yaml", "hash"]));
  expect(dev.some((t) => t.suite === "powertoys")).toBe(false);
  expect(fileActions(file, new Set())).toEqual([]);
  expect((await fileInput("json", file)).text).toBe('{"id":1}');
  expect((await fileInput("hash", file)).text).toBeUndefined();
  const image = fileActions({ name: "a.png", type: "image/png", size: 32 }, new Set(["powertoys"]));
  expect(image.map((t) => t.id)).toEqual(
    expect.arrayContaining(["ocr", "annotate", "picker", "resize"]),
  );
});
