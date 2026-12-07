import { describe, it, expect, beforeEach } from 'vitest';
import { Business } from '../types';
import {
  STATUS_META, STATUS_LIST, isBusinessOpen, statusSortRank,
  parseMinutes, formatMinutes, dateKey,
  defaultAutoHours, autoStatusForTime,
  defaultClockConfig, loadClockConfig, saveClockConfig, resolveBusinessStatus, getStatusMeta,
  buildBusinessTimeline, loadTimelineEvents, saveTimelineEvents, toggleBusinessStatus,
  buildBusinessPulse, isOrderingCategory, businessTimezone, resolvePublicStatus,
  getOpenStreak, getOpeningReliability, getBusinessHealth, healthLabel,
  getSmartReminder, getCoachReminder, getStaffState,
  getAIOpeningAssistant, getOpeningCampaign, getNotificationCopy, closedSubLabel,
  queueCopyFor, pendingScheduledOpen, applyReminderOption,
} from './businessStatus';

const biz: Business = {
  id: 'biz-1',
  name: 'Meat Club',
  description: 'Smoked meats and grills in Lagos.',
  category: 'Restaurant',
  location: 'Lagos',
  phone: '+234 800 123 4567',
  logo_url: 'https://img/logo.png',
  rating: 4.6,
  status: 'open',
};

const hotel: Business = {
  id: 'biz-2',
  name: 'Grand Hotel',
  description: 'Five star rooms in Abuja.',
  category: 'Hotel & Lodging',
  location: 'Abuja',
  rating: 4.8,
  status: 'open',
};

// 9:00 AM local on a Tuesday (getDay() === 2).
const nineAM = new Date(2026, 7, 4, 9, 0, 0);
// 11:00 PM local on a Tuesday.
const elevenPM = new Date(2026, 7, 4, 23, 0, 0);

describe('businessStatus — status model', () => {
  it('every status has a meta entry with dot, text and chip classes', () => {
    expect(STATUS_LIST.length).toBe(7);
    for (const s of STATUS_LIST) {
      const meta = STATUS_META[s];
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.dot).toMatch(/^bg-/);
      expect(meta.text).toMatch(/^text-/);
      expect(meta.chip).toMatch(/^bg-/);
    }
  });

  it('isBusinessOpen only treats closed as not open', () => {
    expect(isBusinessOpen('open')).toBe(true);
    expect(isBusinessOpen('live')).toBe(true);
    expect(isBusinessOpen('closed')).toBe(false);
  });

  it('live sorts above open which sorts above closed', () => {
    expect(statusSortRank('live')).toBeLessThan(statusSortRank('open'));
    expect(statusSortRank('open')).toBeLessThan(statusSortRank('closed'));
  });

  it('queue copy is category and status aware', () => {
    expect(queueCopyFor('Restaurant', 'busy')).toContain('wait');
    expect(queueCopyFor('Salon / Barber', 'busy')).toContain('clients');
    expect(queueCopyFor('Mechanic', 'busy')).toContain('available');
  });

  it('getStatusMeta swaps the sub copy for a live queue line', () => {
    const meta = getStatusMeta('busy', 'Restaurant');
    expect(meta.sub).toContain('wait');
    expect(meta.label).toBe('Busy');
  });
});

describe('businessStatus — time helpers', () => {
  it('parses and formats minutes round-trip', () => {
    expect(parseMinutes('08:30')).toBe(510);
    expect(parseMinutes('24:00')).toBe(1440);
    expect(parseMinutes('nope')).toBeNull();
    expect(formatMinutes(510)).toBe('8:30 AM');
    expect(formatMinutes(1200)).toBe('8:00 PM');
  });

  it('dateKey is stable local YYYY-MM-DD', () => {
    expect(dateKey(nineAM)).toBe('2026-08-04');
  });
});

describe('businessStatus — opening hours', () => {
  it('24-hour categories are open all day', () => {
    const hours = defaultAutoHours('Hospital & Clinic');
    for (const slot of hours) {
      expect(parseMinutes(slot.open)).toBe(0);
      expect(parseMinutes(slot.close)).toBe(1440);
    }
    expect(autoStatusForTime(hours, nineAM)).toBe('open');
    expect(autoStatusForTime(hours, elevenPM)).toBe('open');
  });

  it('default category closes on Sunday and opens during weekday hours', () => {
    const hours = defaultAutoHours('Tailor');
    expect(hours[0].closed).toBe(true);
    expect(autoStatusForTime(hours, nineAM)).toBe('open');
    // 7:00 AM — before the 8:00 AM default opening.
    expect(autoStatusForTime(hours, new Date(2026, 7, 4, 7, 0, 0))).toBe('closed');
  });
});

