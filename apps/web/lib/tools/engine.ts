import {
  checkXml,
  cronPreview,
  jsonFormat,
  jsonQuery,
  sqlFormat,
  tableConvert,
  xmlFormat,
  yamlConvert,
} from "./data";
import type { Job, Output } from "./forms";
import { generate, hashData, hex } from "./generators";
import {
  dateOutput,
  jwtInfo,
  listActions,
  numberBase,
  regexResult,
  textActions,
  textDiff,
  toBase64,
  unbase64,
  utf8,
} from "./text";

const MiB = 1024 * 1024;
export const maxText = MiB;
export const fileLimit = 64 * MiB;
async function gzip(input: string, decode: boolean) {
  const bytes = decode ? unbase64(input) : new TextEncoder().encode(input);
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(decode ? new DecompressionStream("gzip") : new CompressionStream("gzip"));
  const reader = stream.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4 * MiB) throw new Error("解压结果超过 4 MiB");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const data = new Uint8Array(await new Blob(chunks).arrayBuffer());
  return {
    value: decode ? utf8(data) : toBase64(data),
    detail: `${bytes.length.toLocaleString()} 字节 → ${size.toLocaleString()} 字节`,
  };
}

async function certificate(input: string, file?: File) {
  let bytes = file
    ? new Uint8Array(await file.arrayBuffer())
    : unbase64(
        input.trim().replace(/^-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----$/g, ""),
      );
  if (file && bytes[0] !== 48) {
    const pem = utf8(bytes);
    bytes = unbase64(
      pem.trim().replace(/^-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----$/g, ""),
    );
  }
  await import("reflect-metadata");
  const { X509Certificate } = await import("@peculiar/x509");
  try {
    const cert = new X509Certificate(bytes);
    const lines = [
      ["主体", cert.subject],
      ["签发者", cert.issuer],
      ["序列号", cert.serialNumber],
      ["生效时间", cert.notBefore.toISOString()],
      ["到期时间", cert.notAfter.toISOString()],
      ["公钥算法", cert.publicKey.algorithm.name],
      ["签名算法", cert.signatureAlgorithm.name],
      ["SHA-256 指纹", hex(await cert.getThumbprint("SHA-256")).toUpperCase()],
    ];
    const now = new Date();
    return {
      value: lines.map(([k, v]) => `${k}    ${v}`).join("\n"),
      detail: now < cert.notBefore ? "尚未生效" : now > cert.notAfter ? "已过期" : "在有效期内",
    };
  } catch {
    throw new Error("无法读取 X.509 公钥证书，请选择单张 DER 或 PEM 证书");
  }
}

// 使用固定文件名和参数，与桌面隔离的 Worker 只接触内存中的 XML 和 XSD。
function validateXml(xml: string, schema: string) {
  checkXml(xml);
  checkXml(schema);
  const worker = new Worker("/api/tool-assets/xmllint-browser.mjs", { type: "module" });
  const inputFiles = [{ fileName: "input.xml", contents: xml }];
  const args = ["--nonet", "--noout", "input.xml"];
  if (schema.trim()) {
    inputFiles.push({ fileName: "schema.xsd", contents: schema });
    args.unshift("--schema", "schema.xsd");
  }
  return new Promise<Output>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<{ exitCode: number; stderr: string }>) => {
      if (data.exitCode === 0)
        resolve({
          value: schema.trim() ? "XML 符合 XSD 架构。" : "XML 结构有效。",
          detail: "校验通过",
        });
      else reject(new Error(data.stderr || "XML 校验未通过"));
    };
    worker.onerror = () => reject(new Error("无法载入本地 XML 校验器"));
    worker.postMessage({
      "xmllint-wasm": true,
      inputFiles,
      args,
      initialMemory: 256,
      maxMemory: 512,
    });
  }).finally(() => worker.terminate());
}

async function transform(job: Job): Promise<Output> {
  const { id, input, second, options: o, file } = job;
  const decode = o.mode === "decode";
  switch (id) {
    case "json":
      return jsonFormat(input, o);
    case "yaml":
      return yamlConvert(input, o);
    case "csv":
    case "paste":
      return tableConvert(job);
    case "sql":
      return sqlFormat(input, o);
    case "xml":
      return xmlFormat(input, o);
    case "xsd":
      return validateXml(input, second);
    case "jsonpath":
      return jsonQuery(input, o);
    case "cron":
      return cronPreview(input, o);
    case "timestamp":
      return dateOutput(input, o.mode);
    case "radix":
      return numberBase(input, o);
    case "jwt":
      return jwtInfo(input);
    case "certificate":
      return certificate(input, file);
    case "gzip":
      return gzip(input, decode);
    case "url": {
      if (o.format === "uri") return { value: decode ? decodeURI(input) : encodeURI(input) };
      const form = o.format === "form";
      if (decode) return { value: decodeURIComponent(form ? input.replaceAll("+", " ") : input) };
      return {
        value: form
          ? new URLSearchParams([["q", input]]).toString().slice(2)
          : encodeURIComponent(input),
      };
    }
    case "html": {
      const { escapeUTF8, decodeHTML } = await import("entities");
      return { value: decode ? decodeHTML(input) : escapeUTF8(input) };
    }
    case "base64": {
      if (decode) return { value: utf8(unbase64(input)) };
      const value = toBase64(new TextEncoder().encode(input));
      return {
        value:
          o.format === "url"
            ? value.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
            : value,
      };
    }
    case "escape": {
      if (decode) return { value: JSON.parse(`"${input}"`) };
      if (o.mode === "unicode")
        return {
          value: input.replace(
            /[\s\S]/g,
            (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
          ),
        };
      return { value: JSON.stringify(input).slice(1, -1) };
    }
    case "text":
      return { value: textActions(input, o.mode) };
    case "lists":
      return listActions(input, second, o);
    case "regex":
      return regexResult(input, o);
    case "diff":
      return textDiff(input, second, o);
    case "uuid":
    case "password":
    case "lorem":
      return generate(job);
    case "hash":
      return hashData(job);
    default:
      throw new Error("请选择文本工具");
  }
}
export async function runJob(job: Job) {
  if (job.input.length > maxText || job.second.length > maxText)
    throw new Error("每个文本框最多处理 1,048,576 个字符");
  if (job.file && job.file.size > (job.id === "hash" ? fileLimit : MiB))
    throw new Error(job.id === "hash" ? "文件不能超过 64 MiB" : "证书不能超过 1 MiB");
  const result = await transform(job);
  if (result.value.length > 4 * MiB) throw new Error("输出过大，请分批处理");
  return result;
}
