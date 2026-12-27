"use client";
import { Keyboard, RotateCcw, Unlink } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type Binding, chordOf, chordProblem, keyText } from "@/lib/keyboard";
import { cn } from "@/lib/utils";
import { useKeyboard } from "./keyboard";
import { Modal } from "./popups";

export function ShortcutDialog() {
  const { editing } = useKeyboard();
  return editing ? <Editor key={editing.id} item={editing} /> : null;
}

function Editor({ item }: { item: Binding }) {
  const { edit, mac, taken, save } = useKeyboard();
  const field = useRef<HTMLInputElement>(null);
  const [recorded, record] = useState<string | null>();
  const key = recorded === undefined ? item.key : recorded;
  const owner = key ? taken.get(key) : undefined;
  const problem =
    key &&
    (chordProblem(key, item.id) ||
      (owner && owner.id !== item.id
        ? `「${owner.label}」已使用此组合键，请先取消原绑定或换一个组合键。`
        : ""));
  const ready = !problem && key !== item.key;
  const close = () => edit(undefined);
  return (
    <Modal title={`设置快捷键 · ${item.label}`} close={close} initialFocus={field}>
      <p className="mb-4 text-sm leading-6 text-hint">
        按下组合键，例如 Alt + Shift + 9。Enter 保存，Esc 取消。
      </p>
      <div className="relative">
        <Keyboard className="pointer-events-none absolute top-5 left-4 size-5 text-hint" />
        <input
          aria-label="录入快捷键"
          readOnly
          autoComplete="off"
          inputMode="none"
          ref={field}
          value={keyText(key, mac)}
          placeholder={recorded === null ? "将取消绑定" : "请按下组合键"}
          className={cn(
            "entry-field h-[60px] rounded-2xl bg-slate-50 pr-8 pl-11 text-center text-base font-semibold tracking-wide focus:bg-white",
            problem && "border-rose-300 focus:border-rose-400 focus:ring-rose-100",
          )}
          onKeyDown={(e) => {
            if (
              e.nativeEvent.isComposing ||
              e.keyCode === 229 ||
              e.key === "Escape" ||
              e.key === "Tab"
            )
              return;
            e.preventDefault();
            e.stopPropagation();
            if (e.repeat) return;
            if (e.key === "Enter" && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
              if (ready) save(item, key);
              return;
            }
            const chord = chordOf(e.nativeEvent);
            if (chord) record(chord);
          }}
        />
      </div>
      <div className="mt-2 min-h-10 text-xs leading-5">
        {problem ? (
          <p role="alert" className="text-rose-700">
            {problem}
          </p>
        ) : (
          <p role="status" className="text-hint">
            {recorded === null
              ? "保存后仍可通过菜单操作。"
              : `当前按键　${keyText(item.key, mac) || "未设置"}　　默认　${keyText(item.defaultKey, mac) || "无"}`}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t pt-4">
        <Button
          size="sm"
          variant="ghost"
          disabled={!key}
          onClick={() => {
            record(null);
            field.current?.focus();
          }}
        >
          <Unlink />
          取消绑定
        </Button>
        {item.defaultKey && (
          <Button
            size="sm"
            variant="ghost"
            disabled={key === item.defaultKey}
            onClick={() => {
              record(item.defaultKey);
              field.current?.focus();
            }}
          >
            <RotateCcw />
            恢复默认
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={close}>
            取消
          </Button>
          <Button disabled={!ready} onClick={() => save(item, key)}>
            保存
          </Button>
        </div>
      </div>
    </Modal>
  );
}
