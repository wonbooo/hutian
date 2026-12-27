import { useEffect, useRef } from "react";
import { useWindows } from "./windows";

export function PointerOverlay() {
  const mode = useWindows((state) => state.pointer);
  const cursor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = cursor.current;
    if (!node || mode === "off") return;
    let timer = 0;
    const move = (event: PointerEvent) => {
      if (mode === "click" && event.type !== "pointerdown") return;
      node.style.setProperty("--cursor-x", `${event.clientX}px`);
      node.style.setProperty("--cursor-y", `${event.clientY}px`);
      node.hidden = false;
      if (mode === "click") {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          node.hidden = true;
        }, 420);
      }
    };
    const hide = () => {
      node.hidden = true;
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerdown", move, true);
    window.addEventListener("blur", hide);
    document.documentElement.addEventListener("pointerleave", hide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerdown", move, true);
      window.removeEventListener("blur", hide);
      document.documentElement.removeEventListener("pointerleave", hide);
    };
  }, [mode]);
  if (mode === "off") return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[155] overflow-hidden" aria-hidden="true">
      <div key={mode} ref={cursor} hidden data-mode={mode} className="pointer-marker" />
      <span className="absolute top-14 right-4 rounded-full bg-slate-950/80 px-3 py-1.5 text-xs text-white">
        Esc 退出指针效果
      </span>
    </div>
  );
}
