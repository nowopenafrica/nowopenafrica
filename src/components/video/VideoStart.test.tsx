import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Every list request waits here until the test answers it. */
const waiting: { deleted: boolean; answer: (titles: string[]) => void }[] = [];
const updates: unknown[] = [];
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
const user = { id: 'me' };
vi.mock('../../lib/supabase', () => {
  const list = (deleted: boolean) => new Promise((done) => {
    waiting.push({ deleted, answer: (titles) => done({ data: titles.map((title) => ({ id: title, title, updated_at: '2026-12-26T00:00:00Z' })), error: null }) });
  });
  const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, not: () => list(true), is: () => list(false), update: (v: unknown) => { updates.push(v); return { eq: () => Promise.resolve({ error: null }) }; } };
  return { supabase: { from: () => q } };
});

import { YourVideos } from './VideoStart';

const answer = (i: number, titles: string[]) => act(async () => { waiting[i].answer(titles); });
beforeEach(() => { waiting.length = 0; updates.length = 0; });

describe('your videos', () => {
  it('never shows one list under the other list’s buttons', async () => {
    render(<MemoryRouter><YourVideos /></MemoryRouter>);
    await answer(0, ['Shop advert']);
    expect(screen.getByLabelText('Delete Shop advert')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Deleted videos'));
    expect(screen.queryByText('Restore')).toBeNull();
    await answer(1, ['Old advert']);
    expect(screen.getByText('Restore')).toBeInTheDocument();
    expect(screen.queryByText('Shop advert')).toBeNull();
  });
  it('ignores a slow answer for the list that was left', async () => {
    render(<MemoryRouter><YourVideos /></MemoryRouter>);
    fireEvent.click(screen.getByText('Deleted videos'));
    await answer(1, ['Old advert']);
    await answer(0, ['Shop advert']);
    expect(screen.getByText('Old advert')).toBeInTheDocument();
    expect(screen.queryByText('Shop advert')).toBeNull();
  });
  it('asks again after a restore', async () => {
    render(<MemoryRouter><YourVideos /></MemoryRouter>);
    fireEvent.click(screen.getByText('Deleted videos'));
    await answer(1, ['Old advert']);
    await act(async () => { fireEvent.click(screen.getByText('Restore')); });
    expect(updates).toEqual([{ archived_at: null }]);
    await answer(2, []);
    expect(screen.getByText('Nothing deleted.')).toBeInTheDocument();
  });
});
