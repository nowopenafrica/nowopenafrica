// NowOpen Admin Creator — the internal growth operating system.
//
// One shell for the NowOpen team: create, market, publish, analyse and grow
// the platform from a single place, separate from the business-facing Studio.
// This file is the IA + data layer only (no React), so the section map and the
// command-center calculations stay unit-testable like the rest of the app.

export type AdminGroup = 'Oversight' | 'People' | 'Create' | 'Produce' | 'Operate' | 'Grow' | 'Run';

export type AdminSectionStatus = 'live' | 'soon';

/** Where the embedded Studio tools can jump when a suggestion references a
 *  department. Modules without a natural admin-section home fall back to the
 *  business Studio. Pure so the mapping stays unit-testable. */
import type { GrowthPlanModule } from './growth';
import { isSameLocalDay } from './dates';

export function growthModuleToSection(module: GrowthPlanModule): string | null {
  const map: Record<string, string> = {
    home: 'command',
    'brand-kit': 'brand-assets',
    card: 'creative',
    social: 'social',
    flyer: 'creative',
    poster: 'creative',
    banner: 'creative',
    copywriter: 'content-factory',
    promotions: 'campaign-factory',
    planner: 'social',
    health: 'analytics-war-room',
    assistant: 'brand-director',
    'live-promo': 'video-studio',
    campaigns: 'campaign-factory',
  };
  return map[module] ?? null;
}

export interface AdminSection {
  /** Stable id used by the shell and deep links. */
  id: string;
  /** The 1–20 numbering from the roadmap. */
  num: number;
  label: string;
  group: AdminGroup;
  blurb: string;
  status: AdminSectionStatus;
  /** Existing business-facing Studio tools this section is expected to build on. */
  reuses?: string[];
}

export const ADMIN_GROUPS: AdminGroup[] = ['Oversight', 'People', 'Create', 'Produce', 'Operate', 'Grow', 'Run'];