describe('businessStatus — effective status', () => {
  it('resolves open during scheduled hours', () => {
    const config = defaultClockConfig(biz);
    expect(resolveBusinessStatus(biz, config, nineAM)).not.toBe('closed');
  });

  it('manual override beats the schedule', () => {
    const config = { ...defaultClockConfig(biz), manualOverride: 'closed' as const };
    expect(resolveBusinessStatus(biz, config, nineAM)).toBe('closed');
    const open = { ...defaultClockConfig(hotel), manualOverride: 'open' as const };
    expect(resolveBusinessStatus(hotel, open, elevenPM)).toBe('open');
  });

  it('live wins over everything', () => {
    const config = { ...defaultClockConfig(biz), manualOverride: 'closed' as const, liveNow: true };
    expect(resolveBusinessStatus(biz, config, nineAM)).toBe('live');
  });

  it('appointment and delivery flags refine an open status', () => {
    const config = { ...defaultClockConfig(biz), appointmentOnly: true, deliveryActive: true };
    expect(resolveBusinessStatus(biz, config, nineAM)).toBe('appointment');
    const delivery = { ...defaultClockConfig(biz), deliveryActive: true };
    expect(resolveBusinessStatus(biz, delivery, nineAM)).toBe('delivery');
  });

  it('status is deterministic across repeated calls', () => {
    const config = defaultClockConfig(biz);
    const a = resolveBusinessStatus(biz, config, nineAM);
    const b = resolveBusinessStatus(biz, config, nineAM);
    expect(a).toBe(b);
  });
});

describe('businessStatus — timeline', () => {
  /*
   * `biz` has no opening_hours, like 3,115 of the 3,118 rows in production, so
   * its timeline is deliberately empty — see the no-hours test below. The
   * timeline tests that check ORDERING need a business that actually stated its
   * hours, otherwise they are asserting the shape of a fabrication.
   */
  const bizWithHours: Business = { ...biz, opening_hours: 'Mon–Sun: 7AM–11PM' };

  it('shows nothing when nobody has stated the hours', () => {
    /*
     * The defect this pins, measured on production 2026-09-14:
     * /salem-university-lokoja displayed "8:00 AM — Opened for the day" and
     * "6:00 PM — Closed for the day" as facts about that day. Both came from
     * defaultAutoHours(category). Nobody had ever said them.
     */
    const config = defaultClockConfig(biz);
    expect(config.hoursAreAssumed).toBe(true);
    expect(buildBusinessTimeline(biz, config, nineAM)).toEqual([]);
  });

  it('builds a deterministic timeline with the now marker when open', () => {
    const config = defaultClockConfig(bizWithHours);
    const a = buildBusinessTimeline(bizWithHours, config, nineAM);
    const b = buildBusinessTimeline(bizWithHours, config, nineAM);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
    expect(a[0].kind).toBe('opened');
    expect(a[a.length - 1].kind).toBe('now');
  });

  it('only includes events up to the current minute', () => {
    const config = defaultClockConfig(bizWithHours);
    for (const e of buildBusinessTimeline(bizWithHours, config, nineAM)) {
      const mins = parseMinutes(e.time);
      expect(mins).not.toBeNull();
      expect((mins as number)).toBeLessThanOrEqual(9 * 60);
    }
  });

  it('persists timeline events to localStorage', () => {
    saveTimelineEvents(biz.id, [{ time: '8:00 AM', label: 'Opened', emoji: '🟢', kind: 'opened' }]);
    const loaded = loadTimelineEvents(biz.id);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].label).toBe('Opened');
  });

  it('toggleBusinessStatus flips the clock and records an event', () => {
    // 5:00 AM — before the restaurant's 7:00 AM default opening, so it is closed.
    const preOpen = new Date(2026, 7, 4, 5, 0, 0);
    const next = toggleBusinessStatus(biz, preOpen);
    expect(next.manualOverride).toBe('open');
    expect(next.streakDays).toBe(1);
    const events = loadTimelineEvents(biz.id);
    expect(events.some((e) => e.kind === 'opened')).toBe(true);
  });
});

