import { createServer } from "node:http";
import page from "./index.html";

// pnpm pack:node 会把 HTML 和普通 JS 依赖一起打入上传文件。
const port = Number(process.env.PORT || 3000);
createServer((request, response) => {
  if (request.method === "GET" && request.url === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
    return;
  }

  if (request.method === "GET" && request.url === "/api/clock") {
    response.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        now: new Date().toISOString(),
        runtime: process.version,
      }),
    );
    return;
  }

  response.writeHead(404).end();
}).listen(port, "127.0.0.1");
