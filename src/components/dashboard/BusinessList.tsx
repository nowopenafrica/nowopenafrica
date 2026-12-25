import { useState, useEffect, useRef, useId, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { SERVER_ROW_CAP } from '../../lib/fetchAllBusinesses';
import { useAuth } from '../../contexts/AuthContext';
import { Business } from '../../types';
import { Edit2, Trash2, LayoutGrid, Radio, ShieldCheck, Users, Ticket, Megaphone, MoreHorizontal, Sparkles, Wallet } from 'lucide-react';
import TrustBadge from '../TrustBadge';
import ConfirmDialog from '../ConfirmDialog';
import { roleLabel } from '../../data/roles';
import { PUBLISHER_ROLES } from '../../lib/businessUpdates';

interface BusinessListProps {
  onEdit: (id: string) => void;
  /** Open the services/products/gallery manager for a business */
  onManageContent?: (business: Business) => void;
  /** Open the Go Live modal — only offered to verified businesses (premium feature) */
  onGoLive?: (business: Business) => void;
  /** Open the Trust & Verification panel for a business */
  onManageTrust?: (business: Business) => void;
  /** Open the Team (members) manager for a business */
  onManageTeam?: (business: Business) => void;
  /** Open the Offers manager for a business */
  onManageOffers?: (business: Business) => void;
  /** Open the Business Updates manager (24-hour updates) for a business */
  onManageUpdates?: (business: Business) => void;
  /** Open NowOpen Pay settings (how the business receives payments) */
  onManagePayments?: (business: Business) => void;
}

const ACTION_BTN =
  'inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition whitespace-nowrap';

/** A small disclosure menu: Escape and outside clicks close it, focus returns to the button. */
function MoreActions({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  // Fixed to the viewport, not absolute in the cell: the table sits in an
  // overflow-x-auto box, which clipped an absolute menu at 375px so
  // "Request deletion" was out of sight (seen on the preview, 2026-12-07).
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number }>({ right: 8 });

  const toggle = () => {
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      const right = Math.max(8, window.innerWidth - r.right);
      const below = window.innerHeight - r.bottom;
      // ~5 rows of 44px plus a divider; open upwards when that won't fit below.
      setPos(below < 260 && r.top > below
        ? { bottom: window.innerHeight - r.top + 4, right }
        : { top: r.bottom + 4, right });
    }
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); }
    };
    // A fixed menu would drift away from its button on scroll, so close it.
    const onMove = (e: Event) => {
      if (wrapRef.current && e.target instanceof Node && wrapRef.current.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    // Move focus to the first item so keyboard users land inside the menu.
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open]);

  const onMenuKey = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
        className={ACTION_BTN}
      >
        <MoreHorizontal size={14} aria-hidden="true" /> More
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          style={pos}
          className="fixed z-50 min-w-[220px] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg py-1"
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

function MenuItem({ onSelect, label, tone, children }: { onSelect: () => void; label: string; tone?: 'danger'; children: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      aria-label={label}
      onClick={onSelect}
      className={`flex w-full items-center gap-2 px-3 min-h-[44px] text-left text-sm whitespace-nowrap focus:outline-none ${
        tone === 'danger'
          ? 'text-red-700 dark:text-red-400 hover:bg-red-50 focus:bg-red-50 dark:hover:bg-red-900/30 dark:focus:bg-red-900/30'
          : 'text-gray-800 dark:text-gray-100 hover:bg-gray-50 focus:bg-gray-100 dark:hover:bg-gray-700 dark:focus:bg-gray-700'
      }`}
    >
      {children}
    </button>
  );
}

