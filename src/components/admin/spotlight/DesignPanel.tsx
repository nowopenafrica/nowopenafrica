import type { SpotlightDesign } from '../../../lib/spotlight/types';
import type { WorkspaceContext } from './SpotlightWorkspace';
import { card, hint, input, label, panelTitle } from './ui';

const ACCENTS: Array<{ value: string | null; name: string }> = [
  { value: null, name: 'NowOpen blue' },
  { value: '#172554', name: 'Navy' },
  { value: '#16a34a', name: 'Green' },
  { value: '#ea580c', name: 'Orange' },
  { value: '#db2777', name: 'Pink' },
  { value: '#7c3aed', name: 'Violet' },
  { value: '#b45309', name: 'Amber' },
];

const FACES: Array<{ value: SpotlightDesign['headlineFace']; name: string }> = [
  { value: 'editorial', name: 'Editorial serif (DM Serif Display)' },
  { value: 'serif', name: 'Classic serif (Playfair Display)' },
  { value: 'heavy', name: 'Bold sans (Archivo Black)' },
];

export default function DesignPanel({ ctx }: { ctx: WorkspaceContext }) {
  const { project: p, update, claimed } = ctx;
  const d = p.design;
  const set = (patch: Partial<SpotlightDesign>, coalesce?: string) => update({ design: { ...d, ...patch } }, { coalesce });
  return (
    <div className={`${card} space-y-4`}>
      <h3 className={panelTitle}>Design</h3>
      <div>
        <span className={label}>Accent (the question block)</span>
        <div className="flex flex-wrap gap-2">
          {ACCENTS.map((a) => {
            const on = (d.accent ?? null) === a.value;
            return (
              <button key={a.name} type="button" title={a.name} aria-label={a.name} aria-pressed={on}
                onClick={() => set({ accent: a.value })}
                className={`w-9 h-9 rounded-full border-2 ${on ? 'border-gray-900 dark:border-white scale-110' : 'border-transparent'} transition`}
                style={{ background: a.value ?? '#2563eb' }} />
            );
          })}
        </div>
        <p className={`${hint} mt-1`}>NowOpen blue stays the main colour. The accent only tints the audience question.</p>
      </div>
      <div>
        <label className={label} htmlFor="sp-face">Headline typeface</label>
        <select id="sp-face" className={input} value={d.headlineFace} onChange={(e) => set({ headlineFace: e.target.value as SpotlightDesign['headlineFace'] })}>
          {FACES.map((f) => <option key={f.value} value={f.value}>{f.name}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="sp-issue">Issue number</label>
        <input id="sp-issue" className={input} type="number" min={1} max={9999} value={d.issue ?? ''}
          onChange={(e) => set({ issue: e.target.value ? Math.max(1, Math.min(9999, Math.round(Number(e.target.value)))) : null }, 'issue')} />
      </div>
      <label className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-100">
        <input type="checkbox" className="mt-1 w-4 h-4" checked={d.showClaimCta} onChange={(e) => set({ showClaimCta: e.target.checked })} disabled={claimed} />
        <span>
          Show “Is this your business? Claim it free on NowOpen.”
          <span className={`${hint} block`}>{claimed ? 'Not shown: this listing is already claimed.' : 'Shown in the footer while the listing is unclaimed.'}</span>
        </span>
      </label>
    </div>
  );
}
