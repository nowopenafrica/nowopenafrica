import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Plus, Trash2 } from 'lucide-react';

import ConfirmDialog from '../../ConfirmDialog';
import {
  campaignAction, loadAudience, loadCampaigns, parseList, previewMessage, saveCampaign, sendTest,
  type Audience, type Campaign, type Preview, type SenderStatus,
} from '../../../lib/activation/api';
import {
  CHANNEL_LABELS, channelsFor, defaultStepsFor, OWNER_VERSION, TEMPLATE_LABELS, templatesFor, validateSteps,
  WHATSAPP_ALL_STEPS, type Channel, type ClaimState, type ClaimTemplate, type Step, type TemplateKey,
} from '../../../../supabase/functions/_shared/activation';
import { Loading, ReadError } from './BusinessGrowthPanel';

const STATUS_LABEL: Record<Campaign['status'], string> = {
  draft: 'Draft', approved: 'Approved, not started', running: 'Running', paused: 'Paused', finished: 'Finished',
};

type Preset = 'whatsapp_all';

const CLAIM_STATE_COPY: Record<ClaimState, { label: string; hint: string }> = {
  unclaimed: { label: 'Unclaimed listings', hint: 'Invites the business to claim its free profile.' },
  claimed: { label: 'Claimed businesses (owners)', hint: 'Helps owners finish their profile, post updates and grow. Never asks them to claim.' },
  all: { label: 'Every business', hint: 'Unclaimed listings get the claim invitation; owners automatically get the owner version of each step.' },
};

type Action = 'approve' | 'start' | 'pause' | 'finish' | 'enroll';

const ACTION_COPY: Record<Action, { title: string; label: string; tone?: 'danger' }> = {
  approve: { title: 'Approve this campaign?', label: 'Approve' },
  start: { title: 'Start sending?', label: 'Start campaign' },
  pause: { title: 'Pause this campaign?', label: 'Pause' },
  finish: { title: 'Finish this campaign?', label: 'Finish campaign', tone: 'danger' },
  enroll: { title: 'Add newly reachable businesses?', label: 'Add them' },
};

const INPUT = 'mt-1 min-h-[44px] w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base';
const SELECT = 'min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-base';

