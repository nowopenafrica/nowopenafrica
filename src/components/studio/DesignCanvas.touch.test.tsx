import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignPage, TextObject } from '../../lib/studio/designDocument';
import DesignCanvas from './DesignCanvas';

vi.mock('../../lib/supabase', () => ({ supabase: { storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: p } }) }) } } }));

/* A 400 by 800 page drawn at its own size, so page pixels are screen pixels. */
const text = (id: string, y: number, h: number): TextObject => ({
  id, type: 'text', name: id, x: 0.25, y: y / 800, w: 0.5, h: h / 800, rotation: 0, opacity: 1, locked: false, visible: true,
  text: id, font: 'sans', size: 0.03, weight: 400, color: '#000000', align: 'left',
} as unknown as TextObject);
const start = { id: 'p', name: 'Page', width: 400, height: 800, background: '#ffffff', objects: [text('small', 400, 12), text('big', 100, 80)] } as unknown as DesignPage;

const seen = { page: start, edit: null as string | null, selected: [] as string[] };
const calls = { start: vi.fn(), commit: vi.fn() };
function Desk() {
  const [page, setPage] = useState(start);
  const [picked, setPicked] = useState<{ ids: string[]; scope: string | null }>({ ids: [], scope: null });
  const [edit, setEdit] = useState<string | null>(null);
  Object.assign(seen, { page, edit, selected: picked.ids });
  return (
    <DesignCanvas page={page} selectedIds={picked.ids} scope={picked.scope} onSelect={(ids, scope) => setPicked({ ids, scope })} onChange={setPage}
      onGestureStart={calls.start} onCommit={calls.commit} onGestureCancel={() => setPage(start)} accent="#16a34a" editingId={edit} onEdit={setEdit}
      croppingId={null} onCrop={() => {}} snap={false} grid={0} margins={false} lockRatio={false} />
  );
}
const finger = (x: number, y: number, n = 1) => ({ clientX: x, clientY: y, pointerId: n, pointerType: 'touch', isPrimary: n === 1, button: 0 });
const desk = () => screen.getByTestId('design-canvas');
const tap = (x: number, y: number) => { fireEvent.pointerDown(desk(), finger(x, y)); fireEvent.pointerUp(desk(), finger(x, y)); };
const top = (id: string) => Math.round(seen.page.objects.find((o) => o.id === id)!.y * 800);

beforeEach(() => {
  calls.start.mockClear(); calls.commit.mockClear();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, x: 0, y: 0, width: 400, height: 800, right: 400, bottom: 800, toJSON: () => ({}) });
  render(<Desk />);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('fingers on the design', () => {
  it('puts the design and the selection back when a second finger lands', () => {
    fireEvent.pointerDown(desk(), finger(200, 140));
    fireEvent.pointerMove(desk(), finger(200, 180));
    expect(top('big')).toBe(140);
    fireEvent.pointerDown(desk(), finger(300, 400, 2));
    fireEvent.pointerMove(desk(), finger(200, 220));
    fireEvent.pointerUp(desk(), finger(300, 400, 2));
    fireEvent.pointerUp(desk(), finger(200, 220));
    expect(top('big')).toBe(100);
    expect(seen.selected).toEqual([]);
    expect(calls.commit).not.toHaveBeenCalled();
  });

  it('puts the design back when the browser takes the finger for scrolling', () => {
    fireEvent.pointerDown(desk(), finger(200, 140));
    fireEvent.pointerMove(desk(), finger(200, 180));
    fireEvent.pointerCancel(desk(), finger(200, 180));
    expect(top('big')).toBe(100);
    expect(calls.commit).not.toHaveBeenCalled();
  });

  it('takes one undo step for a drag', () => {
    fireEvent.pointerDown(desk(), finger(200, 140));
    for (const y of [150, 160, 180]) fireEvent.pointerMove(desk(), finger(200, y));
    fireEvent.pointerUp(desk(), finger(200, 180));
    expect(top('big')).toBe(140);
    expect(calls.start).toHaveBeenCalledTimes(1);
    expect(calls.commit).toHaveBeenCalledTimes(1);
  });

  it('drags a small selected thing by the space beside it', () => {
    tap(200, 406);
    expect(seen.selected).toEqual(['small']);
    fireEvent.pointerDown(desk(), finger(200, 424));
    fireEvent.pointerMove(desk(), finger(200, 474));
    fireEvent.pointerUp(desk(), finger(200, 474));
    expect(top('small')).toBe(450);
  });

  it('lets go when the space beside a small thing is only tapped', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
    tap(200, 406);
    now.mockReturnValue(11_000);
    tap(200, 424);
    expect(seen.selected).toEqual([]);
  });

  it('picks what is under a handle that is only tapped', () => {
    tap(200, 406);
    const handle = screen.getByLabelText('Resize from n');
    fireEvent.pointerDown(handle, finger(200, 140));
    fireEvent.pointerUp(desk(), finger(200, 140));
    expect(seen.selected).toEqual(['big']);
    expect(calls.start).not.toHaveBeenCalled();
  });

  it('opens the words that were double-tapped, once, without the browser reporting a double click', () => {
    tap(200, 406);
    tap(202, 421);
    expect(seen.edit).toBe('small');
  });

  it('does not take two slow taps for a double tap', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
    tap(200, 140);
    now.mockReturnValue(11_000);
    tap(200, 140);
    expect(seen.edit).toBeNull();
  });
});