export const ADMIN_SECTIONS: AdminSection[] = [
  { id: 'command', num: 1, group: 'Oversight', status: 'live', label: 'Growth Command Center', blurb: 'Everything happening across NowOpen Africa today — the front door of the internal system, now folding all eight os_* ledgers (team, work, approvals, knowledge, launches, partners, press and campaigns) into the briefing and the OS strip.', reuses: ['os_workforce', 'os_work_items', 'os_approvals', 'os_knowledge', 'os_launches', 'os_partners', 'os_press', 'os_campaigns'] },
  { id: 'analytics-war-room', num: 13, group: 'Oversight', status: 'live', label: 'Analytics War Room', blurb: 'Maps, funnels, attribution, retention and revenue — the platform heartbeat.', reuses: ['CampaignAnalytics', 'HealthDashboard'] },
  { id: 'founder', num: 20, group: 'Oversight', status: 'live', label: 'Founder Dashboard', blurb: 'Private executive view: company health score, growth velocity, churn, strategic recommendations and the operating system across all eight os_* ledgers.', reuses: ['os_workforce', 'os_work_items', 'os_approvals', 'os_knowledge', 'os_launches', 'os_partners', 'os_press', 'os_campaigns'] },
  { id: 'ai-command', num: 29, group: 'Oversight', status: 'live', label: 'OpenAI Code Center', blurb: 'The internal AI operating layer powered by the OpenCode engine: ask anything about NowOpen in plain English and get real tool runs (directory, claims, analytics, quality, security) with an honest audit trail. Level 2 Prepare — read-only tools execute now; write tools are registered for the Phase 2 approval flow.', reuses: ['ai_sessions', 'ai_messages', 'ai_tool_calls', 'ai_approvals', 'ai_tasks'] },
  { id: 'claude-code', num: 39, group: 'Oversight', status: 'live', label: 'Claude Code Launcher', blurb: 'Describe a job in plain words; it becomes a brief with NowOpen\'s rules and opens in Claude Code (web, phone app or this computer), filled in and waiting for you. Runs on your own Claude plan; NowOpen never holds the Claude login.', reuses: ['admin_code_briefs'] },

  { id: 'workforce', num: 21, group: 'People', status: 'live', label: 'Workforce Directory', blurb: 'The whole team — humans and AI agents — with honest statuses, workload and approvals from os_workforce.', reuses: ['os_workforce', 'AdminCreatorShell'] },
  { id: 'work-board', num: 22, group: 'People', status: 'live', label: 'Work Board', blurb: 'The daily work layer — projects, tasks and goals assigned to the team, with honest statuses from os_work_items.', reuses: ['os_work_items', 'os_workforce'] },
  { id: 'approvals', num: 23, group: 'People', status: 'live', label: 'Approvals Hub', blurb: 'Agent-finished work queued for a human sign-off — approving closes the work item, rejecting sends it back, from os_approvals.', reuses: ['os_approvals', 'os_work_items', 'os_workforce'] },
  { id: 'workforce-factory', num: 24, group: 'People', status: 'live', label: 'Workforce Factory', blurb: 'Hire AI agents straight off their digital job descriptions — only genuinely open roles are offered, and reporting lines come from the real tree.', reuses: ['os_workforce', 'jobDescriptions', 'hierarchy'] },
  { id: 'onboarding', num: 25, group: 'People', status: 'live', label: 'Onboarding Command Center', blurb: 'The People OS front door: every NowOpen Relationship Profile — employees, partners, volunteers, creatives and investors — walked through its own onboarding journey with honest progress, signature tracking and doc packs from os_onboarding.', reuses: ['os_onboarding', 'relationships', 'onboardingProfiles', 'os_workforce'] },
  { id: 'document-center', num: 26, group: 'People', status: 'live', label: 'Document Centre', blurb: 'The agreement layer: reusable templates (NDA, partnership, volunteer, creative, employment...) drafted into real documents for a counterparty, with an honest draft → sent → signed → declined ledger on os_documents.', reuses: ['os_documents', 'documents', 'relationships'] },
  { id: 'signing-vault', num: 27, group: 'People', status: 'live', label: 'Signing Vault & Provisioning', blurb: 'The e-signature layer: a sent document is a signing request — capture the counterparty signature (manual or digital) on os_signatures, and once every required document for a relationship is signed, the profile access grants are provisioned.', reuses: ['os_signatures', 'os_documents', 'os_onboarding', 'documents', 'onboardingProfiles'] },
  { id: 'applications', num: 28, group: 'People', status: 'live', label: 'Applications Review', blurb: 'The front door of the Forms Hub: every os_form_applications submission reviewed and advanced through its own relationship pipeline, or rejected with an honest note — approved applicants continue in the Onboarding Command Center.', reuses: ['os_form_applications', 'formsEngine'] },

  { id: 'creative', num: 2, group: 'Create', status: 'live', label: 'Creative Studio', blurb: 'Internal design department — canvas, layers, artboards, vectors, masks, components and export.', reuses: ['DesignStudio', 'QuickCreatePanel', 'FreeCanvas'] },
  { id: 'motion', num: 3, group: 'Create', status: 'live', label: 'Motion Studio', blurb: 'One editable project, three ways in — Quick Create starts from a format and a modern template, Studio is the full editor with a live canvas, and the AI Director writes the brief for you. Every mode ends in the same MotionProject you can resize, re-edit and render.', reuses: ['motionGraphics', 'motionTemplates', 'motionProject', 'renderVideo'] },
  { id: 'video-studio', num: 4, group: 'Create', status: 'live', label: 'AI Video Studio', blurb: 'Idea → script → storyboard → voiceover → AI video → captions → music → export in every aspect ratio.', reuses: ['VideoStudio', 'CreativeDirectorStudio'] },
  { id: 'video-templates', num: 16, group: 'Create', status: 'live', label: 'Video Template Library', blurb: 'Ready-made editable promos per industry — restaurant, barber, church, hotel, real estate, events and more.' },
  { id: 'design-system', num: 17, group: 'Create', status: 'live', label: 'Design System', blurb: 'The single source of truth: buttons, type, spacing, icons, colours, shadows and the UI kit.' },
  { id: 'prompt-library', num: 15, group: 'Create', status: 'live', label: 'AI Prompt Library', blurb: 'Every proven prompt, organised — video, image, voice, copy, animation and social.' },
  { id: 'template-manager', num: 34, group: 'Create', status: 'live', label: 'Template Manager', blurb: 'Onboard a design into Create Media without a deploy: upload layouts as JSON, artboards or a ZIP, see them drawn through the real renderer, file them for review, and publish once an admin scores them 85+ with no criticals. The shipped layouts stay in code; published uploads join the same catalogue.', reuses: ['design_templates', 'templateUpload', 'templateReview', 'TemplateSurface'] },
  { id: 'ad-surfaces', num: 35, group: 'Produce', status: 'live', label: 'Advert Surface Editor', blurb: 'Mark where the advertising surface sits inside a placement’s own photograph. Four dragged corners become the same perspective transform the drawn scenes use — so a published placement shows a customer their artwork on the actual board instead of an illustration.', reuses: ['ad_mockup_surfaces', 'advertisements', 'AdPreviewStudio'] },

  { id: 'social', num: 5, group: 'Produce', status: 'live', label: 'Social Media Department', blurb: 'Operate like an agency: calendar, every channel, publish now/scheduled/series, analytics and an AI coach.', reuses: ['SchedulePublish', 'SocialStudioHub'] },
  { id: 'campaign-factory', num: 6, group: 'Produce', status: 'live', label: 'Campaign Factory', blurb: 'Launch platform campaigns — Africa is NowOpen, Restaurant Week, Tailor Week — on the os_campaigns ledger, plus the real per-business Campaign Manager.', reuses: ['os_campaigns', 'CampaignManager', 'CampaignStudio', 'AnnouncementsStudio'] },
  { id: 'content-factory', num: 7, group: 'Produce', status: 'live', label: 'Content Factory', blurb: 'Ideas, scripts, copy, SEO, press releases, emails and newsletters — an AI writer that knows the NowOpen voice.', reuses: ['ContentFactory', 'CaptionEnginePanel', 'MarketingAssistant'] },

  { id: 'community', num: 8, group: 'Operate', status: 'live', label: 'Community Management', blurb: 'Every reply — Facebook, Instagram, TikTok, WhatsApp, chat, email and support — in one inbox.', reuses: ['LiveChat', 'EnquiryModal'] },
  { id: 'brand-assets', num: 9, group: 'Operate', status: 'live', label: 'Brand Asset Manager', blurb: 'Every asset with smart search: logos, videos, photos, music, fonts, templates, Lottie and guidelines.', reuses: ['MediaLibrary'] },
  { id: 'press-room', num: 10, group: 'Operate', status: 'live', label: 'Press Room', blurb: 'Press kit, founder bio, media photos, investor deck, download centre and the news timeline as a press-and-coverage ledger on os_press.', reuses: ['os_press'] },
  { id: 'partners', num: 11, group: 'Operate', status: 'live', label: 'Partnership CRM', blurb: 'Investors, media, government, creators, agencies, sponsors and universities — with pipelines from proposal to active on os_partners.', reuses: ['os_partners', 'CampaignMarketplace'] },
  { id: 'africa-tour', num: 36, group: 'Operate', status: 'live', label: 'Africa Tour Command', blurb: 'The Africa Tour: all 54 countries with ten dated, sourced clearance gates each, cities, and visits with filming and listing consent on the row. Lagos is the pilot. Every number is a count of rows; the database refuses a clearance or a publish the evidence does not support.', reuses: ['tour_countries', 'tour_country_checks', 'tour_cities', 'tour_visits', 'businesses'] },
  { id: 'growth-engine', num: 37, group: 'Grow', status: 'live', label: 'Global Growth Engine', blurb: 'Funding programmes, investors, sponsors, partners, media and events in one pipeline, with a daily briefing, a founder approval queue and the verified company facts every application draws from. Nothing is marked open without a dated official source; nothing outward-facing happens without approval; actual results are never mixed with estimates.', reuses: ['growth_opportunities', 'growth_actions', 'growth_facts', 'growth_opportunity_events', 'businesses', 'notifications'] },
  { id: 'share-kits', num: 38, group: 'Grow', status: 'live', label: 'Spotlight Share Kits', blurb: 'Every featured business gets its own Spotlight video and photo to post and tag @nowopenafrica, so their followers see NowOpen. One-tap WhatsApp, email and Instagram drafts that a person sends, and a sent log so no owner is messaged twice.', reuses: ['spotlight_projects', 'spotlight_reels', 'spotlight_share_outreach', 'businesses'] },

  { id: 'brand-director', num: 12, group: 'Grow', status: 'live', label: 'AI Brand Director', blurb: '"Launch our restaurant campaign" → strategy, timeline, flyers, videos, emails, landing page, ads, budget and KPIs.', reuses: ['MarketingDirector'] },
  { id: 'trends', num: 14, group: 'Grow', status: 'live', label: 'Trend Discovery', blurb: 'AI scans Google, TikTok, Instagram, YouTube, news and NowOpen searches to say what to make next.', reuses: ['TrendRadarPanel'] },

  { id: 'launch', num: 18, group: 'Run', status: 'live', label: 'Launch Control', blurb: 'Every feature launch: checklist, QA, design, marketing, videos, emails, docs, release notes and rollout on os_launches.', reuses: ['os_launches'] },
  { id: 'knowledge', num: 19, group: 'Run', status: 'live', label: 'Internal Knowledge Base', blurb: 'Everything documented — brand, engineering, marketing, design, growth, legal, finance and support SOPs from os_knowledge, with approvals synced in as decisions.', reuses: ['os_knowledge', 'os_approvals'] },
  { id: 'media-intelligence', num: 30, group: 'Oversight', status: 'live', label: 'Media Intelligence & Moderation', blurb: 'The human half of the asset registry: discovery ships candidates, a person approves and publishes them, and a takedown honour is final.', reuses: ['business_media_assets', 'business_evidence'] },
  { id: 'change-proposals', num: 31, group: 'Oversight', status: 'live', label: 'Change Proposals & Evidence', blurb: 'Sourced changes the enrichment engine wants to make to a business — reviewed by a person and applied through the evidence-backed applier, or rejected to stay history.', reuses: ['business_change_proposals', 'business_evidence'] },
  { id: 'enrichment-ops', num: 32, group: 'Oversight', status: 'live', label: 'Enrichment Engine Ops', blurb: 'Diagnostics and control for the continuous-enrichment scheduler: cron status, the job queue, and the two admin levers — enqueue what is due now, and return failed jobs to the line.', reuses: ['business_enrichment_jobs', 'private_config'] },
  { id: 'enrichment-content', num: 33, group: 'Oversight', status: 'live', label: 'Enrichment Workspace', blurb: 'Propose the services and offerings typical of an unclaimed profile’s category, then review each one before it is shown. Generated content is written unpublished and stays invisible until a human publishes it; a published suggestion still reads as a suggestion.', reuses: ['business_services', 'business_products', 'categoryTemplates'] },];

