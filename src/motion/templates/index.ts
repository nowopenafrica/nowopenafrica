// The template bank. Each entry is a code-defined template that renders in the
// browser (see ../engine.ts). Add new templates here; scripts/motion/build.mjs
// checks every one against the catalogue and seeds it into motion_templates.
import type { MotionTemplate } from '../engine.ts';
import { openingDay } from './openingDay.ts';
import { flashSale } from './flashSale.ts';
import { eventCountdown } from './eventCountdown.ts';
import { churchService } from './churchService.ts';
import { digitalBillboard } from './digitalBillboard.ts';
import { lowerThird } from './lowerThird.ts';
import { logoSting } from './logoSting.ts';
import { birthday } from './birthday.ts';
import { menuBoard } from './menuBoard.ts';
import { quotePost } from './quotePost.ts';
import { channelIntro } from './channelIntro.ts';
import { followOutro } from './followOutro.ts';
import { weddingInvitation } from './weddingInvitation.ts';
import { propertyListing } from './propertyListing.ts';
import { productSpotlight } from './productSpotlight.ts';
import { videoPromoAd } from './videoPromoAd.ts';
import { captionedVideo } from './captionedVideo.ts';
import { videoTestimonial } from './videoTestimonial.ts';
import { eventHighlights } from './eventHighlights.ts';
import { deviceDemo } from './deviceDemo.ts';
import { newsUpdate } from './newsUpdate.ts';

export const TEMPLATES: MotionTemplate[] = [
  openingDay,
  flashSale,
  productSpotlight,
  channelIntro,
  followOutro,
  eventCountdown,
  churchService,
  birthday,
  weddingInvitation,
  propertyListing,
  quotePost,
  digitalBillboard,
  menuBoard,
  logoSting,
  lowerThird,
  // Video templates: built around the customer's own clip, four sizes each.
  videoPromoAd,
  captionedVideo,
  videoTestimonial,
  eventHighlights,
  deviceDemo,
  newsUpdate,
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);

/** Templates built for, or also fitting, a catalogue deliverable. */
export const templatesFor = (deliverableId: string) =>
  TEMPLATES.filter((t) => t.deliverableId === deliverableId || t.alsoFits.includes(deliverableId));
