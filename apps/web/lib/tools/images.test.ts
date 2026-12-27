// @vitest-environment node
import { expect, test } from "vitest";
import {
  checkSize,
  colorCodes,
  colorFromHex,
  decodeImage,
  pointInImage,
  rasterType,
  resizeGeometry,
  selection,
} from "./images";
import { simulate } from "./vision";

test("缩放适应、居中裁剪和拉伸能预先给出导出尺寸", () => {
  const target = { width: 600, height: 300, fit: "inside", upscale: false } as const;
  expect(resizeGeometry(1000, 1000, target)).toEqual({
    width: 300,
    height: 300,
    dw: 300,
    dh: 300,
    dx: 0,
    dy: 0,
  });
  expect(resizeGeometry(100, 50, target).width).toBe(100);
  expect(resizeGeometry(100, 50, { ...target, upscale: true }).width).toBe(600);
  expect(resizeGeometry(1000, 1000, { ...target, fit: "cover" })).toEqual({
    width: 600,
    height: 300,
    dw: 600,
    dh: 600,
    dx: 0,
    dy: -150,
  });
  expect(resizeGeometry(1000, 1000, { ...target, fit: "stretch" })).toEqual({
    width: 600,
    height: 300,
    dw: 600,
    dh: 300,
    dx: 0,
    dy: 0,
  });
  expect(() => checkSize(0, 1)).toThrow();
  expect(() => checkSize(0.1, 1)).toThrow();
  expect(() => checkSize(8000, 5000)).toThrow();
});
test("缩放画布内的坐标与反向拖动以原图像素为准", () => {
  const rect = { left: 100, top: 300, width: 200, height: 100 };
  expect(pointInImage(150, 325, rect, 1000, 1000)).toEqual({ x: 250, y: 250 });
  expect(pointInImage(400, 210, rect, 1000, 1000)).toEqual({ x: 1000, y: 0 });
  expect(pointInImage(300, 400, rect, 1000, 1000, true)).toEqual({ x: 999, y: 999 });
  expect(pointInImage(100.15, 300.05, rect, 1000, 1000, true)).toEqual({ x: 0, y: 0 });
  expect(selection({ x: 10, y: 10 }, { x: 6, y: 7 })).toEqual({
    x: 6,
    y: 7,
    width: 4,
    height: 3,
    length: 5,
  });
});
test("从文件签名识别位图，拒绝伪装成图片的脚本和矢量标记", () => {
  const png = decodeImage("data:image/jpeg;base64,iVBORw0KGgo=");
  expect(png.type).toBe("image/png");
  expect(rasterType(new Uint8Array([255, 216, 255]))).toBe("image/jpeg");
  expect(() => decodeImage("data:image/png;base64,PHN2Zz48L3N2Zz4=")).toThrow("位图");
});
test("RGB、HEX 和 HSL 互转，近似预览保留透明通道", () => {
  expect(colorFromHex("#ff0000")).toEqual({
    hex: "#FF0000",
    rgb: "rgb(255, 0, 0)",
    hsl: "hsl(0, 100%, 50%)",
  });
  expect(colorCodes(0, 0, 255).hsl).toBe("hsl(240, 100%, 50%)");
  expect(colorCodes(0, 0, 0).hsl).toBe("hsl(0, 0%, 0%)");
  const pixels = new Uint8ClampedArray([255, 0, 0, 128, 255, 255, 255, 255]);
  simulate(pixels, "gray");
  expect(pixels[0]).toBe(pixels[2]);
  expect(pixels[3]).toBe(128);
  simulate(pixels, "protan");
  expect(Array.from(pixels.slice(4))).toEqual([255, 255, 255, 255]);
});

test("文字识别只在图像大小合适时复识，并过滤明显漏字的结果", async () => {
  const { bestText, cleanOutput, ocrScales } = await import("./ocr");
  expect(ocrScales(800, 200)).toEqual([1, 0.7, 1.5]);
  for (const scale of ocrScales(8000, 2000)) expect(scale * 8000).toBeLessThanOrEqual(3600);
  const first = { text: "欢迎使用开友工具箱", confidence: 88 };
  const second = { text: "欢迎 使用 开发 工具 箱", confidence: 94 };
  expect(bestText(first, { text: "工具箱", confidence: 99 })).toBe(first);
  expect(bestText(first, second)).toBe(second);
  expect(cleanOutput(`HELLO 1234\n${second.text}`)).toBe("HELLO 1234\n欢迎使用开发工具箱");
});