describe('businessStatus — honest public status', () => {
  // 2026-08-04 is a Tuesday. 12:00 UTC is 13:00 in Lagos and 02:00 in Honolulu.
  const tuesdayNoonUtc = new Date('2026-08-04T12:00:00Z');

  const lagosShop: Business = {
    ...biz,
    opening_hours: 'Mon–Sat: 9AM–7PM',
    timezone: 'Africa/Lagos',
  };

  it('derives open/closed from the business own hours in its own timezone', () => {
    expect(resolvePublicStatus(lagosShop, tuesdayNoonUtc)).toBe('open'); // Tue 13:00 Lagos
  });

  it('honours the business zone, not the viewer location', () => {
    // Same instant, Honolulu timezone: 02:00 Tuesday — before the 9AM opening.
    expect(resolvePublicStatus({ ...lagosShop, timezone: 'Pacific/Honolulu' }, tuesdayNoonUtc)).toBe('closed');
  });

  it('returns null when the hours cannot be parsed', () => {
    expect(resolvePublicStatus({ ...biz, opening_hours: 'Call ahead for an appointment' }, tuesdayNoonUtc)).toBeNull();
    expect(resolvePublicStatus(biz, tuesdayNoonUtc)).toBeNull();
  });

  it('a default_24_7 unclaimed business has NO public status', () => {
    /*
     * REVERSED 2026-09-15 — see openingHours.test.ts for the measurement.
     * 3,115 of 3,118 production rows look exactly like this one, and the
     * platform was calling every one of them open on the strength of a column
     * default. An unknown status is the true answer and the callers already
     * render it as "Hours not confirmed".
     */
    expect(
      resolvePublicStatus(
        { ...biz, availability_mode: 'default_24_7', is_24_hours: true, is_24_hours_confirmed: false },
        tuesdayNoonUtc,
      ),
    ).toBeNull();
  });

  it('a CONFIRMED 24/7 business is still open', () => {
    expect(
      resolvePublicStatus(
        { ...biz, availability_mode: 'default_24_7', is_24_hours: true, is_24_hours_confirmed: true },
        tuesdayNoonUtc,
      ),
    ).toBe('open');
  });

  it('an owner DB override wins over the schedule', () => {
    const closedEarly = { ...lagosShop, open_status: 'closed' as const };
    expect(resolvePublicStatus(closedEarly, tuesdayNoonUtc)).toBe('closed');
    // Lagos 03:00 — before the 9AM opening, but the owner says open.
    const openEarly = { ...lagosShop, open_status: 'open' as const };
    expect(resolvePublicStatus(openEarly, new Date('2026-08-04T02:00:00Z'))).toBe('open');
  });

  it('businessTimezone falls back to the platform default', () => {
    expect(businessTimezone(lagosShop)).toBe('Africa/Lagos');
    expect(businessTimezone(biz)).toBe('Africa/Lagos');
  });
});

describe('businessStatus — pulse', () => {
  it('rolls up an honest pulse that accounts for every business', () => {
    const pulse = buildBusinessPulse([biz, hotel], nineAM);
    expect(pulse.total).toBe(2);
    const accounted = pulse.open + pulse.closed + pulse.unconfirmed;
    expect(accounted).toBe(2);
  });

  it('counts real opens and never invents them from a category', () => {
    // 2026-08-04 is a Tuesday. 12:00 UTC = 13:00 Lagos.
    const tuesdayNoonUtc = new Date('2026-08-04T12:00:00Z');
    const shop = { ...biz, opening_hours: 'Mon–Sat: 9AM–7PM', timezone: 'Africa/Lagos' as const };
    // Only open on Monday, so this Tuesday it is closed.
    const closedTuesday = { ...hotel, opening_hours: 'Mon: 9AM–5PM', timezone: 'Africa/Lagos' as const };
    // No stored hours — cannot be confirmed either way.
    const unconfirmed = biz;
    const pulse = buildBusinessPulse([shop, closedTuesday, unconfirmed], tuesdayNoonUtc);
    expect(pulse.open).toBe(1);
    expect(pulse.closed).toBe(1);
    expect(pulse.unconfirmed).toBe(1);
    expect(pulse.total).toBe(3);
  });

  it('restaurants count as taking orders when open', () => {
    expect(isOrderingCategory('Restaurant')).toBe(true);
    expect(isOrderingCategory('Hotel & Lodging')).toBe(false);
  });
});

