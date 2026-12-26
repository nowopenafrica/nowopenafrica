import type { Segment } from './vectorPath';

export interface Box { x: number; y: number; w: number; h: number }
export interface WalkShadow { x: number; y: number; blur: number; colour: string; opacity: number }
export interface WalkPart {
  fill?: string; stroke?: string; strokeWidth?: number; dash?: number[];
  cap?: 'butt' | 'square'; join?: 'miter' | 'bevel'; evenOdd?: boolean;
}

/** One painted thing, in page pixels. Which fields it has depends on `kind`. */
export interface WalkItem extends Partial<Box> {
  kind: 'shape' | 'vector' | 'text' | 'image';
  name: string;
  bounds: Box;
  opacity: number;
  group: number | null;
  role?: string;
  blend?: string;
  blur?: number;
  shadow?: WalkShadow;
  cut?: [number, number][];
  angle?: number;
  skew?: number;
  flip?: boolean;
  /* shape */
  ellipse?: boolean;
  fill?: string | null;
  stroke?: string | null;
  strokeWidth?: number;
  radius?: number;
  /* vector */
  parts?: { seg: Segment[]; part: WalkPart }[];
  /** A drawn box or circle that is easier to change as a shape. */
  asShape?: Partial<WalkItem>;
  /* image */
  src?: string;
  piece?: number;
  fit?: 'cover' | 'contain';
  focus?: [number, number];
  duotone?: [string, string];
  /* text */
  text?: string;
  family?: string;
  size?: number;
  weight?: number;
  italic?: boolean;
  tracking?: number;
  lineHeight?: number;
  align?: 'left' | 'center' | 'right';
  upper?: boolean;
  underline?: boolean;
  strike?: boolean;
  colour?: string;
  gradient?: string;
  outline?: { colour: string; width: number };
  depth?: { x: number; y: number; colour: string };
  shadows?: WalkShadow[];
  curve?: number;
  ring?: number;
  stretch?: number;
}

export interface Walk {
  w: number;
  h: number;
  background: string | null;
  items: WalkItem[];
  groups: { id: number; name: string; parent: number | null }[];
  /** Things with no layer of their own to become: kept as small pictures. */
  pieces: ({ n: number } & Box)[];
  /** What was only approximated. */
  notes: string[];
}

export function walkPage(root: HTMLElement, options?: {
  /** Selector for things to leave out. */
  skip?: string;
  /** Keep wrapped words as one flowing paragraph instead of fixed lines. */
  flow?: boolean;
}): Walk;
