/**
 * Does a look keep a template readable? The look contrast suite
 * (looks.test.ts) as one function, so a look written anywhere else — an
 * uploaded template's, a tool's — is held to exactly what the hand-made looks
 * are. looks.test.ts pins that this passes every code look and catches the
 * suite's own unreadable fixture, so it can never be the weaker of the two.
 *
 * Returns every failure, tagged; an empty list is a pass. Heavy (five
 * formats, eleven styles, 60 remixes, 33 brand palettes): for scripts and
 * tests, never a render path.
 */
import { isListRole, type DesignTemplate, type SlotSpec } from '../designTemplates';
import type { Look } from './look';
import { patternZoneBox } from './patterns';
import { displayOnlyRoles, paletteOf, type Palette, type PaletteRole } from './palettes';
import { brandPalette, needsMet, remixLook, textNeeds, textSlotBox, type Harmony, type TextSlotBox } from './remix';
import { DESIGN_STYLES, applyStyle } from './styles';
import { contrastFailures as measureFailures, toneRole } from './quality/checks/contrast';

export const AUDIT_FORMATS: [string, number, number][] = [
  ['square post', 1080, 1080],
  ['story', 1080, 1920],
  ['landscape', 1920, 1080],
  ['A3 poster', 2480, 3508],
  ['thumbnail preview', 240, 240],
];
const BRANDS = ['#2563eb', '#0b1220', '#e11d48', '#f59e0b', '#facc15', '#065f46', '#ffffff', '#111111', '#7c3aed', '#22d3ee', '#fef08a'];
const HARMONIES: Harmony[] = ['analogous', 'complementary', 'split'];
const ACCENT = '#2563eb';
const ROLES: PaletteRole[] = ['ground', 'ink', 'primary', 'secondary', 'highlight'];

const contrast = (tpl: DesignTemplate, look: Look, brand?: Palette): string[] =>
  measureFailures(tpl, look, { formats: AUDIT_FORMATS, brand, accent: ACCENT, requireLook: true });

function tallBox(slot: SlotSpec, w: number, h: number): TextSlotBox {
  const one = textSlotBox(slot, w, h);
  if (isListRole(slot.role)) return one;
  const tall = one.h * 3;
  return { ...one, y: slot.fromBottom ? one.y + one.h - tall : one.y, h: tall };
}
const intersects = (a: TextSlotBox, b: { x: number; y: number; w: number; h: number }): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Body copy set on a role the palette only reaches 3:1 on. */
export function bodyOnDisplayOnly(tpl: DesignTemplate, pal: Palette): string[] {
  const displayOnly = new Set<PaletteRole>(displayOnlyRoles(pal));
  const bad: string[] = [];
  for (const slot of tpl.slots) {
    if (slot.role === 'qr') continue;
    const sits = slot.on ?? 'ground';
    const display = (slot.size ?? 0.05) >= 0.06;
    if (displayOnly.has(sits) && !display) bad.push(`${slot.role} on ${sits}`);
    const toned = toneRole(slot.tone);
    if (slot.treatment === 'disc' && toned && displayOnly.has(toned) && !display) bad.push(`${slot.role} disc ${toned}`);
  }
  return bad;
}

/** Every reason this template's look would ship unreadable text; [] passes. */
export function lookFailures(tpl: DesignTemplate, opts: { remixes?: number } = {}): string[] {
  const look = tpl.look;
  if (!look) return ['no look'];
  const pal = paletteOf(look.palette);
  if (!pal) return [`unknown palette ${look.palette}`];
  const out: string[] = [];
  const add = (tag: string, list: string[]) => { for (const f of list) out.push(`${tag}: ${f}`); };

  add('look', contrast(tpl, look));
  add('look', bodyOnDisplayOnly(tpl, pal));

  for (const style of DESIGN_STYLES) {
    const styled = applyStyle(tpl, style);
    const tag = `style ${style.key}`;
    if (JSON.stringify(styled.shapes) !== JSON.stringify(tpl.shapes)) out.push(`${tag}: changed the shapes`);
    if (styled.scheme !== tpl.scheme) out.push(`${tag}: changed the scheme`);
    const sl = styled.look as Look;
    add(tag, contrast(styled, sl));
    add(tag, bodyOnDisplayOnly(styled, paletteOf(sl.palette) ?? pal));
    if (!needsMet((paletteOf(sl.palette) ?? pal).colours, textNeeds(styled), sl.gradient?.stops)) out.push(`${tag}: palette misses a text need`);
  }

  if (look.pattern) {
    if (!(look.pattern.opacity > 0)) out.push('pattern: no opacity');
    for (const [name, w, h] of AUDIT_FORMATS) {
      const zone = patternZoneBox(look.pattern.zone, w, h);
      for (const slot of tpl.slots) {
        if (slot.role === 'qr') continue;
        if (look.pattern.opacity > 0.12 && intersects(tallBox(slot, w, h), zone)) out.push(`pattern behind ${slot.role} @ ${name}`);
      }
    }
  }

  const needs = textNeeds(tpl);
  for (let seed = 1; seed <= (opts.remixes ?? 20); seed += 1) {
    for (const locks of [new Set<never>(), new Set(['gradient' as const]), new Set(['palette' as const])]) {
      const remixed = remixLook(look, seed, locks, tpl.scheme, needs);
      const tag = `remix ${seed} [${[...locks].join(',')}] ${remixed.palette}`;
      add(tag, contrast(tpl, remixed));
      const rp = paletteOf(remixed.palette);
      if (rp) add(tag, bodyOnDisplayOnly(tpl, rp));
      if (remixed.pattern && (remixed.pattern.zone ?? 'full') === 'full' && remixed.pattern.opacity > 0.12) out.push(`${tag}: full pattern too strong`);
    }
  }

  for (const primary of BRANDS) {
    for (const harmony of HARMONIES) {
      const bp = brandPalette({ primary, harmony, scheme: tpl.scheme, needs, gradientStops: look.gradient?.stops }) as Palette | null;
      const tag = `brand ${primary} ${harmony}`;
      if (!bp) { out.push(`${tag}: no palette`); continue; }
      for (const role of ROLES) if (!/^#[0-9a-f]{6}$/.test(bp.colours[role])) out.push(`${tag}: bad ${role}`);
      add(tag, contrast(tpl, look, bp));
      add(tag, bodyOnDisplayOnly(tpl, bp));
    }
  }
  return out;
}