export default function BusinessList({ onEdit, onManageContent, onGoLive, onManageTrust, onManageTeam, onManageOffers, onManageUpdates, onManagePayments }: BusinessListProps) {
  const { user } = useAuth();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [shared, setShared] = useState<{ business: Business; role: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [requestTarget, setRequestTarget] = useState<Business | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [requestedIds, setRequestedIds] = useState<Set<string>>(new Set());

  // Depend on `user`: it can be null on the first render while the session
  // restores — without the dep this list would stay on "Loading..." forever.
  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    const fetchBusinesses = async () => {
      const { data } = await supabase
        .from('businesses')
        .select('*')
        .eq('user_id', user.id)
        .limit(SERVER_ROW_CAP);
      setBusinesses(data || []);

      // Which of these already have a pending deletion request?
      const { data: reqs } = await supabase
        .from('deletion_requests')
        .select('entity_id')
        .eq('requester_id', user.id)
        .eq('entity_type', 'business')
        .eq('status', 'pending');
      if (reqs) setRequestedIds(new Set(reqs.map((r: any) => String(r.entity_id))));

      // Businesses shared with me as a team member (RBAC). Fail soft if the
      // business_members table isn't there yet.
      const { data: memberships } = await supabase
        .from('business_members')
        .select('business_id, role, businesses(*)')
        .eq('user_id', user.id)
        .eq('status', 'active');
      if (memberships) {
        setShared(
          memberships
            .filter((m: any) => m.businesses)
            .map((m: any) => ({ business: m.businesses as Business, role: m.role })),
        );
      }

      setLoading(false);
    };
    fetchBusinesses();
  }, [user]);

  // Owners can't hard-delete their own listing — they file a request an admin
  // approves. This opens the confirm dialog; submitRequest files it.
  const submitRequest = async () => {
    if (!user || !requestTarget) return;
    setRequesting(true);
    const { error } = await supabase.from('deletion_requests').insert({
      requester_id: user.id,
      entity_type: 'business',
      entity_id: requestTarget.id,
      entity_label: requestTarget.name,
    });
    setRequesting(false);
    const target = requestTarget;
    setRequestTarget(null);
    if (error) {
      if (error.code === '23505') {
        toast.success('A deletion request is already pending for this listing.');
        setRequestedIds(prev => new Set(prev).add(String(target.id)));
        return;
      }
      toast.error(`Could not send request: ${error.message}`);
      return;
    }
    setRequestedIds(prev => new Set(prev).add(String(target.id)));
    toast.success('Deletion request sent — an admin will review it.');
  };

  if (loading) {
    return <p className="text-gray-600 dark:text-gray-400">Loading...</p>;
  }

  // Businesses shared with me (I'm a team member, not the owner). Members get
  // the content manager; owner-only actions (edit/delete/team/verify) stay hidden.
  const sharedSection = shared.length > 0 && (
    <div className="mt-8">
      <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-3">Shared with you</h3>
      <div className="space-y-2">
        {shared.map(({ business, role }) => (
          <div key={business.id} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{business.name}</p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">{business.category} · Your role: {roleLabel(role)}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {/* Only roles the database lets publish; the button is a hint, RLS is the rule. */}
              {onManageUpdates && (PUBLISHER_ROLES as readonly string[]).includes(role) && (
                <button
                  onClick={() => onManageUpdates(business)}
                  aria-label={`Post an update for ${business.name}`}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-medium border border-amber-500 text-amber-700 dark:text-amber-300 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-900/30"
                >
                  <Megaphone size={13} /> Updates
                </button>
              )}
              {onManageContent && (
                <button
                  onClick={() => onManageContent(business)}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                >
                  <LayoutGrid size={13} /> Manage content
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  if (businesses.length === 0) {
    return (
      <div>
        <div className="text-center py-12 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
          <p className="text-gray-600 dark:text-gray-400">No businesses yet. Create one to get started!</p>
        </div>
        {sharedSection}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-gray-200 dark:border-gray-700">
            <th className="px-4 py-3 text-left text-xs font-bold text-gray-900 dark:text-white">Name</th>
            <th className="px-4 py-3 text-left text-xs font-bold text-gray-900 dark:text-white">Category</th>
            <th className="px-4 py-3 text-left text-xs font-bold text-gray-900 dark:text-white">Status</th>
            <th className="px-4 py-3 text-left text-xs font-bold text-gray-900 dark:text-white">Location</th>
            <th className="px-4 py-3 text-left text-xs font-bold text-gray-900 dark:text-white">Actions</th>
          </tr>
        </thead>
        <tbody>
          {businesses.map(business => (
            <tr key={business.id} className="border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700">
              <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${
                    business.status === 'open' ? 'bg-green-500' : 'bg-gray-400'
                  }`} />
                  <span className="font-medium">{business.name}</span>
                  <TrustBadge tier={(business as any).verification_tier} score={(business as any).trust_score} />
                </div>
              </td>
              <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{business.category}</td>
              <td className="px-4 py-3 text-sm">
                <span className={`px-2 py-1 rounded text-xs font-medium ${
                  business.status === 'open'
                    ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100'
                }`}>
                  {business.status}
                </span>
              </td>
              <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{business.location}</td>
              <td className="px-4 py-3 text-sm">
                {/* Premium refinement 10.10, 2026-12-07: eight icon-only
                    buttons in eight colours, delete at the same weight as
                    edit. Now the three everyday jobs are labelled, the rest
                    sit in "More", and deletion is last, behind a divider. */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onEdit(business.id)}
                    aria-label={`Edit ${business.name}`}
                    className={ACTION_BTN}
                  >
                    <Edit2 size={14} aria-hidden="true" /> Edit
                  </button>
                  <Link to={`/dashboard/assistant/${business.id}`} aria-label={`AI assistant for ${business.name}`} className={ACTION_BTN}>
                    <Sparkles size={14} aria-hidden="true" /> AI assistant
                  </Link>
                  {onManageContent && (
                    <button
                      type="button"
                      onClick={() => onManageContent(business)}
                      aria-label={`Manage content for ${business.name}`}
                      title="Services, products, gallery & reviews"
                      className={ACTION_BTN}
                    >
                      <LayoutGrid size={14} aria-hidden="true" /> Content
                    </button>
                  )}
                  {onManageUpdates && (
                    <button
                      type="button"
                      onClick={() => onManageUpdates(business)}
                      aria-label={`Post an update for ${business.name}`}
                      title="Updates — public for 24 hours"
                      className={ACTION_BTN}
                    >
                      <Megaphone size={14} aria-hidden="true" /> Post update
                    </button>
                  )}
                  <MoreActions label={`More actions for ${business.name}`}>
                    {(close) => (
                      <>
                        {onManageTrust && (
                          <MenuItem onSelect={() => { close(); onManageTrust(business); }} label={`Trust & verification for ${business.name}`}>
                            <ShieldCheck size={15} aria-hidden="true" /> Trust &amp; verification
                          </MenuItem>
                        )}
                        {onManageOffers && (
                          <MenuItem onSelect={() => { close(); onManageOffers(business); }} label={`Manage offers for ${business.name}`}>
                            <Ticket size={15} aria-hidden="true" /> Offers
                          </MenuItem>
                        )}
                        {onManagePayments && (
                          <MenuItem onSelect={() => { close(); onManagePayments(business); }} label={`Payments and payout details for ${business.name}`}>
                            <Wallet size={15} aria-hidden="true" /> Payments &amp; payout details
                          </MenuItem>
                        )}
                        {onManageTeam && (
                          <MenuItem onSelect={() => { close(); onManageTeam(business); }} label={`Manage team for ${business.name}`}>
                            <Users size={15} aria-hidden="true" /> Team &amp; roles
                          </MenuItem>
                        )}
                        {onGoLive && business.verified && (
                          <MenuItem onSelect={() => { close(); onGoLive(business); }} label={`Go live for ${business.name}`}>
                            <Radio size={15} aria-hidden="true" /> Go live
                          </MenuItem>
                        )}
                        <div role="separator" className="my-1 border-t border-gray-200 dark:border-gray-700" />
                        {requestedIds.has(String(business.id)) ? (
                          <p role="none" className="px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                            Deletion requested, awaiting admin approval
                          </p>
                        ) : (
                          <MenuItem tone="danger" onSelect={() => { close(); setRequestTarget(business); }} label={`Request deletion of ${business.name}`}>
                            <Trash2 size={15} aria-hidden="true" /> Request deletion
                          </MenuItem>
                        )}
                      </>
                    )}
                  </MoreActions>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {sharedSection}

      <ConfirmDialog
        open={!!requestTarget}
        title="Request deletion"
        message={
          <>
            Ask an admin to delete <span className="font-semibold text-gray-900 dark:text-white">{requestTarget?.name}</span>?
            Listings are removed by an administrator after review — this sends a request, it doesn't delete immediately.
          </>
        }
        confirmLabel={requesting ? 'Sending…' : 'Send request'}
        busy={requesting}
        tone="danger"
        onConfirm={submitRequest}
        onCancel={() => setRequestTarget(null)}
      />
    </div>
  );
}
