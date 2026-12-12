import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

import ConfirmDialog from '../../ConfirmDialog';
import {
  campaignAction, loadAudience, loadCampaigns, parseList, previewMessage, saveCampaign, sendTest,
  type Audience, type Campaign, type SenderStatus,
} from '../../../lib/activation/api';
import {
  DEFAULT_STEPS, TEMPLATE_KEYS, TEMPLATE_LABELS, validateSteps, type Step, type TemplateKey,
} from '../../../../supabase/functions/_shared/activation';
import { Loading, ReadError } from './BusinessGrowthPanel';

const STATUS_LABEL: Record<Campaign['status'], string> = {
  draft: 'Draft', approved: 'Approved, not started', running: 'Running', paused: 'Paused', finished: 'Finished',
};

type Action = 'approve' | 'start' | 'pause' | 'finish' | 'enroll';

const ACTION_COPY: Record<Action, { title: string; label: string; tone?: 'danger' }> = {
  approve: { title: 'Approve this campaign?', label: 'Approve' },
  start: { title: 'Start sending?', label: 'Start campaign' },
  pause: { title: 'Pause this campaign?', label: 'Pause' },
  finish: { title: 'Finish this campaign?', label: 'Finish campaign', tone: 'danger' },
  enroll: { title: 'Add newly reachable businesses?', label: 'Add them' },
};

