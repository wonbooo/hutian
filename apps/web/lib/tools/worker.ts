import { runJob } from "./engine";
import { renameFiles } from "./files";
import type { RequestData, TaskResult } from "./tasks";

globalThis.onmessage = async ({ data }: MessageEvent<RequestData>) => {
  let response: TaskResult;
  try {
    if (data.type === "rename")
      response = { type: "rename", rows: renameFiles(data.names, data.settings) };
    else response = { type: "text", output: await runJob(data.job) };
  } catch (error) {
    response = {
      type: "error",
      message: error instanceof Error ? error.message.slice(0, 3072) : "无法处理输入内容",
    };
  }
  globalThis.postMessage(response);
};
