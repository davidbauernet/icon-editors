import { describe, expect, it } from 'vitest';
import { listDesigns } from '~/designs';
import { channelsToHex, hsvToHex, readColorChannels, rgbToHsv } from '~/components/shell/colorSpaces';
import { decodeColor, opacityPercent, readHexInput, withHex, withOpacity } from '~/lib/color';
import { getDefaults, importSettingsFromText, validateSettings } from '~/lib/io';
import { buildArtworkInnerMarkup, buildExportSvg, buildThumbnailSvg } from '~/lib/svg';

describe('color controls', () => {
  it('round-trips every whole opacity percent and preserves alpha when changing hex', () => {
    for (let opacity = 0; opacity <= 100; opacity++) {
      expect(opacityPercent(withOpacity('#0000ff', opacity))).toBe(opacity);
    }
    expect(withHex('#0000ff80', readHexInput(' #00FF00 ')!)).toBe('#00ff0080');
    expect(decodeColor('#0000ff').rgb).toEqual([0, 0, 255]);
    expect(readHexInput('123')).toBeNull();
    expect(readHexInput('12345680')).toBeNull();
  });

  it('round-trips the picker spaces and preserves the selected hue for gray', () => {
    for (const hex of ['#fcfaf5', '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff']) {
      const { rgb } = decodeColor(hex);
      expect(hsvToHex(rgbToHsv(rgb))).toBe(hex);
      for (const space of ['RGB', 'HSL', 'OKLCH'] as const) {
        expect(channelsToHex(space, readColorChannels(space, rgb, 0))).toBe(hex);
      }
    }
    expect(rgbToHsv([128, 128, 128], 210).hue).toBe(210);
    const [lightness, chroma, hue] = readColorChannels('OKLCH', [252, 250, 245], 0);
    expect(lightness).toBeCloseTo(98.5, 1);
    expect(chroma).toBeCloseTo(0.007, 3);
    expect(hue).toBeCloseTo(88.6, 0);
  });
});

describe('icon color SVG and settings compatibility', () => {
  for (const design of listDesigns()) {
    it(`${design.id} composites translucent artwork and imports opaque and translucent settings`, () => {
      const opaque = { ...getDefaults(design), color: '#0000ff' };
      const artwork = buildArtworkInnerMarkup(design, opaque);
      expect(artwork).not.toContain('opacity=');
      expect(artwork).toContain('stroke="#0000ff"');
      const opaqueSvg = buildExportSvg(design, opaque);
      expect(importSettingsFromText(design, opaqueSvg)).toEqual(opaque);
      expect(validateSettings(design, { ...opaque, color: '#0000FFFF' })).toEqual(opaque);
      expect(() => validateSettings(design, { ...opaque, color: '#12345' })).toThrow(/hex color/);

      for (const [suffix, alpha] of [['80', '0.502'], ['00', '0']]) {
        const translucent = { ...opaque, color: `#0000ff${suffix}` };
        const expected = `<g opacity="${alpha}">\n${artwork.split('\n').map((line) => `  ${line}`).join('\n')}\n</g>`;
        expect(buildArtworkInnerMarkup(design, translucent)).toBe(expected);
        expect(buildThumbnailSvg(design, translucent)).toContain(`<g opacity="${alpha}">`);
        expect(importSettingsFromText(design, buildExportSvg(design, translucent))).toEqual(translucent);
        expect(importSettingsFromText(design, JSON.stringify(translucent))).toEqual(translucent);
      }
    });
  }
});