export default function GrowthCampaigns({ onChanged, sender }: { onChanged: () => void; sender: SenderStatus | null }) {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | 'new' | null>(null);

  const reload = useCallback(async () => {
    const { data, error: e } = await loadCampaigns();
    setList(data); setError(e);
    return data;
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  if (error) return <ReadError message={error} />;
  if (!list) return <Loading />;

  const current = selected === 'new' ? null : list.find((c) => c.id === selected) ?? null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <aside className="space-y-2">
        <button type="button" onClick={() => setSelected('new')}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">
          <Plus size={16} /> New campaign
        </button>
        {list.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-400">No campaigns yet.</p>}
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => setSelected(c.id)} aria-current={selected === c.id ? 'true' : undefined}
            className={`block w-full rounded-xl border p-3 text-left text-sm ${selected === c.id
              ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
            <b className="block text-gray-900 dark:text-white">{c.name}</b>
            <span className="text-gray-600 dark:text-gray-400">{STATUS_LABEL[c.status]}</span>
          </button>
        ))}
      </aside>

      <div>
        {selected === null && <p className="text-sm text-gray-600 dark:text-gray-400">Choose a campaign, or create one.</p>}
        {selected !== null && (
          <CampaignEditor
            key={selected}
            campaign={current}
            sender={sender}
            onSaved={async (id) => { await reload(); setSelected(id); onChanged(); }}
          />
        )}
      </div>
    </div>
  );
}

function CampaignEditor({ campaign, sender, onSaved }: {
  campaign: Campaign | null; sender: SenderStatus | null; onSaved: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState(campaign?.name ?? 'First introduction: owner-run businesses');
  const [description, setDescription] = useState(campaign?.description ?? '');
  const [ownerRun, setOwnerRun] = useState(campaign?.audience.owner_run_only ?? true);
  const [locations, setLocations] = useState((campaign?.audience.locations ?? []).join(', '));
  const [categories, setCategories] = useState((campaign?.audience.categories ?? []).join(', '));
  const [steps, setSteps] = useState<Step[]>(campaign?.steps ?? DEFAULT_STEPS);
  const [cap, setCap] = useState(campaign?.daily_cap ?? 25);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [audience, setAudience] = useState<Audience | null>(null);
  const [audErr, setAudErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);

  const status = campaign?.status ?? 'draft';
  const locked = status === 'running' || status === 'finished';

  useEffect(() => {
    if (!campaign) return;
    let live = true;
    loadAudience(campaign.id).then(({ data, error }) => { if (live) { setAudience(data); setAudErr(error); } });
    return () => { live = false; };
  }, [campaign]);

  const save = async () => {
    const v = validateSteps(steps);
    if (!v.ok) { setMsg({ ok: false, text: v.reason }); return; }
    if (!name.trim()) { setMsg({ ok: false, text: 'Give the campaign a name.' }); return; }
    setSaving(true);
    const { data, error } = await saveCampaign({
      id: campaign?.id, name: name.trim(), description: description.trim() || null,
      audience: { owner_run_only: ownerRun, locations: parseList(locations), categories: parseList(categories) },
      steps: v.steps, daily_cap: Math.max(1, Math.min(300, Math.round(cap))),
    });
    setSaving(false);
    if (error || !data) { setMsg({ ok: false, text: error ?? 'Could not save.' }); return; }
    setMsg({ ok: true, text: status !== 'draft' && data.status === 'draft' ? 'Saved. The change sent it back to draft: approve it again.' : 'Saved.' });
    await onSaved(data.id);
  };

  const run = async (a: Action) => {
    if (!campaign) return;
    setBusy(true);
    const { data, error } = await campaignAction(campaign.id, a);
    setBusy(false); setConfirm(null);
    if (error) { setMsg({ ok: false, text: error }); return; }
    setMsg({ ok: true, text: a === 'start' || a === 'enroll' ? `Done. ${data?.enrolled ?? 0} businesses added.` : 'Done.' });
    await onSaved(campaign.id);
  };

  const sendingOn = !!sender && sender.flags.activation_outreach && sender.flags.email_outreach_enabled;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">{campaign ? campaign.name : 'New campaign'}</h3>
          <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-3 py-1 text-sm text-gray-700 dark:text-gray-300">{STATUS_LABEL[status]}</span>
        </div>
        {locked && <p className="text-sm text-gray-600 dark:text-gray-400">{status === 'running' ? 'Pause the campaign to change who it reaches or what it sends.' : 'A finished campaign cannot be changed.'}</p>}

        <fieldset disabled={locked} className="space-y-4">
          <label className="block text-sm">
            <span className="text-gray-700 dark:text-gray-300">Name</span>
            <input id="camp-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
          </label>
          <label className="block text-sm">
            <span className="text-gray-700 dark:text-gray-300">Note for the team (optional)</span>
            <input id="camp-desc" value={description} onChange={(e) => setDescription(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-gray-700 dark:text-gray-300">Cities (comma separated, empty = all)</span>
              <input id="camp-locations" value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="Lagos, Abuja"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
            </label>
            <label className="block text-sm">
              <span className="text-gray-700 dark:text-gray-300">Categories (exact names, empty = all)</span>
              <input id="camp-categories" value={categories} onChange={(e) => setCategories(e.target.value)} placeholder="Fashion & Apparel"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
            </label>
          </div>
          <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            <input id="camp-owner" type="checkbox" checked={ownerRun} onChange={(e) => setOwnerRun(e.target.checked)} className="h-5 w-5" />
            Owner-run listings only (leaves out Wikidata institutions)
          </label>

          <div>
            <p className="text-sm font-semibold text-gray-900 dark:text-white">Messages</p>
            <p className="text-xs text-gray-600 dark:text-gray-400">Days count from the first email. Follow-ups stop by themselves when the business claims, opts out, bounces or the campaign is paused.</p>
            <ol className="mt-2 space-y-2">
              {steps.map((s, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <span className="w-14 text-sm text-gray-600 dark:text-gray-400">Step {i + 1}</span>
                  <label className="text-sm text-gray-700 dark:text-gray-300">Day{' '}
                    <input id={`camp-day-${i}`} type="number" min={0} max={120} value={s.day} disabled={i === 0}
                      onChange={(e) => setSteps((st) => st.map((x, j) => j === i ? { ...x, day: Number(e.target.value) } : x))}
                      className="min-h-[44px] w-20 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-base" />
                  </label>
                  <select id={`camp-tpl-${i}`} value={s.template}
                    onChange={(e) => setSteps((st) => st.map((x, j) => j === i ? { ...x, template: e.target.value as TemplateKey } : x))}
                    className="min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-base">
                    {TEMPLATE_KEYS.map((k) => <option key={k} value={k}>{TEMPLATE_LABELS[k]}</option>)}
                  </select>
                  {steps.length > 1 && (
                    <button type="button" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps((st) => st.filter((_, j) => j !== i))}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-gray-300 dark:border-gray-600 inline-flex items-center justify-center"><Trash2 size={16} /></button>
                  )}
                </li>
              ))}
            </ol>
            {steps.length < 8 && (
              <button type="button" onClick={() => setSteps((st) => [...st, { day: (st[st.length - 1]?.day ?? 0) + 7, template: 'reminder' }])}
                className="mt-2 min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-sm">Add step</button>
            )}
          </div>

          <label className="block text-sm">
            <span className="text-gray-700 dark:text-gray-300">Most emails per day for this campaign</span>
            <input id="camp-cap" type="number" min={1} max={300} value={cap} onChange={(e) => setCap(Number(e.target.value))}
              className="mt-1 min-h-[44px] w-28 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
          </label>

          <button type="button" onClick={() => void save()} disabled={saving}
            className="min-h-[44px] rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? 'Saving…' : campaign ? 'Save changes' : 'Create draft'}
          </button>
        </fieldset>
        {msg && <p className={`text-sm ${msg.ok ? 'text-blue-700 dark:text-blue-300' : 'text-red-700 dark:text-red-300'}`} role="status">{msg.text}</p>}
      </section>

      {campaign && (
        <>
          <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5">
            <h4 className="font-bold text-gray-900 dark:text-white">Who it reaches</h4>
            {audErr ? <ReadError message={audErr} /> : !audience ? <Loading /> : (
              <>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  {([
                    ['Match the audience', audience.matches],
                    ['Can be emailed now', audience.ready_free],
                    ['In this campaign', audience.enrolled],
                    ['No sourced email', audience.unverified + audience.missing],
                  ] as [string, number][]).map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-gray-50 dark:bg-gray-800 p-3">
                      <dt className="text-gray-600 dark:text-gray-400">{k}</dt>
                      <dd className="text-xl font-bold text-gray-900 dark:text-white">{v.toLocaleString()}</dd>
                    </div>
                  ))}
                </dl>
                {audience.suppressed > 0 && <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">{audience.suppressed} more are on the opt-out list and will never be emailed.</p>}
              </>
            )}
          </section>

          <PreviewPanel sample={audience?.sample ?? []} steps={campaign.steps} />

          <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5 space-y-3">
            <h4 className="font-bold text-gray-900 dark:text-white">Approve and run</h4>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Approving records you as the approver. Starting adds every business that can be emailed now and that no other campaign is working.
              {!sendingOn && ' Sending is switched off, so a started campaign will not send until both outreach switches are on.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {status === 'draft' && <ActionButton onClick={() => setConfirm('approve')}>Approve</ActionButton>}
              {(status === 'approved' || status === 'paused') && <ActionButton onClick={() => setConfirm('start')}>{status === 'paused' ? 'Resume' : 'Start campaign'}</ActionButton>}
              {status === 'running' && <ActionButton onClick={() => setConfirm('pause')}>Pause</ActionButton>}
              {(status === 'running' || status === 'paused') && <ActionButton subtle onClick={() => setConfirm('enroll')}>Add newly reachable businesses</ActionButton>}
              {status !== 'finished' && status !== 'draft' && <ActionButton subtle onClick={() => setConfirm('finish')}>Finish</ActionButton>}
            </div>
          </section>

          <ConfirmDialog
            open={confirm !== null}
            title={confirm ? ACTION_COPY[confirm].title : ''}
            confirmLabel={confirm ? ACTION_COPY[confirm].label : 'Confirm'}
            tone={confirm ? ACTION_COPY[confirm].tone ?? 'primary' : 'primary'}
            busy={busy}
            message={confirm === 'start'
              ? `About ${audience?.ready_free ?? 0} businesses will be added. ${sendingOn ? 'Emails start within 15 minutes during Lagos daytime, at most ' + campaign.daily_cap + ' a day.' : 'Nothing will send while outreach is switched off.'}`
              : confirm === 'finish' ? 'Every business still in it stops receiving follow-ups. A finished campaign cannot be restarted.'
              : confirm === 'approve' ? 'Check the preview and send yourself a test first. Any later change to the audience or messages sends it back to draft.'
              : confirm === 'pause' ? 'No more emails go out until you resume it.'
              : 'Businesses that became reachable since the campaign started will be added.'}
            onConfirm={() => confirm && void run(confirm)}
            onCancel={() => setConfirm(null)}
          />
        </>
      )}
    </div>
  );
}

function ActionButton({ children, onClick, subtle }: { children: React.ReactNode; onClick: () => void; subtle?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold ${subtle
        ? 'border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200' : 'bg-blue-600 text-white'}`}>
      {children}
    </button>
  );
}

function PreviewPanel({ sample, steps }: { sample: Audience['sample']; steps: Step[] }) {
  const [businessId, setBusinessId] = useState(sample[0]?.business_id ?? '');
  const [template, setTemplate] = useState<TemplateKey>(steps[0]?.template ?? 'introduction');
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => { if (!businessId && sample[0]) setBusinessId(sample[0].business_id); }, [sample, businessId]);

  useEffect(() => {
    if (!businessId) return;
    let live = true;
    setPreview(null); setError(null);
    previewMessage(businessId, template).then(({ data, error: e }) => {
      if (!live) return;
      setError(e);
      setPreview(data ? { subject: data.subject, html: data.html } : null);
    });
    return () => { live = false; };
  }, [businessId, template]);

  const test = async () => {
    setTesting(true); setTestNote(null);
    const { data, error: e } = await sendTest(businessId, template);
    setTesting(false);
    setTestNote(e ? { ok: false, text: e } : { ok: true, text: `Sent to ${data?.to}. ${data?.note ?? ''}` });
  };

  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5 space-y-3">
      <h4 className="font-bold text-gray-900 dark:text-white">Preview</h4>
      {sample.length === 0
        ? <p className="text-sm text-gray-600 dark:text-gray-400">No business in this audience can be emailed yet, so there is nothing to preview.</p>
        : (
          <>
            <div className="flex flex-wrap gap-3">
              <label className="text-sm text-gray-700 dark:text-gray-300">Business{' '}
                <select id="prev-business" value={businessId} onChange={(e) => setBusinessId(e.target.value)}
                  className="mt-1 block min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-base">
                  {sample.map((s) => <option key={s.business_id} value={s.business_id}>{s.name}{s.location ? ` (${s.location})` : ''}</option>)}
                </select>
              </label>
              <label className="text-sm text-gray-700 dark:text-gray-300">Message{' '}
                <select id="prev-template" value={template} onChange={(e) => setTemplate(e.target.value as TemplateKey)}
                  className="mt-1 block min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-base">
                  {steps.map((s, i) => <option key={i} value={s.template}>Step {i + 1}, day {s.day}: {TEMPLATE_LABELS[s.template]}</option>)}
                </select>
              </label>
            </div>
            {error ? <ReadError message={error} /> : !preview ? <Loading /> : (
              <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                <p className="bg-gray-50 dark:bg-gray-800 px-4 py-2 text-sm"><span className="text-gray-500">Subject:</span> <b className="text-gray-900 dark:text-white">{preview.subject}</b></p>
                <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="h-[560px] w-full bg-white" />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => void test()} disabled={testing || !businessId}
                className="min-h-[44px] rounded-xl border border-blue-600 px-4 text-sm font-semibold text-blue-700 dark:text-blue-300 disabled:opacity-50">
                {testing ? 'Sending…' : 'Send this to my own email'}
              </button>
              <span className="text-xs text-gray-600 dark:text-gray-400">Goes only to the address you are signed in with. Nothing is sent to the business.</span>
            </div>
            {testNote && <p className={`text-sm ${testNote.ok ? 'text-blue-700 dark:text-blue-300' : 'text-red-700 dark:text-red-300'}`} role="status">{testNote.text}</p>}
          </>
        )}
    </section>
  );
}
