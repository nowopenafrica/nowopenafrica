import { supabase } from '../supabase';
import type { MethodInput } from '../../../supabase/functions/_shared/pay/methods';

// Browser side of NowOpen Pay settings. Every call goes to the pay-settings
// edge function: browsers have no write access to pay_methods, and account
// numbers are encrypted there, never here.

export interface PayMethod {
  id: string;
  kind: string;
  enabled: boolean;
  is_default: boolean;
  country: string;
  currency: string;
  label: string | null;
  details: Record<string, string>;
  account_last4: string | null;
  instructions: string | null;
  created_at: string;
  updated_at: string;
  details_changed_at: string;
  recently_changed: boolean;
}

export interface PayHistoryEntry {
  id: string;
  action: 'added' | 'account_changed' | 'updated' | 'enabled' | 'disabled' | 'removed';
  summary: Record<string, unknown>;
  created_at: string;
  by_you: boolean;
}

export interface PaySettings {
  keyConfigured: boolean;
  canEdit: boolean;
  businessName: string;
  methods: PayMethod[];
  history: PayHistoryEntry[];
}

export class PaySettingsError extends Error {
  constructor(message: string, public fields?: Record<string, string>, public code?: string) {
    super(message);
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('pay-settings', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const b = await ctx.json();
        if (b?.error) throw new PaySettingsError(String(b.error), b.fields ?? undefined, b.code ?? undefined);
      } catch (e) {
        if (e instanceof PaySettingsError) throw e;
      }
    }
    throw new PaySettingsError((error as Error).message || 'Something went wrong.');
  }
  const d = data as { error?: string; fields?: Record<string, string> } | null;
  if (d?.error) throw new PaySettingsError(d.error, d.fields);
  return data as T;
}

export const loadPaySettings = (businessId: string) => call<PaySettings>({ action: 'list', businessId });

export const savePayMethod = (businessId: string, method: MethodInput) =>
  call<{ method: PayMethod; alerted: { email: string; inApp: string } | null }>({ action: 'save', businessId, method });

export const archivePayMethod = (businessId: string, methodId: string) =>
  call<{ removed: true }>({ action: 'archive', businessId, methodId });

export const revealPayAccount = (businessId: string, methodId: string) =>
  call<{ account_number: string }>({ action: 'reveal', businessId, methodId });

/** The form's starting values for editing an existing method. No account number: it stays on the server. */
export function inputFromMethod(m: PayMethod): MethodInput {
  return {
    id: m.id,
    kind: m.kind,
    country: m.country,
    currency: m.currency,
    label: m.label ?? '',
    enabled: m.enabled,
    is_default: m.is_default,
    instructions: m.instructions ?? '',
    bank_name: m.details.bank_name ?? '',
    account_name: m.details.account_name ?? '',
    account_type: m.details.account_type ?? '',
    branch: m.details.branch ?? '',
    provider: m.details.provider ?? '',
    url: m.details.url ?? '',
    account_number: '',
  };
}

const ACTION_WORDS: Record<PayHistoryEntry['action'], string> = {
  added: 'Added',
  account_changed: 'Account changed',
  updated: 'Edited',
  enabled: 'Switched on',
  disabled: 'Switched off',
  removed: 'Removed',
};

export function historyLine(h: PayHistoryEntry): string {
  const s = h.summary as Record<string, string | undefined>;
  const what = [s.label, s.bank_name ?? s.provider, s.account_last4 ? `•••• ${s.account_last4}` : null]
    .filter(Boolean).join(' · ');
  const was = s.previous_last4 ? ` (was •••• ${s.previous_last4})` : '';
  return `${ACTION_WORDS[h.action] ?? h.action}${what ? `: ${what}` : ''}${was}`;
}
