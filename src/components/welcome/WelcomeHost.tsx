import { Suspense, lazy, useEffect, useState } from 'react';

import { OPEN_JOURNEYS_EVENT, START_TOUR_EVENT } from './tourEvents';

const GuidedTour = lazy(() => import('./GuidedTour'));
const JourneySelector = lazy(() => import('./JourneySelector'));

/**
 * Mounted once in App. Renders nothing, and downloads nothing, until someone
 * asks for the tour or the journey selector. Nothing here ever opens itself.
 */
export default function WelcomeHost() {
  const [tour, setTour] = useState(false);
  const [selector, setSelector] = useState(false);

  useEffect(() => {
    const onTour = () => { setSelector(false); setTour(true); };
    const onSelector = () => { setTour(false); setSelector(true); };
    window.addEventListener(START_TOUR_EVENT, onTour);
    window.addEventListener(OPEN_JOURNEYS_EVENT, onSelector);
    return () => {
      window.removeEventListener(START_TOUR_EVENT, onTour);
      window.removeEventListener(OPEN_JOURNEYS_EVENT, onSelector);
    };
  }, []);

  if (!tour && !selector) return null;
  return (
    <Suspense fallback={null}>
      {tour && <GuidedTour onEnd={() => setTour(false)} />}
      {selector && <JourneySelector onClose={() => setSelector(false)} />}
    </Suspense>
  );
}
