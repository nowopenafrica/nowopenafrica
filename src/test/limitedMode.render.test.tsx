import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import OpeningHoursPanel from '../components/OpeningHoursPanel';
import LimitedModeBanner, { LIMITED_MODE_MESSAGE } from '../components/LimitedModeBanner';
import { recordBackendSignal, resetServiceStatusForTests } from '../lib/serviceStatus';

const HOURS = 'Mon-Fri: 9AM-5PM';

describe('limited mode on the page', () => {
  beforeEach(() => resetServiceStatusForTests());

  it('a saved copy shows the week but never "Open now" or "Closed"', () => {
    // Weekend rows say "Closed" as part of the week; the live line is the one
    // that adds "· Opens …" / "· Closes …" and "Open now".
    const { container } = render(<OpeningHoursPanel hours={HOURS} showLiveState={false} />);
    expect(screen.getByText('Opening hours')).toBeTruthy();
    expect(screen.queryByText('Open now')).toBeNull();
    expect(container.textContent).not.toMatch(/· (Opens|Closes)/);
  });

  it('a live profile still shows the live line', () => {
    const { container } = render(<OpeningHoursPanel hours={HOURS} />);
    expect(container.textContent).toMatch(/· (Opens|Closes)/);
  });

  it('the panel repeats the page status rather than contradicting it', () => {
    render(
      <OpeningHoursPanel
        hours="Open 24/7"
        state={{ kind: 'closed', label: 'Closed', detail: 'Closed for Christmas Day' }}
      />,
    );
    expect(screen.queryByText('Open now')).toBeNull();
    expect(screen.getByText('· Closed for Christmas Day')).toBeTruthy();
  });

  it('the banner appears only once the backend is known to be failing', () => {
    render(<LimitedModeBanner />);
    expect(screen.queryByText(LIMITED_MODE_MESSAGE)).toBeNull();
    act(() => recordBackendSignal('restricted'));
    expect(screen.getByText(LIMITED_MODE_MESSAGE)).toBeTruthy();
    act(() => recordBackendSignal('ok'));
    expect(screen.queryByText(LIMITED_MODE_MESSAGE)).toBeNull();
  });
});
