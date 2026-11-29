import { describe, expect, it } from 'vitest';
import {
  COLUMNS, STAGES, calendarWeeks, columnCounts, columnOf, conceptCode, conceptTitle, dayLabel, isOverdue, isStage, lagosDay,
} from './contentCommandCentre';

describe('stages and columns', () => {
  it('has the 14 statuses from the brief, in workflow order', () => {
    expect(STAGES).toHaveLength(14);
    expect(STAGES[0]).toBe('idea');
    expect(STAGES[STAGES.length - 1]).toBe('analysis_complete');
  });

  it('puts every stage in exactly one board column', () => {
    const all = COLUMNS.flatMap((c) => [...c.stages]);
    expect(all.sort()).toEqual([...STAGES].sort());
    expect(columnOf('production_ready')).toBe('shoot');
    expect(columnOf('business_approval')).toBe('edit');
  });

  it('recognises stage strings', () => {
    expect(isStage('editing')).toBe(true);
    expect(isStage('EDITING')).toBe(false);
    expect(isStage(null)).toBe(false);
  });

  it('counts by column', () => {
    const c = columnCounts(['idea', 'concept_approved', 'production_ready', 'published']);
    expect(c.find((x) => x.column === 'plan')?.count).toBe(2);
    expect(c.find((x) => x.column === 'out')?.count).toBe(1);
  });
});

describe('lagosDay', () => {
  it('uses Lagos time, not UTC: 23:30 UTC is already the next day in Lagos', () => {
    expect(lagosDay('2026-11-30T23:30:00Z')).toBe('2026-12-01');
    expect(lagosDay('2026-11-30T22:30:00Z')).toBe('2026-11-30');
  });
});

describe('isOverdue', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  it('is overdue when the deadline day has passed and work is not out', () => {
    expect(isOverdue('production_ready', '2026-11-30', now)).toBe(true);
  });
  it('is not overdue on the deadline day itself', () => {
    expect(isOverdue('recording', '2026-12-02', now)).toBe(false);
  });
  it('is never overdue once scheduled or later, or with no deadline', () => {
    expect(isOverdue('scheduled', '2026-11-01', now)).toBe(false);
    expect(isOverdue('published', '2026-11-01', now)).toBe(false);
    expect(isOverdue('idea', null, now)).toBe(false);
  });
  it('judges the deadline by the Lagos day', () => {
    // 23:30 UTC on 1 Dec is already 2 Dec in Lagos, so a 1 Dec deadline has passed.
    expect(isOverdue('editing', '2026-12-01', new Date('2026-12-01T23:30:00Z'))).toBe(true);
  });
});

describe('concept title and code', () => {
  it('reads the title from the review note, through each note shape', () => {
    expect(conceptTitle('CC-W01-MON: Meet the NowOpen Guy. Needs filming; no media yet.')).toBe('Meet the NowOpen Guy');
    expect(conceptTitle('CC-W02-TUE: 3 marketing mistakes costing businesses customers. Needs filming; no media yet. Moved to Sat 5 Dec: x.'))
      .toBe('3 marketing mistakes costing businesses customers');
    expect(conceptTitle('CC-W01-THU: Your business is good. But can people find you?. Needs filming; no media yet.'))
      .toBe('Your business is good. But can people find you?');
  });
  it('falls back when there is no concept note', () => {
    expect(conceptTitle(null, 'Hook line')).toBe('Hook line');
    expect(conceptTitle('Daily Reel 18:00')).toBe('Untitled');
  });
  it('reads the code from the evidence', () => {
    expect(conceptCode('Content Command Centre concept CC-W03-FRI (120-day production sheet, 2026-11-28).')).toBe('CC-W03-FRI');
    expect(conceptCode('Something else')).toBeNull();
  });
});

describe('calendarWeeks', () => {
  it('groups by week then Lagos day, sorted, with unscheduled kept', () => {
    const items = [
      { id: 'b', plannedAt: '2026-12-02T17:00:00Z', weekNo: 1 },
      { id: 'a', plannedAt: '2026-12-01T17:00:00Z', weekNo: 1 },
      { id: 'c', plannedAt: '2026-12-07T17:00:00Z', weekNo: 2 },
      { id: 'd', plannedAt: null, weekNo: null },
    ];
    const w = calendarWeeks(items);
    expect(w.map((x) => x.week)).toEqual([0, 1, 2]);
    expect(w[0].days[0].day).toBe('unscheduled');
    expect(w[1].days.map((d) => d.day)).toEqual(['2026-12-01', '2026-12-02']);
    expect(w[1].days[0].items[0].id).toBe('a');
  });
});

describe('dayLabel', () => {
  it('formats a Lagos day without shifting it', () => {
    expect(dayLabel('2026-12-01')).toBe('Tue 1 Dec');
    expect(dayLabel('unscheduled')).toBe('Not scheduled');
  });
});
