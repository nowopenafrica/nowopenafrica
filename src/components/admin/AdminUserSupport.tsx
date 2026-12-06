import { useState } from 'react';
import toast from 'react-hot-toast';
import { Copy, KeyRound, Mail, Save, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';

/**
 * Admin → Users → Support. Helps one registered user with their account:
 * email them a reset link, set a temporary password, or correct their name,
 * sign-in email and phone. All of it runs in the admin-user-support edge
 * function (service role, admin-only, audited); nothing here writes directly.
 */

export interface SupportUser {
  id: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  role?: string | null;
}

/** supabase.functions.invoke hides a non-2xx body inside error.context. */
async function fnError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.json === 'function') {
    try { const b = await ctx.json(); if (b?.error) return String(b.error); } catch { /* fall through */ }
  }
  return (error as Error)?.message ?? 'Something went wrong.';
}

async function callSupport<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-user-support', { body });
  if (error) throw new Error(await fnError(error));
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as T;
}

const input = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white min-h-[44px]';
const label = 'block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1';
const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;

export default function AdminUserSupport({
  user,
  onClose,
  onSaved,
}: {
  user: SupportUser;
  onClose: () => void;
  onSaved: (patch: Partial<SupportUser>) => void;
}) {
  const [name, setName] = useState(user.name ?? '');
  const [email, setEmail] = useState(user.email ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [busy, setBusy] = useState<null | 'details' | 'link' | 'password'>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [confirmPassword, setConfirmPassword] = useState(false);

  const who = user.email || user.phone || 'this user';

  const saveDetails = async () => {
    setBusy('details');
    try {
      const res = await callSupport<{ changed: string[]; profile?: Partial<SupportUser> }>({
        action: 'update_details', userId: user.id, name, email, phone,
      });
      if (!res.changed?.length) {
        toast('Nothing changed');
      } else {
        toast.success(`Updated ${res.changed.join(', ')}`);
        onSaved(res.profile ?? {});
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const sendLink = async () => {
    setBusy('link');
    try {
      const res = await callSupport<{ sentTo: string }>({ action: 'send_reset_link', userId: user.id });
      toast.success(`Reset link accepted for delivery to ${res.sentTo}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const setPassword = async () => {
    setBusy('password');
    try {
      const res = await callSupport<{ password: string; signedOut: boolean }>({ action: 'set_temp_password', userId: user.id });
      setTempPassword(res.password);
      setConfirmPassword(false);
      toast.success(res.signedOut ? 'Password set. The user was signed out everywhere.' : 'Password set.');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success('Copied'); } catch { toast.error('Copy failed; select it by hand.'); }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Support for ${who}`}
    >
      <div className="w-full max-w-lg my-8 rounded-2xl bg-white dark:bg-gray-800 shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-gray-200 dark:border-gray-700">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-gray-900 dark:text-white truncate">User support</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{who}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 min-h-[44px] px-2">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Details */}
          <section>
            <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-3">Account details</h3>
            <div className="space-y-3">
              <div>
                <label className={label} htmlFor="sup-name">Name</label>
                <input id="sup-name" className={input} value={name} onChange={e => setName(e.target.value)} maxLength={120} />
              </div>
              <div>
                <label className={label} htmlFor="sup-email">Sign-in email</label>
                <input id="sup-email" type="email" className={input} value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" />
              </div>
              <div>
                <label className={label} htmlFor="sup-phone">Phone</label>
                <input id="sup-phone" type="tel" className={input} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+2348012345678" />
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">International format with the country code.</p>
              </div>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                A new email or phone is marked confirmed and the user signs in with it straight away. When the email changes, the old address gets a notice.
              </p>
              <button className={btnPrimary} onClick={saveDetails} disabled={busy !== null}>
                <Save size={15} /> {busy === 'details' ? 'Saving…' : 'Save details'}
              </button>
            </div>
          </section>

          {/* Password */}
          <section className="border-t border-gray-200 dark:border-gray-700 pt-5">
            <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-1">Password</h3>
            <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
              Prefer the reset link: the user picks their own password and you never see it.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className={btnQuiet}
                onClick={sendLink}
                disabled={busy !== null || !user.email}
                title={user.email ? `Email a reset link to ${user.email}` : 'This user has no email; set a temporary password instead'}
              >
                <Mail size={15} /> {busy === 'link' ? 'Sending…' : 'Email reset link'}
              </button>
              {!confirmPassword ? (
                <button className={btnQuiet} onClick={() => setConfirmPassword(true)} disabled={busy !== null}>
                  <KeyRound size={15} /> Set temporary password
                </button>
              ) : (
                <div className="w-full rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 p-3 text-xs text-amber-900 dark:text-amber-200">
                  <p className="mb-2">
                    This replaces the user's current password and signs them out on every device. You'll see the new password once; pass it to them privately and ask them to change it.
                  </p>
                  <div className="flex gap-2">
                    <button className={`${btn} bg-amber-600 text-white hover:bg-amber-700`} onClick={setPassword} disabled={busy !== null}>
                      {busy === 'password' ? 'Setting…' : 'Yes, replace password'}
                    </button>
                    <button className={btnQuiet} onClick={() => setConfirmPassword(false)} disabled={busy !== null}>Cancel</button>
                  </div>
                </div>
              )}
            </div>

            {tempPassword && (
              <div className="mt-3 rounded-lg border border-green-300 bg-green-50 dark:bg-green-900/20 dark:border-green-700 p-3">
                <p className="text-xs text-green-900 dark:text-green-200 mb-2">New temporary password (shown once):</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 select-all rounded bg-white dark:bg-gray-900 px-3 py-2 text-sm font-mono text-gray-900 dark:text-white">{tempPassword}</code>
                  <button className={btnQuiet} onClick={() => copy(tempPassword)} aria-label="Copy password"><Copy size={15} /></button>
                </div>
              </div>
            )}
          </section>

          <p className="text-[11px] text-gray-500 dark:text-gray-400">Every action here is recorded in the Audit Log.</p>
        </div>
      </div>
    </div>
  );
}
