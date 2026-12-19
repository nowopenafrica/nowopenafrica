import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  X, Wallet, Landmark, Smartphone, Truck, Link2, Plus, Loader2, Eye, EyeOff, Pencil, Trash2,
  ShieldCheck, AlertTriangle, History, ChevronDown,
} from 'lucide-react';
import {
  ACCOUNT_KINDS, ACCOUNT_TYPES, DEFAULT_COUNTRY, KIND_HINTS, KIND_LABELS, PAY_COUNTRIES, PAY_KINDS,
  RECENT_CHANGE_HOURS, countryFor, currenciesFor, describeMethod, validateMethod,
  type MethodInput, type PayKind,
} from '../../../supabase/functions/_shared/pay/methods';
import {
  PaySettingsError, archivePayMethod, historyLine, inputFromMethod, loadPaySettings, revealPayAccount,
  savePayMethod, type PayMethod, type PaySettings,
} from '../../lib/pay/paySettings';
import WhatsAppAlertsCard from '../pay/WhatsAppAlertsCard';

interface PaymentsManagerProps {
  businessId: string;
  businessName: string;
  onClose: () => void;
}

const KIND_ICONS: Record<PayKind, typeof Landmark> = {
  bank_transfer: Landmark,
  mobile_money: Smartphone,
  pay_on_delivery: Truck,
  external_link: Link2,
};

const field = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white min-h-[44px]';
const labelCls = 'block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1';
const btn = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;
const iconBtn = 'inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700';

function blankInput(kind: PayKind): MethodInput {
  const country = countryFor(DEFAULT_COUNTRY);
  return {
    kind, country: DEFAULT_COUNTRY, currency: country?.currency ?? 'NGN', label: '', enabled: true,
    is_default: false, instructions: '', bank_name: '', account_name: '', account_number: '',
    account_type: '', branch: '', provider: '', url: '',
  };
}

