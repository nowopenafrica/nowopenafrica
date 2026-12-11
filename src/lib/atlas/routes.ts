/**
 * Ways to get a creative type made (brief §8, steps 6 and 7).
 *
 * The Atlas says WHAT someone wants; this joins it to what NowOpen can
 * actually do today, and offers nothing it cannot:
 *
 *  - templates:  listed code templates whose subcategory the type maps to
 *                (`legacy.catalogueSubcategory`). Never a near miss: a type
 *                with no mapped template shows none, rather than "similar".
 *  - editor:     the design editor at the type's real canvas, only when the
 *                type is made there AND a pixel canvas is known.
 *  - video:      the video editor, only for types made on a timeline.
 *  - services:   the creative-services page, searched by the type's name, for
 *                custom and production work. Nothing is ordered or sent from
 *                here: an Atlas request is a brief the person takes with them.
 */
import { DESIGN_TEMPLATES, type DesignTemplate } from '../designTemplates';
import { deliverableFor, formatForTemplate } from '../design/deliverables';
import { formatOf } from '../design/formats';
import { isListed } from '../create/needs';
import { FIELD_BY_KEY } from './fields';
import { isVisible, type Answers, type FormSection } from './form';
import { breadcrumb } from './atlas';
import type { ResolvedType, SpecPreset } from './types';

const legacyKeys = (t: ResolvedType): string[] => {
  const k = t.legacy?.catalogueSubcategory;
  return k === undefined ? [] : Array.isArray(k) ? k : [k];
};

/**
 * Listed templates made for exactly this type.
 *
 * The old subcategories are broader than Atlas types ("billboard" held the
 * LED screen ad too), so a template whose canvas is known must also sit on one
 * of the type's own sizes. A template with no recorded canvas passes on its
 * subcategory alone.
 */
export function templatesFor(t: ResolvedType, from: DesignTemplate[] = DESIGN_TEMPLATES): DesignTemplate[] {
  const keys = new Set(legacyKeys(t));
  if (keys.size === 0) return [];
  const formats = new Set(t.specs.map((s) => s.designFormat).filter((f): f is string => !!f));
  return from.filter((tpl) => {
    const sub = deliverableFor(tpl)?.subcategory;
    if (!sub || !keys.has(sub) || !isListed(tpl)) return false;
    const canvas = formatForTemplate(tpl);
    return !canvas || formats.size === 0 || formats.has(canvas);
  });
}

/** The pixel canvas a spec opens at in the design editor, if one is known. */
export function canvasFor(spec: SpecPreset): { w: number; h: number } | null {
  if (spec.designFormat) {
    const f = formatOf(spec.designFormat);
    if (f) return { w: f.w, h: f.h };
  }
  if (spec.unit === 'px' && spec.w && spec.h) return { w: spec.w, h: spec.h };
  return null;
}

export interface Route {
  kind: 'template' | 'editor' | 'video' | 'services';
  label: string;
  detail: string;
  href: string;
}

export function routesFor(t: ResolvedType, spec?: SpecPreset): Route[] {
  const out: Route[] = [];
  const modes = new Set(t.modes);
  if (modes.has('template') && templatesFor(t).length > 0) {
    out.push({ kind: 'template', label: 'Start with a template', detail: 'Pick a design below and make it yours.', href: '#templates' });
  }
  if (modes.has('design-editor')) {
    const pick = spec ?? t.specs.find((s) => canvasFor(s));
    const canvas = pick ? canvasFor(pick) : null;
    if (canvas) {
      out.push({
        kind: 'editor',
        label: 'Open the design editor',
        detail: `A blank ${pick!.label} canvas.`,
        href: `/media/studio?w=${Math.round(canvas.w)}&h=${Math.round(canvas.h)}`,
      });
    }
  }
  if (modes.has('video-editor')) {
    out.push({ kind: 'video', label: 'Open the video editor', detail: 'Cut and caption it yourself.', href: '/media/video' });
  }
  if (modes.has('custom') || modes.has('production')) {
    out.push({
      kind: 'services',
      label: modes.has('production') ? 'Have it made and produced' : 'Have a designer make it',
      detail: 'Take your brief to the creative services page.',
      href: `/media/services?search=${encodeURIComponent(t.name)}`,
    });
  }
  return out;
}

const show = (v: unknown): string => {
  if (v === true) return 'Yes';
  if (v === false) return 'No';
  if (Array.isArray(v)) return v.filter(Boolean).join(', ');
  if (v instanceof File) return v.name;
  return String(v ?? '').trim();
};

/** The answers as a plain-text brief, in form order, skipping hidden and empty fields. */
export function briefText(t: ResolvedType, form: FormSection[], answers: Answers, size?: string): string {
  const lines = [`${t.name}`, breadcrumb(t), ''];
  // The size picked in step 4, when the form has no size question of its own.
  const asked = form.some((s) => s.fields.some((f) => f.key === 'size_preset'));
  if (size && !asked) lines.push(`Size: ${size}`, '');
  for (const s of form) {
    const rows = s.fields
      .filter((f) => isVisible(f, answers))
      .map((f) => [FIELD_BY_KEY.get(f.key)?.label ?? f.label, show(answers[f.key])] as const)
      .filter(([, v]) => v !== '');
    if (rows.length === 0) continue;
    lines.push(s.label.toUpperCase());
    for (const [k, v] of rows) lines.push(`${k}: ${v}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}
