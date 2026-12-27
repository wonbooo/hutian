import type { NamePreview, RenameSettings } from "./files";
import type { Job, Output } from "./forms";
export type RequestData =
  | { type: "text"; job: Job }
  | { type: "rename"; names: string[]; settings: RenameSettings };
export type TaskResult =
  | { type: "text"; output: Output }
  | { type: "rename"; rows: NamePreview[] }
  | { type: "error"; message: string };
export function runTask(task: RequestData, receive: (result: TaskResult) => void) {
  let worker: Worker;
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  } catch {
    receive({ type: "error", message: "浏览器未能启动本地处理线程，请检查站点权限。" });
    return () => {};
  }
  const timeout = setTimeout(
    () => finish({ type: "error", message: "运行超时，已停止此任务。请缩短输入或调整表达式。" }),
    task.type === "rename" || task.job.id === "regex" ? 3500 : 15000,
  );
  const cancel = () => {
    clearTimeout(timeout);
    worker.terminate();
  };
  function finish(result: TaskResult) {
    cancel();
    receive(result);
  }
  worker.onmessage = ({ data }: MessageEvent<TaskResult>) => finish(data);
  worker.onerror = () => finish({ type: "error", message: "加载本地工具失败，请刷新页面再试。" });
  worker.postMessage(task);
  return cancel;
}
