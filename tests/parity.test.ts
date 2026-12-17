import { describe, expect, it } from 'vitest';
import { getDesign, listDesigns } from '~/designs';
import { roundedShapeTemplate } from '~/designs/_template';
import { accountIconDesign } from '~/designs/account-icon';
import { bagIconDesign } from '~/designs/bag-icon';
import { flowerIconDesign } from '~/designs/flower-icon';
import { homeIconDesign, type HomeIconParams } from '~/designs/home-icon';
import { computeBounds, getAllParameters, getDefaults, importSettingsFromText, validateSettings } from '~/lib/io';
import { buildArtworkInnerMarkup, buildExportSvg, buildGuidesMarkup, serializeChildren, svgNode } from '~/lib/svg';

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

  it('home-icon: supports square bottom corners', () => {
    const defaults = getDefaults(homeIconDesign);
    const next = validateSettings(homeIconDesign, {
      ...defaults,
      curveOffset: 0,
      bottomCorners: 'square',
    });
    const svg = buildExportSvg(homeIconDesign, next);
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).toContain('stroke-linejoin="miter"');
    expect(importSettingsFromText(homeIconDesign, svg)).toEqual(next);
  });

  it('home-icon: rounds both eave joins at the chosen radius', () => {
    const corner = getDefaults(homeIconDesign);
    const smooth = validateSettings(homeIconDesign, { ...corner, eaveJoinRadius: 2.3 });
    const joinArc = / A ([\d.]+) [\d.]+ 0 0 0 /g;
    const joinRadii = (settings: typeof corner) =>
      Array.from(
        buildArtworkInnerMarkup(homeIconDesign, settings).matchAll(joinArc),
        (arc) => Number(arc[1])
      );

    expect(buildArtworkInnerMarkup(homeIconDesign, corner)).not.toMatch(joinArc);
    expect(joinRadii(smooth)).toEqual([2.3, 2.3]);
    const shortEaves = validateSettings(homeIconDesign, {
      ...corner,
      eaveJoinRadius: 4,
      eaveOverhang: 9,
    });
    expect(joinRadii(shortEaves)).toEqual([4, 4]);
    const svg = buildExportSvg(homeIconDesign, smooth);
    expect(importSettingsFromText(homeIconDesign, svg)).toEqual(smooth);
  });

  it('home-icon: draws the apex curve and shows three construction points per active curve', () => {
    const settings = validateSettings(homeIconDesign, {
      ...getDefaults(homeIconDesign),
      apexCurveOffset: 10,
      eaveJoinRadius: 4,
    });
    const guides = buildGuidesMarkup(homeIconDesign, settings);
    const svg = buildExportSvg(homeIconDesign, settings);
    const apex = svg.match(/L (-[\d.]+ -[\d.]+) Q (0 -[\d.]+) ([\d.]+ -[\d.]+)/);
    expect(apex).not.toBeNull();
    expect(guides).toContain(`M ${apex?.[1]} L ${apex?.[2]} L ${apex?.[3]}`);
    expect(guides.match(/class="construction-marker"/g)).toHaveLength(21);
    expect(svg).not.toContain('construction-marker');
    expect(importSettingsFromText(homeIconDesign, svg)).toEqual(settings);

    const sharp = { ...settings, apexCurveOffset: 0, eaveJoinRadius: 0, curveOffset: 0 };
    expect(buildGuidesMarkup(homeIconDesign, sharp).match(/class="construction-marker"/g)).toHaveLength(11);
    expect(buildArtworkInnerMarkup(homeIconDesign, sharp)).not.toContain(' Q ');
  });

  it('home-icon: highlights the active parameter geometry', () => {
    const settings = getDefaults(homeIconDesign) as HomeIconParams;
    const highlight = (key: string) => {
      const layer = svgNode('g');
      homeIconDesign.drawParameterHighlight!(layer, settings, key);
      return serializeChildren(layer);
    };

    expect(highlight('lineWeight').match(/class="parameter-highlight"/g)).toHaveLength(3);
    expect(highlight('doorWidth')).toContain('d="M -11 60 V 33 A 11 11 0 0 1 11 33 V 60"');
    expect(highlight('apexCurveOffset')).toContain(' Q 0 ');
    expect(highlight('eaveJoinRadius').match(/class="parameter-highlight"/g)).toHaveLength(2);
    settings.eaveJoinRadius = 4;
    expect(highlight('eaveJoinRadius').match(/ A 4 4 0 0 0 /g)).toHaveLength(2);

    expect(buildExportSvg(homeIconDesign, settings)).not.toContain('parameter-highlight');
  });

  it('home-icon: measures door width and height along the guide centerlines', () => {
    const settings = getDefaults(homeIconDesign) as HomeIconParams;
    const guides = buildGuidesMarkup(homeIconDesign, settings);
    expect(guides).toContain('M -11 33 H 11 M 0 22 V 58');
  });

  it('home-icon: fits the apex offset when the roof slopes get shorter', () => {
    const settings = getDefaults(homeIconDesign) as HomeIconParams;
    const param = getAllParameters(homeIconDesign).find((p) => p.key === 'apexCurveOffset');
    if (param?.type !== 'number') throw new Error('Expected an apex curve offset control.');
    settings.apexCurveOffset = computeBounds(param, homeIconDesign.limits!(settings)).max;
    settings.roofRise = 12;
    const { max } = computeBounds(param, homeIconDesign.limits!(settings));
    expect(settings.apexCurveOffset).toBeGreaterThan(max);
    homeIconDesign.fit!(settings, 'roofRise');
    expect(settings.apexCurveOffset).toBe(max);
    expect(validateSettings(homeIconDesign, settings)).toEqual(settings);
  });

  it('home-icon: fits the eave join radius when the bottom curve grows', () => {
    const settings = validateSettings(homeIconDesign, {
      ...getDefaults(homeIconDesign),
      eaveJoinRadius: 12,
    }) as HomeIconParams;
    settings.curveOffset = 31;
    expect(() => validateSettings(homeIconDesign, settings)).toThrow(/Eave join radius/);
    homeIconDesign.fit!(settings, 'curveOffset');
    expect(settings.eaveJoinRadius).toBeGreaterThan(0);
    expect(settings.eaveJoinRadius).toBeLessThan(12);
    expect(validateSettings(homeIconDesign, settings)).toEqual(settings);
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

  it('flower-icon: supports outerEdge silhouette tracing, axial petals, and randomize', () => {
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

    // Randomizer produces valid, round-trippable parameters
    const randomized = flowerIconDesign.randomize!();
    const validated = validateSettings(flowerIconDesign, randomized);
    expect(buildExportSvg(flowerIconDesign, validated)).toContain('<path d="M ');
  });
});
