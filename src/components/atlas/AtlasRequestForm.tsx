import { useMemo, useState, type FormEvent } from 'react';
import { Check, Copy } from 'lucide-react';

import { buildForm, isVisible, validateAnswers, type Answers } from '../../lib/atlas/form';
import { briefText } from '../../lib/atlas/routes';
import type { RequestField } from '../../lib/atlas/fields';
import type { ResolvedType } from '../../lib/atlas/types';

/**
 * Brief §5 and §9: the questions this creative type needs, and only those.
 *
 * Nothing is sent from here. The result is a written brief the person copies
 * and takes to a designer, a printer or the services page. Files are not
 * uploaded either: the form asks whether each one is ready, so the brief says
 * what the designer will receive without pretending we stored it.
 */
const FILE_CHOICES = ['Ready to share', 'Need help with this'];

const input =
  'w-full min-h-[44px] rounded-xl border border-gray-300 bg-white px-3 text-[15px] text-gray-900 ' +
  'focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-700/20 dark:border-gray-600 dark:bg-gray-800 dark:text-white';

type Field = RequestField & { required: boolean };

function Control({ f, value, set }: { f: Field; value: unknown; set: (v: unknown) => void }) {
  const id = `atlas-${f.key}`;
  const str = typeof value === 'string' ? value : value === undefined ? '' : String(value);
  switch (f.kind) {
    case 'textarea':
      return <textarea id={id} rows={3} maxLength={f.maxLength} className={`${input} py-2`} value={str} onChange={(e) => set(e.target.value)} />;
    case 'select':
      return (
        <select id={id} className={input} value={str} onChange={(e) => set(e.target.value)}>
          <option value="">Choose…</option>
          {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    case 'multiselect': {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${id}-label`}>
          {f.options?.map((o) => {
            const on = list.includes(o);
            return (
              <button
                key={o} type="button" aria-pressed={on}
                onClick={() => set(on ? list.filter((x) => x !== o) : [...list, o])}
                className={`min-h-[40px] rounded-full border px-3 text-sm ${on
                  ? 'border-green-700 bg-green-700 text-white'
                  : 'border-gray-300 text-gray-700 hover:border-gray-400 dark:border-gray-600 dark:text-gray-200'}`}
              >{o}</button>
            );
          })}
        </div>
      );
    }
    case 'boolean':
      return (
        <div className="flex gap-2" role="group" aria-labelledby={`${id}-label`}>
          {[true, false].map((b) => (
            <button
              key={String(b)} type="button" aria-pressed={value === b} onClick={() => set(b)}
              className={`min-h-[40px] min-w-[72px] rounded-full border px-4 text-sm ${value === b
                ? 'border-green-700 bg-green-700 text-white'
                : 'border-gray-300 text-gray-700 hover:border-gray-400 dark:border-gray-600 dark:text-gray-200'}`}
            >{b ? 'Yes' : 'No'}</button>
          ))}
        </div>
      );
    case 'file':
    case 'files':
      return (
        <select id={id} className={input} value={str} onChange={(e) => set(e.target.value)}>
          <option value="">Choose…</option>
          {FILE_CHOICES.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    case 'number':
      return <input id={id} type="number" inputMode="numeric" min={f.min} max={f.max} className={input} value={str} onChange={(e) => set(e.target.value)} />;
    case 'date':
      return <input id={id} type="date" className={input} value={str} onChange={(e) => set(e.target.value)} />;
    default: {
      const type = f.kind === 'email' ? 'email' : f.kind === 'phone' ? 'tel' : f.kind === 'url' ? 'url' : 'text';
      const placeholder = f.kind === 'dimensions' ? 'e.g. 40 × 20 ft' : f.kind === 'colour-list' ? 'e.g. deep green, gold, #0A7A3B' : undefined;
      return <input id={id} type={type} maxLength={f.maxLength} placeholder={placeholder} className={input} value={str} onChange={(e) => set(e.target.value)} />;
    }
  }
}

export default function AtlasRequestForm({ type, initial, size }: { type: ResolvedType; initial?: Answers; size?: string }) {
  const form = useMemo(() => buildForm(type), [type]);
  const [answers, setAnswers] = useState<Answers>(initial ?? {});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [brief, setBrief] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const set = (k: string) => (v: unknown) => {
    setAnswers((a) => ({ ...a, [k]: v }));
    setBrief(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = validateAnswers(form, answers);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(`atlas-${first}`)?.focus();
      return;
    }
    setBrief(briefText(type, form, answers, size));
  };

  const copy = async () => {
    if (!brief) return;
    try {
      await navigator.clipboard.writeText(brief);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (form.length === 0) return <p className="text-sm text-gray-500">This type has no questions yet.</p>;

  return (
    <form onSubmit={submit} noValidate className="space-y-8">
      {form.map((s) => {
        const visible = s.fields.filter((f) => isVisible(f, answers));
        if (visible.length === 0) return null;
        return (
          <fieldset key={s.key} className="space-y-4">
            <legend className="font-coolvetica text-lg text-gray-900 dark:text-white">{s.label}</legend>
            {visible.map((f) => (
              <div key={f.key}>
                <label id={`atlas-${f.key}-label`} htmlFor={`atlas-${f.key}`} className="mb-1.5 block text-[14px] font-semibold text-gray-800 dark:text-gray-100">
                  {f.label}{f.required && <span className="text-red-600" aria-hidden> *</span>}
                  {f.required && <span className="sr-only"> (required)</span>}
                </label>
                <Control f={f} value={answers[f.key]} set={set(f.key)} />
                {f.help && <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">{f.help}</p>}
                {errors[f.key] && <p role="alert" className="mt-1 text-[13px] font-semibold text-red-700 dark:text-red-400">{errors[f.key]}</p>}
              </div>
            ))}
          </fieldset>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="min-h-[48px] rounded-xl bg-green-700 px-5 text-[15px] font-bold text-white hover:bg-green-800">
          Write my brief
        </button>
        <span className="text-[13px] text-gray-500 dark:text-gray-400">Nothing is sent. You get a brief to copy.</span>
      </div>

      {brief && (
        <section aria-live="polite" className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="font-coolvetica text-lg text-gray-900 dark:text-white">Your brief</h3>
            <button type="button" onClick={copy} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-100 dark:hover:bg-gray-700">
              {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="whitespace-pre-wrap break-words font-sans text-[14px] leading-relaxed text-gray-800 dark:text-gray-100">{brief}</pre>
        </section>
      )}
    </form>
  );
}
