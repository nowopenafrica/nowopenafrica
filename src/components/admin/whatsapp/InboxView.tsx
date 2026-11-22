import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, Sparkles, Send, StickyNote, Paperclip, Clock, RefreshCw, AlertTriangle, MessageSquarePlus, Trash2, Smartphone } from 'lucide-react';
import ConfirmDialog from '../../ConfirmDialog';
import NewChatDialog from './NewChatDialog';
import { useAuth } from '../../../contexts/AuthContext';
import { card, hint, input } from '../spotlight/ui';
import {
  addNote, deleteThread, describeError, sendFromPhone, fetchMedia, fmtPhone, fmtWhen, listThreads, loadConversation, newSendKey, sendReply,
  suggestReply, updateThread, windowOpen, SERVICE_WINDOW_MS,
  type Message, type Note, type Priority, type Suggestion, type Thread, type ThreadStatus,
} from './api';

type Filter = 'all' | 'unread' | 'window' | ThreadStatus | 'mine';
const POLL_MS = 15_000;

export default function InboxView({ initialPhone }: { initialPhone: string | null }) {
  const { user } = useAuth();
  const me = user?.id ?? null;
  const [threads, setThreads] = useState<Thread[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [active, setActive] = useState<string | null>(initialPhone);
  const [newChat, setNewChat] = useState(false);

  const refresh = useCallback(async () => {
    const { data, error } = await listThreads();
    setLoading(false);
    if (error) { setListError(describeError(error)); return; }
    setListError(null);
    setThreads((data ?? []) as Thread[]);
  }, []);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, POLL_MS);
    return () => window.clearInterval(t);
  }, [refresh]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return threads.filter((t) => {
      if (filter === 'unread' && t.unread_count === 0) return false;
      if (filter === 'window' && !windowOpen(t.last_inbound_at)) return false;
      if (filter === 'mine' && t.assigned_to !== me) return false;
      if ((filter === 'open' || filter === 'pending' || filter === 'resolved') && t.status !== filter) return false;
      if (!needle) return true;
      return [t.display_name, t.phone, t.last_message_preview, t.businesses?.name, ...(t.tags ?? [])]
        .some((v) => v?.toLowerCase().includes(needle));
    });
  }, [threads, q, filter, me]);

  const current = threads.find((t) => t.phone === active) ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      {newChat && <NewChatDialog onClose={() => setNewChat(false)} onStarted={(p) => { setNewChat(false); setActive(p); void refresh(); }} />}
      <section className={`${card} p-0 overflow-hidden flex flex-col max-h-[78vh]`}>
        <div className="p-3 space-y-2 border-b border-gray-100 dark:border-gray-700">
          <button type="button" onClick={() => setNewChat(true)}
            className="w-full min-h-[44px] rounded-lg bg-green-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2">
            <MessageSquarePlus className="w-4 h-4" /> New chat
          </button>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className={`${input} pl-9`} placeholder="Search name, number, text, tag" value={q}
              onChange={(e) => setQ(e.target.value)} aria-label="Search conversations" />
          </div>
          <div className="flex gap-2">
            <select className={`${input} flex-1`} value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filter conversations">
              <option value="all">All conversations</option>
              <option value="unread">Unread</option>
              <option value="window">Reply window open</option>
              <option value="mine">Assigned to me</option>
              <option value="open">Open</option>
              <option value="pending">Pending</option>
              <option value="resolved">Resolved</option>
            </select>
            <button type="button" onClick={() => void refresh()} aria-label="Refresh"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
        {listError && <p className="p-3 text-sm text-red-600">{listError}</p>}
        {loading && <p className={`${hint} p-3`}>Loading conversations…</p>}
        {!loading && !listError && shown.length === 0 && (
          <p className={`${hint} p-6 text-center`}>
            {threads.length === 0
              ? 'No one has written to the WhatsApp number yet. Messages appear here as soon as Meta delivers them to the webhook.'
              : 'Nothing matches this filter.'}
          </p>
        )}
        <ul className="overflow-y-auto flex-1">
          {shown.map((t) => (
            <li key={t.phone}>
              <button type="button" onClick={() => setActive(t.phone)}
                className={`w-full text-left px-3 py-3 border-b border-gray-50 dark:border-gray-800 flex gap-3 ${active === t.phone ? 'bg-blue-50 dark:bg-blue-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-gray-900 dark:text-white truncate">{t.display_name || fmtPhone(t.phone)}</span>
                    {t.priority === 'urgent' || t.priority === 'high'
                      ? <span className="text-[10px] font-bold uppercase text-red-600">{t.priority}</span> : null}
                    <span className="ml-auto text-[11px] text-gray-400 flex-none">{fmtWhen(t.last_inbound_at ?? t.last_outbound_at)}</span>
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 truncate">{t.last_message_preview}</div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-[10px] font-semibold uppercase ${t.status === 'resolved' ? 'text-gray-400' : t.status === 'pending' ? 'text-amber-600' : 'text-blue-600'}`}>{t.status}</span>
                    {windowOpen(t.last_inbound_at) && <span className="text-[10px] font-semibold text-green-600">reply window open</span>}
                    {t.businesses?.name && <span className="text-[10px] text-gray-500 truncate">{t.businesses.name}</span>}
                  </div>
                </div>
                {t.unread_count > 0 && (
                  <span className="self-center flex-none min-w-[22px] h-[22px] px-1.5 rounded-full bg-green-600 text-white text-xs font-bold inline-flex items-center justify-center">
                    {t.unread_count}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {current
        ? <Conversation key={current.phone} thread={current} me={me} onChanged={refresh} onDeleted={() => { setActive(null); void refresh(); }} />
        : <section className={`${card} flex items-center justify-center min-h-[320px]`}><p className={hint}>Choose a conversation.</p></section>}
    </div>
  );
}

function Conversation({ thread, me, onChanged, onDeleted }: {
  thread: Thread; me: string | null; onChanged: () => Promise<void>; onDeleted: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Set when the official number could not send: offers the same text from the admin's phone.
  const [fallback, setFallback] = useState<{ body: string; reason: string } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [aiDrafted, setAiDrafted] = useState(false);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState<'send' | 'suggest' | 'note' | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  // One key per composed message: a double-click or retry can never send twice.
  const sendKey = useRef(newSendKey());
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const r = await loadConversation(thread.phone);
    setError(r.error);
    setMessages(r.messages);
    setNotes(r.notes);
  }, [thread.phone]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, POLL_MS);
    return () => window.clearInterval(t);
  }, [load]);

  // Opening a conversation reads it.
  useEffect(() => {
    if (thread.unread_count > 0) {
      void updateThread(thread.phone, { unread_count: 0 }).then(({ error: e }) => { if (!e) void onChanged(); });
    }
  }, [thread.phone, thread.unread_count, onChanged]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages.length]);

  const open = windowOpen(thread.last_inbound_at);
  const closesAt = thread.last_inbound_at ? new Date(Date.parse(thread.last_inbound_at) + SERVICE_WINDOW_MS) : null;

  const patch = async (p: Parameters<typeof updateThread>[1], okMsg?: string) => {
    const { error: e } = await updateThread(thread.phone, p);
    if (e) { toast.error(describeError(e)); return; }
    if (okMsg) toast.success(okMsg);
    await onChanged();
  };

  const doSuggest = async () => {
    setBusy('suggest');
    const r = await suggestReply(thread.phone);
    setBusy(null);
    if (r.error || !r.data) { toast.error(r.error ?? 'No draft.'); return; }
    setSuggestion(r.data.suggestion);
  };

  const useSuggestion = () => {
    if (!suggestion) return;
    setDraft(suggestion.reply);
    setAiDrafted(true);
  };

  const doSend = async () => {
    const body = draft.trim();
    if (!body) return;
    setBusy('send');
    const r = await sendReply(thread.phone, body, sendKey.current, aiDrafted);
    setBusy(null);
    if (r.error) {
      // A refusal or failure is final for that key; the next attempt is a new message.
      sendKey.current = newSendKey();
      setFallback({ body, reason: r.error });
      await load();
      return;
    }
    toast.success('Accepted by WhatsApp. Delivery is confirmed by Meta shortly.');
    setDraft(''); setAiDrafted(false); setSuggestion(null);
    sendKey.current = newSendKey();
    await load(); await onChanged();
  };

  const doPhone = async (body: string) => {
    const r = await sendFromPhone(thread.phone, body, thread.display_name);
    if (r.error) toast.error(`WhatsApp opened, but it was not recorded here: ${r.error}`);
    else toast.success(r.warning ?? 'WhatsApp opened on this device with the message typed. Press send there.');
    if (body === draft.trim()) { setDraft(''); setAiDrafted(false); setSuggestion(null); }
    setFallback(null);
    await load(); await onChanged();
  };

  const doDelete = async () => {
    setDeleting(true);
    const r = await deleteThread(thread.phone);
    setDeleting(false);
    setConfirmDelete(false);
    if (r.error || !r.data) { toast.error(r.error ?? 'Could not delete.'); return; }
    toast.success(r.data.keptOptOut
      ? `Deleted ${r.data.deletedMessages} messages. The contact stays because they opted out, so they are never messaged again.`
      : `Chat deleted (${r.data.deletedMessages} messages).`);
    onDeleted();
  };

  const doNote = async () => {
    const body = noteDraft.trim();
    if (!body || !me) return;
    setBusy('note');
    const { error: e } = await addNote(thread.phone, body, me);
    setBusy(null);
    if (e) { toast.error(describeError(e)); return; }
    setNoteDraft('');
    await load();
  };

  const addTag = () => {
    const t = tagDraft.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40);
    if (!t || thread.tags.includes(t)) { setTagDraft(''); return; }
    setTagDraft('');
    void patch({ tags: [...thread.tags, t] });
  };

  return (
    <section className={`${card} p-0 flex flex-col max-h-[78vh] min-h-[520px]`}>
      <header className="p-4 border-b border-gray-100 dark:border-gray-700 space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-gray-900 dark:text-white truncate">{thread.display_name || fmtPhone(thread.phone)}</h3>
            <div className={hint}>
              {fmtPhone(thread.phone)}
              {thread.businesses?.username && <> · <Link className="text-blue-600 hover:underline" to={`/${thread.businesses.username}`}>{thread.businesses.name}</Link></>}
              {thread.marketing_consent !== 'unknown' && <> · marketing {thread.marketing_consent === 'opted_in' ? 'opted in' : 'opted out'}</>}
            </div>
          </div>
          <select className={`${input} w-auto`} value={thread.status} aria-label="Conversation status"
            onChange={(e) => void patch({ status: e.target.value as ThreadStatus })}>
            <option value="open">Open</option><option value="pending">Pending</option><option value="resolved">Resolved</option>
          </select>
          <select className={`${input} w-auto`} value={thread.priority} aria-label="Priority"
            onChange={(e) => void patch({ priority: e.target.value as Priority })}>
            <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
          </select>
          {thread.assigned_to === me
            ? <button type="button" className="min-h-[44px] px-3 rounded-lg border text-sm" onClick={() => void patch({ assigned_to: null }, 'Unassigned')}>Assigned to you · unassign</button>
            : <button type="button" className="min-h-[44px] px-3 rounded-lg border text-sm" onClick={() => void patch({ assigned_to: me }, 'Assigned to you')}>
                {thread.assigned_to ? 'Assigned to another admin · take it' : 'Assign to me'}
              </button>}
          <button type="button" onClick={() => setConfirmDelete(true)} aria-label="Delete chat" title="Delete chat"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border text-gray-500 hover:text-red-600 hover:border-red-300">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {thread.tags.map((t) => (
            <button key={t} type="button" title="Remove tag" onClick={() => void patch({ tags: thread.tags.filter((x) => x !== t) })}
              className="text-xs px-2 py-1 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200">#{t} ×</button>
          ))}
          <input className="text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-transparent px-2 py-1 w-32" placeholder="Add tag" value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addTag(); }} aria-label="Add tag" />
          <span className={`ml-auto text-xs inline-flex items-center gap-1 ${open ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-400'}`}>
            <Clock className="w-3.5 h-3.5" />
            {open && closesAt ? `Reply window open until ${fmtWhen(closesAt.toISOString())}` : 'Reply window closed'}
          </span>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50 dark:bg-gray-900/40">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {messages.map((m) => <Bubble key={`${m.dir}-${m.id}`} m={m} onResendFromPhone={(b) => void doPhone(b)} />)}
        {notes.length > 0 && (
          <div className="pt-2 space-y-2">
            {notes.map((n) => (
              <div key={n.id} className="rounded-lg border border-yellow-200 bg-yellow-50 dark:bg-yellow-900/20 dark:border-yellow-800 p-2 text-sm">
                <div className="text-[11px] font-semibold text-yellow-800 dark:text-yellow-300 flex items-center gap-1">
                  <StickyNote className="w-3 h-3" /> Internal note · {n.author === me ? 'you' : 'an admin'} · {fmtWhen(n.created_at)}
                </div>
                <p className="whitespace-pre-wrap text-gray-800 dark:text-gray-100">{n.body}</p>
              </div>
            ))}
          </div>
        )}
        <div ref={bottom} />
      </div>

      <footer className="p-4 border-t border-gray-100 dark:border-gray-700 space-y-3">
        {suggestion && (
          <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 p-3 text-sm space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-800 dark:text-blue-300">
              <Sparkles className="w-3.5 h-3.5" /> AI draft · intent: {suggestion.intent.replace(/_/g, ' ')}
              {suggestion.needsHuman && <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400"><AlertTriangle className="w-3.5 h-3.5" /> needs a person's judgement</span>}
            </div>
            <p className="whitespace-pre-wrap text-gray-800 dark:text-gray-100">{suggestion.reply}</p>
            {suggestion.reason && <p className={hint}>{suggestion.reason}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={useSuggestion} className="min-h-[40px] px-3 rounded-lg bg-blue-600 text-white text-sm font-semibold">Use as reply</button>
              <button type="button" onClick={() => setSuggestion(null)} className="min-h-[40px] px-3 rounded-lg border text-sm">Discard</button>
            </div>
          </div>
        )}
        {fallback && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm space-y-2">
            <p className="text-amber-900 dark:text-amber-200">The official number could not send this: {fallback.reason}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void doPhone(fallback.body)}
                className="min-h-[40px] px-3 rounded-lg bg-green-600 text-white text-sm font-semibold inline-flex items-center gap-2">
                <Smartphone className="w-4 h-4" /> Send it from my phone instead
              </button>
              <button type="button" onClick={() => setFallback(null)} className="min-h-[40px] px-3 text-sm">Dismiss</button>
            </div>
          </div>
        )}
        {!open && (
          <p className={hint}>
            {thread.last_inbound_at ? 'The 24-hour window has closed, so the official number can only send an approved template (New chat).' : 'They have not written in yet, so the official number can only send an approved template (New chat).'}
            {' '}You can still send any message from your phone.
          </p>
        )}
        <textarea className={`${input} min-h-[88px]`} value={draft}
          placeholder={open ? 'Write a reply…' : 'Write a message to send from your phone…'}
          onChange={(e) => setDraft(e.target.value)} aria-label="Reply" maxLength={4096} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void doSuggest()} disabled={busy !== null}
            className="min-h-[44px] px-4 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">
            <Sparkles className="w-4 h-4" /> {busy === 'suggest' ? 'Drafting…' : 'Draft with AI'}
          </button>
          {aiDrafted && <span className={hint}>AI-drafted, edited by you</span>}
          <span className={`${hint} ml-auto`}>{draft.length}/4096</span>
          <button type="button" onClick={() => void doPhone(draft.trim())} disabled={!draft.trim() || busy !== null}
            title="Opens WhatsApp on this device with the message typed. Sends from that phone's WhatsApp account."
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 ${open ? 'border border-green-600 text-green-700 dark:text-green-400' : 'bg-green-600 text-white'}`}>
            <Smartphone className="w-4 h-4" /> From my phone
          </button>
          {open && (
            <button type="button" onClick={() => void doSend()} disabled={!draft.trim() || busy !== null}
              className="min-h-[44px] px-5 rounded-lg bg-green-600 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">
              <Send className="w-4 h-4" /> {busy === 'send' ? 'Sending…' : 'Send from official number'}
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <input className={input} placeholder="Internal note (never sent)" value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void doNote(); }} aria-label="Internal note" />
          <button type="button" onClick={() => void doNote()} disabled={!noteDraft.trim() || busy !== null}
            className="min-h-[44px] px-4 rounded-lg border text-sm disabled:opacity-50">Add note</button>
        </div>
      </footer>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this chat?"
        message={thread.marketing_consent === 'opted_out'
          ? 'All messages, replies and notes with this number are deleted for good. The contact itself stays, marked opted out, so nobody can message them again by mistake.'
          : 'All messages, replies and notes with this number are deleted for good. This cannot be undone. It does not delete anything from WhatsApp on their phone.'}
        confirmLabel="Delete chat"
        tone="danger"
        busy={deleting}
        onConfirm={() => void doDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </section>
  );
}

const DELIVERY_LABEL: Record<string, string> = {
  accepted: 'accepted by Meta', delivered: 'delivered', read: 'read', failed: 'not delivered',
};

function Bubble({ m, onResendFromPhone }: { m: Message; onResendFromPhone?: (body: string) => void }) {
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaErr, setMediaErr] = useState<string | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);
  useEffect(() => () => { if (mediaUrl) URL.revokeObjectURL(mediaUrl); }, [mediaUrl]);

  if (m.dir === 'in') {
    const showMedia = async () => {
      if (!m.media_id) return;
      setLoadingMedia(true);
      const r = await fetchMedia(m.media_id);
      setLoadingMedia(false);
      if (r.error) setMediaErr(r.error); else setMediaUrl(r.url);
    };
    const kind = m.message_type ?? (m.body ? 'text' : 'message');
    return (
      <div className="max-w-[80%] rounded-2xl rounded-tl-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-3 text-sm">
        {m.body ? <p className="whitespace-pre-wrap text-gray-900 dark:text-gray-100">{m.body}</p>
          : <p className="italic text-gray-500">[{kind} with no text]</p>}
        {m.media_id && !mediaUrl && (
          <button type="button" onClick={() => void showMedia()} className="mt-2 text-xs text-blue-600 inline-flex items-center gap-1">
            <Paperclip className="w-3 h-3" /> {loadingMedia ? 'Loading…' : `Show ${kind}`}
          </button>
        )}
        {mediaErr && <p className="mt-1 text-xs text-red-600">{mediaErr}</p>}
        {mediaUrl && (m.media_mime?.startsWith('image/') ? <img src={mediaUrl} alt="Sent by the customer" className="mt-2 max-h-72 rounded-lg" />
          : m.media_mime?.startsWith('audio/') ? <audio src={mediaUrl} controls className="mt-2" />
          : m.media_mime?.startsWith('video/') ? <video src={mediaUrl} controls className="mt-2 max-h-72 rounded-lg" />
          : <a href={mediaUrl} download className="mt-2 block text-xs text-blue-600">Download file</a>)}
        <div className="text-[11px] text-gray-400 mt-1">{fmtWhen(m.at)}{m.reference ? ` · ${m.reference}` : ''}</div>
      </div>
    );
  }
  const failed = m.status === 'failed' || m.status === 'refused' || m.delivery_status === 'failed';
  return (
    <div className={`ml-auto max-w-[80%] rounded-2xl rounded-tr-sm p-3 text-sm ${failed ? 'bg-red-50 dark:bg-red-900/20 border border-red-200' : 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800'}`}>
      <p className="whitespace-pre-wrap text-gray-900 dark:text-gray-100">{m.body}</p>
      <div className="text-[11px] text-gray-500 mt-1">
        {fmtWhen(m.at)} · {m.status === 'sent' ? (DELIVERY_LABEL[m.delivery_status ?? 'accepted'] ?? m.delivery_status)
          : m.status === 'opened_on_phone' ? 'opened on your phone · delivery not tracked' : m.status}
        {m.ai_drafted && ' · AI-drafted'}
      </div>
      {(m.error || m.failure_detail) && <p className="text-xs text-red-700 mt-1">{m.failure_detail ?? m.error}</p>}
      {m.failure_advice && <p className="text-xs text-red-700 mt-1">{m.failure_advice}</p>}
      {failed && m.body && onResendFromPhone && (
        <button type="button" onClick={() => onResendFromPhone(m.body!)} className="mt-2 text-xs font-semibold text-green-700 inline-flex items-center gap-1">
          <Smartphone className="w-3 h-3" /> Resend from my phone
        </button>
      )}
    </div>
  );
}
