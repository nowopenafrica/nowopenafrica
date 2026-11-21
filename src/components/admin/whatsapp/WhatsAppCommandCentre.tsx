import { lazy, Suspense, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { hint } from '../spotlight/ui';

const OverviewView = lazy(() => import('./OverviewView'));
const InboxView = lazy(() => import('./InboxView'));
const ContactsView = lazy(() => import('./ContactsView'));
const PublishView = lazy(() => import('./PublishView'));
const TemplatesView = lazy(() => import('./TemplatesView'));
const KnowledgeView = lazy(() => import('./KnowledgeView'));
const BroadcastsView = lazy(() => import('./BroadcastsView'));

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'inbox', label: 'Inbox' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'channel', label: 'Channel' },
  { id: 'status', label: 'Status' },
  { id: 'campaigns', label: 'Bulk messages' },
  { id: 'templates', label: 'Templates' },
  { id: 'ai', label: 'AI assistant' },
] as const;
export type SectionId = typeof SECTIONS[number]['id'];

/**
 * WhatsApp Command Centre: one admin screen for the official NowOpen Africa
 * WhatsApp number. Built on the existing Cloud API integration (same WABA,
 * same webhook, same sender), not beside it.
 */
export default function WhatsAppCommandCentre() {
  const [section, setSection] = useState<SectionId>('overview');
  const [openPhone, setOpenPhone] = useState<string | null>(null);

  const goInbox = (phone?: string) => {
    if (phone) setOpenPhone(phone);
    setSection('inbox');
  };

  return (
    <div className="space-y-6">
      <header>
        <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-bold uppercase tracking-widest">
          <MessageCircle className="w-4 h-4" /> WhatsApp Command Centre
        </div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mt-1">Official NowOpen Africa WhatsApp</h2>
        <p className={`${hint} mt-1 max-w-3xl`}>
          Conversations, contacts and consent, AI-drafted replies a person approves, and a publishing queue for the
          Channel and Status. Everything here runs on the existing WhatsApp Business number and webhook.
        </p>
      </header>

      <nav role="tablist" aria-label="Command Centre sections"
        className="flex flex-wrap gap-1 rounded-xl border border-gray-200 dark:border-gray-700 p-1 bg-white dark:bg-gray-900 w-fit max-w-full">
        {SECTIONS.map((s) => (
          <button key={s.id} role="tab" aria-selected={section === s.id} onClick={() => setSection(s.id)}
            className={`px-4 min-h-[40px] rounded-lg text-sm font-semibold transition ${section === s.id
              ? 'bg-blue-600 text-white' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'}`}>
            {s.label}
          </button>
        ))}
      </nav>

      <Suspense fallback={<p className={hint}>Loading…</p>}>
        {section === 'overview' && <OverviewView onOpen={setSection} />}
        {section === 'inbox' && <InboxView initialPhone={openPhone} />}
        {section === 'contacts' && <ContactsView onOpenThread={goInbox} />}
        {section === 'channel' && <PublishView surface="channel" />}
        {section === 'status' && <PublishView surface="status" />}
        {section === 'campaigns' && <BroadcastsView />}
        {section === 'templates' && <TemplatesView />}
        {section === 'ai' && <KnowledgeView />}
      </Suspense>
    </div>
  );
}
