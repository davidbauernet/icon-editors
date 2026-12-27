import { clamp, rgbToHex, type ColorChannels } from '~/lib/color';

export interface Hsv {
  hue: number;
  saturation: number;
  value: number;
}

export function wrapHue(hue: number): number {
  return ((hue % 360) + 360) % 360;
}

export function rgbToHsv([red, green, blue]: ColorChannels, fallbackHue = 0): Hsv {
  const max = Math.max(red, green, blue);
  const chroma = max - Math.min(red, green, blue);
  let hue = fallbackHue;
  if (chroma > 0) {
    if (max === red) hue = (green - blue) / chroma * 60;
    else if (max === green) hue = ((blue - red) / chroma + 2) * 60;
    else hue = ((red - green) / chroma + 4) * 60;
    hue = wrapHue(hue);
  }
  return { hue, saturation: max === 0 ? 0 : chroma / max, value: max / 255 };
}

function hueToRgb(hue: number, chroma: number, offset: number): ColorChannels {
  const sector = wrapHue(hue) / 60;
  const mid = chroma * (1 - Math.abs(sector % 2 - 1));
  const sectors: ColorChannels[] = [
    [chroma, mid, 0], [mid, chroma, 0], [0, chroma, mid],
    [0, mid, chroma], [mid, 0, chroma], [chroma, 0, mid],
  ];
  return sectors[Math.floor(sector)].map((channel) => (channel + offset) * 255) as ColorChannels;
}

export function hsvToHex({ hue, saturation, value }: Hsv): string {
  const chroma = saturation * value;
  return rgbToHex(hueToRgb(hue, chroma, value - chroma));
}

function rgbToHsl(rgb: ColorChannels, fallbackHue: number): ColorChannels {
  const { hue, saturation, value } = rgbToHsv(rgb, fallbackHue);
  const lightness = value * (1 - saturation / 2);
  const hslSaturation = lightness === 0 || lightness === 1
    ? 0 : (value - lightness) / Math.min(lightness, 1 - lightness);
  return [hue, hslSaturation * 100, lightness * 100];
}

export function hslToRgb([hue, saturationPercent, lightnessPercent]: ColorChannels): ColorChannels {
  const lightness = lightnessPercent / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturationPercent / 100;
  return hueToRgb(hue, chroma, lightness - chroma / 2);
}

function linearize(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function encodeSrgb(linear: number): number {
  const channel = clamp(linear, 0, 1);
  return 255 * (channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055);
}

// Direct linear-sRGB matrices from https://bottosson.github.io/posts/oklab/.
function rgbToOklch(rgb: ColorChannels, fallbackHue: number): ColorChannels {
  const [red, green, blue] = rgb.map(linearize);
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const lightness = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const chroma = Math.hypot(a, b);
  const hue = chroma < 0.000004 ? fallbackHue : wrapHue(Math.atan2(b, a) * 180 / Math.PI);
  return [lightness * 100, chroma, hue];
}

function oklchToRgb([lightnessPercent, chroma, hue]: ColorChannels): ColorChannels {
  const lightness = lightnessPercent / 100;
  const angle = hue * Math.PI / 180;
  const a = chroma * Math.cos(angle);
  const b = chroma * Math.sin(angle);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    encodeSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    encodeSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    encodeSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
  ];
}

export const colorSpaces = ['OKLCH', 'HSL', 'RGB'] as const;
export type ColorSpace = typeof colorSpaces[number];

export const channelsBySpace = {
  OKLCH: [
    { label: 'Lightness', unit: '%', max: 100, decimals: 2 },
    { label: 'Chroma', unit: '', max: 0.4, decimals: 4 },
    { label: 'Hue', unit: '°', max: 360, decimals: 2 },
  ],
  HSL: [
    { label: 'Hue', unit: '°', max: 360, decimals: 2 },
    { label: 'Saturation', unit: '%', max: 100, decimals: 2 },
    { label: 'Lightness', unit: '%', max: 100, decimals: 2 },
  ],
  RGB: ['Red', 'Green', 'Blue'].map((label) => ({ label, unit: '', max: 255, decimals: 0 })),
};

export function readColorChannels(space: ColorSpace, rgb: ColorChannels, hue: number): ColorChannels {
  if (space === 'OKLCH') return rgbToOklch(rgb, hue);
  if (space === 'HSL') return rgbToHsl(rgb, hue);
  return rgb;
}

export function channelsToHex(space: ColorSpace, channels: ColorChannels): string {
  if (space === 'OKLCH') return rgbToHex(oklchToRgb(channels));
  if (space === 'HSL') return rgbToHex(hslToRgb(channels));
  return rgbToHex(channels);
}

export function formatChannel(value: number, decimals: number): string {
  return String(Number(value.toFixed(decimals)));
}
