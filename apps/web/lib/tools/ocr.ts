export type Recognition = { text: string; confidence: number };

function length(text: string) {
  return Array.from(text.replace(/\s+/g, "")).length;
}
export function bestText(original: Recognition, other: Recognition) {
  const size = length(original.text),
    candidate = length(other.text);
  if (!candidate || candidate < size * 0.85) return original;
  return !size || other.confidence > original.confidence ? other : original;
}
export function ocrScales(width: number, height: number) {
  const longest = Math.max(width, height);
  const first = Math.min(1, 3600 / longest);
  const retry = Math.min(1.5, 3600 / longest);
  const options = [first, first * 0.7];
  if (retry > first * 1.15) options.push(retry);
  return options.filter((scale, i) => !i || scale * scale * width * height <= 6_000_000);
}
export function cleanOutput(text: string) {
  return text.trim().replace(/(\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, "$1");
}