describe('businessStatus — scores', () => {
  // These used to assert only that the invented numbers were in range, which
  // is exactly what a fabricated metric passes. What matters is that an
  // unmeasured signal reports nothing rather than a plausible number.
  it('reports nothing for streak and reliability until something measures them', () => {
    const config = defaultClockConfig(biz);
    expect(getOpenStreak(biz, config)).toBeNull();
    expect(getOpeningReliability(biz, config)).toBeNull();
  });

  it('returns bounded scores once they are recorded', () => {
    const config = { ...defaultClockConfig(biz), streakDays: 12, reliabilityScore: 88 };
    expect(getOpenStreak(biz, config)).toBe(12);
    const rel = getOpeningReliability(biz, config);
    expect(rel).toBeGreaterThanOrEqual(0);
    expect(rel).toBeLessThanOrEqual(100);
  });

  it('respects stored reliability and zeroed opened days', () => {
    expect(getOpeningReliability(biz, { ...defaultClockConfig(biz), reliabilityScore: 98 })).toBe(98);
    expect(getOpenStreak(biz, { ...defaultClockConfig(biz), openedDays: 0 })).toBe(0);
  });

  it('computes health only from parts that have a data source', () => {
    const health = getBusinessHealth(biz, defaultClockConfig(biz));
    expect(health.parts.length).toBeGreaterThan(0);

    // Response time, promotions, live sessions, activity and orders have no
    // data source yet; they are listed so the owner can see what is coming,
    // but they must never carry a number.
    const unmeasured = ['Response time', 'Promotions', 'Live sessions', 'Activity', 'Orders & bookings'];
    for (const label of unmeasured) {
      expect(health.parts.find((p) => p.label === label)?.score).toBeNull();
    }

    // The headline may only average what is actually known.
    const known = health.parts.filter((p) => p.score !== null);
    if (known.length >= 3) {
      const expected = Math.round(known.reduce((sum, p) => sum + (p.score as number), 0) / known.length);
      expect(health.score).toBe(expected);
      expect(['Excellent', 'Good', 'Needs attention', 'Critical']).toContain(healthLabel(health.score as number));
    } else {
      expect(health.score).toBeNull();
    }
  });
});

describe('businessStatus — reminders and coach', () => {
  it('returns a smart reminder after the scheduled opening passes while closed', () => {
    const config = { ...defaultClockConfig(biz), manualOverride: 'closed' as const };
    const reminder = getSmartReminder(biz, config, nineAM);
    expect(reminder).not.toBeNull();
    expect(reminder?.options.map((o) => o.value)).toEqual(['open', 'later', 'closed']);
  });

  it('suppresses the smart reminder when the business is open', () => {
    const config = { ...defaultClockConfig(biz), manualOverride: 'open' as const };
    expect(getSmartReminder(biz, config, nineAM)).toBeNull();
  });

  it('later option schedules an opening and pauses the reminder', () => {
    const base = { ...defaultClockConfig(biz), manualOverride: 'closed' as const };
    const next = applyReminderOption(biz, base, 'later', nineAM);
    expect(next.laterReminderAt).not.toBeNull();
    expect(pendingScheduledOpen(next, nineAM)).not.toBeNull();
    expect(getSmartReminder(biz, next, nineAM)).toBeNull();
    // 31 minutes later the scheduled window has passed.
    const later = new Date(2026, 7, 4, 9, 31, 0);
    expect(pendingScheduledOpen(next, later)).toBeNull();
  });

  it('yes option opens the business and clears any scheduled opening', () => {
    const base = { ...defaultClockConfig(biz), manualOverride: 'closed' as const, laterReminderAt: new Date(2026, 7, 4, 9, 30, 0).toISOString() };
    const next = applyReminderOption(biz, base, 'open', nineAM);
    expect(next.manualOverride).toBe('open');
    expect(next.laterReminderAt).toBeNull();
    expect(next.streakDays).toBe(1);
    expect(resolveBusinessStatus(biz, next, nineAM)).toBe('open');
  });

  it('coach nudges a closed business but not an open one', () => {
    const closed = { ...defaultClockConfig(biz), manualOverride: 'closed' as const, openedDays: 0 };
    const coach = getCoachReminder(biz, closed, nineAM);
    expect(coach).not.toBeNull();
    expect(coach?.message).toContain("haven't opened today");
    // The nudge used to assert "3.8x more profile views" as fact. There is no
    // analytics layer to have measured that, and an owner would repeat it.
    expect(coach?.message).not.toMatch(/\d+(\.\d+)?x more/);
    expect(getCoachReminder(biz, { ...defaultClockConfig(biz), manualOverride: 'open' as const }, nineAM)).toBeNull();
  });
});

