import { useEffect, useMemo, useState } from 'react';
import { hint, input } from '../spotlight/ui';
import { fetchTemplates, type ParamSpec, type TemplateInfo } from './api';
import { bodyParamCount, renderBody, renderParams, templateUsable } from '../../../../supabase/functions/_shared/whatsappBulk';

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

  const usable = useMemo(() => (list ?? []).map((t) => ({ t, u: templateUsable(t) })), [list]);
  const t = value.template;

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
        <option value="">{list ? 'Choose an approved template' : 'Loading templates from Meta…'}</option>
        {usable.map(({ t: x, u }) => (
          <option key={`${x.name}|${x.language}`} value={`${x.name}|${x.language}`} disabled={!u.ok}>
            {x.name} ({x.language}, {x.category}){u.ok ? '' : ` — ${u.reason}`}
          </option>
        ))}
      </select>
      {t && t.category === 'MARKETING' && <p className={hint}>Marketing template: only contacts with a recorded opt-in will receive it.</p>}
      {t && value.params.map((p, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[90px_150px_1fr] items-center">
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">{`{{${i + 1}}}`}</span>
          <select className={input} value={p.kind === 'text' ? 'text' : p.field} aria-label={`Value ${i + 1} type`}
            onChange={(e) => setParam(i, e.target.value === 'text' ? { kind: 'text', value: '' } : { kind: 'field', field: e.target.value as 'name' | 'phone', fallback: 'there' })}>
            <option value="text">Fixed text</option>
            {allowFields && <option value="name">Contact's name</option>}
            {allowFields && <option value="phone">Contact's number</option>}
          </select>
          {p.kind === 'text'
            ? <input className={input} value={p.value} onChange={(e) => setParam(i, { kind: 'text', value: e.target.value })} placeholder="Text" aria-label={`Value ${i + 1}`} />
            : <input className={input} value={p.fallback} onChange={(e) => setParam(i, { ...p, fallback: e.target.value })} placeholder="If the contact has none" aria-label={`Fallback ${i + 1}`} />}
        </div>
      ))}
      {t && (
        <div className="rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-3 text-sm whitespace-pre-wrap text-gray-800 dark:text-gray-100">
          {preview}
        </div>
      )}
    </div>
  );
}
