import type { IconDesign, ParamRecord, SvgNodeBuilder } from './types';
import { decodeColor } from './color';

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const ICON_SIZE = 120;
export const ICON_HALF = 60;

export function roundNumber(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function escapeAttr(value: string | number): string {
  return escapeXml(String(value)).replaceAll('"', '&quot;');
}

export function svgNode(
  tag: string,
  attributes: Record<string, string | number | undefined | null> = {},
  ...initialChildren: Array<SvgNodeBuilder | string>
): SvgNodeBuilder {
  const attrs: Record<string, string | number> = {};
  for (const [key, val] of Object.entries(attributes)) {
    if (val !== undefined && val !== null) {
      attrs[key] = val;
    }
  }
  const children: Array<SvgNodeBuilder | string> = [...initialChildren];
  const node: SvgNodeBuilder = {
    tag,
    attrs,
    children,
    get textContent() {
      return children
        .map((c) => (typeof c === 'string' ? c : c.textContent))
        .join('');
    },
    set textContent(val: string) {
      children.length = 0;
      if (val) children.push(val);
    },
    append(...nodes) {
      for (const n of nodes) {
        if (n !== null && n !== undefined && n !== false) {
          children.push(n);
        }
      }
    },
    setAttribute(name: string, value: string | number) {
      attrs[name] = value;
    },
  };
  return node;
}

/** Composite the entire icon before applying opacity so overlapping paths fade evenly. */
export function artworkPaint(svg: SvgNodeBuilder, color: string) {
  const { hex, alpha } = decodeColor(color);
  if (alpha === 1) return { layer: svg, color: hex };
  const layer = svgNode('g', { opacity: roundNumber(alpha) });
  svg.append(layer);
  return { layer, color: hex };
}

export function serializeSvgNode(node: SvgNodeBuilder, indent = ''): string {
  const attrParts = Object.entries(node.attrs).map(
    ([k, v]) => `${k}="${escapeAttr(v)}"`
  );
  const openTag = attrParts.length
    ? `<${node.tag} ${attrParts.join(' ')}>`
    : `<${node.tag}>`;

  if (node.children.length === 0) {
    return `${indent}${openTag.slice(0, -1)}/>`;
  }

  const allText = node.children.every((c) => typeof c === 'string');
  if (allText) {
    const content = node.children.map((c) => escapeXml(c as string)).join('');
    return `${indent}${openTag}${content}</${node.tag}>`;
  }

  const inner = node.children
    .map((c) =>
      typeof c === 'string'
        ? `${indent}  ${escapeXml(c)}`
        : serializeSvgNode(c, `${indent}  `)
    )
    .join('\n');
  return `${indent}${openTag}\n${inner}\n${indent}</${node.tag}>`;
}

export function serializeChildren(parent: SvgNodeBuilder, indent = ''): string {
  return parent.children
    .map((c) =>
      typeof c === 'string'
        ? `${indent}${escapeXml(c)}`
        : serializeSvgNode(c, indent)
    )
    .join('\n');
}

export function buildArtworkNode(
  design: IconDesign,
  values: ParamRecord
): SvgNodeBuilder {
  const root = svgNode('svg', {
    xmlns: SVG_NS,
    width: ICON_SIZE,
    height: ICON_SIZE,
    viewBox: `${-ICON_HALF} ${-ICON_HALF} ${ICON_SIZE} ${ICON_SIZE}`,
  });
  design.draw(root, values);
  return root;
}

export function buildGuidesMarkup(
  design: IconDesign,
  values: ParamRecord
): string {
  if (!design.drawGuides) return '';
  const layer = svgNode('g');
  design.drawGuides(layer, values);
  return serializeChildren(layer);
}

export function buildArtworkInnerMarkup(
  design: IconDesign,
  values: ParamRecord
): string {
  const root = buildArtworkNode(design, values);
  return serializeChildren(root);
}

export function buildPreview(design: IconDesign, values: ParamRecord) {
  const root = buildArtworkNode(design, values);
  return {
    artworkMarkup: serializeChildren(root),
    guidesMarkup: buildGuidesMarkup(design, values),
    exportSvg: serializeExport(root, design, values),
  };
}

export function buildExportSvg(design: IconDesign, values: ParamRecord): string {
  return serializeExport(buildArtworkNode(design, values), design, values);
}

function serializeExport(root: SvgNodeBuilder, design: IconDesign, values: ParamRecord): string {
  const metadata = svgNode('metadata', { id: `${design.id}-parameters` });
  metadata.textContent = JSON.stringify(values);
  root.children.unshift(metadata);
  return `${serializeSvgNode(root)}\n`;
}

export function buildThumbnailSvg(
  design: IconDesign,
  values: ParamRecord
): string {
  const root = buildArtworkNode(design, values);
  return serializeSvgNode(root);
}
