import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Check, Copy, ExternalLink, Instagram, Loader2, Mail, MessageCircle, RefreshCw } from 'lucide-react';
import { kitPath, kitUrl, ownerMessage } from '../../lib/shareKit';
import { loadOutreachRows, markSent, type OutreachChannel, type OutreachRow } from '../../lib/shareKitOutreach';

type Filter = 'unsent' | 'sent' | 'all';

const CHANNEL_LABEL: Record<OutreachChannel, string> = {
  whatsapp: 'WhatsApp',
  email: 'email',
  instagram_dm: 'Instagram DM',
  other: 'other',
};

function shortDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/**
 * Spotlight share kits: every featured business with a finished Spotlight,
 * and a one-tap draft to send them their kit. Each button only opens a draft
 * in WhatsApp, the mail app or Instagram; a person presses send, then marks
 * the row so nobody messages the same owner twice.
 */
export default function ShareKitOutreach() {
  const [rows, setRows] = useState<OutreachRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('unsent');
  const [pending, setPending] = useState<Record<string, OutreachChannel | undefined>>({});
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await loadOutreachRows());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const all = rows ?? [];
    const sent = all.filter((r) => r.lastSent).length;
    const reachable = all.filter((r) => !r.lastSent && (r.whatsappHref || r.mailtoHref || r.instagramUrl)).length;
    return { all: all.length, sent, unsent: all.length - sent, reachable };
  }, [rows]);

  const shown = useMemo(() => {
    const all = rows ?? [];
    if (filter === 'sent') return all.filter((r) => r.lastSent);
    if (filter === 'unsent') return all.filter((r) => !r.lastSent);
    return all;
  }, [rows, filter]);

  async function confirmSent(row: OutreachRow, channel: OutreachChannel) {
    setSaving(row.businessId);
    const err = await markSent(row, channel);
    setSaving(null);
    if (err) {
      toast.error(`Not saved: ${err}`);
      return;
    }
    setPending((p) => ({ ...p, [row.businessId]: undefined }));
    setRows((rs) => (rs ?? []).map((r) => (r.businessId === row.businessId ? { ...r, lastSent: { channel, at: new Date().toISOString() } } : r)));
    toast.success(`${row.name} marked as sent`);
  }

  function opened(row: OutreachRow, channel: OutreachChannel) {
    setPending((p) => ({ ...p, [row.businessId]: channel }));
  }

  async function copyMessage(row: OutreachRow) {
    try {
      await navigator.clipboard.writeText(ownerMessage(row.name, kitUrl(row.businessId, 'copy')));
      toast.success('Message copied');
      opened(row, 'instagram_dm');
    } catch {
      toast.error('Copy failed');
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Spotlight share kits</h2>
        <p className="mt-1 max-w-3xl text-sm text-gray-600 dark:text-gray-400">
          Every featured business has its own Spotlight video and photo. Send the owner their kit link so they post it and tag @nowopenafrica: their followers see NowOpen. The buttons open a draft only. You press send, then mark it sent here.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="Kits ready" value={rows ? counts.all : null} />
        <Stat label="Not sent" value={rows ? counts.unsent : null} />
        <Stat label="Not sent, reachable" value={rows ? counts.reachable : null} />
        <Stat label="Sent" value={rows ? counts.sent : null} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(['unsent', 'sent', 'all'] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 min-h-[36px] rounded-[10px] text-sm font-medium border ${filter === f ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300'}`}
          >
            {f === 'unsent' ? 'Not sent' : f === 'sent' ? 'Sent' : 'All'}
          </button>
        ))}
        <button onClick={() => void load()} className="ml-auto inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[10px] text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
          <RefreshCw size={14} aria-hidden="true" /> Refresh
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-[14px] border border-amber-300 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm text-amber-900 dark:text-amber-200">
          Could not load the list: {error}
        </div>
      )}

      {!rows && !error && (
        <div className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Loading featured businesses…</div>
      )}

      {rows && shown.length === 0 && (
        <p className="text-sm text-gray-600 dark:text-gray-400">{filter === 'unsent' ? 'Every kit has been sent.' : 'Nothing here yet.'}</p>
      )}

      <ul className="space-y-3">
        {shown.map((r) => {
          const waiting = pending[r.businessId];
          const noContact = !r.whatsappHref && !r.mailtoHref && !r.instagramUrl;
          return (
            <li key={r.businessId} className="rounded-[14px] border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex-1 min-w-[200px]">
                  <p className="font-medium text-gray-900 dark:text-white">{r.name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {[r.location, r.instagramHandle ? `@${r.instagramHandle}` : null, r.approvedAt ? `approved ${shortDate(r.approvedAt)}` : null, r.hasReel ? 'video' : 'photo only']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {r.lastSent && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-green-700 dark:text-green-400">
                      <Check size={12} aria-hidden="true" /> Sent by {CHANNEL_LABEL[r.lastSent.channel]} on {shortDate(r.lastSent.at)}
                    </p>
                  )}
                  {noContact && <p className="mt-1 text-xs text-gray-500">No phone with a country, email or Instagram handle on file.</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={kitPath(r.businessId)} target="_blank" className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[10px] border border-gray-300 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-300">
                    <ExternalLink size={14} aria-hidden="true" /> Kit
                  </Link>
                  {r.whatsappHref && (
                    <a href={r.whatsappHref} target="_blank" rel="noopener noreferrer" onClick={() => opened(r, 'whatsapp')} className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[10px] bg-green-600 text-white text-sm">
                      <MessageCircle size={14} aria-hidden="true" /> WhatsApp draft
                    </a>
                  )}
                  {r.mailtoHref && (
                    <a href={r.mailtoHref} onClick={() => opened(r, 'email')} className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[10px] border border-gray-300 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-300">
                      <Mail size={14} aria-hidden="true" /> Email draft
                    </a>
                  )}
                  {r.instagramUrl && (
                    <>
                      <button onClick={() => void copyMessage(r)} className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[10px] border border-gray-300 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-300">
                        <Copy size={14} aria-hidden="true" /> Copy DM
                      </button>
                      <a href={r.instagramUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[10px] border border-gray-300 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-300">
                        <Instagram size={14} aria-hidden="true" /> Profile
                      </a>
                    </>
                  )}
                </div>
              </div>
              {waiting && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[10px] bg-blue-50 dark:bg-blue-950/30 p-3 text-sm text-gray-800 dark:text-gray-200">
                  Did you send it by {CHANNEL_LABEL[waiting]}?
                  <button
                    onClick={() => void confirmSent(r, waiting)}
                    disabled={saving === r.businessId}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[10px] bg-blue-600 text-white disabled:opacity-60"
                  >
                    {saving === r.businessId ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Yes, mark sent
                  </button>
                  <button onClick={() => setPending((p) => ({ ...p, [r.businessId]: undefined }))} className="px-3 min-h-[36px] rounded-[10px] text-gray-600 dark:text-gray-400">
                    Not yet
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-[14px] border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">{value ?? '…'}</p>
    </div>
  );
}