export function sectionById(id: string): AdminSection | undefined {
  return ADMIN_SECTIONS.find((s) => s.id === id);
}

/** Per-business content pipeline counted from the localStorage stores the
 *  Studio tools write (publisher jobs, video projects, campaigns). Takes an
 *  injectable accessor so it stays unit-testable without a browser. */
export interface PipelineCounts {
  scheduledPosts: number;
  publishedPosts: number;
  videoQueue: number;
  campaigns: number;
}

export function scanPipelineLocal(
  getItem: (key: string) => string | null,
  keys: readonly string[],
): PipelineCounts {
  const posts = { scheduled: 0, published: 0 };
  let videos = 0;
  let campaigns = 0;
  for (const key of keys) {
    if (key.startsWith('nowopen_publisher_')) {
      try {
        const state = JSON.parse(getItem(key) ?? '{}') as { jobs?: { status?: string }[] };
        (state.jobs ?? []).forEach((j) => {
          if (j.status === 'scheduled') posts.scheduled += 1;
          else if (j.status === 'published') posts.published += 1;
        });
      } catch { /* corrupt entry */ }
    } else if (key.startsWith('nowopen_videos_')) {
      try {
        const projects = JSON.parse(getItem(key) ?? '[]') as { status?: string }[];
        videos += projects.filter((p) => p.status !== 'published').length;
      } catch { /* corrupt entry */ }
    } else if (key.startsWith('nowopen_campaigns_')) {
      try {
        const list = JSON.parse(getItem(key) ?? '[]');
        campaigns += Array.isArray(list) ? list.length : 0;
      } catch { /* corrupt entry */ }
    }
  }
  return { scheduledPosts: posts.scheduled, publishedPosts: posts.published, videoQueue: videos, campaigns };
}

