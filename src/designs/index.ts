import type { IconDesign } from '~/lib/types';
import { accountIconDesign } from './account-icon';
import { bagIconDesign } from './bag-icon';
import { flowerIconDesign } from './flower-icon';
import { homeIconDesign } from './home-icon';

const DESIGNS: IconDesign[] = [
  homeIconDesign,
  flowerIconDesign,
  bagIconDesign,
  accountIconDesign,
];

const DESIGN_MAP = new Map<string, IconDesign>(
  DESIGNS.map((d) => [d.id, d])
);

export function listDesigns(): IconDesign[] {
  return DESIGNS;
}

export function getDesign(id: string): IconDesign | undefined {
  return DESIGN_MAP.get(id);
}
