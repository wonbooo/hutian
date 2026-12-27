import { useLayoutEffect, useState } from "react";
import { overlayOpen } from "@/components/desktop/keyboard";
import { useWindows } from "@/components/desktop/windows";
import { cn } from "@/lib/utils";

const keys = [
  "AC",
  "±",
  "%",
  "÷",
  "7",
  "8",
  "9",
  "×",
  "4",
  "5",
  "6",
  "−",
  "1",
  "2",
  "3",
  "+",
  "0",
  ".",
  "⌫",
  "=",
];
const operators = ["÷", "×", "−", "+"];
type State = { display: string; previous?: number; operation?: string; replace: boolean };
const clear: State = { display: "0", replace: false };
const operatorKey: Record<string, string> = {
  "/": "÷",
  "*": "×",
  "-": "−",
  Enter: "=",
  Backspace: "⌫",
  Escape: "AC",
};

function format(value: number) {
  return Number.isFinite(value) ? String(Number(value.toPrecision(12))) : "无法计算";
}

export function calculate(input: State, key: string): State {
  const state = input.display === "无法计算" ? clear : input;
  const { display, previous, operation, replace } = state;
  const number = Number(display);
  if (key === "AC") return clear;
  if (key === "±") return { ...state, display: format(-number), replace: false };
  if (key === "%") return { ...state, display: format(number / 100), replace: true };
  if (key === "⌫")
    return replace || display.includes("e")
      ? { ...state, display: "0", replace: false }
      : { ...state, display: display.slice(0, -1).replace(/^-$/, "") || "0" };
  if (key === "." || /^[0-9]$/.test(key)) {
    const current = replace ? "0" : display;
    if (current.length >= 14 || (key === "." && current.includes("."))) return state;
    return {
      ...state,
      display: current === "0" && key !== "." ? key : current + key,
      replace: false,
    };
  }
  if (key !== "=" && !operators.includes(key)) return state;
  if (replace && operation && key !== "=") return { ...state, operation: key };
  let result = number;
  if (previous !== undefined) {
    if (operation === "+") result = previous + number;
    if (operation === "−") result = previous - number;
    if (operation === "×") result = previous * number;
    if (operation === "÷") result = previous / number;
  }
  return key === "="
    ? { display: format(result), replace: true }
    : { display: format(result), previous: result, operation: key, replace: true };
}

export function Calculator({ active }: { active: boolean }) {
  const [state, setState] = useState(clear);
  useLayoutEffect(() => {
    if (!active) return;
    const listen = (event: KeyboardEvent) => {
      const key = operatorKey[event.key] ?? event.key;
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        (event.key === "Escape" && useWindows.getState().pointer !== "off") ||
        (event.key === "Enter" &&
          event.target instanceof HTMLButtonElement &&
          event.target.matches(":focus-visible")) ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        !keys.includes(key) ||
        overlayOpen()
      )
        return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input,textarea,select,[contenteditable]")
      )
        return;
      event.preventDefault();
      setState((old) => calculate(old, key));
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [active]);
  return (
    <div className="flex h-full min-h-84 flex-col bg-slate-900 p-4 text-white">
      <div className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col">
        <div className="h-7 text-right text-sm text-slate-400">
          {state.operation ? `${state.previous} ${state.operation}` : ""}
        </div>
        <output
          className={cn(
            "mb-4 overflow-x-auto text-right text-5xl font-light tabular-nums",
            state.display.length > 9 && "text-2xl",
          )}
        >
          {state.display}
        </output>
        <div className="grid flex-1 grid-cols-4 grid-rows-5 gap-2">
          {keys.map((key) => (
            <button
              type="button"
              key={key}
              onClick={() => setState((old) => calculate(old, key))}
              className={cn(
                "rounded-2xl bg-slate-700 text-xl transition hover:brightness-125 active:scale-95",
                ["AC", "±", "%"].includes(key) && "bg-slate-500",
                (operators.includes(key) || key === "=") && "bg-amber-500 text-slate-950",
                state.operation === key && "ring-2 ring-white",
              )}
            >
              {key}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