export function scanLocalPipeline(): PipelineCounts {
  if (typeof localStorage === 'undefined') return { scheduledPosts: 0, publishedPosts: 0, videoQueue: 0, campaigns: 0 };
  return scanPipelineLocal((k) => localStorage.getItem(k), Object.keys(localStorage));
}

// --- Command Center data ----------------------------------------------------

export interface CommandStats {
  totalBusinesses: number;
  businessesToday: number;
  verifiedBusinesses: number;
  totalUsers: number;
  usersToday: number;
  revenueToday: number;
  paidPayments: number;
  pendingApprovals: number;
  scheduledPosts: number;
  publishedPosts: number;
  videoQueue: number;
  campaigns: number;
  openSupport: number;
  /** Percent, or null when nothing measures it. */
  uptime: number | null;
  topCategory?: string;
}

export interface CommandRaw {
  users: { created_at?: string; plan_status?: string }[];
  businesses: { verified?: boolean; created_at?: string; category?: string }[];
  payments: { status?: string; amount_local?: number; currency?: string; created_at?: string }[];
  verificationDocs: { status?: string }[];
  registrations: { status?: string }[];
  enquiries: unknown[];
  waitlist: { invited?: boolean }[];
  /** Posts scheduled ahead across all businesses (from the publisher). */
  scheduledPosts: number;
  /** Posts marked published (all businesses, localStorage publishers). */
  publishedPosts: number;
  /** Video projects in the production pipeline (all businesses). */
  videoQueue: number;
  /** Campaigns created across all businesses. */
  campaigns: number;
  /** Last 30 days uptime, percent, or null when nothing is monitoring it. */
  uptime: number | null;
}

