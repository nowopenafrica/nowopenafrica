import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';

import {
  loadWhatsAppOptIn, whatsAppOptIn, whatsAppOptOut, type WhatsAppOptIn,
} from '../../lib/activation/api';
import { countryCodeFor, whatsappOptInLink } from '../../../supabase/functions/_shared/activation';
import { OFFICIAL_WHATSAPP_DISPLAY } from '../../lib/officialContact';
import { normalizePhone } from '../../../supabase/functions/_shared/whatsappBulk';

/**
 * The owner's own choice to get NowOpen updates on WhatsApp.
 *
 * WhatsApp lets a business message someone first only after that person
 * agreed to it. This is where an owner agrees (or withdraws), for one
 * business they own. The database checks ownership; replying STOP on
 * WhatsApp withdraws it too.
 */
export default function WhatsAppUpdatesCard({ businessId, location }: { businessId: string; location?: string | null }) {
  const [state, setState] = useState<WhatsAppOptIn | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    setState(null); setError(null); setNote(null);
    loadWhatsAppOptIn(businessId).then(({ data, error: e }) => {
      if (!live) return;
      setState(data); setError(e);
      const start = data?.phone ?? data?.suggested ?? '';
      const n = normalizePhone(start, countryCodeFor(location));
      setPhone(n.ok ? `+${n.waId}` : start);
    });
    return () => { live = false; };
  }, [businessId, location]);

  // A read that fails shows nothing rather than a wrong state; the rest of the dashboard carries on.
  if (error || !state) return null;

  const optedIn = state.consent === 'opted_in';

  const optIn = async () => {
    const n = normalizePhone(phone, countryCodeFor(location));
    if (!n.ok) { setNote({ ok: false, text: 'Enter your WhatsApp number with its country code, for example +234 803 000 0000.' }); return; }
    setBusy(true); setNote(null);
    const { error: e } = await whatsAppOptIn(businessId, n.waId);
    setBusy(false);
    if (e) { setNote({ ok: false, text: e }); return; }
    setState({ ...state, phone: n.waId, consent: 'opted_in' });
    setPhone(`+${n.waId}`);
    setNote({ ok: true, text: 'Done. NowOpen can now send you updates about your business on WhatsApp. Reply STOP there at any time.' });
  };

  const optOut = async () => {
    setBusy(true); setNote(null);
    const { error: e } = await whatsAppOptOut(businessId);
    setBusy(false);
    if (e) { setNote({ ok: false, text: e }); return; }
    setState({ ...state, consent: 'opted_out' });
    setNote({ ok: true, text: 'Stopped. NowOpen will not message you on WhatsApp.' });
  };

  return (
    <section className="rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800 p-5">
      <div className="flex items-center gap-2">
        <MessageCircle size={16} className="text-green-700 dark:text-green-400" />
        <h3 className="font-bold text-gray-900 dark:text-white text-sm">Updates on WhatsApp</h3>
        {optedIn && <span className="ml-auto rounded-full bg-green-50 dark:bg-green-900/30 px-2 py-0.5 text-xs font-semibold text-green-800 dark:text-green-300">On</span>}
      </div>
      {optedIn ? (
        <>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            NowOpen sends updates about your business to +{state.phone}: new enquiries, tips for your profile and things you can do on NowOpen.
            Reply STOP on WhatsApp, or switch it off here, whenever you like.
          </p>
          <button type="button" onClick={() => void optOut()} disabled={busy}
            className="mt-3 min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-sm text-gray-700 dark:text-gray-200 disabled:opacity-50">
            Stop WhatsApp updates
          </button>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Get updates about your business from NowOpen's official WhatsApp ({OFFICIAL_WHATSAPP_DISPLAY}): new enquiries, tips for your
            profile and things you can do on NowOpen. Nothing is sent until you agree, and you can stop at any time.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-sm">
              <span className="text-gray-700 dark:text-gray-300">Your WhatsApp number</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="+234 803 000 0000"
                className="mt-1 block min-h-[44px] w-56 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
            </label>
            <button type="button" onClick={() => void optIn()} disabled={busy || !phone.trim()}
              className="min-h-[44px] rounded-xl bg-green-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? 'Saving…' : 'Yes, send me WhatsApp updates'}
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Or <a href={whatsappOptInLink()} target="_blank" rel="noopener noreferrer" className="text-green-800 dark:text-green-400 underline">message NowOpen on WhatsApp</a> (the
            message is written for you). {state.consent === 'opted_out' && 'You stopped WhatsApp updates earlier; agreeing again switches them back on.'}
          </p>
        </>
      )}
      {note && <p className={`mt-2 text-sm ${note.ok ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`} role="status">{note.text}</p>}
    </section>
  );
}
