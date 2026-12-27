import { normalizeColor, readHexInput, rgbToHex, withHex, withOpacity } from '~/lib/color';

export function readCssColorInput(text: string, current: string): string | null {
  const hex = readHexInput(text);
  if (hex) return withHex(current, hex);

  const candidate = text.trim();
  const digits = candidate.replace(/^#/, '');
  if (/^(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{8})$/i.test(digits)) {
    const expanded = digits.length < 5 ? Array.from(digits, (digit) => digit + digit).join('') : digits;
    return expanded.length === 6 ? withHex(current, `#${expanded.toLowerCase()}`) : normalizeColor(`#${expanded}`);
  }

  if (!CSS.supports('color', candidate) || /^(?:currentcolor|inherit|initial|unset|revert(?:-layer)?)$/i.test(candidate)) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  if (!context) return null;

  // An unresolved CSS expression is ignored by fillStyle. Two starting values tell
  // that case apart from a valid color that happens to equal one starting value.
  context.fillStyle = '#000';
  context.fillStyle = candidate;
  const resolved = context.fillStyle;
  context.fillStyle = '#fff';
  context.fillStyle = candidate;
  if (context.fillStyle !== resolved) return null;

  context.fillRect(0, 0, 1, 1);
  const alpha = context.getImageData(0, 0, 1, 1).data[3];
  // Read RGB at full opacity to avoid losing channel precision to premultiplication.
  context.globalCompositeOperation = 'copy';
  context.fillStyle = `rgb(from ${resolved} r g b / 1)`;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return withOpacity(rgbToHex([red, green, blue]), alpha / 255 * 100);
}
