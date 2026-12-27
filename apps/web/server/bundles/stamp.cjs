const http = require("node:http");
const { randomUUID } = require("node:crypto");

const page = `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><title>时光邮戳</title>
<style>
*{box-sizing:border-box}body{margin:0;display:grid;min-height:100dvh;place-items:center;color:#243f39;background:#dceae3;
background-image:radial-gradient(#c8ddd2 .8px,transparent .9px);background-size:7px 7px;font:14px system-ui}
main{width:min(91%,510px);margin:20px 0;background:#fffdf7;border-radius:10px;overflow:hidden;box-shadow:0 12px 30px #19493618,0 1px 3px #19493617}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 24px 12px;border-top:7px solid transparent;border-image:repeating-linear-gradient(-50deg,#dc6d57 0 10px,#fffdf7 10px 21px,#307b70 21px 31px,#fffdf7 31px 42px) 7}
h1{letter-spacing:3px;font:600 25px/1.3 Georgia,'Songti SC',serif;margin:0 0 6px}
small{display:block;letter-spacing:.18em;color:#58857d;font:11px monospace}
aside{width:68px;aspect-ratio:1;transform:rotate(10deg);border:3px double;border-radius:50%;display:grid;align-content:center;justify-items:center;gap:2px;font:11px serif;color:#c9553e}
aside b{font-size:16px;letter-spacing:3px;text-indent:3px;padding:2px;border-block:1px solid}
section{padding:0 24px 18px}textarea,button,output{display:block;font:inherit;width:100%;border:0}
textarea{resize:vertical;background:repeating-linear-gradient(transparent 0 29px,#dae2d9 29px 30px);color:#294a43;line-height:30px;height:90px;padding:0 4px}
textarea:focus-visible{outline:1px dashed #37826a;outline-offset:4px}
button{cursor:pointer;margin-top:18px;color:white;background:#176a56;border-radius:8px;padding:11px;letter-spacing:.2em}
button:hover{background:#105442}button:disabled{opacity:.7}
footer{border-top:1px dashed #bbcec0;padding:14px 24px 17px;line-height:20px;color:#497267;font-size:12px}
output{overflow-wrap:anywhere;white-space:pre-wrap;font-variant-numeric:tabular-nums}
</style>
<main>
<header><div><h1>时光邮戳</h1><small>HUTIAN POST</small></div>
<aside>壶 天<b>时光</b>✧</aside></header>
<section><textarea aria-label="文字" maxlength="300" placeholder="写下一句话，盖上此刻的时间…"></textarea>
<button type="button">盖上邮戳</button></section>
<footer><output>每枚邮戳由当前窗口的 Node.js 服务生成，关窗后重新计数。</output></footer>
</main>
<script>
const button=document.querySelector("button");
const output=document.querySelector("output");
button.onclick=async()=>{
  button.disabled=true;
  try {
    const res=await fetch("/stamp",{method:"POST",body:document.querySelector("textarea").value});
    if(!res.ok)throw new Error("request");
    const stamp=await res.json();
    output.textContent=[stamp.text,new Date(stamp.at).toLocaleString("zh-CN")+"　·　"+stamp.id.slice(0,8).toUpperCase(),
      "Node.js "+stamp.node+"　·　第 "+stamp.number+" 枚邮戳"].filter(Boolean).join("\\n");
  }catch{output.textContent="邮戳生成失败，请重新打开窗口。"}
  finally{button.disabled=false;}
};
</script></html>`;

let counter = 0;
http
  .createServer((req, res) => {
    if (req.url === "/" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
      return;
    }
    if (req.url !== "/stamp" || req.method !== "POST") {
      res.writeHead(404).end();
      return;
    }
    let text = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      text += chunk;
    });
    req.on("end", () => {
      const stamp = {
        text: text.trim().slice(0, 300),
        at: new Date().toISOString(),
        id: randomUUID(),
        node: process.version,
        number: ++counter,
      };
      res
        .writeHead(200, { "Content-Type": "application/json; charset=utf-8" })
        .end(JSON.stringify(stamp));
    });
  })
  .listen(Number(process.env.PORT) || 3000, "127.0.0.1");
