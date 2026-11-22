import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { X, Send, Smartphone, Building2 } from 'lucide-react';
import { hint, input } from '../spotlight/ui';
import TemplatePicker, { type TemplateChoice } from './TemplatePicker';
import BusinessContactSearch from './BusinessContactSearch';
import { importContacts, newSendKey, personalise, sendFromPhone, startChat } from './api';
import { normalizePhone, paramWarnings, renderBody, renderParams } from '../../../../supabase/functions/_shared/whatsappBulk';

type Mode = 'api' | 'phone';

export default function NewChatDialog({ onClose, onStarted, initial }: {
  onClose: () => void; onStarted: (phone: string) => void;
  initial?: { waId: string; name: string; businessId: string } | null;
}) {
  const [mode, setMode] = useState<Mode>('api');
  const [rawPhone, setRawPhone] = useState(initial ? `+${initial.waId}` : '');
  const [businessId, setBusinessId] = useState<string | null>(initial?.businessId ?? null);
  const [searching, setSearching] = useState(false);
  const [cc, setCc] = useState('');
  const [name, setName] = useState(initial?.name ?? '');
  const [choice, setChoice] = useState<TemplateChoice>({ template: null, params: [] });
  const [message, setMessage] = useState('Hi {name}, this is NowOpen Africa. ');
  const [busy, setBusy] = useState(false);
  const key = useRef(newSendKey());

  const phone = normalizePhone(rawPhone, cc || null);

  const [apiFailed, setApiFailed] = useState<{ reason: string; text: string } | null>(null);

  const sendApi = async () => {
    if (!phone.ok) { toast.error(phone.reason); return; }
    if (!choice.template) { toast.error('Choose a template.'); return; }
    const warns = paramWarnings(choice.template, choice.params);
    if (warns.length && !window.confirm(`${warns.map((w) => w.message).join('\n')}\n\nSend anyway?`)) return;
    setBusy(true);
    const r = await startChat({
      phone: phone.waId, name, template: choice.template.name, language: choice.template.language,
      params: choice.params, idempotencyKey: key.current,
    });
    setBusy(false);
    key.current = newSendKey();
    if (r.error) {
      // The same words can still go out from the admin's phone.
      const text = renderBody(choice.template, renderParams(choice.params, { name: name || null, phone: phone.waId }));
      setApiFailed({ reason: r.error, text });
      return;
    }
    toast.success('Accepted by WhatsApp. Delivery shows in the chat when Meta confirms it. If Meta reports a failure, the chat offers to resend from your phone.');
    onStarted(phone.waId);
  };

  const openPhone = async () => {
    if (!phone.ok) { toast.error(phone.reason); return; }
    if (!message.trim()) { toast.error('Write the message.'); return; }
    setBusy(true);
    // Opens WhatsApp first (synchronously, so it is not blocked as a popup), then records the message in this chat.
    const r = await sendFromPhone(phone.waId, personalise(message, name), name.trim() || null);
    // Link the contact to its business and tag it, without touching consent.
    if (!r.error) {
      await importContacts({
        rows: [{ waId: phone.waId, name: name.trim() || null, tags: ['started-from-phone'], businessId }],
        consent: 'unknown', consentSource: '', tag: '', fileName: null,
      });
    }
    setBusy(false);
    if (r.error) { toast.error(`Opened WhatsApp, but could not record it here: ${r.error}`); return; }
    toast.success(r.warning ?? 'Opened WhatsApp with the message typed. Press send there.');
    onStarted(phone.waId);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start sm:items-center justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="New chat">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-800 p-5 space-y-4 shadow-xl">
        <div className="flex items-center">
          <h3 className="font-bold text-lg text-gray-900 dark:text-white">New chat</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto min-w-[44px] min-h-[44px] inline-flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>

        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Send from">
          {([
            ['api', Building2, 'Official number', 'Approved template from +234 704 676 4907'],
            ['phone', Smartphone, 'From my phone', 'Opens WhatsApp on this device, any text'],
          ] as const).map(([m, Icon, label, d]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
              className={`text-left rounded-lg border p-3 ${mode === m ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
              <div className="flex items-center gap-2 font-semibold text-sm text-gray-900 dark:text-white"><Icon className="w-4 h-4" /> {label}</div>
              <div className={hint}>{d}</div>
            </button>
          ))}
        </div>

        <button type="button" onClick={() => setSearching((v) => !v)} className="text-sm text-blue-600 font-semibold">
          {searching ? 'Hide business search' : 'Find a business on NowOpen'}
        </button>
        {searching && (
          <BusinessContactSearch compact onChat={(c) => { setRawPhone(`+${c.waId}`); setName(c.name); setBusinessId(c.businessId); setSearching(false); }} />
        )}

        <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
          <input className={input} placeholder="+234 803 000 0000" value={rawPhone} onChange={(e) => setRawPhone(e.target.value)} aria-label="WhatsApp number" inputMode="tel" />
          <input className={input} placeholder="Code for 0…" value={cc} onChange={(e) => setCc(e.target.value)} aria-label="Country code for numbers starting with 0" />
        </div>
        <p className={hint}>{rawPhone ? (phone.ok ? `Will message +${phone.waId}` : phone.reason) : 'Include the country code. A number starting with 0 needs the code box filled.'}</p>
        <input className={input} placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />

        {mode === 'api' ? (
          <>
            <p className={hint}>WhatsApp only lets a business start a chat with a template Meta has approved. Free text becomes possible once they reply.</p>
            <TemplatePicker value={choice} onChange={setChoice} sampleName={name || null} />
            <button type="button" disabled={busy || !phone.ok || !choice.template} onClick={() => void sendApi()}
              className="w-full min-h-[44px] rounded-lg bg-green-600 text-white font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50">
              <Send className="w-4 h-4" /> {busy ? 'Sending…' : 'Send template'}
            </button>
            {apiFailed && phone.ok && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm space-y-2">
                <p className="text-amber-900 dark:text-amber-200">The official number could not send it: {apiFailed.reason}</p>
                <button type="button" onClick={() => { void sendFromPhone(phone.waId, apiFailed.text, name).then((r) => { if (r.error) toast.error(r.error); else onStarted(phone.waId); }); }}
                  className="w-full min-h-[44px] rounded-lg bg-green-600 text-white font-semibold inline-flex items-center justify-center gap-2">
                  <Smartphone className="w-4 h-4" /> Send the same message from my phone
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <textarea className={`${input} min-h-[110px]`} value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message" />
            <p className={hint}>{'{name}'} becomes their name. This sends from the WhatsApp account on the device you are using, not from the official number, and only when you press send in WhatsApp.</p>
            <button type="button" disabled={busy || !phone.ok} onClick={() => void openPhone()}
              className="w-full min-h-[44px] rounded-lg bg-green-600 text-white font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50">
              <Smartphone className="w-4 h-4" /> Open in WhatsApp
            </button>
          </>
        )}
      </div>
    </div>
  );
}
