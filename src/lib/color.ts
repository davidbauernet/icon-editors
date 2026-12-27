export type ColorChannels = [number, number, number];

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeColor(value: unknown): string | null {
  if (typeof value !== 'string' || !/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(value)) return null;
  const color = value.toLowerCase();
  return color.slice(7) === 'ff' ? color.slice(0, 7) : color;
}

export function readHexInput(text: string): string | null {
  const hex = text.trim().replace(/^#/, '');
  return /^[\da-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null;
}

export function decodeColor(color: string) {
  return {
    hex: color.slice(0, 7),
    rgb: [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16)) as ColorChannels,
    alpha: color.length === 9 ? parseInt(color.slice(7), 16) / 255 : 1,
  };
}

export function opacityPercent(color: string): number {
  return Math.round(decodeColor(color).alpha * 100);
}

function hexByte(value: number): string {
  return Math.round(clamp(value, 0, 255)).toString(16).padStart(2, '0');
}

export function withOpacity(color: string, percent: number): string {
  const hex = color.slice(0, 7);
  return percent === 100 ? hex : hex + hexByte(percent / 100 * 255);
}

export function rgbToHex(rgb: ColorChannels): string {
  return `#${rgb.map(hexByte).join('')}`;
}

export function withHex(color: string, hex: string): string {
  return hex + color.slice(7);
}
