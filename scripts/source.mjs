import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const [action, filename, ...args] = process.argv.slice(2);
if (!filename || !["init", "proof", "build"].includes(action))
  throw Error(
    "用法：source init <私钥> | proof <私钥> <用户ID> | build <私钥> <目录名> <输出.json> <应用.hutian> ...",
  );
if (action === "init") {
  const { privateKey } = generateKeyPairSync("ed25519");
  const content = privateKey.export({ type: "pkcs8", format: "pem" });
  await writeFile(filename, content, { flag: "wx", mode: 0o600 });
  console.log("已创建私钥。请置于仓库之外并妥善保管。");
} else {
  const key = createPrivateKey(await readFile(filename));
  if (key.asymmetricKeyType !== "ed25519") throw Error("需要 Ed25519 私钥");
  const publicKey = createPublicKey(key).export({ type: "spki", format: "der" }).toString("base64");
  const signature = (data) => sign(null, Buffer.from(data), key).toString("base64");
  if (action === "proof") {
    if (!args[0]) throw Error("请指定用户 ID");
    console.log(
      JSON.stringify({ publicKey, signature: signature(`hutian-developer/1\n${args[0]}`) }),
    );
  } else {
    const [name, output, ...files] = args;
    if (!files.length || files.length > 50 || !name.trim() || name.length > 48)
      throw Error("需要目录名和 1 至 50 个应用包");
    const apps = [];
    for (const f of files) {
      const raw = await readFile(f, "utf8");
      if (Buffer.byteLength(raw) > 1048576 || JSON.parse(raw).format !== "hutian/1")
        throw Error(`无效的应用包 ${f}`);
      apps.push(raw);
    }
    const payload = JSON.stringify({ format: "hutian-source/1", name, apps });
    const body = JSON.stringify({ payload, publicKey, signature: signature(payload) });
    if (Buffer.byteLength(body) > 16777216) throw Error("目录超过 16 MiB，请拆分");
    await writeFile(output, body, { flag: "wx" });
    console.log("来源公钥", publicKey);
  }
}
