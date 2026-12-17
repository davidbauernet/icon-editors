import { describe, expect, it } from 'vitest';
import { getDesign, listDesigns } from '~/designs';
import { roundedShapeTemplate } from '~/designs/_template';
import { accountIconDesign } from '~/designs/account-icon';
import { bagIconDesign } from '~/designs/bag-icon';
import { flowerIconDesign } from '~/designs/flower-icon';
import { homeIconDesign } from '~/designs/home-icon';
import { getDefaults, importSettingsFromText, validateSettings } from '~/lib/io';
import { buildExportSvg, buildGuidesMarkup } from '~/lib/svg';

describe('design registry', () => {
  it('registers all four active icon editors', () => {
    const ids = listDesigns().map((d) => d.id);
    expect(ids).toEqual([
      'home-icon',
      'flower-icon',
      'bag-icon',
      'account-icon',
    ]);
    for (const id of ids) {
      expect(getDesign(id)?.id).toBe(id);
    }
  });
});

describe('SVG generation and round-trip import/export', () => {
  const allDesigns = [...listDesigns(), roundedShapeTemplate];

  for (const design of allDesigns) {
    it(`${design.id}: exports valid 120×120 SVG and round-trips via SVG and JSON`, () => {
      const defaults = getDefaults(design);
      const svg = buildExportSvg(design, defaults);

      expect(svg).toContain('viewBox="-60 -60 120 120"');
      expect(svg).toContain(`<metadata id="${design.id}-parameters">`);

      const restoredFromSvg = importSettingsFromText(design, svg);
      expect(restoredFromSvg).toEqual(defaults);

      const restoredFromJson = importSettingsFromText(
        design,
        JSON.stringify(defaults)
      );
      expect(restoredFromJson).toEqual(defaults);

      const guides = buildGuidesMarkup(design, defaults);
      expect(guides.length).toBeGreaterThan(0);
    });

    it(`${design.id}: rejects tampered SVG artwork that disagrees with metadata`, () => {
      const defaults = getDefaults(design);
      const svg = buildExportSvg(design, defaults);
      const tampered = svg.replace('</svg>', '  <circle cx="0" cy="0" r="1"/>\n</svg>');
      expect(() => importSettingsFromText(design, tampered)).toThrow();
    });
  }
});

describe('editor-specific geometry and edge cases', () => {
  it('account-icon: supports filled mode and hidden bottom line', () => {
    const defaults = getDefaults(accountIconDesign);
    const filled = validateSettings(accountIconDesign, {
      ...defaults,
      appearance: 'filled',
      showBottomLine: false,
    });
    const svg = buildExportSvg(accountIconDesign, filled);
    expect(svg).toContain('fill="#47453f"');
    expect(importSettingsFromText(accountIconDesign, svg)).toEqual(filled);
  });

  it('home-icon: supports single-line roof and square bottom corners', () => {
    const defaults = getDefaults(homeIconDesign);
    const next = validateSettings(homeIconDesign, {
      ...defaults,
      roofStyle: 'single',
      curveOffset: 0,
      bottomCorners: 'square',
    });
    const svg = buildExportSvg(homeIconDesign, next);
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).toContain('stroke-linejoin="miter"');
    expect(importSettingsFromText(homeIconDesign, svg)).toEqual(next);
  });

  it('bag-icon: supports outlined mode, square corners, and handle measurements', () => {
    const defaults = getDefaults(bagIconDesign);
    const next = validateSettings(bagIconDesign, {
      ...defaults,
      appearance: 'outlined',
      bodyCorners: 'square',
      curveOffset: 0,
    });
    const svg = buildExportSvg(bagIconDesign, next);
    expect(svg).toContain('fill="none"');
    expect(svg).toContain('stroke-miterlimit="');
    expect(importSettingsFromText(bagIconDesign, svg)).toEqual(next);

    const extra = bagIconDesign.getSectionExtra?.('handle-construction', next as any);
    expect(extra?.measurements).toHaveLength(2);
  });

  it('flower-icon: supports outerEdge silhouette tracing, axial petals, randomize, and legacy metadata import', () => {
    const defaults = getDefaults(flowerIconDesign);
    const outerEdge = validateSettings(flowerIconDesign, {
      ...defaults,
      appearance: 'outerEdge',
      numPetals: 6,
      evenAlignment: 'axial',
      angleDistribution: { count: 6, bearings: [60, 120, 180] },
    });
    const svg = buildExportSvg(flowerIconDesign, outerEdge);
    expect(svg).toContain('<path d="M ');
    expect(importSettingsFromText(flowerIconDesign, svg)).toEqual(outerEdge);

    // Backward-compatible import of SVGs exported under the previous id
    const legacySvg = svg.replace(
      'id="flower-icon-parameters"',
      'id="sticker-icon-study-parameters"'
    );
    expect(importSettingsFromText(flowerIconDesign, legacySvg)).toEqual(outerEdge);

    // Randomizer produces valid, round-trippable parameters
    const randomized = flowerIconDesign.randomize!();
    const validated = validateSettings(flowerIconDesign, randomized);
    expect(buildExportSvg(flowerIconDesign, validated)).toContain('<path d="M ');
  });
});