function until(changedAt: string): string {
  const t = new Date(Date.parse(changedAt) + RECENT_CHANGE_HOURS * 3_600_000);
  return t.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function PaymentsManager({ businessId, businessName, onClose }: PaymentsManagerProps) {
  const [settings, setSettings] = useState<PaySettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<MethodInput | null>(null);
  const [picking, setPicking] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSettings(await loadPaySettings(businessId));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load payment settings.');
    }
  }, [businessId]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const canEdit = Boolean(settings?.canEdit && settings.keyConfigured);
  const set = (patch: Partial<MethodInput>) => setEditing((cur) => (cur ? { ...cur, ...patch } : cur));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const isEdit = Boolean(editing.id);
    const stored = isEdit && ACCOUNT_KINDS.includes(editing.kind as PayKind);
    const local = validateMethod(editing, stored);
    if (!local.ok) { setErrors(local.errors); return; }
    setErrors({});
    setSaving(true);
    try {
      const res = await savePayMethod(businessId, editing);
      toast.success(isEdit ? 'Payment method updated' : 'Payment method added');
      if (res.alerted) toast(`We've sent the owner a security notice about this change.`, { icon: '🔒' });
      setEditing(null);
      setRevealed({});
      await refresh();
    } catch (err) {
      if (err instanceof PaySettingsError && err.fields) setErrors(err.fields);
      toast.error(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (m: PayMethod) => {
    setBusyId(m.id);
    try {
      await savePayMethod(businessId, { ...inputFromMethod(m), enabled: !m.enabled, is_default: m.enabled ? false : m.is_default });
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update.');
    } finally {
      setBusyId(null);
    }
  };

  const makeDefault = async (m: PayMethod) => {
    setBusyId(m.id);
    try {
      await savePayMethod(businessId, { ...inputFromMethod(m), is_default: true, enabled: true });
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update.');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (m: PayMethod) => {
    if (!window.confirm(`Remove ${describeMethod(m)}? Customers will no longer see it.`)) return;
    setBusyId(m.id);
    try {
      await archivePayMethod(businessId, m.id);
      toast.success('Payment method removed');
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove.');
    } finally {
      setBusyId(null);
    }
  };

  const reveal = async (m: PayMethod) => {
    if (revealed[m.id]) { setRevealed(({ [m.id]: _gone, ...rest }) => rest); return; }
    setBusyId(m.id);
    try {
      const { account_number } = await revealPayAccount(businessId, m.id);
      setRevealed((r) => ({ ...r, [m.id]: account_number }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not show the number.');
    } finally {
      setBusyId(null);
    }
  };

  const kind = editing?.kind as PayKind | undefined;
  const country = countryFor(editing?.country);
  const isEdit = Boolean(editing?.id);
  const err = (k: string) => errors[k] ? <p id={`pay-err-${k}`} className="mt-1 text-xs text-red-600 dark:text-red-400">{errors[k]}</p> : null;
  const aria = (k: string) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': `pay-err-${k}` } : {});

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="pay-title">
      <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-gray-700 sticky top-0 bg-white dark:bg-gray-800 z-10">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet size={20} className="text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <h2 id="pay-title" className="text-lg font-bold text-gray-900 dark:text-white truncate">Payments &amp; payout details</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className={iconBtn}><X size={20} /></button>
        </div>

        <div className="p-5 space-y-5">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            How <strong>{businessName}</strong> gets paid on NowOpen Pay. Money goes straight to you; NowOpen never holds it.
            Customers see these details only on an order they start, never on your public profile.
          </p>

          {loadError && (
            <div role="alert" className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-800 dark:text-red-200">
              {loadError}
              <button onClick={refresh} className="ml-2 underline font-semibold">Try again</button>
            </div>
          )}

          {!settings && !loadError && (
            <div className="py-10 text-center text-gray-500"><Loader2 className="animate-spin mx-auto" aria-label="Loading" /></div>
          )}

          {settings && !settings.keyConfigured && (
            <div role="status" className="flex gap-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-100">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>Payment settings are not switched on yet. Nothing can be saved until NowOpen finishes setting up secure storage for account numbers.</span>
            </div>
          )}

          {settings && settings.keyConfigured && !settings.canEdit && (
            <div role="status" className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 text-sm text-gray-700 dark:text-gray-300">
              You can view these. Only the business owner can change where payments go.
            </div>
          )}

          {settings && !editing && (
            <>
              {settings.methods.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-600 p-6 text-center">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">No payment methods yet</p>
                  <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Add a bank account so customers can pay you for an order.</p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {settings.methods.map((m) => {
                    const Icon = KIND_ICONS[m.kind as PayKind] ?? Wallet;
                    const busy = busyId === m.id;
                    return (
                      <li key={m.id} className={`rounded-xl border p-4 ${m.enabled ? 'border-gray-200 dark:border-gray-700' : 'border-gray-200 dark:border-gray-700 opacity-70'}`}>
                        <div className="flex items-start gap-3">
                          <div className="h-10 w-10 shrink-0 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 flex items-center justify-center">
                            <Icon size={18} aria-hidden="true" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-semibold text-gray-900 dark:text-white">{KIND_LABELS[m.kind as PayKind] ?? m.kind}</p>
                              <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">{m.currency}</span>
                              {m.is_default && <span className="rounded-full bg-blue-100 dark:bg-blue-900/50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-200">Default</span>}
                              {!m.enabled && <span className="rounded-full bg-gray-100 dark:bg-gray-700 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:text-gray-300">Off</span>}
                            </div>
                            <p className="mt-0.5 text-sm text-gray-700 dark:text-gray-200 break-words">
                              {describeMethod(m)}
                              {revealed[m.id] && <span className="ml-1 font-mono">({revealed[m.id]})</span>}
                            </p>
                            {m.details.account_name && <p className="text-xs text-gray-500 dark:text-gray-400">{m.details.account_name}</p>}
                            {m.recently_changed && (
                              <p className="mt-1 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                                <ShieldCheck size={13} aria-hidden="true" /> Changed recently. Customers see a check-the-name notice until {until(m.details_changed_at)}.
                              </p>
                            )}
                          </div>
                        </div>
                        {settings.canEdit && (
                          <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-gray-100 dark:border-gray-700 pt-2">
                            {ACCOUNT_KINDS.includes(m.kind as PayKind) && (
                              <button onClick={() => reveal(m)} disabled={busy} className={iconBtn} aria-label={revealed[m.id] ? 'Hide account number' : 'Show account number'}>
                                {revealed[m.id] ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            )}
                            <button onClick={() => { setEditing(inputFromMethod(m)); setErrors({}); }} disabled={busy || !canEdit} className={iconBtn} aria-label={`Edit ${describeMethod(m)}`}>
                              <Pencil size={16} />
                            </button>
                            <button onClick={() => remove(m)} disabled={busy || !canEdit} className={`${iconBtn} text-red-600 dark:text-red-400`} aria-label={`Remove ${describeMethod(m)}`}>
                              <Trash2 size={16} />
                            </button>
                            <span className="flex-1" />
                            {!m.is_default && m.enabled && (
                              <button onClick={() => makeDefault(m)} disabled={busy || !canEdit} className="min-h-[44px] px-3 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline">
                                Make default
                              </button>
                            )}
                            <label className="inline-flex items-center gap-2 min-h-[44px] px-2 text-xs font-semibold text-gray-700 dark:text-gray-200 cursor-pointer">
                              <input type="checkbox" checked={m.enabled} onChange={() => toggle(m)} disabled={busy || !canEdit} className="h-4 w-4" />
                              {m.enabled ? 'On' : 'Off'}
                            </label>
                            {busy && <Loader2 size={15} className="animate-spin text-gray-400" aria-label="Saving" />}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {canEdit && !picking && (
                <button onClick={() => setPicking(true)} className={`${btnPrimary} w-full`}>
                  <Plus size={16} /> Add a payment method
                </button>
              )}

              {canEdit && picking && (
                <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white mb-3">How will customers pay you?</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PAY_KINDS.map((k) => {
                      const Icon = KIND_ICONS[k];
                      return (
                        <button
                          key={k}
                          onClick={() => { setEditing(blankInput(k)); setPicking(false); setErrors({}); }}
                          className="flex items-start gap-3 rounded-lg border border-gray-200 dark:border-gray-700 p-3 text-left hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 min-h-[44px]"
                        >
                          <Icon size={18} className="mt-0.5 text-blue-600 dark:text-blue-300 shrink-0" aria-hidden="true" />
                          <span>
                            <span className="block text-sm font-semibold text-gray-900 dark:text-white">
                              {KIND_LABELS[k]}{k === 'bank_transfer' && <span className="ml-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-300">Recommended</span>}
                            </span>
                            <span className="block text-xs text-gray-500 dark:text-gray-400">{KIND_HINTS[k]}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button onClick={() => setPicking(false)} className="mt-3 min-h-[44px] text-sm font-semibold text-gray-600 dark:text-gray-300 hover:underline">Cancel</button>
                </div>
              )}

              {settings.history.length > 0 && (
                <div>
                  <button
                    onClick={() => setShowHistory((s) => !s)}
                    aria-expanded={showHistory}
                    className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-gray-700 dark:text-gray-200"
                  >
                    <History size={15} aria-hidden="true" /> Change history
                    <ChevronDown size={15} className={`transition ${showHistory ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  {showHistory && (
                    <ul className="mt-1 space-y-1.5">
                      {settings.history.map((h) => (
                        <li key={h.id} className="text-xs text-gray-600 dark:text-gray-300">
                          <span className="text-gray-400">
                            {new Date(h.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </span>{' '}
                          {historyLine(h)}{h.by_you ? '' : ' · by someone else'}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}

          {settings && editing && kind && (
            <form onSubmit={submit} noValidate className="space-y-4">
              <p className="text-sm font-semibold text-gray-900 dark:text-white">
                {isEdit ? 'Edit' : 'Add'} {KIND_LABELS[kind].toLowerCase()}
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-country" className={labelCls}>Country</label>
                  <select
                    id="pay-country" className={field} value={editing.country}
                    onChange={(e) => set({ country: e.target.value, currency: countryFor(e.target.value)?.currency ?? 'USD' })}
                  >
                    {PAY_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                  </select>
                  {err('country')}
                </div>
                <div>
                  <label htmlFor="pay-currency" className={labelCls}>Currency</label>
                  <select id="pay-currency" className={field} value={editing.currency} onChange={(e) => set({ currency: e.target.value })} {...aria('currency')}>
                    {currenciesFor(editing.country ?? DEFAULT_COUNTRY).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {err('currency')}
                </div>
              </div>

              {kind === 'bank_transfer' && (
                <>
                  <div>
                    <label htmlFor="pay-bank" className={labelCls}>Bank</label>
                    <input
                      id="pay-bank" className={field} list="pay-bank-list" autoComplete="off" value={editing.bank_name ?? ''}
                      onChange={(e) => set({ bank_name: e.target.value })} placeholder="Start typing your bank" {...aria('bank_name')}
                    />
                    <datalist id="pay-bank-list">{country?.banks.map((b) => <option key={b} value={b} />)}</datalist>
                    {err('bank_name')}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="pay-type" className={labelCls}>Account type <span className="font-normal text-gray-400">(optional)</span></label>
                      <select id="pay-type" className={field} value={editing.account_type ?? ''} onChange={(e) => set({ account_type: e.target.value })} {...aria('account_type')}>
                        <option value="">Not set</option>
                        {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
                      </select>
                      {err('account_type')}
                    </div>
                    <div>
                      <label htmlFor="pay-branch" className={labelCls}>Branch <span className="font-normal text-gray-400">(optional)</span></label>
                      <input id="pay-branch" className={field} value={editing.branch ?? ''} onChange={(e) => set({ branch: e.target.value })} />
                    </div>
                  </div>
                </>
              )}

              {kind === 'mobile_money' && (
                <div>
                  <label htmlFor="pay-provider" className={labelCls}>Wallet provider</label>
                  <input
                    id="pay-provider" className={field} list="pay-wallet-list" autoComplete="off" value={editing.provider ?? ''}
                    onChange={(e) => set({ provider: e.target.value })} placeholder="e.g. OPay, MTN Mobile Money, M-Pesa" {...aria('provider')}
                  />
                  <datalist id="pay-wallet-list">{country?.wallets.map((w) => <option key={w} value={w} />)}</datalist>
                  {err('provider')}
                </div>
              )}

              {ACCOUNT_KINDS.includes(kind) && (
                <>
                  <div>
                    <label htmlFor="pay-number" className={labelCls}>{kind === 'bank_transfer' ? 'Account number' : 'Wallet number'}</label>
                    <input
                      id="pay-number" className={`${field} font-mono`} inputMode="numeric" autoComplete="off"
                      value={editing.account_number ?? ''} onChange={(e) => set({ account_number: e.target.value })}
                      placeholder={isEdit ? 'Leave blank to keep the current number' : kind === 'bank_transfer' && country?.bankDigits ? `${country.bankDigits} digits` : ''}
                      {...aria('account_number')}
                    />
                    {err('account_number')}
                    <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Stored encrypted. Only you can see it in full.</p>
                  </div>
                  <div>
                    <label htmlFor="pay-name" className={labelCls}>Account name</label>
                    <input
                      id="pay-name" className={field} autoComplete="off" value={editing.account_name ?? ''}
                      onChange={(e) => set({ account_name: e.target.value })} {...aria('account_name')}
                    />
                    {err('account_name')}
                    <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Exactly as your bank shows it. Customers are told to check it matches before they pay.</p>
                  </div>
                </>
              )}

              {kind === 'external_link' && (
                <div>
                  <label htmlFor="pay-url" className={labelCls}>Payment link</label>
                  <input
                    id="pay-url" type="url" className={field} value={editing.url ?? ''} onChange={(e) => set({ url: e.target.value })}
                    placeholder="https://paystack.com/pay/your-store" {...aria('url')}
                  />
                  {err('url')}
                </div>
              )}

              <div>
                <label htmlFor="pay-label" className={labelCls}>Label <span className="font-normal text-gray-400">(optional)</span></label>
                <input id="pay-label" className={field} value={editing.label ?? ''} onChange={(e) => set({ label: e.target.value })} placeholder="e.g. Main account" maxLength={60} />
              </div>

              <div>
                <label htmlFor="pay-instructions" className={labelCls}>Instructions for customers <span className="font-normal text-gray-400">(optional)</span></label>
                <textarea
                  id="pay-instructions" rows={3} className={field} value={editing.instructions ?? ''} maxLength={500}
                  onChange={(e) => set({ instructions: e.target.value })}
                  placeholder={kind === 'pay_on_delivery' ? 'e.g. Cash or transfer to the rider on delivery, Lagos only.' : 'e.g. Use your order number as the transfer description.'}
                />
              </div>

              <label className="flex items-center gap-2 min-h-[44px] text-sm text-gray-800 dark:text-gray-200 cursor-pointer">
                <input type="checkbox" className="h-4 w-4" checked={Boolean(editing.is_default)} onChange={(e) => set({ is_default: e.target.checked })} />
                Show this first for {editing.currency} payments
              </label>

              <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end pt-1">
                <button type="button" onClick={() => { setEditing(null); setErrors({}); }} disabled={saving} className={btnQuiet}>Cancel</button>
                <button type="submit" disabled={saving} className={btnPrimary}>
                  {saving && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                  {isEdit ? 'Save changes' : 'Add payment method'}
                </button>
              </div>
            </form>
          )}

          {settings && !editing && <WhatsAppAlertsCard businessId={businessId} />}
        </div>
      </div>
    </div>
  );
}
