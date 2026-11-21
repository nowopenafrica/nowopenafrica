/**
 * Quality, approval and hand-off.
 *
 * Approval is a person's decision and is logged. Blocking issues need a
 * written override note. Send to Brand Social creates IN-REVIEW posts: they
 * still need approving in Brand Social before anything is published.
 */
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertOctagon, AlertTriangle, Archive, CheckCircle2, Copy, Loader2, Send, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../ConfirmDialog';
import { supabase } from '../../../lib/supabase';
import { checkVariant, isBlocked } from '../../../lib/brandSocial';
import { formatProblem } from '../../../lib/brandPublish';
import { buildBrandSocialPosts } from '../../../lib/spotlight/brandSocial';
import type { QualityReport } from '../../../lib/spotlight/quality';
import { createProject, deleteProject, latestExports, listEvents, logEvent, publicUrl, uploadSpotlightFile } from '../../../lib/spotlight/store';
import { factText } from '../../../lib/spotlight/types';
import { capturePng, toJpeg } from './exportRun';
import type { WorkspaceContext } from './SpotlightWorkspace';
import { area, btnPrimary, btnQuiet, btnSmall, card, hint, panelTitle } from './ui';

type Ev = { id: string; action: string; detail: Record<string, unknown>; at: string };

export default function WorkflowPanel({ ctx, quality }: { ctx: WorkspaceContext; quality: QualityReport }) {
  const { project: p, update, profileUrl, nodeFor } = ctx;
  const [note, setNote] = useState(p.approvalNote ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [events, setEvents] = useState<Ev[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const blocked = quality.blocking.length > 0;
  const name = factText(p.facts, 'name') || p.title;

  const refreshEvents = async () => {
    const r = await listEvents(p.id);
    setEventsError(r.error?.message ?? null);
    setEvents(r.rows);
  };
  useEffect(() => { void refreshEvents(); }, [p.id, p.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const approve = async () => {
    if (blocked && note.trim().length < 10) { toast.error('Write why it is fine to approve with the problems listed (at least a sentence).'); return; }
    const { data, error: whoErr } = await supabase.auth.getUser();
    if (whoErr || !data.user) { toast.error(`Could not confirm who is approving: ${whoErr?.message ?? 'not signed in'}`); return; }
    const before = { status: p.status, approvedBy: p.approvedBy, approvedAt: p.approvedAt, approvalNote: p.approvalNote };
    update({ status: 'approved', approvedBy: data.user.id, approvedAt: new Date().toISOString(), approvalNote: note.trim() || null }, { silent: true });
    const ok = await ctx.flushSave();
    if (!ok) {
      update(before, { silent: true });
      toast.error('The approval could not be saved, so it was not recorded. Check the save message at the top and try again.');
      return;
    }
    const ev = await logEvent(p.id, 'approved', { score: quality.score, overridden: blocked, note: note.trim() || null, blocking: quality.blocking.map((i) => i.code) });
    if (ev.error) toast.error(`Activity log: ${ev.error.message}`);
    toast.success('Approved.');
    void refreshEvents();
  };

  const send = async () => {
    setConfirmSend(false);
    if (!profileUrl) { toast.error('There is no live profile to link to yet.'); return; }
    setBusy('Preparing the images…');
    try {
      const portrait = nodeFor('portrait'); const story = nodeFor('story');
      if (!portrait || !story) throw new Error('The layouts are not ready yet.');
      const feedJpg = await toJpeg(await capturePng(portrait, 'portrait'));
      const storyJpg = await toJpeg(await capturePng(story, 'story'));
      const [f, s] = await Promise.all([
        uploadSpotlightFile(p.id, feedJpg, 'brand-social-feed.jpg', 'image/jpeg'),
        uploadSpotlightFile(p.id, storyJpg, 'brand-social-story.jpg', 'image/jpeg'),
      ]);
      if (!f.url || !s.url) throw new Error(f.error?.message ?? s.error?.message ?? 'The images could not be stored.');
      // Only an MP4 made after this approval: an older one shows content nobody approved.
      const ex = await latestExports(p.id, p.approvedAt);
      if (ex.error) toast(`Could not look for a stored MP4 (${ex.error.message}); sending images only.`, { icon: '⚠️' });
      const reel = ex.latest.mp4 ? publicUrl(ex.latest.mp4) : null;

      const posts = buildBrandSocialPosts(p, { feed: f.url, story: s.url, reel }, profileUrl);
      for (const post of posts) {
        for (const v of post.variants) {
          const checks = checkVariant({ channel: v.channel, caption: v.caption, mediaUrl: post.content.media_url, destinationUrl: profileUrl });
          const fp = formatProblem(v.channel, v.format, [post.content.media_url]);
          if (isBlocked(checks) || fp) throw new Error(`${post.kind} on ${v.channel}: ${fp ?? checks.filter((c) => c.severity === 'block').map((c) => c.message).join(' ')}`);
        }
      }
      setBusy('Adding to Brand Social…');
      /*
       * Each post goes in as a DRAFT, gets its channels, and only then moves
       * to in review — so a failure never leaves a channel-less post in the
       * review queue. On any failure the rows this send created are removed.
       */
      const ids: string[] = [];
      const rollback = async () => {
        if (!ids.length) return '';
        const { error: delErr } = await supabase.from('brand_social_content').delete().in('id', ids);
        return delErr ? ` Could not remove the ${ids.length} partial post(s): ${delErr.message}. Delete them in Brand Social.` : ' Nothing was left behind.';
      };
      for (const post of posts) {
        const id = crypto.randomUUID();
        const { error } = await supabase.from('brand_social_content').insert({ ...post.content, status: 'draft', id });
        if (error) throw new Error(`Brand Social refused the ${post.kind} post: ${error.message}.${await rollback()}`);
        ids.push(id);
        for (const v of post.variants) {
          const r = await supabase.from('brand_social_variants').insert({ content_id: id, channel: v.channel, caption: v.caption, format: v.format });
          if (r.error) throw new Error(`Brand Social refused the ${post.kind} ${v.channel} channel: ${r.error.message}.${await rollback()}`);
        }
      }
      const { error: upErr } = await supabase.from('brand_social_content').update({ status: 'in_review' }).in('id', ids);
      if (upErr) throw new Error(`The posts were added but could not be put in review: ${upErr.message}.${await rollback()}`);
      update({ status: 'sent' }, { silent: true });
      await ctx.flushSave();
      const ev = await logEvent(p.id, 'sent_to_brand_social', { content_ids: ids, kinds: posts.map((x) => x.kind), reel: !!reel });
      if (ev.error) toast.error(`Activity log: ${ev.error.message}`);
      toast.success(`${ids.length} post${ids.length === 1 ? '' : 's'} added to Brand Social for approval.${reel ? '' : ' No stored MP4, so no reel: export one after approval to add it.'}`, { duration: 8000 });
      void refreshEvents();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const duplicate = async () => {
    const { id, error } = await createProject({
      title: `${p.title} (copy)`, status: 'draft', facts: p.facts, copy: p.copy, media: p.media, design: p.design,
      quality: {}, businessId: p.businessId, instagramHandle: p.instagramHandle, websiteUrl: p.websiteUrl,
    });
    if (error || !id) { toast.error(error?.message ?? 'Could not duplicate.'); return; }
    const ev = await logEvent(id, 'created', { duplicated_from: p.id });
    if (ev.error) toast.error(`Activity log: ${ev.error.message}`);
    toast.success('Duplicated. Opening the copy.');
    const url = new URL(window.location.href);
    url.searchParams.set('spotlight', id);
    window.location.assign(url.toString());
  };

  const archive = async () => {
    update({ status: p.status === 'archived' ? 'draft' : 'archived' }, { silent: true });
    await ctx.flushSave();
    const ev = await logEvent(p.id, p.status === 'archived' ? 'restored' : 'archived', {});
    if (ev.error) toast.error(`Activity log: ${ev.error.message}`);
  };

  const remove = async () => {
    setConfirmDelete(false);
    const r = await deleteProject(p.id);
    if (!r.ok) { toast.error(`Not deleted: ${r.error}`); return; }
    toast.success(r.filesLeft ? `Deleted. ${r.filesLeft} file(s) uploaded by someone else stay in storage.` : 'Deleted.');
    ctx.onDeleted();
  };

  const canSend = !!profileUrl && (p.status === 'approved' || p.status === 'exported');

  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex items-center justify-between">
          <h3 className={panelTitle}>Quality</h3>
          <span className={`text-lg font-bold ${quality.score >= 90 ? 'text-emerald-600' : quality.score >= 60 ? 'text-amber-600' : 'text-red-600'}`}>{quality.score}</span>
        </div>
        {!quality.blocking.length && !quality.warnings.length && <p className={`${hint} mt-2 flex items-center gap-1.5`}><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Nothing to fix.</p>}
        <ul className="mt-2 space-y-1.5">
          {quality.blocking.map((i) => <li key={i.message} className="flex gap-2 text-xs text-red-700 dark:text-red-300"><AlertOctagon className="w-4 h-4 flex-none" />{i.message}</li>)}
          {quality.warnings.map((i) => <li key={i.message} className="flex gap-2 text-xs text-amber-800 dark:text-amber-200"><AlertTriangle className="w-4 h-4 flex-none" />{i.message}</li>)}
        </ul>
      </div>

      <div className={card}>
        <h3 className={panelTitle}>Approval</h3>
        {p.status === 'approved' || p.status === 'exported' || p.status === 'sent' ? (
          <p className={`${hint} mt-1`}>Approved {p.approvedAt ? new Date(p.approvedAt).toLocaleString() : ''}{p.approvalNote ? ` · “${p.approvalNote}”` : ''}. Any edit sends it back to draft.</p>
        ) : (
          <>
            <p className={`${hint} mt-1`}>{blocked ? 'There are problems above. Fix them, or approve with a note saying why it is fine.' : 'Ready when you are.'}</p>
            <textarea className={`${area} mt-2`} rows={2} placeholder={blocked ? 'Why approve with these problems? (required)' : 'Note (optional)'} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex flex-wrap gap-2 mt-2">
              {p.status === 'draft' && <button type="button" className={btnQuiet} onClick={() => update({ status: 'needs_review' }, { silent: true })}>Ready for review</button>}
              <button type="button" className={btnPrimary} onClick={() => void approve()}><CheckCircle2 className="w-4 h-4" /> Approve</button>
            </div>
          </>
        )}
      </div>

      <div className={card}>
        <h3 className={panelTitle}>Send to Brand Social</h3>
        <p className={`${hint} mt-1`}>
          Adds a feed post and a story (and a reel, if an MP4 has been exported after approval) to Brand Social as in review.
          Nothing is published until it is approved there.
        </p>
        {!profileUrl && <p className="text-xs text-amber-700 mt-2">Needs a live NowOpen listing for the link and QR code.</p>}
        {profileUrl && !canSend && p.status !== 'sent' && p.status !== 'archived' && <p className="text-xs text-amber-700 mt-2">Approve the spotlight first.</p>}
        {p.status === 'sent' && <p className="text-xs text-emerald-700 mt-2">Sent. To send again, edit it and approve it again.</p>}
        <button type="button" className={`${btnPrimary} w-full mt-3`} disabled={!canSend || !!busy} onClick={() => setConfirmSend(true)}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {busy ?? 'Send to Brand Social'}
        </button>
      </div>

      <div className={card}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnSmall} onClick={() => void duplicate()}><Copy className="w-3.5 h-3.5" /> Duplicate</button>
          <button type="button" className={btnSmall} onClick={() => void archive()}><Archive className="w-3.5 h-3.5" /> {p.status === 'archived' ? 'Restore' : 'Archive'}</button>
          {p.status !== 'sent' && (
            <button type="button" className={`${btnSmall} text-red-700 border-red-300 dark:text-red-300 dark:border-red-800`} onClick={() => setConfirmDelete(true)}>
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          )}
        </div>
      </div>

      <div className={card}>
        <h3 className={panelTitle}>Activity</h3>
        {eventsError && <p className="text-xs text-red-600 mt-1">{eventsError}</p>}
        <ul className="mt-2 space-y-1">
          {events.map((e) => (
            <li key={e.id} className="text-xs text-gray-600 dark:text-gray-300">
              <span className="text-gray-400">{new Date(e.at).toLocaleString()}</span> · {e.action.replace(/_/g, ' ')}
            </li>
          ))}
          {!events.length && !eventsError && <li className={hint}>Nothing yet.</li>}
        </ul>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        tone="danger"
        title={`Delete “${p.title}”?`}
        message="This permanently deletes the spotlight, its facts, copy, media list, exports and activity, and the files you uploaded for it. It cannot be undone. To keep it but hide it, use Archive instead."
        confirmLabel="Delete for good"
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
      />
      <ConfirmDialog
        open={confirmSend}
        title={`Send ${name} to Brand Social?`}
        message="This adds in-review posts to the Brand Social queue for Facebook and Instagram. They are not published until someone approves them there."
        confirmLabel="Add to Brand Social"
        onConfirm={() => void send()}
        onCancel={() => setConfirmSend(false)}
      />
    </div>
  );
}
