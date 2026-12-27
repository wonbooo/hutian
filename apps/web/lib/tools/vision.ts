// Machado、Oliveira、Fernandes (2009)，线性 RGB，完整强度模拟的系数。
// https://github.com/njsmith/colorspacious/blob/master/colorspacious/cvd.py
const matrices = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
  gray: [
    [0.2126, 0.7152, 0.0722],
    [0.2126, 0.7152, 0.0722],
    [0.2126, 0.7152, 0.0722],
  ],
} as const;
export type VisionMode = keyof typeof matrices;
const linear = Array.from({ length: 256 }, (_, n) => {
  const c = n / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const srgb = Array.from({ length: 4097 }, (_, n) => {
  const c = n / 4096;
  return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
});
export function simulate(data: Uint8ClampedArray, mode: VisionMode) {
  const matrix = matrices[mode];
  for (let i = 0; i < data.length; i += 4) {
    const r = linear[data[i] ?? 0] ?? 0,
      g = linear[data[i + 1] ?? 0] ?? 0,
      b = linear[data[i + 2] ?? 0] ?? 0;
    let channel = i;
    for (const [x, y, z] of matrix) {
      const value = Math.min(1, Math.max(0, r * x + g * y + b * z));
      data[channel++] = srgb[Math.round(value * 4096)] ?? 0;
    }
  }
}