const isToday = isSameLocalDay;

export function commandCenterStats(raw: CommandRaw): CommandStats {
  const pending =
    raw.verificationDocs.filter((d) => (d.status || 'pending') === 'pending').length
    + raw.registrations.length
    + raw.enquiries.length
    + raw.waitlist.filter((w) => !w.invited).length;

  const paid = raw.payments.filter((p) => p.status === 'paid');
  const revenueToday = paid
    .filter((p) => isToday(p.created_at))
    .reduce((sum, p) => sum + (Number(p.amount_local) || 0), 0);

  const newBusinesses = raw.businesses.filter((b) => isToday(b.created_at));
  const counts: Record<string, number> = {};
  newBusinesses.forEach((b) => {
    const c = b.category || 'Other';
    counts[c] = (counts[c] ?? 0) + 1;
  });
  const topCategory = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];

  return {
    totalBusinesses: raw.businesses.length,
    businessesToday: newBusinesses.length,
    verifiedBusinesses: raw.businesses.filter((b) => b.verified).length,
    totalUsers: raw.users.length,
    usersToday: raw.users.filter((u) => isToday(u.created_at)).length,
    revenueToday,
    paidPayments: paid.length,
    pendingApprovals: pending,
    scheduledPosts: raw.scheduledPosts,
    publishedPosts: raw.publishedPosts,
    videoQueue: raw.videoQueue,
    campaigns: raw.campaigns,
    openSupport: raw.enquiries.length,
    uptime: raw.uptime,
    topCategory,
  };
}

const fmtMoney = (n: number): string => n >= 1_000_000 ? `₦${(n / 1_000_000).toFixed(1)}M` : `₦${n.toLocaleString()}`;

/** Rule-based "AI" summary so the Command Center reads like a briefing without
 *  depending on a live model — deterministic from today's data. */
export function aiRecommendations(s: CommandStats, now = new Date()): string[] {
  const lines: string[] = [];
  const day = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  lines.push(`${day} — ${s.totalUsers} users, ${s.totalBusinesses} businesses, ${s.verifiedBusinesses} verified.`);

  if (s.businessesToday > 0) {
    lines.push(`${s.businessesToday} business${s.businessesToday === 1 ? '' : 'es'} onboarded today${s.topCategory ? `, ${s.topCategory} leading the pack` : ''}.`);
  } else {
    lines.push('No new businesses yet today — a midday outreach push could change that.');
  }

  if (s.revenueToday > 0) {
    lines.push(`Revenue today: ${fmtMoney(s.revenueToday)} across ${s.paidPayments} paid order${s.paidPayments === 1 ? '' : 's'}.`);
  } else {
    lines.push(s.paidPayments > 0 ? `${s.paidPayments} paid order${s.paidPayments === 1 ? '' : 's'} today so far.` : 'No paid orders yet today.');
  }

  if (s.pendingApprovals > 0) {
    lines.push(`${s.pendingApprovals} approval${s.pendingApprovals === 1 ? '' : 's'} waiting in the queue — clear them to keep onboarding fast.`);
  } else {
    lines.push('Approval queue is clear.');
  }

  const inFlight = s.scheduledPosts + s.videoQueue;
  if (inFlight > 0) {
    lines.push(`${s.scheduledPosts} post${s.scheduledPosts === 1 ? '' : 's'} scheduled and ${s.videoQueue} video${s.videoQueue === 1 ? '' : 's'} in production.`);
  } else {
    lines.push('No content scheduled yet — the Content Factory can fix that in minutes.');
  }

  const cat = s.topCategory?.toLowerCase() ?? '';
  if (/restaurant|food|caf|kitchen|eatery/.test(cat)) {
    lines.push(`${s.topCategory} is trending — a "${s.topCategory} Week" campaign on Instagram Reels would ride the wave.`);
  } else if (/fashion|cloth|tailor|beauty|salon|hair/.test(cat)) {
    lines.push(`${s.topCategory} is trending — a "${s.topCategory} Spotlight" series would perform well this week.`);
  } else if (s.topCategory) {
    lines.push(`${s.topCategory} is the day's fastest-growing segment — worth a featured landing banner.`);
  }

  return lines;
}
