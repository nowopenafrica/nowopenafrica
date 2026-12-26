import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { blankVideoDocument } from '../../lib/studio/videoDocument';
import type { SpeechResult } from '../../lib/studio/speechCaptions';
import { CaptionsPanel, type EditorApi } from './ToolPanels';

vi.mock('../../lib/supabase', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
const speech = vi.hoisted(() => ({ status: vi.fn(), hear: vi.fn() }));
vi.mock('../../lib/studio/speechCaptions', async (real) => ({ ...(await real<object>()), speechStatus: speech.status, hearSpeech: speech.hear }));

const api = (over: Partial<EditorApi> = {}) => ({ doc: blankVideoDocument(), selected: [], clip: null, playhead: { ms: 0 }, busy: false, signedIn: true, urlFor: (p: string) => p, edit: vi.fn(), say: vi.fn(), ...over }) as unknown as EditorApi;
const words = [{ text: 'Now', startMs: 0, endMs: 300 }, { text: 'open.', startMs: 300, endMs: 700 }];
const button = () => screen.findByRole('button', { name: 'Make captions from speech' });
beforeEach(() => { speech.status.mockReset().mockResolvedValue({ configured: true, runsPerDay: 5, runsLeft: 4 }); speech.hear.mockReset(); });

describe('captions from speech', () => {
  it('offers no button that cannot work: switched off, unreachable or signed out', async () => {
    for (const s of [null, { configured: false, runsPerDay: 5 }]) {
      speech.status.mockResolvedValue(s);
      const { unmount } = render(<CaptionsPanel ed={api()} />);
      expect(await screen.findByTestId('speech-off')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Make captions from speech' })).toBeNull();
      unmount();
    }
    speech.status.mockResolvedValue({ configured: true, runsPerDay: 5 });
    render(<CaptionsPanel ed={api({ signedIn: false })} />);
    expect(await screen.findByText(/Sign in to have captions/)).toBeInTheDocument();
  });
  it('puts the captions into the video as it is when the answer arrives', async () => {
    let answer: (r: SpeechResult) => void = () => undefined;
    speech.hear.mockReturnValue(new Promise((r) => { answer = r; }));
    const [before, after] = [api(), api()];
    const { rerender } = render(<CaptionsPanel ed={before} />);
    fireEvent.click(await button());
    rerender(<CaptionsPanel ed={after} />);
    await act(async () => answer({ ok: true, words, language: 'english', runsLeft: 3 }));
    expect(before.edit).not.toHaveBeenCalled();
    expect(after.edit).toHaveBeenCalledTimes(1);
    expect(after.say).toHaveBeenCalledWith(expect.stringMatching(/^1 caption added/));
    expect(screen.getByText(/3 left today/)).toBeInTheDocument();
  });
  it('says what went wrong, changes nothing, and shows the true number left', async () => {
    speech.hear.mockResolvedValue({ ok: false, message: 'That sound is silent.' });
    const ed = api();
    render(<CaptionsPanel ed={ed} />);
    speech.status.mockResolvedValue({ configured: true, runsPerDay: 5, runsLeft: 0 });
    fireEvent.click(await button());
    expect(await screen.findByRole('alert')).toHaveTextContent('That sound is silent.');
    expect(ed.edit).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make captions from speech' })).toBeDisabled());
  });
  it('says so when nobody speaks', async () => {
    speech.hear.mockResolvedValue({ ok: true, words: [], language: null, runsLeft: 2 });
    render(<CaptionsPanel ed={api()} />);
    fireEvent.click(await button());
    expect(await screen.findByRole('alert')).toHaveTextContent(/No speech was heard/);
  });
});
