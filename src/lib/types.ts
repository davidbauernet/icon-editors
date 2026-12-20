export type ParamValue = unknown;
export type ParamRecord = Record<string, any>;

export interface BaseParameter {
  key: string;
  label: string;
  hint?: string;
  constraint?: string;
  hideLabel?: boolean;
  /** Use the initial value for saved settings that predate this parameter. */
  defaultWhenMissing?: boolean;
}

export interface NumberParameter extends BaseParameter {
  type: 'number';
  min: number;
  max: number;
  step: number;
  unit?: string;
  initial: number;
  isDisabled?: (values: ParamRecord) => boolean;
  /** Optional display-only readout formatter instead of a numeric input box (e.g. bag-icon sideAngle) */
  readoutOnly?: boolean;
  formatReadout?: (value: number) => string;
}

export interface ChoiceParameter extends BaseParameter {
  type: 'choice';
  options: Record<string, string>;
  initial: string;
  isDisabled?: (values: ParamRecord) => boolean;
}

export interface ColorParameter extends BaseParameter {
  type: 'color';
  initial: string;
}

export interface CheckboxParameter extends BaseParameter {
  type: 'checkbox';
  initial: boolean;
}

export interface CustomParameter extends BaseParameter {
  type: 'custom';
  widget: string;
  initial: ParamValue;
  validate?: (value: unknown, values: ParamRecord) => ParamValue;
}

export type ParameterDef =
  | NumberParameter
  | ChoiceParameter
  | ColorParameter
  | CheckboxParameter
  | CustomParameter;

export interface SectionDef {
  label: string;
  inline?: boolean;
  parameters: ParameterDef[];
  /** Optional extra key for design-specific section readouts (e.g. bag-icon Handle construction) */
  extraId?: string;
  /** Optional custom widget rendered for a section with no parameters (e.g. 3D super petal) */
  widget?: string;
}

export type NumericBounds = [number, number];
export type LimitsMap = Record<string, NumericBounds>;

export interface SvgNodeBuilder {
  tag: string;
  attrs: Record<string, string | number>;
  children: Array<SvgNodeBuilder | string>;
  textContent: string;
  append(...nodes: Array<SvgNodeBuilder | string | null | undefined | false>): void;
  setAttribute(name: string, value: string | number): void;
}

export interface SectionMeasurement {
  label: string;
  value: string;
}

export interface SectionExtraInfo {
  summary: string;
  measurements: SectionMeasurement[];
}

export interface IconDesign<TParams = any, TExtra = any> {
  id: string;
  title: string;
  shortTitle?: string;
  description: string;
  sections: SectionDef[];
  /** Optional initial extra state persisted alongside undo/redo entries (e.g. lockedProfileRatios) */
  initialExtraState?: () => TExtra;
  /** Dynamic numeric bounds narrowing declared min/max */
  limits?: (values: TParams, extra?: TExtra) => LimitsMap;
  /** Optional dependent-parameter adjustment after interactive edits */
  fit?: (values: TParams, changedKey: string, extra?: TExtra) => void;
  /** Optional upgrade for browser-saved settings and snapshots before validation. */
  migrateSavedSettings?: (saved: ParamRecord) => ParamRecord;
  /** Append icon SVG elements into `svg` (centered viewBox -60 -60 120 120) */
  draw: (svg: SvgNodeBuilder, values: TParams) => void;
  /** Optional construction guides rendered only in the preview stage */
  drawGuides?: (layer: SvgNodeBuilder, values: TParams) => void;
  /** Optional randomizer for all parameters */
  randomize?: () => TParams;
  /** Optional highlighted pair preview overlay rendered between artwork and guides */
  drawHighlight?: (
    layer: SvgNodeBuilder,
    values: TParams,
    highlightedPair: number
  ) => void;
  /** Optional preview overlay for the active parameter key */
  drawParameterHighlight?: (layer: SvgNodeBuilder, values: TParams, key: string) => void;
  /** Optional custom section widget (e.g. 3D super petal viewer with no parameter key) */
  customSectionWidget?: string;
  /** Optional extra footer caption shown when no parameter help is active */
  getFooterCaption?: (values: TParams) => string | null;
  /** Optional collapsible section readout (e.g. bag-icon Handle construction) */
  getSectionExtra?: (extraId: string, values: TParams) => SectionExtraInfo | null;
  /** Optional custom settings validator override for complex parameters */
  validateCustom?: (saved: ParamRecord) => TParams;
}

export interface SnapshotEntry {
  id: string;
  values: ParamRecord;
}

export interface HistoryEntry {
  values: ParamRecord;
  extra: ParamRecord;
}
