const contentPolicy =
  "default-src 'none'; img-src data: blob:; media-src data: blob:; font-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; frame-src 'none'; form-action 'none'; connect-src 'none'";

// 只桥接以 / 开头的同应用请求。容器标识、壶天身份和 Cookie 不进入子页面。
const bridge = `<script>
window.fetch = async function(input, options={}) {
  if (typeof input!=="string" || !input.startsWith("/") || input.startsWith("//")) {
    throw new TypeError("仅支持应用内部的绝对路径");
  }
  if (options.body!=null && typeof options.body!=="string") throw new TypeError("仅支持文本请求体");
  const headers=new Headers(options.headers);
  const call={method:(options.method||"GET").toUpperCase(),path:input,body:options.body||"",
    contentType:(headers.get("content-type")||"text/plain").split(";")[0]};
  return new Promise((resolve,reject)=>{
    const {port1,port2}=new MessageChannel();
    const timeout=setTimeout(()=>{port1.close();reject(new Error("请求超时"))},18000);
    port1.onmessage=({data})=>{
      clearTimeout(timeout);port1.close();
      if(data.error)reject(new Error(data.error));
      else resolve(new Response([204,205,304].includes(data.status)?null:data.body,{status:data.status,headers:{"Content-Type":data.contentType}}));
    };
    parent.postMessage({channel:"hutian-node",call},"*",[port2]);
  });
};
</script>`;

// CSP 在上传的任何标记前生效。srcDoc 仅用于 sandbox="allow-scripts" 的不透明源。
export function sandboxDocument(html: string, node = false) {
  return (
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    contentPolicy +
    '"><meta name="referrer" content="no-referrer">' +
    (node ? bridge : "") +
    html
  );
}
