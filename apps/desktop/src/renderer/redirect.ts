/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
type Answer = { message: string; url?: string; local?: boolean };
declare global {
  interface Window {
    welcome: { action: (kind: string, url: string) => Promise<Answer> };
  }
}
function field<T extends HTMLElement>(id: string) {
  const element = document.querySelector<T>(id);
  if (!element) throw Error(`缺少控件 ${id}`);
  return element;
}
const address = field<HTMLInputElement>("#url");
const status = field<HTMLElement>("#status");
const buttons = document.querySelectorAll("button");
async function run(kind: string) {
  status.textContent = kind === "local" ? "正在准备本机工作空间…" : "正在连接…";
  buttons.forEach((b) => {
    b.disabled = true;
  });
  try {
    const result = await window.welcome.action(kind, address.value);
    if (kind === "init") {
      address.value = result.url ?? "";
      const local = field<HTMLButtonElement>("#local");
      local.hidden = !result.local;
    }
    status.textContent = result.message;
  } catch {
    status.textContent = "操作失败，请重试。";
  } finally {
    buttons.forEach((b) => {
      b.disabled = false;
    });
  }
}
buttons.forEach((b) => {
  b.onclick = () => void run(b.id);
});
address.onkeydown = (e) => {
  if (e.key === "Enter") document.getElementById("connect")?.click();
};
void run("init");

export {};
