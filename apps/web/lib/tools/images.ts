import { unbase64 } from "./text";

export type Raster = "image/png" | "image/jpeg" | "image/webp" | "image/bmp" | "image/gif";
export type ImageFormat = "png" | "jpeg" | "webp";
export const maxPixels = 24_000_000;
export function checkSize(width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    Math.min(width, height) < 1 ||
    Math.max(width, height) > 12000 ||
    width * height > maxPixels
  )
    throw new Error("有效尺寸为 1 到 12000 像素，总像素不超过 2400 万");
}
export function rasterType(bytes: Uint8Array): Raster {
  const starts = (...header: number[]) => header.every((b, i) => bytes[i] === b);
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return "image/png";
  if (starts(255, 216, 255)) return "image/jpeg";
  if (starts(71, 73, 70, 56)) return "image/gif";
  if (starts(66, 77)) return "image/bmp";
  if (starts(82, 73, 70, 70) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP")
    return "image/webp";
  throw new Error("请选择 PNG、JPEG、WebP、GIF 或 BMP 位图");
}
export function decodeImage(value: string) {
  if (value.length > 12 * 1024 * 1024) throw new Error("Base64 内容过大，请选择 8 MiB 以内的图片");
  const bytes = unbase64(value.trim().replace(/^data:image\/[\w.+-]+;base64,/i, ""));
  if (bytes.length > 8 * 1024 * 1024) throw new Error("图片超过 8 MiB");
  const type = rasterType(bytes);
  return new File([bytes], `image.${type.slice(6)}`, { type });
}
export async function readBitmap(file: Blob) {
  if (file.size > 32 * 1024 * 1024) throw new Error("单张图片最多 32 MiB");
  rasterType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  let img: ImageBitmap;
  try {
    img = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("图片解码失败，请检查文件是否完整");
  }
  try {
    checkSize(img.width, img.height);
    return img;
  } catch (error) {
    img.close();
    throw error;
  }
}
export function canvasContext(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器无法创建绘图画布");
  return ctx;
}
export function drawBitmap(canvas: HTMLCanvasElement, image: ImageBitmap, maxSide = 12000) {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvasContext(canvas);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return ctx;
}
export function encodeCanvas(canvas: HTMLCanvasElement, type = "image/png", quality = 0.92) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.type !== type)
          reject(new Error("当前浏览器不支持这种输出格式或尺寸过大"));
        else resolve(blob);
      },
      type,
      quality,
    ),
  );
}
export async function captureFrame(signal: AbortSignal) {
  if (!navigator.mediaDevices?.getDisplayMedia)
    throw new Error("当前环境不支持屏幕共享，请粘贴或导入本机截图。");
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  const video = document.createElement("video");
  let timer: number | undefined;
  const canvas = document.createElement("canvas");
  const stop = () => {
    for (const track of stream.getTracks()) if (track.readyState !== "ended") track.stop();
  };
  try {
    signal.throwIfAborted();
    signal.addEventListener("abort", stop, { once: true });
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await Promise.race([
      video.play(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("屏幕图像加载超时")), 10000);
      }),
    ]);
    signal.throwIfAborted();
    checkSize(video.videoWidth, video.videoHeight);
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvasContext(canvas).drawImage(video, 0, 0);
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
    window.clearTimeout(timer);
    video.srcObject = null;
  }
  const png = await encodeCanvas(canvas);
  signal.throwIfAborted();
  return new File([png], "screenshot.png", { type: "image/png" });
}

export type ResizeOptions = {
  width: number;
  height: number;
  fit: "inside" | "cover" | "stretch" | "original";
  upscale: boolean;
};
export function resizeGeometry(width: number, height: number, o: ResizeOptions) {
  checkSize(width, height);
  if (o.fit === "original") return { width, height, dx: 0, dy: 0, dw: width, dh: height };
  checkSize(o.width, o.height);
  if (o.fit === "stretch")
    return { width: o.width, height: o.height, dx: 0, dy: 0, dw: o.width, dh: o.height };
  const cover = o.fit === "cover";
  let scale = (cover ? Math.max : Math.min)(o.width / width, o.height / height);
  if (!cover && !o.upscale) scale = Math.min(scale, 1);
  const dw = Math.max(1, Math.round(width * scale)),
    dh = Math.max(1, Math.round(height * scale));
  if (cover)
    return {
      width: o.width,
      height: o.height,
      dx: Math.round((o.width - dw) / 2),
      dy: Math.round((o.height - dh) / 2),
      dw,
      dh,
    };
  return { width: dw, height: dh, dx: 0, dy: 0, dw, dh };
}
export function resizeCanvas(img: ImageBitmap, options: ResizeOptions, format: ImageFormat) {
  const { width, height, dx, dy, dw, dh } = resizeGeometry(img.width, img.height, options);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvasContext(canvas);
  if (format === "jpeg") {
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(img, dx, dy, dw, dh);
  return canvas;
}
export function colorCodes(r: number, g: number, b: number) {
  const hex =
    "#" +
    [r, g, b]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const delta = max - min;
  let angle = 0;
  if (delta)
    angle =
      60 * (max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4);
  const light = (max + min) / 510;
  const sat = delta ? delta / (255 * (1 - Math.abs(2 * light - 1))) : 0;
  return {
    hex,
    rgb: `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${Math.round(angle + 360) % 360}, ${Math.round(sat * 100)}%, ${Math.round(light * 100)}%)`,
  };
}
export function colorFromHex(hex: string) {
  return colorCodes(
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  );
}
export function pointInImage(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
  pixel = false,
) {
  const clamp = (value: number, max: number) =>
    Math.max(0, pixel ? Math.min(max - 1, Math.floor(value)) : Math.min(max, Math.round(value)));
  return {
    x: clamp(((x - rect.left) * width) / rect.width, width),
    y: clamp(((y - rect.top) * height) / rect.height, height),
  };
}
export type Point = { x: number; y: number };
export function selection(a: Point, b: Point) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
    length: Math.hypot(b.x - a.x, b.y - a.y),
  };
}
