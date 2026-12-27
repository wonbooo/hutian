import "server-only";

// 这段固定引导代码只在无外网的容器里执行。应用和请求都通过 stdin 传入。
// 宿主只把 stdout 当作不可信数据，不转发容器的 Cookie、响应头或重定向。
export const containerBridge = String.raw`
const fs = require("node:fs");
const http = require("node:http");
const readline = require("node:readline");
const input = readline.createInterface({input:process.stdin,crlfDelay:Infinity});
const send = value=>process.stdout.write("@hutian "+JSON.stringify(value)+"\n");
console.log = console.info = console.debug = console.error;
let record="",dirty=false;
globalThis.hutian=Object.freeze({getData:()=>record,setData:(text)=>{if(typeof text!=="string"||text.length>65536)throw Error("应用存储最多 65536 字");record=text;dirty=true}});
function call({path,method,body,contentType},start=Date.now()) {
  const req=http.request({
    host:"127.0.0.1",port:3000,path,method,
    headers:{"content-type":contentType, "content-length":Buffer.byteLength(body)}
  },response=>{
    const chunks=[];
    let total=0;
    response.on("data",chunk=>{
      total+=chunk.length;
      if(total>512*1024)process.exit(5);
      chunks.push(chunk);
    });
    response.on("end",()=>{
      const mime=(response.headers["content-type"]||"").split(";")[0].trim();
      send({status:response.statusCode,...(dirty?{record}:{}),body:Buffer.concat(chunks).toString("utf8"),
        contentType:["text/html","application/json"].includes(mime)?mime:"text/plain"});dirty=false;
    });
  });
  req.on("error",error=>{
    if(error.code==="ECONNREFUSED"&&Date.now()-start<4000) {
      setTimeout(()=>call({path,method,body,contentType},start),50);
    } else process.exit(4);
  });
  req.end(body);
}
let first=true;
input.on("line",async line=>{
  const item=JSON.parse(line);
  if(first){
    first=false;record=item.initial||"";
    const filename=item.format==="mjs"?"/tmp/app.mjs":"/tmp/app.cjs";
    fs.writeFileSync(filename,item.source,{flag:"wx"});
    process.argv[1]=filename;
    await import(filename);
  }
  call(item.call);
});
input.on("close",()=>process.exit(0));
`;
