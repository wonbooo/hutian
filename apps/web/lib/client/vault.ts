// Portable encrypted backup envelope. Salt and nonce precede AES-GCM ciphertext and tag.
const encoder = new TextEncoder();
const marker = encoder.encode("HUTIAN01");
async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(data: ArrayBuffer, password: string) {
  if (password.length < 8) throw Error("备份密码至少 8 位");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: marker },
    await derive(password, salt),
    data,
  );
  return new Blob([marker, salt, iv, encrypted]);
}
export async function unseal(file: Blob, password: string) {
  const header = new Uint8Array(await file.slice(0, 36).arrayBuffer());
  if (!marker.every((v, i) => header[i] === v)) return file.arrayBuffer();
  if (!password) throw Error("请输入备份密码");
  try {
    return await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: header.slice(24, 36), additionalData: marker },
      await derive(password, header.slice(8, 24)),
      await file.slice(36).arrayBuffer(),
    );
  } catch {
    throw Error("密码错误或备份已损坏");
  }
}
