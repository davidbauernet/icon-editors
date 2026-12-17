import type { IconDesign } from '~/lib/types';
import { accountIconDesign } from './account-icon';
import { bagIconDesign } from './bag-icon';
import { flowerIconDesign } from './flower-icon';
import { homeIconDesign } from './home-icon';

const DESIGNS: IconDesign<any, any>[] = [
  homeIconDesign,
  flowerIconDesign,
  bagIconDesign,
  accountIconDesign,
];

const DESIGN_MAP = new Map<string, IconDesign<any, any>>(
  DESIGNS.map((d) => [d.id, d])
);

export function listDesigns(): IconDesign<any, any>[] {
  return DESIGNS;
}

export function getDesign(id: string): IconDesign<any, any> | undefined {
  return DESIGN_MAP.get(id);
}