export default function GrowthCampaigns({ onChanged, sender }: { onChanged: () => void; sender: SenderStatus | null }) {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | 'new' | null>(null);
  const [preset, setPreset] = useState<Preset | null>(null);
  const [presetKey, setPresetKey] = useState(0);

  const reload = useCallback(async () => {
    const { data, error: e } = await loadCampaigns();
    setList(data); setError(e);
    return data;
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  if (error) return <ReadError message={error} />;
  if (!list) return <Loading />;

  const current = selected === 'new' ? null : list.find((c) => c.id === selected) ?? null;
  const startNew = (p: Preset | null) => { setPreset(p); setPresetKey((k) => k + 1); setSelected('new'); };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <aside className="space-y-2">
        <button type="button" onClick={() => startNew(null)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">
          <Plus size={16} /> New campaign
        </button>
        <button type="button" onClick={() => startNew('whatsapp_all')}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-green-700 px-4 text-sm font-semibold text-green-800 dark:text-green-300">
          <MessageCircle size={16} /> Send to all eligible on WhatsApp
        </button>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          WhatsApp reaches only businesses that opted in, or that wrote to NowOpen in the last 24 hours. Meta does not allow
          a business to message anyone else first, so the others get the opt-in link by email and on their profile instead.
        </p>
        {list.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-400">No campaigns yet.</p>}
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => setSelected(c.id)} aria-current={selected === c.id ? 'true' : undefined}
            className={`block w-full rounded-xl border p-3 text-left text-sm ${selected === c.id
              ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
            <b className="block text-gray-900 dark:text-white">{c.name}</b>
            <span className="text-gray-600 dark:text-gray-400">
              {STATUS_LABEL[c.status]} · {CLAIM_STATE_COPY[c.audience.claim_state ?? 'unclaimed'].label}
            </span>
          </button>
        ))}
      </aside>

      <div>
        {selected === null && <p className="text-sm text-gray-600 dark:text-gray-400">Choose a campaign, or create one.</p>}
        {selected !== null && (
          <CampaignEditor
            key={selected === 'new' ? `new-${presetKey}` : selected}
            campaign={current}
            preset={selected === 'new' ? preset : null}
            sender={sender}
            onSaved={async (id) => { await reload(); setSelected(id); onChanged(); }}
          />
        )}
      </div>
    </div>
  );
}

function CampaignEditor({ campaign, preset, sender, onSaved }: {
  campaign: Campaign | null; preset: Preset | null; sender: SenderStatus | null; onSaved: (id: string) => Promise<void>;
}) {
  const waAll = preset === 'whatsapp_all';
  const [name, setName] = useState(campaign?.name ?? (waAll ? 'WhatsApp: every eligible business' : 'First introduction: owner-run businesses'));
  const [description, setDescription] = useState(campaign?.description ?? '');
  const [claimState, setClaimState] = useState<ClaimState>(campaign?.audience.claim_state ?? (waAll ? 'all' : 'unclaimed'));
  const [ownerRun, setOwnerRun] = useState(campaign?.audience.owner_run_only ?? !waAll);
  const [locations, setLocations] = useState((campaign?.audience.locations ?? []).join(', '));
  const [categories, setCategories] = useState((campaign?.audience.categories ?? []).join(', '));
  const [steps, setSteps] = useState<Step[]>(campaign?.steps ?? (waAll ? WHATSAPP_ALL_STEPS : defaultStepsFor('unclaimed')));
  const [cap, setCap] = useState(campaign?.daily_cap ?? 25);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [audience, setAudience] = useState<Audience | null>(null);
  const [audErr, setAudErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);

  const status = campaign?.status ?? 'draft';
  const locked = status === 'running' || status === 'finished';
  const templates = templatesFor(claimState);
  const channels = channelsFor(claimState);

  useEffect(() => {
    if (!campaign) return;
    let live = true;
    loadAudience(campaign.id).then(({ data, error }) => { if (live) { setAudience(data); setAudErr(error); } });
    return () => { live = false; };
  }, [campaign]);

  /** Changing who it reaches swaps in messages that fit them; channels they cannot use are dropped. */
  const chooseClaimState = (next: ClaimState) => {
    setClaimState(next);
    const allowedT = templatesFor(next);
    const allowedC = channelsFor(next);
    setSteps((st) => {
      if (next === 'claimed' && !st.every((x) => allowedT.includes(x.template))) return defaultStepsFor('claimed');
      return st.map((x) => {
        const back = (Object.entries(OWNER_VERSION) as [ClaimTemplate, string][]).find(([, o]) => o === x.template)?.[0] ?? 'introduction';
        return {
          ...x,
          template: allowedT.includes(x.template) ? x.template : back,
          channels: (x.channels ?? ['email']).filter((c) => allowedC.includes(c)),
        };
      });
    });
  };

  const toggleChannel = (i: number, c: Channel) => setSteps((st) => st.map((x, j) => {
    if (j !== i) return x;
    const cur = x.channels ?? ['email'];
    return { ...x, channels: cur.includes(c) ? cur.filter((y) => y !== c) : [...cur, c] };
  }));

  const save = async () => {
    const v = validateSteps(steps, claimState);
    if (!v.ok) { setMsg({ ok: false, text: v.reason }); return; }
    if (!name.trim()) { setMsg({ ok: false, text: 'Give the campaign a name.' }); return; }
    setSaving(true);
    const { data, error } = await saveCampaign({
      id: campaign?.id, name: name.trim(), description: description.trim() || null,
      audience: {
        claim_state: claimState, owner_run_only: claimState === 'claimed' ? false : ownerRun,
        locations: parseList(locations), categories: parseList(categories),
      },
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

  // Which of this campaign's channels would actually send right now.
  const used: Channel[] = [...new Set((campaign?.steps ?? steps).flatMap((x): Channel[] => x.channels ?? ['email']))];
  const channelOn = (c: Channel): boolean => {
    if (!sender || !sender.flags.activation_outreach) return false;
    if (c === 'email') return sender.flags.email_outreach_enabled && sender.emailProvider;
    if (c === 'whatsapp') return sender.flags.activation_channel_whatsapp && sender.whatsapp.connected;
    if (c === 'sms') return sender.flags.activation_channel_sms && !!sender.sms.provider;
    return true;
  };
  const off = used.filter((c) => !channelOn(c));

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
            <input id="camp-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={INPUT} />
          </label>
          <label className="block text-sm">
            <span className="text-gray-700 dark:text-gray-300">Note for the team (optional)</span>
            <input id="camp-desc" value={description} onChange={(e) => setDescription(e.target.value)} className={INPUT} />
          </label>

          <fieldset>
            <legend className="text-sm font-semibold text-gray-900 dark:text-white">Who it reaches</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {(Object.keys(CLAIM_STATE_COPY) as ClaimState[]).map((k) => (
                <label key={k} className={`flex min-h-[44px] cursor-pointer gap-2 rounded-xl border p-3 text-sm ${claimState === k
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
                  <input type="radio" name="camp-claim-state" value={k} checked={claimState === k} onChange={() => chooseClaimState(k)} className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>
                    <b className="block text-gray-900 dark:text-white">{CLAIM_STATE_COPY[k].label}</b>
                    <span className="text-gray-600 dark:text-gray-400">{CLAIM_STATE_COPY[k].hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-gray-700 dark:text-gray-300">Cities (comma separated, empty = all)</span>
              <input id="camp-locations" value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="Lagos, Abuja" className={INPUT} />
            </label>
            <label className="block text-sm">
              <span className="text-gray-700 dark:text-gray-300">Categories (exact names, empty = all)</span>
              <input id="camp-categories" value={categories} onChange={(e) => setCategories(e.target.value)} placeholder="Fashion & Apparel" className={INPUT} />
            </label>
          </div>
          {claimState !== 'claimed' && (
            <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input id="camp-owner" type="checkbox" checked={ownerRun} onChange={(e) => setOwnerRun(e.target.checked)} className="h-5 w-5" />
              Owner-run listings only (leaves out Wikidata institutions)
            </label>
          )}

          <div>
            <p className="text-sm font-semibold text-gray-900 dark:text-white">Messages</p>
            <p className="text-xs text-gray-600 dark:text-gray-400">
              Days count from the first message. Each step goes out on every ticked channel that can reach the business.
              Follow-ups stop by themselves when the business opts out on any channel{claimState === 'unclaimed' ? ', claims' : ''}, or the campaign is paused.
            </p>
            <ol className="mt-2 space-y-3">
              {steps.map((s, i) => (
                <li key={i} className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-14 text-sm text-gray-600 dark:text-gray-400">Step {i + 1}</span>
                    <label className="text-sm text-gray-700 dark:text-gray-300">Day{' '}
                      <input id={`camp-day-${i}`} type="number" min={0} max={120} value={s.day} disabled={i === 0}
                        onChange={(e) => setSteps((st) => st.map((x, j) => j === i ? { ...x, day: Number(e.target.value) } : x))}
                        className={`${SELECT} w-20`} />
                    </label>
                    <select id={`camp-tpl-${i}`} value={s.template} aria-label={`Step ${i + 1} message`}
                      onChange={(e) => setSteps((st) => st.map((x, j) => j === i ? { ...x, template: e.target.value as TemplateKey } : x))}
                      className={SELECT}>
                      {templates.map((k) => <option key={k} value={k}>{TEMPLATE_LABELS[k]}</option>)}
                    </select>
                    {steps.length > 1 && (
                      <button type="button" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps((st) => st.filter((_, j) => j !== i))}
                        className="min-h-[44px] min-w-[44px] rounded-xl border border-gray-300 dark:border-gray-600 inline-flex items-center justify-center"><Trash2 size={16} /></button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1" role="group" aria-label={`Step ${i + 1} channels`}>
                    {channels.map((c) => (
                      <label key={c} className="inline-flex min-h-[44px] items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                        <input type="checkbox" checked={(s.channels ?? ['email']).includes(c)} onChange={() => toggleChannel(i, c)} className="h-5 w-5" />
                        {CHANNEL_LABELS[c]}
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
            {steps.length < 8 && (
              <button type="button"
                onClick={() => setSteps((st) => [...st, { day: (st[st.length - 1]?.day ?? 0) + 7, template: templates[1] ?? templates[0], channels: ['email'] }])}
                className="mt-2 min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-sm">Add step</button>
            )}
            {steps.some((x) => x.channels?.includes('social')) && (
              <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">
                Instagram, Facebook and LinkedIn do not let a business start a conversation through their APIs, so those messages
                appear under "To send by hand" for a person to send.
              </p>
            )}
          </div>

          <label className="block text-sm">
            <span className="text-gray-700 dark:text-gray-300">Most businesses contacted per day by this campaign</span>
            <input id="camp-cap" type="number" min={1} max={300} value={cap} onChange={(e) => setCap(Number(e.target.value))}
              className={`${INPUT} w-28`} />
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
            <h4 className="font-bold text-gray-900 dark:text-white">How many it reaches</h4>
            {audErr ? <ReadError message={audErr} /> : !audience ? <Loading /> : (
              <>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  {([
                    ['Match the audience', audience.matches],
                    ['Reachable on its channels', audience.reachable],
                    ['Can be added now', audience.ready_free],
                    ['In this campaign', audience.enrolled],
                  ] as [string, number][]).map(([k, v]) => <Stat key={k} label={k} value={v} />)}
                </dl>
                <p className="mt-4 text-sm font-semibold text-gray-900 dark:text-white">Reachable by channel</p>
                <dl className="mt-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                  {audience.channels.map((c) => <Stat key={c} label={CHANNEL_LABELS[c]} value={audience.by_channel[c] ?? 0} />)}
                </dl>
                {audience.channels.includes('whatsapp') && (
                  <p className="mt-3 text-xs text-gray-600 dark:text-gray-400">
                    WhatsApp: {audience.whatsapp.details.toLocaleString()} have a WhatsApp number. {audience.whatsapp.opted_in.toLocaleString()} opted
                    in and {audience.whatsapp.window.toLocaleString()} wrote in the last 24 hours, so they can be messaged.{' '}
                    {audience.whatsapp.not_opted_in.toLocaleString()} have not opted in and are not messaged on WhatsApp
                    {audience.whatsapp.opted_out > 0 ? `; ${audience.whatsapp.opted_out.toLocaleString()} opted out` : ''}.
                  </p>
                )}
                {(audience.unreachable > 0 || audience.suppressed > 0) && (
                  <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">
                    {audience.unreachable > 0 && `${audience.unreachable.toLocaleString()} cannot be reached on any of this campaign's channels. `}
                    {audience.suppressed > 0 && `${audience.suppressed.toLocaleString()} are on the opt-out list and are never contacted.`}
                  </p>
                )}
              </>
            )}
          </section>

          <PreviewPanel sample={audience?.sample ?? []} steps={campaign.steps} />

          <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5 space-y-3">
            <h4 className="font-bold text-gray-900 dark:text-white">Approve and run</h4>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Approving records you as the approver. Starting adds every business in the audience that is reachable now and that no other campaign is working.
            </p>
            {off.length > 0 && (
              <p className="text-sm text-amber-800 dark:text-amber-300">
                Not sending right now: {off.map((c) => CHANNEL_LABELS[c]).join(', ')}. Those messages wait, or the step is skipped
                when no other channel can reach the business. The Overview tab shows which switch or setting is missing.
              </p>
            )}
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
              ? `About ${audience?.ready_free ?? 0} businesses will be added. ${off.length < used.length ? 'Messages start within 15 minutes during Lagos daytime, at most ' + campaign.daily_cap + ' businesses a day.' : 'Nothing will send until one of its channels is switched on.'}`
              : confirm === 'finish' ? 'Every business still in it stops receiving follow-ups, and unsent hand tasks are withdrawn. A finished campaign cannot be restarted.'
              : confirm === 'approve' ? 'Check the previews and send yourself a test first. Any later change to the audience or messages sends it back to draft.'
              : confirm === 'pause' ? 'No more messages go out until you resume it.'
              : 'Businesses that became reachable since the campaign started will be added.'}
            onConfirm={() => confirm && void run(confirm)}
            onCancel={() => setConfirm(null)}
          />
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-gray-50 dark:bg-gray-800 p-3">
      <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="text-xl font-bold text-gray-900 dark:text-white">{value.toLocaleString()}</dd>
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
  const [stepIdx, setStepIdx] = useState(0);
  const step = steps[stepIdx] ?? steps[0];
  const stepChannels: Channel[] = step?.channels ?? ['email'];
  const [picked, setPicked] = useState<Channel | null>(null);
  const view: Channel = picked && stepChannels.includes(picked) ? picked : stepChannels[0] ?? 'email';
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => { if (!businessId && sample[0]) setBusinessId(sample[0].business_id); }, [sample, businessId]);

  const template = step?.template ?? 'introduction';
  useEffect(() => {
    if (!businessId) return;
    let live = true;
    setPreview(null); setError(null);
    previewMessage(businessId, template).then(({ data, error: e }) => {
      if (!live) return;
      setError(e);
      setPreview(data);
    });
    return () => { live = false; };
  }, [businessId, template]);

  const test = async (channel: 'email' | 'inapp') => {
    setTesting(true); setTestNote(null);
    const { data, error: e } = await sendTest(businessId, template, channel);
    setTesting(false);
    setTestNote(e ? { ok: false, text: e } : { ok: true, text: `Sent to ${data?.to}. ${data?.note ?? ''}` });
  };

  const short = view === 'email' || !preview ? null : preview.short[view];

  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5 space-y-3">
      <h4 className="font-bold text-gray-900 dark:text-white">Preview</h4>
      {sample.length === 0
        ? <p className="text-sm text-gray-600 dark:text-gray-400">No business in this audience can be reached yet, so there is nothing to preview.</p>
        : (
          <>
            <div className="flex flex-wrap gap-3">
              <label className="text-sm text-gray-700 dark:text-gray-300">Business{' '}
                <select id="prev-business" value={businessId} onChange={(e) => setBusinessId(e.target.value)} className={`mt-1 block ${SELECT}`}>
                  {sample.map((s) => (
                    <option key={s.business_id} value={s.business_id}>
                      {s.name}{s.location ? ` (${s.location})` : ''}{s.claimed ? ' · owner' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-gray-700 dark:text-gray-300">Step{' '}
                <select id="prev-step" value={stepIdx} onChange={(e) => setStepIdx(Number(e.target.value))} className={`mt-1 block ${SELECT}`}>
                  {steps.map((s, i) => <option key={i} value={i}>Step {i + 1}, day {s.day}: {TEMPLATE_LABELS[s.template]}</option>)}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Channel">
              {stepChannels.map((c) => (
                <button key={c} type="button" role="tab" aria-selected={view === c} onClick={() => setPicked(c)}
                  className={`min-h-[44px] rounded-xl px-3 text-sm ${view === c
                    ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}>
                  {CHANNEL_LABELS[c]}
                </button>
              ))}
            </div>
            {preview?.business.claimed && <p className="text-xs text-gray-600 dark:text-gray-400">This business is claimed, so it gets the owner version.</p>}
            {error ? <ReadError message={error} /> : !preview ? <Loading /> : view === 'email' ? (
              <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                <p className="bg-gray-50 dark:bg-gray-800 px-4 py-2 text-sm"><span className="text-gray-500">Subject:</span> <b className="text-gray-900 dark:text-white">{preview.subject}</b></p>
                <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="h-[560px] w-full bg-white" />
              </div>
            ) : !short ? (
              <p className="text-sm text-gray-600 dark:text-gray-400">In-app messages go only to owners; this business has no owner account.</p>
            ) : (
              <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4">
                {view === 'inapp' && <p className="font-semibold text-gray-900 dark:text-white">{short.title}</p>}
                <p className="whitespace-pre-wrap text-sm text-gray-800 dark:text-gray-200">{short.text}</p>
                {view === 'sms' && <p className="mt-2 text-xs text-gray-500">{short.text.length} characters ({short.text.length > 160 ? '2 messages' : '1 message'})</p>}
                {view === 'whatsapp' && (
                  <p className="mt-2 text-xs text-gray-500">
                    Sent as written to businesses that wrote in the last 24 hours. Businesses that opted in earlier get the
                    approved WhatsApp template, filled with their name and link.
                  </p>
                )}
                {view === 'social' && <p className="mt-2 text-xs text-gray-500">A person copies this and sends it from NowOpen's own account.</p>}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => void test('email')} disabled={testing || !businessId}
                className="min-h-[44px] rounded-xl border border-blue-600 px-4 text-sm font-semibold text-blue-700 dark:text-blue-300 disabled:opacity-50">
                {testing ? 'Sending…' : 'Send this to my own email'}
              </button>
              {stepChannels.includes('inapp') && (
                <button type="button" onClick={() => void test('inapp')} disabled={testing || !businessId}
                  className="min-h-[44px] rounded-xl border border-blue-600 px-4 text-sm font-semibold text-blue-700 dark:text-blue-300 disabled:opacity-50">
                  Send the in-app version to me
                </button>
              )}
              <span className="text-xs text-gray-600 dark:text-gray-400">Goes only to your own account; the test email shows every channel's version. Nothing is sent to the business.</span>
            </div>
            {testNote && <p className={`text-sm ${testNote.ok ? 'text-blue-700 dark:text-blue-300' : 'text-red-700 dark:text-red-300'}`} role="status">{testNote.text}</p>}
          </>
        )}
    </section>
  );
}
