import type { BankDesign } from './templateBank';
import { BANK_DESIGNS } from './templateBankData';
import { interleaved, placeOf } from './templateBankGroups';

/*
 * Extra tiles under "What do you need?", for kinds of work only the Template
 * Bank holds (the nine need tiles above them open the older designs too).
 * Each opens the bank's answer for its Creative Atlas families and types.
 * A tile with fewer than MIN designs is not offered, the same rule the need
 * tiles keep: a tile is a promise the shelf must keep.
 */
export interface BankTile { key: string; title: string; blurb: string; families: string[]; types: string[] }

export const BANK_TILES: BankTile[] = [
  {
    key: 'web',
    title: 'Websites, apps & email',
    blurb: 'Site banners, app screens, email headers and signatures.',
    families: ['ui-ux'],
    types: ['website-hero-banner', 'email-header', 'email-signature', 'newsletter-template'],
  },
  {
    key: 'motion',
    title: 'Motion & video',
    blurb: 'Logo reveals, animated stories, title cards and end screens.',
    families: ['motion', 'video'],
    types: ['youtube-end-screen', 'youtube-channel-art'],
  },
  {
    key: 'merch',
    title: 'Merch & uniforms',
    blurb: 'T-shirts, caps, totes, aprons and staff ID badges.',
    families: ['merch'],
    types: ['id-card'],
  },
];

const MIN = 6;

export function bankTileDesigns(key: string, designs: readonly BankDesign[] = BANK_DESIGNS): BankDesign[] {
  const tile = BANK_TILES.find((t) => t.key === key);
  if (!tile) return [];
  return interleaved(designs.filter((d) => tile.families.includes(placeOf(d.atlasType).familyId) || tile.types.includes(d.atlasType)));
}

export const shownBankTiles = (designs: readonly BankDesign[] = BANK_DESIGNS): BankTile[] =>
  BANK_TILES.filter((t) => bankTileDesigns(t.key, designs).length >= MIN);
