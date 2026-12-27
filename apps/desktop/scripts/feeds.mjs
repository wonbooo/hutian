import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
/** @param {string} directory @param {string} version */
export async function prepareFeeds(directory, version) {
  const releaseDate = new Date().toISOString();
  for (const arch of ["x64", "arm64"]) {
    const x64 = arch === "x64";
    /** @type {[string,string[]][]} */
    const targets = [
      ["", [`win-${arch}.exe`]],
      ["-mac", [`mac-${arch}.zip`]],
      [
        x64 ? "-linux" : "-linux-arm64",
        x64
          ? ["linux-x86_64.AppImage", "linux-amd64.deb"]
          : ["linux-arm64.AppImage", "linux-arm64.deb"],
      ],
    ];
    for (const [channel, names] of targets) {
      const files = [];
      for (const name of names) {
        const url = `hutian-${version}-${name}`;
        const file = join(directory, url);
        const sha = createHash("sha512");
        for await (const chunk of createReadStream(file)) sha.update(chunk);
        files.push({ url, sha512: sha.digest("base64"), size: (await stat(file)).size });
      }
      if (!files[0]) throw Error("更新通道没有安装文件");
      await writeFile(
        join(directory, `latest-${arch}${channel}.yml`),
        `${JSON.stringify(
          { version, releaseDate, files, path: files[0].url, sha512: files[0].sha512 },
          null,
          2,
        )}\n`,
      );
    }
  }
}