describe('businessStatus — staff, opening assistant and notifications', () => {
  it('has no staff state until the owner sets a roster', () => {
    // The headcount used to be invented, so a sole trader could be told that
    // 7 of their 12 staff were on duty.
    expect(getStaffState(biz, defaultClockConfig(biz))).toBeNull();
  });

  it('staff state is bounded and clock-in aware once a roster exists', () => {
    const state = getStaffState(biz, { ...defaultClockConfig(biz), staffTotal: 6, staffClockedIn: 4 });
    expect(state).not.toBeNull();
    expect(state!.total).toBe(6);
    expect(state!.available).toBe(4);
    expect(state!.available).toBeLessThanOrEqual(state!.total);
  });

  it('AI opening pack is deterministic and references the business', () => {
    const a = getAIOpeningAssistant(biz, nineAM);
    const b = getAIOpeningAssistant(biz, nineAM);
    expect(a).toEqual(b);
    expect(a.greeting).toContain('Meat Club');
    // No offer was passed, so none may be invented (premium refinement 10.1).
    expect(a.offer).toBeNull();
    expect(a.sms).not.toMatch(/Reply OPEN/);
    expect(a.hashtags).toContain('#NowOpenAfrica');
    expect(a.sms).toContain('open today');
  });

  it('only ever mentions an offer the business actually set (10.1)', () => {
    const invented = /Buy 1 Get 1|20% off everything|Free delivery on orders|2-for-1|Flash sale/i;
    const none = getAIOpeningAssistant(biz, nineAM);
    for (const v of Object.values(none)) {
      if (typeof v === 'string') expect(v).not.toMatch(invented);
    }
    expect(getOpeningCampaign(biz).posterHeadline).not.toMatch(invented);
    expect(getNotificationCopy('open', biz)).toBe(`🟢 ${biz.name} is now OPEN`);

    const real = getAIOpeningAssistant(biz, nineAM, 'Suya platter ₦3,000');
    expect(real.offer).toBe('Suya platter ₦3,000');
    expect(real.instagramCaption).toContain('On now: Suya platter ₦3,000.');
    expect(getOpeningCampaign(biz, 'Suya platter ₦3,000').posterHeadline).toBe('OPEN NOW — Suya platter ₦3,000');
  });

  it('one-click campaign includes an open headline and hashtags', () => {
    const campaign = getOpeningCampaign(biz);
    expect(campaign.title).toContain('Meat Club');
    expect(campaign.flyerHeadline).toContain('OPEN');
    expect(campaign.hashtags.length).toBeGreaterThan(0);
  });

  it('notification copy is kind and business aware', () => {
    expect(getNotificationCopy('open', biz)).toContain('OPEN');
    expect(getNotificationCopy('live', biz)).toContain('LIVE');
    expect(getNotificationCopy('flash', biz)).toContain('FLASH');
  });
});

describe('businessStatus — persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('save/load round-trips a config with overrides', () => {
    const config = { ...defaultClockConfig(biz), manualOverride: 'closed' as const, streakDays: 12 };
    saveClockConfig(biz.id, config);
    const loaded = loadClockConfig(biz);
    expect(loaded.manualOverride).toBe('closed');
    expect(loaded.streakDays).toBe(12);
  });

  it('falls back to defaults when storage is empty', () => {
    const loaded = loadClockConfig(biz);
    expect(loaded.manualOverride).toBeNull();
    expect(loaded.autoHours.length).toBe(7);
  });
});

describe('closedSubLabel (10.5)', () => {
  const slot = { open: '08:00', close: '18:00', closed: false };
  const at = (h: number, m = 0) => new Date(2026, 11, 7, h, m);
  it('says when it opens, before opening time', () => {
    expect(closedSubLabel(slot, at(3, 40))).toBe('Opens at 8:00 AM');
  });
  it('says closed for the day only after closing time', () => {
    expect(closedSubLabel(slot, at(18, 5))).toBe('Closed for the day');
  });
  it('says closed for now when shut during hours, and closed today on a day off', () => {
    expect(closedSubLabel(slot, at(12))).toBe('Closed for now');
    expect(closedSubLabel({ ...slot, closed: true }, at(12))).toBe('Closed today');
  });
});
