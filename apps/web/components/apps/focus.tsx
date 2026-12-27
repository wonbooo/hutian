import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const choices = [5, 15, 25, 45];
export function Focus() {
  const [minutes, choose] = useState(25);
  const [remaining, setRemaining] = useState(1500);
  const [end, setEnd] = useState<number>();
  function reset(next: number) {
    setEnd(undefined);
    choose(next);
    setRemaining(next * 60);
  }
  useEffect(() => {
    if (!end) return;
    const interval = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRemaining(left);
      if (!left) setEnd(undefined);
    }, 200);
    return () => clearInterval(interval);
  }, [end]);
  const display = [Math.floor(remaining / 60), remaining % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 bg-linear-to-b from-white to-rose-50/70 p-5">
      <div className="flex items-center gap-1.5">
        {choices.map((duration) => (
          <button
            type="button"
            key={duration}
            disabled={!!end}
            onClick={() => reset(duration)}
            aria-pressed={minutes === duration}
            className={cn(
              "rounded-full px-3 py-1.5 text-sm text-hint hover:bg-rose-50",
              minutes === duration && "bg-rose-100 font-medium text-rose-600",
            )}
          >
            {duration} 分
          </button>
        ))}
      </div>
      <div className="relative grid size-56 place-items-center">
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full -rotate-90"
          viewBox="0 0 220 220"
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
        >
          <circle cx="110" cy="110" r="103" className="text-rose-100" />
          <circle
            cx="110"
            cy="110"
            r="103"
            pathLength="1"
            className="text-rose-400 transition-all"
            strokeLinecap="round"
            strokeDasharray="1"
            strokeDashoffset={1 - remaining / (minutes * 60)}
          />
        </svg>
        <div className="text-center">
          <div role="timer" className="text-5xl font-light tabular-nums">
            {display}
          </div>
          <p className="mt-3 text-sm text-hint">
            {!remaining
              ? "已完成，休息一下"
              : end
                ? "专注中"
                : remaining === minutes * 60
                  ? "准备开始"
                  : "已暂停"}
          </p>
        </div>
      </div>
      <div className="flex gap-3">
        <Button
          className="h-10 min-w-28 rounded-full bg-rose-500 hover:bg-rose-600"
          onClick={() => {
            if (end) {
              setRemaining(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
              setEnd(undefined);
            } else {
              const seconds = remaining || minutes * 60;
              setRemaining(seconds);
              setEnd(Date.now() + seconds * 1000);
            }
          }}
        >
          {end ? <Pause /> : <Play />}
          {end
            ? "暂停"
            : !remaining
              ? "再来一次"
              : remaining === minutes * 60
                ? "开始专注"
                : "继续"}
        </Button>
        <Button
          aria-label="重置计时"
          variant="outline"
          className="size-10 rounded-full"
          onClick={() => reset(minutes)}
        >
          <RotateCcw />
        </Button>
      </div>
    </div>
  );
}
