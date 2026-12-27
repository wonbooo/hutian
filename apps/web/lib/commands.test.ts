import { expect, test } from "vitest";
import { partition } from "./client/backup";
import { draftFor, forget, recover, remember } from "./client/recovery";
import { evaluateExpression } from "./commands";
import type { AppDocument } from "./validation/market";

test("只计算合法的算式，遵守括号、负号和优先级", () => {
  expect(evaluateExpression("-(1+2)*3+4÷2")).toBe("-7");
  for (const term of ["1/0", "alert(1)", "15*3)", "-", "1e12", "JSON ↔ CSV"])
    expect(evaluateExpression(term)).toBeUndefined();
});
test("备份分卷复制必要父目录，保留所有文件各一次", () => {
  const rows = ["folder", "child", "second", "third"].map((id, i) => ({
    viewer: "a",
    id,
    folder: !i,
    parent: i ? "folder" : "",
    file: new File([i ? "xxx" : ""], id),
  }));
  expect(partition(rows, 6).map((group) => group.map((r) => r.id))).toEqual([
    ["folder", "child", "second"],
    ["folder", "third"],
  ]);
});
test("修改恢复与设备冲突保留两个版本，迟到的提交不能清理新草稿", () => {
  const id = crypto.randomUUID();
  const note = (text: string): AppDocument => ({ appId: "notes", data: [{ id, text }] });
  remember("local", note("一"), 0);
  remember("local", note("二"), 0);
  forget("local", note("一"));
  expect(draftFor("local", "notes")?.document).toEqual(note("二"));
  expect(draftFor("other", "notes")).toBeUndefined();
  const combined = recover("local", note("三"), 1);
  expect(combined?.merged).toBe(true);
  expect(combined?.document.data).toHaveLength(2);
  if (combined) forget("local", combined.document);
  expect(draftFor("local", "notes")).toBeUndefined();
});
