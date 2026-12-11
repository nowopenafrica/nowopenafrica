/**
 * Dynamic request form engine (brief §9): a type's form is generated from its
 * packs and fields; conditional fields follow `showIf`; validation is the same
 * function on the client and (later) the server.
 */
import { FIELD_BY_KEY, PACK_BY_KEY, type RequestField } from './fields';
import { INDUSTRIES } from './industries';
import type { ResolvedType } from './types';

export interface FormSection {
  key: string;
  label: string;
  fields: (RequestField & { required: boolean })[];
}

export type Answers = Record<string, unknown>;

/** Build the form for a type. Each field appears once, in its first section. */
export function buildForm(t: ResolvedType): FormSection[] {
  const placed = new Set<string>();
  const required = new Set(t.required);
  const sections: FormSection[] = [];
  const toField = (key: string) => {
    const base = FIELD_BY_KEY.get(key);
    if (!base || placed.has(key)) return null;
    placed.add(key);
    let field: RequestField = base;
    if (key === 'size_preset') field = { ...base, options: [...t.specs.map((s) => s.label), 'Custom size'] };
    if (key === 'industry') field = { ...base, options: INDUSTRIES.map((i) => i.name) };
    return { ...field, required: required.has(key) };
  };
  for (const p of t.packs) {
    const pack = PACK_BY_KEY.get(p);
    if (!pack) continue;
    for (const r of pack.required) required.add(r);
    const fields = pack.fields.map(toField).filter((x): x is NonNullable<typeof x> => !!x);
    if (fields.length) sections.push({ key: pack.key, label: pack.label, fields });
  }
  const extra = t.fields.map(toField).filter((x): x is NonNullable<typeof x> => !!x);
  if (extra.length) sections.push({ key: 'details', label: 'Details', fields: extra });
  // Required flags set by packs read after a field was placed: apply them now.
  for (const s of sections) for (const f of s.fields) f.required = required.has(f.key);
  // A size field with no presets is pointless: drop it.
  if (t.specs.length === 0) for (const s of sections) s.fields = s.fields.filter((f) => f.key !== 'size_preset');
  return sections.filter((s) => s.fields.length > 0);
}

/** Is a field visible given the answers so far? */
export function isVisible(f: RequestField, answers: Answers): boolean {
  if (!f.showIf) return true;
  const v = answers[f.showIf.field];
  return f.showIf.equals.includes(v as string | boolean);
}

const PATTERNS: Record<NonNullable<RequestField['pattern']>, RegExp> = {
  phone: /^\+?[0-9 ()-]{7,20}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  url: /^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i,
};

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** Field key → problem, for visible fields only. */
export function validateAnswers(form: FormSection[], answers: Answers): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const s of form) for (const f of s.fields) {
    if (!isVisible(f, answers)) continue;
    const v = answers[f.key];
    if (empty(v)) { if (f.required) errors[f.key] = `${f.label} is required.`; continue; }
    if (f.pattern && typeof v === 'string' && !PATTERNS[f.pattern].test(v.trim())) errors[f.key] = `${f.label} does not look right.`;
    if (f.maxLength && typeof v === 'string' && v.length > f.maxLength) errors[f.key] = `${f.label} is too long (max ${f.maxLength}).`;
    if (f.kind === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n)) errors[f.key] = `${f.label} must be a number.`;
      else if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) errors[f.key] = `${f.label} is out of range.`;
    }
    if (f.kind === 'select' && f.options && typeof v === 'string' && !f.options.includes(v)) errors[f.key] = `${f.label}: choose one of the options.`;
  }
  return errors;
}
