import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { card, hint } from '../spotlight/ui';
import { fetchTemplates, type Template } from './api';
import OfficialTemplates from './OfficialTemplates';

/** Meta's sample templates exist on every account and must never be sent. */
const SAMPLE = /^(hello_world|jaspers_market_)/;

export default function TemplatesView() {
  const [rows, setRows] = useState<Template[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    const r = await fetchTemplates();
    setLoading(false);
    if (r.error) { setError(r.error); return; }
    setError(null);
    setRows(r.data?.templates ?? []);
  };
  useEffect(() => { void load(); }, []);

  return (
    <div className="space-y-4">
    <OfficialTemplates onMeta={rows} onSubmitted={() => void load()} />
    <section className={card}>
      <div className="flex items-center gap-3">
        <h3 className="font-bold text-gray-900 dark:text-white">All templates on the account</h3>
        <button type="button" onClick={() => void load()} className="ml-auto min-h-[40px] px-3 rounded-lg border text-sm inline-flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> {loading ? 'Asking Meta…' : 'Refresh'}
        </button>
      </div>
      <p className={`${hint} mt-1 max-w-3xl`}>
        Read live from Meta for the NowOpen Africa WhatsApp Business Account. A template is needed for any message outside the
        24-hour reply window. Templates are created and approved in Meta, and cannot be edited once approved: a change means a new
        version (for example <code>_v3</code>). UTILITY templates are for service messages; MARKETING templates need a recorded opt-in.
      </p>
      {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
      {rows && rows.length === 0 && <p className={`${hint} mt-3`}>Meta returned no templates.</p>}
      {rows && rows.length > 0 && (
        <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-700">
          {rows.map((t) => {
            const body = t.components?.find((c) => c.type === 'BODY')?.text;
            return (
              <li key={`${t.name}-${t.language}`} className="py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="font-semibold text-gray-900 dark:text-white">{t.name}</code>
                  <span className="text-xs text-gray-500">{t.language}</span>
                  <span className={`text-[10px] font-bold uppercase ${t.status === 'APPROVED' ? 'text-green-600' : t.status === 'REJECTED' ? 'text-red-600' : 'text-amber-600'}`}>{t.status}</span>
                  <span className="text-[10px] font-bold uppercase text-gray-500">{t.category}</span>
                  {t.quality_score?.score && <span className="text-xs text-gray-500">quality {t.quality_score.score}</span>}
                  {SAMPLE.test(t.name) && <span className="text-xs text-red-600">Meta sample: never send</span>}
                </div>
                {body && <p className="mt-1 whitespace-pre-wrap text-gray-600 dark:text-gray-300">{body}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
    </div>
  );
}
