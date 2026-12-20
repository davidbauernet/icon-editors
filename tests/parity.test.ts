import { describe, expect, it } from 'vitest';
import { getDesign, listDesigns } from '~/designs';
import { roundedShapeTemplate } from '~/designs/_template';
import { accountIconDesign } from '~/designs/account-icon';
import { bagIconDesign } from '~/designs/bag-icon';
import type { FlowerIconParams } from '~/designs/flower-icon/geometry';
import { flowerIconDesign } from '~/designs/flower-icon';
import { homeIconDesign, type HomeIconParams } from '~/designs/home-icon';
import { computeBounds, getAllParameters, getDefaults, importSettingsFromText, restoreSavedSettings, validateSettings } from '~/lib/io';
import { buildArtworkInnerMarkup, buildExportSvg, buildGuidesMarkup, serializeChildren, svgNode } from '~/lib/svg';
import type { IconDesign, ParamRecord } from '~/lib/types';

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

describe('appearance controls', () => {
  it('gives every icon the same default color and line weight and a visible Style group', () => {
    for (const design of listDesigns()) {
      const style = getAllParameters(design).find((param) => param.key === 'appearance');
      const defaults = getDefaults(design);
      expect(defaults.color).toBe('#787671');
      expect(defaults.lineWeight).toBe(4);
      const svg = buildExportSvg(design, defaults);
      expect(svg).toContain('stroke="#787671"');
      expect(svg).toContain('stroke-width="4"');
      expect(style).toMatchObject({
        type: 'choice',
        label: 'Style',
        options: { filled: 'Filled', outlined: 'Outlined' },
      });
      expect(style?.hideLabel).toBeFalsy();
    }
  });

  it.each([
    [homeIconDesign, 'joinType', 'miter'],
    [flowerIconDesign, 'cornerJoin', 'miter'],
    [bagIconDesign, 'bodyCorners', 'square'],
  ] as const)('$0.id uses the shared Corner join labels', (design, key, sharpValue) => {
    const cornerJoin = getAllParameters(design).find((param) => param.key === key);
    expect(cornerJoin).toMatchObject({
      label: 'Corner join',
      options: { round: 'Round', [sharpValue]: 'Sharp', bevel: 'Beveled' },
    });
  });

  it('fills the same Home outline and preserves settings saved before Style was added', () => {
    const design = homeIconDesign;
    const outlined = getDefaults(design);
    const filled = { ...outlined, appearance: 'filled' };
    const outlinedSvg = buildExportSvg(design, outlined);
    const filledSvg = buildExportSvg(design, filled);
    expect(buildArtworkInnerMarkup(design, filled)).toEqual(
      buildArtworkInnerMarkup(design, outlined).replace('fill="none"', `fill="${outlined.color}"`)
    );
    expect(importSettingsFromText(design, filledSvg)).toEqual(filled);

    const previousSvg = outlinedSvg.replace('"appearance":"outlined",', '');
    expect(importSettingsFromText(design, previousSvg)).toEqual(outlined);
    const previousSettings: ParamRecord = { ...outlined };
    delete previousSettings.appearance;
    expect(validateSettings(design, previousSettings)).toEqual(outlined);
    expect(() => validateSettings(design, { ...previousSettings, appearance: null })).toThrow(/Style/);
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

describe('parameter highlights', () => {
  function highlight(design: IconDesign, values: ParamRecord, key: string) {
    const layer = svgNode('g');
    design.drawParameterHighlight!(layer, values, key);
    return serializeChildren(layer);
  }

  it('targets adjustable flower petals and traces the current silhouette', () => {
    const design = flowerIconDesign;
    const values = getDefaults(design);
    const paths = (markup: string) => Array.from(markup.matchAll(/ d="([^"]+)"/g), (match) => match[1]);
    const petals = paths(buildArtworkInnerMarkup(design, values));
    expect(paths(highlight(design, values, 'angleDistribution'))).toEqual(petals.slice(1));
    expect(paths(highlight(design, values, 'profileTransition'))).toEqual(petals.slice(1, -2));

    const axial = { ...values, numPetals: 6, evenAlignment: 'axial' };
    const axialPetals = paths(buildArtworkInnerMarkup(design, axial));
    expect(paths(highlight(design, axial, 'angleDistribution'))).toEqual(axialPetals.slice(1, -1));
    expect(paths(highlight(design, axial, 'profileTransition'))).toEqual(axialPetals.slice(1, -1));
    const split = { ...values, numPetals: 6 };
    const splitPetals = paths(buildArtworkInnerMarkup(design, split));
    expect(paths(highlight(design, split, 'profileTransition'))).toEqual(splitPetals.slice(2, -2));
    expect(highlight(design, { ...split, numPetals: 4 }, 'profileTransition')).toBe('');
    const outerEdge: FlowerIconParams = { ...values, appearance: 'outerEdge' };
    expect(paths(highlight(design, outerEdge, 'lineWeight'))).toEqual(paths(buildArtworkInnerMarkup(design, outerEdge)));
  });

  it('highlights bag walls, square and rounded corners, and handle segments separately', () => {
    const design = bagIconDesign;
    const values = getDefaults(design);
    expect(highlight(design, values, 'sideAngle')).not.toMatch(/ [AQZ] /);
    expect(highlight(design, values, 'topCurveOffset')).toContain(' L ');
    expect(highlight(design, values, 'topCurveOffset')).not.toContain(' Q ');
    expect(highlight(design, values, 'curveOffset').match(/ Q /g)).toHaveLength(2);
    const beveled = { ...values, bodyCorners: 'bevel' };
    const joins = highlight(design, beveled, 'bodyCorners');
    expect(joins).toEqual(highlight(design, beveled, 'topCurveOffset'));
    expect(joins).toContain('stroke-linejoin="bevel"');
    expect(highlight(design, values, 'handleExtensionPercent')).toContain('is-filled');
    expect(highlight(design, values, 'handleExtensionPercent')).not.toContain('A 23 23');
    expect(highlight(design, values, 'handleRadius')).toContain('A 23 23');
    expect(highlight(design, { ...values, handleRadius: 0 }, 'lineCap')).toBe('');
  });

  it('highlights the account neck, bottom corners, and hidden bottom line separately', () => {
    const design = accountIconDesign;
    const values = getDefaults(design);
    const neck = highlight(design, values, 'neckHeight');
    expect(neck).toContain(' C ');
    expect(neck).toContain(' A ');
    expect(neck).not.toContain(' Q ');
    expect(highlight(design, values, 'curveOffset').match(/ Q /g)).toHaveLength(2);
    expect(highlight(design, { ...values, curveOffset: 0 }, 'curveOffset')).toContain(' V ');
    const bottom = highlight(design, values, 'showBottomLine');
    expect(bottom).toContain('d="M 53 58 H -53"');
    expect(bottom).not.toContain('stroke-dasharray');
    expect(highlight(design, { ...values, showBottomLine: false }, 'showBottomLine')).toContain('stroke-dasharray');
  });
});

describe('editor-specific geometry and edge cases', () => {
  it('account-icon: height positions the head and preserves the neck gap and head-to-torso ratio', () => {
    const design = accountIconDesign;
    const values = validateSettings(design, {
      ...getDefaults(design),
      height: 96,
      headTorsoRatio: 100,
      neckHeight: 8,
    });
    const inset = values.lineWeight / 2;
    const partHeight = (values.height - values.neckHeight) / 2;
    const top = 60 - values.height;
    const markup = buildArtworkInnerMarkup(design, values);
    expect(markup).toContain(`<circle cx="0" cy="${top + partHeight / 2}" r="${partHeight / 2 - inset}"`);
    expect(markup).toContain(`d="M 0 ${top + partHeight + values.neckHeight + inset} `);
    expect(markup).toContain(`H ${-(60 - inset - values.curveOffset)}`);
    const svg = buildExportSvg(design, values);
    expect(importSettingsFromText(design, svg)).toEqual(values);
    expect(() => validateSettings(design, { ...values, height: 55 })).toThrow(/Height/);
  });

  it('account-icon: imports settings and artwork saved before Height was added', () => {
    const design = accountIconDesign;
    const defaults = getDefaults(design);
    const previousSettings: ParamRecord = { ...defaults };
    delete previousSettings.height;
    const previousSvg = buildExportSvg(design, defaults).replace('"height":120,', '');

    expect(importSettingsFromText(design, JSON.stringify(previousSettings))).toEqual(defaults);
    expect(importSettingsFromText(design, previousSvg)).toEqual(defaults);
    expect(() => validateSettings(design, { ...defaults, height: null })).toThrow(/Height/);
  });

  it('account-icon: supports filled mode and hidden bottom line', () => {
    const defaults = getDefaults(accountIconDesign);
    const filled = validateSettings(accountIconDesign, {
      ...defaults,
      appearance: 'filled',
      showBottomLine: false,
    });
    const svg = buildExportSvg(accountIconDesign, filled);
    expect(svg).toContain(`fill="${filled.color}"`);
    expect(importSettingsFromText(accountIconDesign, svg)).toEqual(filled);
  });

  it('home-icon: applies the selected join to one continuous outline', () => {
    const defaults = getDefaults(homeIconDesign);
    for (const joinType of ['round', 'miter', 'bevel']) {
      const next = validateSettings(homeIconDesign, {
        ...defaults,
        apexCurveOffset: 0,
        curveOffset: 0,
        joinType,
      });
      const svg = buildExportSvg(homeIconDesign, next);
      expect(svg.match(/<path\b/g)).toHaveLength(1);
      expect(svg).toMatch(/<path d="M [^"M]+ Z"/);
      expect(svg).toContain(`stroke-linejoin="${joinType}"`);
      expect(importSettingsFromText(homeIconDesign, svg)).toEqual(next);
    }
  });

  it('home-icon: rounds both eave joins at the chosen radius', () => {
    const corner = getDefaults(homeIconDesign);
    const smooth = validateSettings(homeIconDesign, { ...corner, eaveJoinRadius: 2.3 });
    const counterclockwiseArc = / A ([\d.]+) [\d.]+ 0 0 0 /g;
    const joinRadii = (settings: typeof corner) => {
      const artwork = buildArtworkInnerMarkup(homeIconDesign, settings);
      const arcs = Array.from(artwork.matchAll(counterclockwiseArc));
      // The doorway arch uses the same sweep direction and follows both eaves.
      return arcs.slice(0, -1).map((arc) => Number(arc[1]));
    };

    expect(joinRadii(corner)).toEqual([]);
    expect(joinRadii(smooth)).toEqual([2.3, 2.3]);
    const shortEaves = validateSettings(homeIconDesign, {
      ...corner,
      eaveJoinRadius: 4,
      floorWidth: 102,
    });
    expect(joinRadii(shortEaves)).toEqual([4, 4]);
    const svg = buildExportSvg(homeIconDesign, smooth);
    expect(importSettingsFromText(homeIconDesign, svg)).toEqual(smooth);
  });

  it('home-icon: marks the entry and exit of each eave tip on the outline', () => {
    const settings = getDefaults(homeIconDesign);
    const guides = buildGuidesMarkup(homeIconDesign, settings);
    const artwork = buildArtworkInnerMarkup(homeIconDesign, settings);
    const markers = Array.from(
      guides.matchAll(/<title>([^<]+)<\/title>\s*<circle class="construction-point" cx="([^"]+)" cy="([^"]+)"/g),
      (match) => match.slice(1)
    );
    expect(markers).toEqual(expect.arrayContaining([
      ['Left eave tip entry from underside', '-49.064', '16.851'],
      ['Left eave tip exit onto upper roof slope', '-55.936', '8.262'],
      ['Right eave tip entry from upper roof slope', '55.936', '8.262'],
      ['Right eave tip exit to underside', '49.064', '16.851'],
    ]));
    expect(artwork).toContain('L -49.064 16.851 A 5.5 5.5 0 0 1 -58 12.557 A 5.5 5.5 0 0 1 -55.936 8.262');
    expect(artwork).toContain('L 55.936 8.262 A 5.5 5.5 0 0 1 58 12.557 A 5.5 5.5 0 0 1 49.064 16.851');
  });

  it('home-icon: applies the eave tip radius directly to both tips', () => {
    const settings = validateSettings(homeIconDesign, {
      ...getDefaults(homeIconDesign),
      eaveTipRadius: 6.3,
    }) as HomeIconParams;
    const svg = buildExportSvg(homeIconDesign, settings);
    expect(svg.match(/ A 6\.3 6\.3 0 0 1 /g)).toHaveLength(4);
    expect(svg).toMatch(/ A 6\.3 6\.3 0 0 1 -58 /);
    expect(svg).toMatch(/ A 6\.3 6\.3 0 0 1 58 /);
    expect(importSettingsFromText(homeIconDesign, svg)).toEqual(settings);
    expect(homeIconDesign.limits!(settings).eaveTipRadius[0]).toBe(settings.lineWeight);
    expect(() => validateSettings(homeIconDesign, { ...settings, eaveTipRadius: 3.9 })).toThrow();
  });

  it('home-icon: draws a shared tangent when each eave join meets its tip', () => {
    const settings = validateSettings(homeIconDesign, {
      ...getDefaults(homeIconDesign),
      eaveJoinRadius: 4,
      floorWidth: 102,
    });
    const guides = buildGuidesMarkup(homeIconDesign, settings);
    const tangent = guides.match(/M -49 17\.243 L -49 ([\d.]+) L (-[\d.]+) ([\d.]+)/);
    expect(tangent).not.toBeNull();
    const tangentY = Number(tangent?.[1]);
    const tipX = Number(tangent?.[2]);
    const tipY = Number(tangent?.[3]);
    // The guide through the contact point is perpendicular to the tip radius.
    expect((tipX + 49) * (tipX + 52.5) + (tipY - tangentY) * (tipY - 7.757)).toBeCloseTo(0, 2);
    expect(guides).toContain('M 52.789 13.249 L 49 13.449 L 49 17.243');
    expect(guides).toContain('Left eave join end and tip entry');
    expect(guides).toContain('Right eave tip exit and join start');
    expect(guides).not.toContain('Left eave tip entry from underside');
    expect(guides).not.toContain('Right eave tip exit to underside');
  });

  it('home-icon: draws the apex curve and shows three construction points per active curve', () => {
    const settings = validateSettings(homeIconDesign, {
      ...getDefaults(homeIconDesign),
      apexCurveOffset: 10,
      eaveJoinRadius: 4,
      doorCurveOffset: 5,
    });
    const guides = buildGuidesMarkup(homeIconDesign, settings);
    const svg = buildExportSvg(homeIconDesign, settings);
    const apex = svg.match(/L (-[\d.]+ -[\d.]+) Q (0 -[\d.]+) ([\d.]+ -[\d.]+)/);
    expect(apex).not.toBeNull();
    expect(guides).toContain(`M ${apex?.[1]} L ${apex?.[2]} L ${apex?.[3]}`);
    expect(guides).toContain('M -11 53 L -11 58 L -16 58');
    expect(guides).toContain('M 16 58 L 11 58 L 11 53');
    expect(svg).toContain('H 16 Q 11 58 11 53 V 33 A 11 11 0 0 0 -11 33 V 53 Q -11 58 -16 58');
    expect(guides.match(/class="construction-marker"/g)).toHaveLength(29);
    expect(svg).not.toContain('construction-marker');
    expect(importSettingsFromText(homeIconDesign, svg)).toEqual(settings);

    const sharp = {
      ...settings, apexCurveOffset: 0, eaveJoinRadius: 0, curveOffset: 0, doorCurveOffset: 0,
    };
    expect(buildGuidesMarkup(homeIconDesign, sharp).match(/class="construction-marker"/g)).toHaveLength(17);
    expect(buildArtworkInnerMarkup(homeIconDesign, sharp)).not.toContain(' Q ');
  });

  it.each([
    [{}, 71.7],
    [{ lineWeight: 2, roofRise: 120, eaveTipRadius: 4, wallHeight: 90, floorWidth: 35 }, 140.8],
  ] as const)('home-icon: draws the maximum apex curve directly from W to X with %j', (overrides, expectedMax) => {
    const settings = { ...getDefaults(homeIconDesign), ...overrides } as HomeIconParams;
    const max = homeIconDesign.limits!(settings).apexCurveOffset[1];
    expect(max).toBe(expectedMax);
    const full = validateSettings(homeIconDesign, { ...settings, apexCurveOffset: max });
    const svg = buildExportSvg(homeIconDesign, full);
    const curve = svg.match(/A [\d.]+ [\d.]+ 0 0 1 (-[\d.]+ [\d.-]+) Q (0 [\d.-]+) ([\d.]+ [\d.-]+) A /);
    expect(curve).not.toBeNull();
    const [, start, corner, end] = curve!;
    const guides = buildGuidesMarkup(homeIconDesign, full);
    expect(guides).toContain(`M ${start} L ${corner} L ${end}`);
    expect(guides).toContain('Left eave tip exit and apex curve start');
    expect(guides).toContain('Apex curve end and right eave tip entry');
    expect(guides).not.toMatch(/>[IJ]<\/text>/);
    expect(importSettingsFromText(homeIconDesign, svg)).toEqual(full);
    expect(() => validateSettings(homeIconDesign, { ...full, apexCurveOffset: max + 0.1 })).toThrow();
  });

  it('home-icon: highlights the active parameter geometry', () => {
    const settings = getDefaults(homeIconDesign);
    const highlight = (key: string) => {
      const layer = svgNode('g');
      homeIconDesign.drawParameterHighlight!(layer, settings, key);
      return serializeChildren(layer);
    };

    expect(highlight('lineWeight').match(/class="parameter-highlight"/g)).toHaveLength(1);
    expect(highlight('doorWidth')).toContain('d="M 11 58 V 33 A 11 11 0 0 0 -11 33 V 58"');
    expect(highlight('doorHeight')).toContain('d="M 11 58 V 33"');
    expect(highlight('doorHeight')).not.toContain(' A ');
    expect(highlight('wallHeight').match(/ d="([^"]+)"/g)).toEqual([
      ' d="M 43 12 V 56"',
      ' d="M -43 56 V 12"',
    ]);
    expect(highlight('eaveTipRadius').match(/ d="([^"]+)"/g)).toEqual([
      ' d="M -43 12 L -49.064 16.851 A 5.5 5.5 0 0 1 -58 12.557 A 5.5 5.5 0 0 1 -55.936 8.262"',
      ' d="M 55.936 8.262 A 5.5 5.5 0 0 1 58 12.557 A 5.5 5.5 0 0 1 49.064 16.851 L 43 12"',
    ]);
    expect(highlight('floorWidth').match(/ d="([^"]+)"/g)).toEqual([
      ' d="M 41 58 H 11"',
      ' d="M -11 58 H -41"',
      ' d="M -43 12 L -49.064 16.851"',
      ' d="M 49.064 16.851 L 43 12"',
    ]);
    expect(highlight('doorCurveOffset')).toContain('M 11 54 V 58 H 15');
    settings.joinType = 'bevel';
    expect(highlight('joinType')).toContain('stroke-linejoin="bevel"');
    settings.doorCurveOffset = 5;
    expect(highlight('doorCurveOffset')).toContain('M 16 58 Q 11 58 11 53');
    expect(highlight('doorWidth')).not.toContain(' Q ');
    expect(highlight('apexCurveOffset')).toContain(' Q 0 ');
    expect(highlight('eaveJoinRadius').match(/class="parameter-highlight"/g)).toHaveLength(2);
    settings.eaveJoinRadius = 4;
    expect(highlight('eaveJoinRadius').match(/ A 4 4 0 0 0 /g)).toHaveLength(2);
    settings.floorWidth = 102;
    expect(highlight('floorWidth').match(/ A 4 4 0 0 0 /g)).toHaveLength(2);
    expect(highlight('floorWidth')).not.toContain(' Q ');
    const directEaves = highlight('eaveTipRadius');
    expect(directEaves.match(/ A 5\.5 5\.5 0 0 1 /g)).toHaveLength(4);
    expect(directEaves.match(/ A 4 4 0 0 0 /g)).toHaveLength(2);
    expect(directEaves).not.toMatch(/ [LQ] /);

    expect(buildExportSvg(homeIconDesign, settings)).not.toContain('parameter-highlight');
  });

  it('home-icon: measures door width and height along the guide centerlines', () => {
    const settings = getDefaults(homeIconDesign);
    const guides = buildGuidesMarkup(homeIconDesign, settings);
    expect(guides).toContain('M -11 33 H 11 M 0 22 V 58');
  });

  it('home-icon: fits the apex offset when the roof slopes get shorter', () => {
    const settings = getDefaults(homeIconDesign);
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

  it('home-icon: allows the apex control point above the grid while the roof stroke fits', () => {
    const defaults = getDefaults(homeIconDesign);
    const settings = validateSettings(homeIconDesign, {
      ...defaults,
      apexCurveOffset: 24,
      wallHeight: 75,
    }) as HomeIconParams;
    const limits = homeIconDesign.limits!(settings);
    const apex = buildArtworkInnerMarkup(homeIconDesign, settings)
      .match(/L -[\d.]+ (-[\d.]+) Q 0 (-[\d.]+)/);
    expect(apex).not.toBeNull();
    const endpointY = Number(apex?.[1]);
    const controlY = Number(apex?.[2]);
    expect(controlY).toBeLessThan(-60);
    expect((endpointY + controlY - settings.lineWeight) / 2).toBeGreaterThanOrEqual(-60);
    expect(limits.wallHeight[1]).toBeLessThan(75.1);
    expect(limits.apexCurveOffset[0]).toBeGreaterThan(23.9);
    expect(() => validateSettings(homeIconDesign, { ...settings, wallHeight: 75.1 })).toThrow();
    expect(() => validateSettings(homeIconDesign, { ...settings, apexCurveOffset: 23.9 })).toThrow();
  });

  it('home-icon: limits roof rise by the painted apex as the curve offset changes', () => {
    const defaults = getDefaults(homeIconDesign);
    const sharp = { ...defaults, apexCurveOffset: 0 };
    expect(homeIconDesign.limits!(sharp).roofRise[1]).toBe(63);

    const rounded = { ...defaults, apexCurveOffset: 24 };
    const maxRise = homeIconDesign.limits!(rounded).roofRise[1];
    expect(maxRise).toBe(74.1);
    const atLimit = validateSettings(homeIconDesign, { ...rounded, roofRise: maxRise });
    const artwork = buildArtworkInnerMarkup(homeIconDesign, atLimit);
    const apex = artwork.match(/L -[\d.]+ (-[\d.]+) Q 0 (-[\d.]+)/);
    expect(apex).not.toBeNull();
    const [, endpointY, controlY] = apex!;
    expect(Number(controlY)).toBeLessThan(-60);
    expect((Number(endpointY) + Number(controlY) - rounded.lineWeight) / 2)
      .toBeGreaterThanOrEqual(-60);
    expect(() => validateSettings(homeIconDesign, { ...rounded, roofRise: 74.2 })).toThrow();
  });

  it('home-icon: keeps roof rise adjustable within the range that fits a tall, narrow outline', () => {
    const settings = validateSettings(homeIconDesign, {
      ...getDefaults(homeIconDesign),
      lineWeight: 1,
      roofRise: 61.6,
      apexCurveOffset: 77.7,
      eaveTipRadius: 12,
      floorWidth: 13,
      wallHeight: 102.6,
      doorWidth: 8,
    }) as HomeIconParams;
    const [minRise, maxRise] = homeIconDesign.limits!(settings).roofRise;
    for (const roofRise of [minRise, maxRise]) {
      const next = { ...settings, roofRise };
      homeIconDesign.fit!(next, 'roofRise');
      expect(validateSettings(homeIconDesign, next)).toEqual(next);
    }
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

  it('home-icon: fits the door curves below the arch and inside the outer base curves', () => {
    const settings = validateSettings(homeIconDesign, {
      ...getDefaults(homeIconDesign),
      doorCurveOffset: 10,
    }) as HomeIconParams;

    settings.doorHeight = 17;
    expect(() => validateSettings(homeIconDesign, settings)).toThrow(/Door curve offset/);
    homeIconDesign.fit!(settings, 'doorHeight');
    expect(settings.doorCurveOffset).toBe(6);

    settings.curveOffset = 29;
    homeIconDesign.fit!(settings, 'curveOffset');
    expect(settings.doorCurveOffset).toBe(3);
    expect(validateSettings(homeIconDesign, settings)).toEqual(settings);
  });

  it.each([
    ['square', 'miter'],
    ['bevel', 'bevel'],
  ])('bag-icon: defaults to Outlined and exports %s corners', (bodyCorners, join) => {
    const defaults = getDefaults(bagIconDesign);
    expect(defaults.appearance).toBe('outlined');
    const next = validateSettings(bagIconDesign, {
      ...defaults,
      bodyCorners,
      curveOffset: 0,
    });
    const svg = buildExportSvg(bagIconDesign, next);
    expect(svg).toContain('fill="none"');
    expect(svg).toContain(`stroke-linejoin="${join}"`);
    expect(svg.includes('stroke-miterlimit="')).toBe(join === 'miter');
    expect(importSettingsFromText(bagIconDesign, svg)).toEqual(next);

    const extra = bagIconDesign.getSectionExtra?.('handle-construction', next);
    expect(extra?.measurements).toHaveLength(2);
  });

  it.each([84, 96])('bag-icon: keeps curve and handle limits independent at %s°', (sideAngle) => {
    const defaults = getDefaults(bagIconDesign);
    const sharp = { ...defaults, sideAngle };
    const rounded = { ...sharp, topCurveOffset: 48 };
    const limits = bagIconDesign.limits!;

    expect(limits(sharp).topCurveOffset).toEqual(
      limits({ ...sharp, handleRadius: 0 }).topCurveOffset
    );
    expect(limits(rounded).handleRadius).toEqual(limits(sharp).handleRadius);

    const svg = buildExportSvg(bagIconDesign, rounded);
    expect(importSettingsFromText(bagIconDesign, svg)).toEqual(rounded);
  });

  it('bag-icon: measures handle height from the painted top of the bag', () => {
    const design = bagIconDesign;
    const defaults = getDefaults(design);
    const minHeight = defaults.handleRadius - defaults.lineWeight / 2;
    expect(design.limits!(defaults).handleHeight).toEqual([minHeight, 44]);

    for (const bagHeight of [76, 66]) {
      const next = { ...defaults, bagHeight, handleHeight: 28 };
      const svg = buildExportSvg(design, next);
      const arcY = 60 - bagHeight - next.handleHeight + next.handleRadius;
      const arc = `L 23 ${arcY} A 23 23 0 0 0 -23 ${arcY}`;
      expect(svg).toContain(arc);
      expect(importSettingsFromText(design, svg)).toEqual(next);

      const layer = svgNode('g');
      design.drawParameterHighlight!(layer, next, 'handleHeight');
      expect(serializeChildren(layer)).toContain(arc);
    }

    const taller = { ...defaults, bagHeight: 90 };
    design.fit!(taller, 'bagHeight');
    expect(taller.handleHeight).toBe(30);
    expect(validateSettings(design, taller)).toEqual(taller);
  });

  it('bag-icon: restores previously saved shapes with the handle at the canvas edge', () => {
    const design = bagIconDesign;
    const previous: ParamRecord = getDefaults(design);
    previous.bagHeight = 68;
    delete previous.handleHeight;
    const restored = restoreSavedSettings(design, previous);
    expect(restored.handleHeight).toBe(52);
    expect(buildArtworkInnerMarkup(design, restored)).toContain('L 23 -37 A 23 23');
    expect(() => importSettingsFromText(design, JSON.stringify(previous))).toThrow(/Parameters do not match/);
  });

  it('flower-icon: supports outerEdge silhouette tracing, axial petals, and randomize', () => {
    const defaults = getDefaults(flowerIconDesign);
    const outerEdge: FlowerIconParams = {
      ...defaults,
      appearance: 'outerEdge',
      numPetals: 6,
      evenAlignment: 'axial',
      angleDistribution: { count: 6, bearings: [60, 120, 180] },
    };
    expect(() => validateSettings(flowerIconDesign, outerEdge)).toThrow(/canvas/);
    flowerIconDesign.fit!(outerEdge, 'evenAlignment');
    const svg = buildExportSvg(flowerIconDesign, outerEdge);
    expect(svg).toContain('<path d="M ');
    expect(importSettingsFromText(flowerIconDesign, svg)).toEqual(outerEdge);

    // Randomizer produces valid, round-trippable parameters
    const randomized = flowerIconDesign.randomize!();
    const validated = validateSettings(flowerIconDesign, randomized);
    expect(buildExportSvg(flowerIconDesign, validated)).toContain('<path d="M ');
  });
});
