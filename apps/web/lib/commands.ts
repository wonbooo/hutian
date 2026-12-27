import { z } from "zod";
import { commandKey, granted, grants } from "./client/sdk";
import type { DesktopState } from "./market";
export function registeredCommands(data: DesktopState) {
  const result: { id: string; app: string; label: string }[] = [];
  for (const app of data.apps) {
    const r = app.installed;
    if (
      !r ||
      r.removed ||
      !r.permissions?.includes("storage") ||
      !granted(grants(data.viewer.id, app.id, r), "storage")
    )
      continue;
    try {
      const row = z
        .object({ label: z.string().min(1).max(32), digest: z.string() })
        .parse(JSON.parse(localStorage.getItem(commandKey(data.viewer.id, app.id)) || "null"));
      if (row.digest === r.digest) result.push({ id: app.id, app: app.name, label: row.label });
    } catch {}
  }
  return result;
}
export function evaluateExpression(input: string) {
  if (input.length > 140 || !/[+*/×÷-]/.test(input) || !/^[\d.+*/()×÷\s-]+$/.test(input)) return;
  const text = input.replaceAll("×", "*").replaceAll("÷", "/").replaceAll(/\s+/g, "");
  let i = 0;
  function number(): number {
    if (text[i] === "-") {
      i++;
      return -number();
    }
    if (text[i] === "(") {
      i++;
      const n = expr();
      if (text[i++] !== ")") throw Error();
      return n;
    }
    const m = text.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)/);
    if (!m) throw Error();
    i += m[0].length;
    return Number(m[0]);
  }
  function term() {
    let n = number();
    while (text[i] === "*" || text[i] === "/") {
      const op = text[i++];
      const b = number();
      n = op === "*" ? n * b : n / b;
    }
    return n;
  }
  function expr() {
    let n = term();
    while (text[i] === "+" || text[i] === "-") {
      const op = text[i++];
      const b = term();
      n = op === "+" ? n + b : n - b;
    }
    return n;
  }
  try {
    const n = expr();
    if (i === text.length && Number.isFinite(n)) return String(Number(n.toPrecision(14)));
  } catch {
    return;
  }
}
