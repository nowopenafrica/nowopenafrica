import { useEffect, useMemo, useState } from 'react';
import { hint, input } from '../spotlight/ui';
import { fetchTemplates, type ParamSpec, type TemplateInfo } from './api';
import {
  bodyParamCount, paramWarnings, renderBody, renderParams, slotContext, slotExample, templateUsable,
} from '../../../../supabase/functions/_shared/whatsappBulk';
import { NOWOPEN_TEMPLATES, templatePurpose } from '../../../../supabase/functions/_shared/nowopenTemplates';

export interface TemplateChoice { template: TemplateInfo | null; params: ParamSpec[] }

/**
 * Pick an approved template and fill its {{1}}..{{n}} values. Each value is
 * fixed text or a field from the contact (with a fallback). Templates this
 * sender cannot fill are listed with the reason, not hidden.
 */
export default function TemplatePicker({ value, onChange, sampleName, allowFields = true }: {
  value: TemplateChoice; onChange: (v: TemplateChoice) => void; sampleName: string | null; allowFields?: boolean;
}) {
  const [list, setList] = useState<TemplateInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchTemplates().then((r) => {
      if (!alive) return;
      if (r.error) setError(r.error); else setList((r.data?.templates ?? []) as TemplateInfo[]);
    });
    return () => { alive = false; };
  }, []);

  // NowOpen's own templates first (in catalogue order), then everything else usable, then the rest.
  const usable = useMemo(() => {
    const rank = (t: TemplateInfo) => {
      const i = NOWOPEN_TEMPLATES.findIndex((x) => x.name === t.name);
      return i >= 0 ? i : templatePurpose(t.name) ? 50 : templateUsable(t).ok ? 100 : 200;
    };
    return [...(list ?? [])].sort((a, b) => rank(a) - rank(b)).map((t) => ({ t, u: templateUsable(t) }));
  }, [list]);
  const t = value.template;
  const warnings = t ? paramWarnings(t, value.params) : [];

  const choose = (key: string) => {
    const next = (list ?? []).find((x) => `${x.name}|${x.language}` === key) ?? null;
    const n = next ? bodyParamCount(next) : 0;
    onChange({ template: next, params: Array.from({ length: n }, () => ({ kind: 'text', value: '' }) as ParamSpec) });
  };
  const setParam = (i: number, p: ParamSpec) => onChange({ ...value, params: value.params.map((x, j) => (j === i ? p : x)) });

  const preview = t ? renderBody(t, renderParams(value.params, { name: sampleName, phone: '2348000000000' }).map((v, i) => v || `{{${i + 1}}}`)) : '';

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-red-600">Could not load templates from Meta: {error}</p>}
      <select className={input} value={t ? `${t.name}|${t.language}` : ''} onChange={(e) => choose(e.target.value)} aria-label="Template">
        <option value="">{list ? 'Choose a template (NowOpen templates first)' : 'Loading templates from Meta…'}</option>
        {usable.map(({ t: x, u }) => (
          <option key={`${x.name}|${x.language}`} value={`${x.name}|${x.language}`} disabled={!u.ok}>
            {templatePurpose(x.name) ? `${templatePurpose(x.name)} · ` : ''}{x.name} ({x.category}){u.ok ? '' : ` — ${u.reason}`}
          </option>
        ))}
      </select>
      {t && templatePurpose(t.name) && <p className="text-sm text-gray-800 dark:text-gray-100">Use for: {templatePurpose(t.name)}.</p>}
      {list && !list.some((x) => NOWOPEN_TEMPLATES.some((n) => n.name === x.name && x.status === 'APPROVED')) && (
        <p className={hint}>NowOpen's own templates are not approved yet. Submit them in Templates → Official NowOpen Africa templates.</p>
      )}
      {t && t.category === 'MARKETING' && <p className={hint}>Marketing template: only contacts with a recorded opt-in will receive it.</p>}
      {t && value.params.map((p, i) => {
        const ctx = slotContext(t, i + 1);
        const ex = slotExample(t, i + 1);
        const warn = warnings.find((w) => w.slot === i + 1);
        return (
        <div key={i} className="space-y-1">
        <p className="text-xs text-gray-600 dark:text-gray-300">
          {ctx.before && <span>…{ctx.before} </span>}
          <span className="font-bold text-blue-700 dark:text-blue-300">{`{{${i + 1}}}`}</span>
          {ctx.after && <span> {ctx.after}…</span>}
          {ex && <span className="text-gray-400"> · Meta's example: {ex}</span>}
        </p>
        <div className="grid gap-2 sm:grid-cols-[150px_1fr] items-center">
          <select className={input} value={p.kind === 'text' ? 'text' : p.field} aria-label={`Value ${i + 1} type`}
            onChange={(e) => setParam(i, e.target.value === 'text' ? { kind: 'text', value: '' } : { kind: 'field', field: e.target.value as 'name' | 'phone', fallback: 'there' })}>
            <option value="text">Fixed text</option>
            {allowFields && <option value="name">Contact's name</option>}
            {allowFields && <option value="phone">Contact's number</option>}
          </select>
          {p.kind === 'text'
            ? <input className={input} value={p.value} onChange={(e) => setParam(i, { kind: 'text', value: e.target.value })} placeholder={ex ?? 'Text'} aria-label={`Value ${i + 1}`} />
            : <input className={input} value={p.fallback} onChange={(e) => setParam(i, { ...p, fallback: e.target.value })} placeholder="If the contact has none" aria-label={`Fallback ${i + 1}`} />}
        </div>
        {warn && <p className="text-xs text-amber-700 dark:text-amber-400">{warn.message}</p>}
        </div>
        );
      })}
      {t && (
        <div className="rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-3 text-sm whitespace-pre-wrap text-gray-800 dark:text-gray-100">
          {preview}
        </div>
      )}
    </div>
  );
}
