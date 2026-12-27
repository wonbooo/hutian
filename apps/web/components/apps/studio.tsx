import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useDesktop } from "@/components/desktop/state";
import { Button } from "@/components/ui/button";
import { message } from "@/lib/client/api";
import { downloadFile } from "@/lib/client/files";
import { sandboxDocument } from "@/lib/client/sandbox";
import { labels } from "@/lib/client/sdk";
import { type Permission, permissions } from "@/lib/market";
import { parsePackage } from "@/lib/validation/package";

const templates = {
  HTML: '<main><h1>我的小应用</h1><button onclick="this.textContent=Date.now()">读取时间</button></main>',
  "SDK 2": `<button id="btn">保存数字</button><output></output>
<script>
const show=value=>document.querySelector("output").textContent=value
hutian.get("n").then(v=>show(v||"0")).catch(e=>show(e.message))
btn.onclick=async()=>{try{
const n=String(Number(await hutian.get("n")||0)+1)
await hutian.set("n",n)
await hutian.register("增加计数")
show(n)
}catch(e){show(e.message)}}
if(hutian.command==="增加计数")btn.click()
</script>`,
  "Node.js": `const http=require('node:http')
http.createServer((req,res)=>{
 const n=Number(globalThis.hutian.getData()||0)+1
 globalThis.hutian.setData(String(n))
 console.log("请求计数",n)
 res.setHeader('Content-Type','text/html')
 res.end('<main>'+n+'</main>')
}).listen(process.env.PORT)`,
};
const debug = `<script>
const emit=text=>parent.postMessage({channel:"studio",text:String(text).slice(0,500)},"*")
addEventListener("error",e=>emit(e.message))
addEventListener("unhandledrejection",e=>emit(e.reason))
console.log=console.warn=console.error=(...args)=>emit(args.join(" "))
const data=new Map()
window.hutian={version:2,get:async k=>data.get(k)??null,set:async(k,v)=>data.set(k,v),notify:async t=>emit(t),send:async id=>emit("模拟发送 "+id),register:async t=>emit("模拟注册 "+t)}
</script>`;
const draftSchema = z.object({
  format: z.literal("hutian-editor/1"),
  source: z.string(),
  name: z.string().max(16),
  version: z.string().max(32),
  node: z.boolean(),
  esm: z.boolean(),
  rights: z.array(z.enum(permissions)).max(3),
});
function loadDraft(storage: string) {
  const raw = localStorage.getItem(storage);
  try {
    return draftSchema.parse(JSON.parse(raw ?? "null"));
  } catch {
    return {
      name: "我的小应用",
      version: "1.0.0",
      source: raw ?? templates.HTML,
      node: false,
      esm: false,
      rights: [],
    };
  }
}
export default function Studio() {
  const {
    open,
    data: { viewer },
    notify,
    confirm,
  } = useDesktop();
  const storage = `hutian:studio:${viewer.id}:editor`;
  const [draft] = useState(() => loadDraft(storage));
  const [name, rename] = useState(draft.name);
  const [version, bump] = useState(draft.version);
  const [source, write] = useState(draft.source);
  const [node, change] = useState(draft.node);
  const [esm, moduleFormat] = useState(draft.esm);
  const [rights, set] = useState<Permission[]>(draft.rights);
  const [preview, run] = useState("");
  const [log, show] = useState<string[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    function receive(e: MessageEvent) {
      if (
        e.source === frame.current?.contentWindow &&
        e.origin === "null" &&
        e.data?.channel === "studio" &&
        typeof e.data.text === "string"
      )
        show((old) => [...old.slice(-49), e.data.text.slice(0, 500)]);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  useEffect(() => {
    if (
      source === draft.source &&
      name === draft.name &&
      version === draft.version &&
      node === draft.node &&
      esm === draft.esm &&
      rights === draft.rights &&
      localStorage.getItem(storage) === null
    )
      return;
    try {
      localStorage.setItem(
        storage,
        JSON.stringify({ format: "hutian-editor/1", source, name, version, node, esm, rights }),
      );
    } catch {
      notify("未能保存编辑器草稿", undefined, true);
    }
  }, [storage, source, name, version, node, esm, rights, notify, draft]);
  async function importBundle(file: File) {
    try {
      if (file.size > 1048576) throw Error("应用包不能超过 1 MiB");
      const bundle = parsePackage(await file.text());
      confirm({
        title: "载入应用包？",
        body: `将用「${bundle.name}」的程序替换当前草稿。多文件 HTML 会展开为一个文件，原始应用包保持不变。`,
        label: "载入",
        onAccept: () => {
          rename(bundle.name);
          bump(bundle.version);
          write(bundle.content);
          change(bundle.kind === "node");
          moduleFormat(bundle.filename.endsWith(".mjs"));
          set(bundle.permissions ?? []);
          run("");
          show([]);
        },
      });
    } catch (error) {
      notify(message(error), undefined, true);
    }
  }
  function build(publish: boolean) {
    try {
      const entry = node ? (esm ? "server.mjs" : "server.cjs") : "index.html";
      const json = JSON.stringify({
        format: "hutian/1",
        kind: node ? "node" : "html",
        name,
        version,
        description: "使用壶天开发者中心创建",
        permissions: node ? [] : rights,
        entry,
        files: { [entry]: source },
      });
      const bundle = parsePackage(json);
      if (publish) open("publish", { section: bundle.kind, bundle });
      else downloadFile(new File([json], `${name}.hutian`, { type: "application/json" }));
    } catch (e) {
      notify(message(e), undefined, true);
    }
  }
  return (
    <div className="flex h-full flex-col gap-3 p-4 text-sm">
      <div className="flex flex-wrap gap-2">
        {Object.entries(templates).map(([label, raw]) => (
          <Button
            variant="outline"
            size="sm"
            key={label}
            onClick={() =>
              confirm({
                title: "载入模板？",
                body: "当前源码会被替换，请先导出需要保留的版本。",
                label: "载入",
                onAccept: () => {
                  write(raw);
                  moduleFormat(false);
                  change(label === "Node.js");
                  set(label === "SDK 2" ? ["storage"] : []);
                  run("");
                  show([]);
                },
              })
            }
          >
            {label}
          </Button>
        ))}
        <label className="cursor-pointer px-2 text-brand">
          打开应用包
          <input
            type="file"
            className="sr-only"
            accept=".hutian"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importBundle(file);
            }}
          />
        </label>
        <Button size="sm" onClick={() => build(false)}>
          导出应用包
        </Button>
        <Button size="sm" onClick={() => build(true)}>
          前往发布
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          className="entry-field flex-1"
          aria-label="软件名称"
          maxLength={16}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <input
          className="entry-field max-w-28"
          aria-label="软件版本"
          maxLength={32}
          value={version}
          onChange={(e) => bump(e.target.value)}
        />
        <select
          aria-label="运行方式"
          value={node ? "node" : "html"}
          onChange={(e) => change(e.target.value === "node")}
        >
          <option value="html">HTML</option>
          <option value="node">Node.js</option>
        </select>
        {node && (
          <select
            aria-label="模块格式"
            value={esm ? "esm" : "cjs"}
            onChange={(e) => moduleFormat(e.target.value === "esm")}
          >
            <option value="cjs">CommonJS</option>
            <option value="esm">ESM</option>
          </select>
        )}
      </div>
      {!node && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {permissions.map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={rights.includes(k)}
                onChange={(e) =>
                  set(e.target.checked ? [...rights, k] : rights.filter((x) => x !== k))
                }
              />{" "}
              {labels[k]}
            </label>
          ))}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              show([]);
              run(sandboxDocument(`${debug + source}<!--${Date.now()}-->`));
            }}
          >
            沙箱预览
          </Button>
        </div>
      )}
      <div className="grid min-h-0 flex-1 gap-3 @lg:grid-cols-2">
        <textarea
          aria-label="应用源码"
          spellCheck={false}
          value={source}
          onChange={(e) => write(e.target.value)}
          className="size-full resize-none rounded-xl bg-slate-950 p-3 font-mono text-xs leading-6 text-slate-100"
        />
        {node ? (
          <p className="rounded-xl bg-breeze p-4 text-hint">
            Node.js 需要通过个人发布安装并在隔离容器中调试。任务管理器可查看控制台日志。
          </p>
        ) : (
          <div className="flex min-h-0 flex-col gap-2">
            <iframe
              ref={frame}
              sandbox="allow-scripts"
              title="应用沙箱预览"
              srcDoc={preview}
              className="min-h-0 w-full flex-1 rounded-xl border bg-white"
            />
            <pre className="max-h-24 overflow-auto rounded-lg bg-slate-50 p-2 text-xs">
              {log.join("\n") || "控制台 · 预览仅用模拟权限和临时数据"}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
