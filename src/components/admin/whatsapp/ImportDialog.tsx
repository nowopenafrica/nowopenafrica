import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { X, Upload } from 'lucide-react';
import { hint, input } from '../spotlight/ui';
import { importContacts } from './api';
import { parseCsv } from '../../../lib/promote/placementImport';
import { planImport } from '../../../../supabase/functions/_shared/whatsappBulk';

const MAX = 5000;

/**
 * Bulk-add contacts from a CSV file or pasted list. Every import says what
 * consent these people gave, because that decides what may be sent to them:
 * "unknown" contacts can receive service (UTILITY) templates, only "opted
 * in" contacts can receive marketing, and an earlier opt-out always stands.
 */
export default function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: (tag: string | null) => void }) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [cc, setCc] = useState('');
  const [tag, setTag] = useState(`import-${new Date().toISOString().slice(0, 10)}`);
  const [consent, setConsent] = useState<'unknown' | 'opted_in' | null>(null);
  const [source, setSource] = useState('');
  const [attest, setAttest] = useState(false);
  const [busy, setBusy] = useState(false);

  const plan = useMemo(() => {
    if (!text.trim()) return null;
    // A pasted list may be one number per line, or comma/tab separated.
    const rows = text.includes(',') || text.includes('"') ? parseCsv(text) : text.split(/\r?\n/).map((l) => l.split('\t'));
    return planImport(rows, { defaultCountryCode: cc || null });
  }, [text, cc]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast.error('That file is over 5 MB.'); return; }
    setFileName(f.name);
    setText(await f.text());
  };

  const canImport = !!plan && plan.contacts.length > 0 && plan.contacts.length <= MAX && consent !== null && attest
    && (consent === 'unknown' || source.trim().length > 0);

  const doImport = async () => {
    if (!plan || !canImport || !consent) return;
    setBusy(true);
    const r = await importContacts({ rows: plan.contacts, consent, consentSource: source, tag, fileName });
    setBusy(false);
    if (r.error || !r.data) { toast.error(r.error ?? 'Import failed.'); return; }
    toast.success(`${r.data.created} new, ${r.data.updated} updated${r.data.rejected ? `, ${r.data.rejected} rejected` : ''}.`);
    onDone(r.data.tag);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start sm:items-center justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Import contacts">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-gray-800 p-5 space-y-4 shadow-xl">
        <div className="flex items-center">
          <h3 className="font-bold text-lg text-gray-900 dark:text-white">Import contacts</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto min-w-[44px] min-h-[44px] inline-flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>

        <label className="flex items-center gap-3 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 p-4 cursor-pointer">
          <Upload className="w-5 h-5 text-blue-600" />
          <span className="text-sm text-gray-700 dark:text-gray-200">{fileName ?? 'Choose a CSV file (columns like name, phone, tags)'}</span>
          <input type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        <textarea className={`${input} min-h-[100px] font-mono text-xs`} value={text} onChange={(e) => { setText(e.target.value); setFileName(null); }}
          placeholder={'Or paste: one number per line, or name,phone rows\n+2348030000000,Ada\n+254712345678,Wanjiru'} aria-label="Paste contacts" />

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            <span className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Country code for numbers starting with 0</span>
            <input className={input} value={cc} onChange={(e) => setCc(e.target.value)} placeholder="e.g. 234 (leave empty to reject them)" />
          </label>
          <label className="text-sm">
            <span className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Tag everyone in this import</span>
            <input className={input} value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. lagos-restaurants" />
          </label>
        </div>

        {plan && (
          <div className="rounded-lg bg-gray-50 dark:bg-gray-900/40 p-3 text-sm space-y-2">
            <p className="text-gray-800 dark:text-gray-100">
              <b>{plan.contacts.length}</b> valid · {plan.rejected.length} rejected · {plan.duplicates} duplicates removed
              {plan.phoneColumn && <span className={hint}> · numbers from “{plan.phoneColumn}”{plan.nameColumn ? `, names from “${plan.nameColumn}”` : ''}</span>}
            </p>
            {plan.contacts.length > MAX && <p className="text-red-600">At most {MAX} per import. Split the file.</p>}
            {plan.contacts.slice(0, 5).map((c) => <div key={c.waId} className={hint}>+{c.waId} {c.name ?? ''} {c.tags.map((t) => `#${t}`).join(' ')}</div>)}
            {plan.rejected.length > 0 && (
              <details>
                <summary className="text-xs text-amber-700 cursor-pointer">Why {plan.rejected.length} rows were rejected</summary>
                <ul className="mt-1 max-h-32 overflow-y-auto text-xs text-gray-600 dark:text-gray-300">
                  {plan.rejected.slice(0, 200).map((r) => <li key={r.row}>Row {r.row}: “{r.value}” — {r.reason}</li>)}
                </ul>
              </details>
            )}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-gray-900 dark:text-white">What did these people agree to?</legend>
          <label className="flex gap-2 text-sm items-start">
            <input type="radio" name="consent" checked={consent === 'unknown'} onChange={() => setConsent('unknown')} className="mt-1" />
            <span><b>Service messages only.</b> They are customers or businesses we deal with, but did not ask for promotions. They can receive UTILITY templates and phone messages, never marketing templates.</span>
          </label>
          <label className="flex gap-2 text-sm items-start">
            <input type="radio" name="consent" checked={consent === 'opted_in'} onChange={() => setConsent('opted_in')} className="mt-1" />
            <span><b>Opted in to WhatsApp marketing from NowOpen.</b> They explicitly agreed to receive offers and updates on WhatsApp.</span>
          </label>
          {consent === 'opted_in' && (
            <input className={input} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Where and when they agreed, e.g. Lagos expo sign-up sheet, 14 Nov 2026" aria-label="Opt-in source" />
          )}
          <label className="flex gap-2 text-sm items-start">
            <input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} className="mt-1" />
            <span>These numbers were given to NowOpen by the people themselves, and the consent above is true. Anyone who opted out stays opted out.</span>
          </label>
        </fieldset>

        <button type="button" disabled={!canImport || busy} onClick={() => void doImport()}
          className="w-full min-h-[44px] rounded-lg bg-blue-600 text-white font-semibold disabled:opacity-50">
          {busy ? 'Importing…' : plan ? `Import ${plan.contacts.length} contacts` : 'Import'}
        </button>
      </div>
    </div>
  );
}
