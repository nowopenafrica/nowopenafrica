/**
 * Design settings. Deliberately few: a spotlight is a NowOpen Africa
 * publication, so colour and type follow the design system
 * (design-systems/nowopen-africa/DESIGN.md) — one blue, one typeface — and
 * are not per-business choices. The business is expressed through its own
 * photograph and logo.
 */
import type { SpotlightDesign } from '../../../lib/spotlight/types';
import type { WorkspaceContext } from './SpotlightWorkspace';
import { card, hint, input, label, panelTitle } from './ui';

export default function DesignPanel({ ctx }: { ctx: WorkspaceContext }) {
  const { project: p, update, claimed } = ctx;
  const d = p.design;
  const set = (patch: Partial<SpotlightDesign>, coalesce?: string) => update({ design: { ...d, ...patch } }, { coalesce });
  return (
    <div className={`${card} space-y-4`}>
      <h3 className={panelTitle}>Design</h3>
      <p className={hint}>
        NowOpen Africa brand: white page, Ink text, NowOpen blue, Coolvetica throughout. The business shows through its own photo and logo.
      </p>
      <div>
        <label className={label} htmlFor="sp-issue">Issue number</label>
        <input id="sp-issue" className={input} type="number" min={1} max={9999} value={d.issue ?? ''}
          onChange={(e) => set({ issue: e.target.value ? Math.max(1, Math.min(9999, Math.round(Number(e.target.value)))) : null }, 'issue')} />
      </div>
      <label className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-100">
        <input type="checkbox" className="mt-1 w-4 h-4" checked={d.showClaimCta} onChange={(e) => set({ showClaimCta: e.target.checked })} disabled={claimed} />
        <span>
          Show “Is this your business? Claim it free on NowOpen Africa.”
          <span className={`${hint} block`}>{claimed ? 'Not shown: this listing is already claimed.' : 'Shown in the footer while the listing is unclaimed.'}</span>
        </span>
      </label>
    </div>
  );
}
