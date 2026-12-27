import type {
  IconDesign,
  LimitsMap,
  NumberParameter,
  ParameterDef,
  ParamRecord,
} from './types';
import { buildArtworkNode, roundNumber, serializeSvgNode } from './svg';
import { normalizeColor } from './color';

export function getAllParameters(design: IconDesign): ParameterDef[] {
  return design.sections.flatMap((section) => section.parameters);
}

export function getDefaults<T extends ParamRecord>(design: IconDesign<T>): T {
  const defaults: ParamRecord = {};
  for (const param of getAllParameters(design)) {
    defaults[param.key] =
      typeof param.initial === 'object' && param.initial !== null
        ? JSON.parse(JSON.stringify(param.initial))
        : param.initial;
  }
  return defaults as T;
}

export function computeBounds(
  param: Pick<NumberParameter, 'key' | 'min' | 'max' | 'step'>,
  limits: LimitsMap = {}
): { min: number; max: number } {
  const [low = param.min, high = param.max] = limits[param.key] ?? [];
  const rawMin = Math.max(param.min, low);
  const rawMax = Math.min(param.max, high);
  const minSteps = Math.ceil((rawMin - param.min) / param.step - 1e-8);
  const maxSteps = Math.floor((rawMax - param.min) / param.step + 1e-8);
  const min = roundNumber(param.min + minSteps * param.step);
  const max = roundNumber(param.min + Math.max(minSteps, maxSteps) * param.step);
  return { min, max };
}

export function isOnStep(
  param: Pick<NumberParameter, 'min' | 'step'>,
  value: number
): boolean {
  const steps = (value - param.min) / param.step;
  return Math.abs(steps - Math.round(steps)) < 1e-6;
}

export function validateSettings<T extends ParamRecord>(
  design: IconDesign<T>,
  saved: unknown
): T {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('Settings must be a JSON object.');
  }
  const input = saved as ParamRecord;

  const parameters = getAllParameters(design);
  const expectedKeys = parameters.map((p) => p.key);
  const actualKeys = Object.keys(input);
  const missing = parameters.some((param) =>
    !Object.hasOwn(input, param.key) && !param.defaultWhenMissing
  );
  const extra = actualKeys.filter((k) => !expectedKeys.includes(k));
  if (missing || extra.length > 0) {
    throw new Error(
      `Parameters do not match ${design.title}. Expected: ${expectedKeys.join(', ')}.`
    );
  }

  const next: ParamRecord = {};
  for (const param of parameters) {
    const value = Object.hasOwn(input, param.key) ? input[param.key] : param.initial;
    if (param.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`${param.label} must be a number.`);
      }
      if (value < param.min - 1e-8 || value > param.max + 1e-8) {
        throw new Error(`${param.label} is outside its allowed range.`);
      }
      if (!isOnStep(param, value)) {
        throw new Error(`${param.label} must be a multiple of ${param.step}.`);
      }
      next[param.key] = roundNumber(value);
    } else if (param.type === 'choice') {
      if (typeof value !== 'string' || !Object.hasOwn(param.options, value)) {
        throw new Error(`${param.label} has an unsupported value.`);
      }
      next[param.key] = value;
    } else if (param.type === 'color') {
      const color = normalizeColor(value);
      if (!color) throw new Error(`${param.label} must be a 6- or 8-digit hex color.`);
      next[param.key] = color;
    } else if (param.type === 'checkbox') {
      if (typeof value !== 'boolean') {
        throw new Error(`${param.label} must be true or false.`);
      }
      next[param.key] = value;
    } else if (param.type === 'custom') {
      next[param.key] = param.validate
        ? param.validate(value, input)
        : JSON.parse(JSON.stringify(value));
    }
  }

  const settings = next as T;
  const activeLimits = design.limits?.(settings) ?? {};
  for (const param of parameters) {
    if (param.type !== 'number') continue;
    const { min, max } = computeBounds(param, activeLimits);
    const value = next[param.key] as number;
    if (value < min - 1e-6 || value > max + 1e-6) {
      throw new Error(
        `${param.label} (${next[param.key]}) is outside the valid range ${min}–${max}.`
      );
    }
  }

  design.validateGeometry?.(settings);
  return settings;
}

export function restoreSavedSettings(design: IconDesign, saved: unknown): ParamRecord {
  if (design.migrateSavedSettings && saved && typeof saved === 'object' && !Array.isArray(saved)) {
    saved = design.migrateSavedSettings(saved as ParamRecord);
  }
  return validateSettings(design, saved);
}

export function parseJsonSettings(design: IconDesign, code: string): ParamRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(code);
  } catch {
    throw new Error('Paste valid JSON parameters or an exported SVG before applying.');
  }
  return validateSettings(design, parsed);
}

function normalizeSvgMarkup(markup: string): string {
  return markup
    .replace(/\r\n?/g, '\n')
    .replace(/>\s+</g, '><')
    .trim();
}

export function parseSvgExport(designs: readonly IconDesign[], code: string) {
  const trimmed = code.trim();
  const metaRegex = /<metadata\b[^>]*\sid=["']([^"']+)-parameters["'][^>]*>([\s\S]*?)<\/metadata>/i;
  const match = trimmed.match(metaRegex);
  const designId = match?.[1].toLowerCase();
  const design = designs.find((item) => item.id.toLowerCase() === designId);

  if (!match || !design) {
    throw new Error(designs.length === 1
      ? `This SVG does not contain ${designs[0].title} parameters.`
      : 'This SVG does not contain parameters for a supported icon editor.');
  }

  const rawJson = match[2]
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .trim();

  const next = parseJsonSettings(design, rawJson);

  // Check the artwork before using the parameters, even for a renamed file.
  const strippedInput = trimmed.replace(metaRegex, '');
  const expectedArtwork = serializeSvgNode(buildArtworkNode(design, next));
  if (normalizeSvgMarkup(strippedInput) !== normalizeSvgMarkup(expectedArtwork)) {
    throw new Error(
      'The SVG artwork does not match its embedded parameters. Edit the parameters or export a fresh SVG.'
    );
  }

  return { designId: design.id, values: next };
}

export function parseSvgSettings(design: IconDesign, code: string): ParamRecord {
  return parseSvgExport([design], code).values;
}

export function importSettingsFromText(
  design: IconDesign,
  rawText: string
): ParamRecord {
  const code = rawText.trim();
  if (!code) {
    throw new Error('Paste JSON parameters or an exported SVG first.');
  }
  if (code.startsWith('<')) {
    return parseSvgSettings(design, code);
  }
  return parseJsonSettings(design, code);
}
