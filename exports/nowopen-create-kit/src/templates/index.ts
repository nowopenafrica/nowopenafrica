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
import { videoCollage } from './videoCollage.ts';
import { splitScreen } from './splitScreen.ts';
import { beforeAfter } from './beforeAfter.ts';
import { pipVideo } from './pipVideo.ts';
import { clipMontage } from './clipMontage.ts';
import { companyProfile } from './companyProfile.ts';
import { serviceShowcase } from './serviceShowcase.ts';
import { impactStats } from './impactStats.ts';
import { productCommercial } from './productCommercial.ts';
import { hiringVideo } from './hiringVideo.ts';
import { brandIdent } from './brandIdent.ts';
import { howItWorks } from './howItWorks.ts';
import { youtubeEndScreen } from './youtubeEndScreen.ts';
import { corporateAnnouncement } from './corporateAnnouncement.ts';
import { eventPromo } from './eventPromo.ts';
import { restaurantAd } from './restaurantAd.ts';
import { propertyShowcase } from './propertyShowcase.ts';
import { salonAd } from './salonAd.ts';
import { carDealerAd } from './carDealerAd.ts';
import { hotelTravelAd } from './hotelTravelAd.ts';
import { schoolAdmissions } from './schoolAdmissions.ts';
import { fundraisingAd } from './fundraisingAd.ts';
import { fashionDrop } from './fashionDrop.ts';
import { productCallouts } from './productCallouts.ts';
import { productCompare } from './productCompare.ts';
import { shopCatalogue } from './shopCatalogue.ts';
import { limitedOffer } from './limitedOffer.ts';
import { polaroidCollage } from './polaroidCollage.ts';
import { filmstripCollage } from './filmstripCollage.ts';
import { retailDeals } from './retailDeals.ts';
import { skincareAd } from './skincareAd.ts';
import { appLaunch } from './appLaunch.ts';
import { healthAwareness } from './healthAwareness.ts';
import { speakerLineup } from './speakerLineup.ts';
import { eventProgramme } from './eventProgramme.ts';
import { concertPromo } from './concertPromo.ts';
import { awardWinner } from './awardWinner.ts';
import { memorialTribute } from './memorialTribute.ts';
import { sermonSeries } from './sermonSeries.ts';
import { worshipLyrics } from './worshipLyrics.ts';
import { bibleVerse } from './bibleVerse.ts';
import { serviceCountdown } from './serviceCountdown.ts';
import { agentIntro } from './agentIntro.ts';
import { developmentProject } from './developmentProject.ts';
import { locationMap } from './locationMap.ts';
import { weddingOpener } from './weddingOpener.ts';
import { weddingSlideshow } from './weddingSlideshow.ts';
import { saveTheDate } from './saveTheDate.ts';
import { anniversary } from './anniversary.ts';
import { birthdayWishes } from './birthdayWishes.ts';
import { birthdayYears } from './birthdayYears.ts';
import { partyInvite } from './partyInvite.ts';
import { grandOpening } from './grandOpening.ts';
import { chefIntro } from './chefIntro.ts';
import { recipeSteps } from './recipeSteps.ts';
import { signatureDish } from './signatureDish.ts';
import { privateDining } from './privateDining.ts';
import { graduation } from './graduation.ts';
import { courseIntro } from './courseIntro.ts';
import { lessonOpener } from './lessonOpener.ts';
import { salonMenu } from './salonMenu.ts';
import { makeupOpener } from './makeupOpener.ts';
import { salonIdent } from './salonIdent.ts';
import { fashionLookbook } from './fashionLookbook.ts';
import { fashionSale } from './fashionSale.ts';
import { fashionMontage } from './fashionMontage.ts';
import { productReveal } from './productReveal.ts';
import { productSlideshow } from './productSlideshow.ts';
import { serviceExplainer } from './serviceExplainer.ts';
import { chatPromo } from './chatPromo.ts';

import { clinicServices } from './clinicServices.ts';
import { hospitalScreen } from './hospitalScreen.ts';
import { doctorProfile } from './doctorProfile.ts';
import { healthTips } from './healthTips.ts';
import { gymPromo } from './gymPromo.ts';
import { classTimetable } from './classTimetable.ts';
import { workoutOfDay } from './workoutOfDay.ts';
import { fitnessChallenge } from './fitnessChallenge.ts';
import { churchAnnouncements } from './churchAnnouncements.ts';
import { churchEventInvite } from './churchEventInvite.ts';
import { worshipLoop } from './worshipLoop.ts';
import { testimonyVideo } from './testimonyVideo.ts';
import { hotelRooms } from './hotelRooms.ts';
import { hotelOffer } from './hotelOffer.ts';
import { hotelLobby } from './hotelLobby.ts';
import { hotelReviews } from './hotelReviews.ts';
import { travelItinerary } from './travelItinerary.ts';
import { destinationMap } from './destinationMap.ts';
import { travelPackage } from './travelPackage.ts';
import { culturalTourism } from './culturalTourism.ts';
import { deliverySteps } from './deliverySteps.ts';
import { logisticsPromo } from './logisticsPromo.ts';
import { deliveryCoverage } from './deliveryCoverage.ts';
import { logisticsStats } from './logisticsStats.ts';
import { departureBoard } from './departureBoard.ts';
import { AD_TEMPLATES } from '../ads/index.ts';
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
  // Multi-clip video templates: collages, split screens and montages.
  videoCollage,
  splitScreen,
  beforeAfter,
  pipVideo,
  clipMontage,
  // Landscape business and brand videos.
  companyProfile,
  serviceShowcase,
  impactStats,
  productCommercial,
  hiringVideo,
  brandIdent,
  howItWorks,
  corporateAnnouncement,
  eventPromo,
  youtubeEndScreen,
  // Industry advertising: food, property, beauty, cars, travel, schools, causes, fashion.
  restaurantAd,
  propertyShowcase,
  salonAd,
  carDealerAd,
  hotelTravelAd,
  schoolAdmissions,
  fundraisingAd,
  fashionDrop,
  // Product showcase and e-commerce ads.
  productCallouts,
  productCompare,
  shopCatalogue,
  limitedOffer,
  // Photo and clip collages.
  polaroidCollage,
  filmstripCollage,
  // More industry ads: retail screens, beauty, apps, health.
  retailDeals,
  skincareAd,
  appLaunch,
  healthAwareness,
  // Events and celebrations.
  speakerLineup,
  eventProgramme,
  concertPromo,
  awardWinner,
  memorialTribute,
  // Church.
  sermonSeries,
  worshipLyrics,
  bibleVerse,
  serviceCountdown,
  // Real estate.
  agentIntro,
  developmentProject,
  locationMap,
  // Weddings.
  weddingOpener,
  weddingSlideshow,
  saveTheDate,
  anniversary,
  // Birthdays.
  birthdayWishes,
  birthdayYears,
  partyInvite,
  // Restaurants.
  grandOpening,
  chefIntro,
  recipeSteps,
  signatureDish,
  privateDining,
  // Schools.
  graduation,
  courseIntro,
  lessonOpener,
  // Salons and beauty.
  salonMenu,
  makeupOpener,
  salonIdent,
  // Fashion.
  fashionLookbook,
  fashionSale,
  fashionMontage,
  // Products.
  productReveal,
  productSlideshow,
  // Services.
  serviceExplainer,
  chatPromo,
  // Healthcare.
  clinicServices,
  hospitalScreen,
  doctorProfile,
  healthTips,
  // Gyms and fitness.
  gymPromo,
  classTimetable,
  workoutOfDay,
  fitnessChallenge,
  // Church (more).
  churchAnnouncements,
  churchEventInvite,
  worshipLoop,
  testimonyVideo,
  // Hotels.
  hotelRooms,
  hotelOffer,
  hotelLobby,
  hotelReviews,
  // Travel.
  travelItinerary,
  destinationMap,
  travelPackage,
  culturalTourism,
  // Logistics and transport.
  deliverySteps,
  logisticsPromo,
  deliveryCoverage,
  logisticsStats,
  departureBoard,
  // Launch campaigns: ten layouts for each of ten industries (src/motion/ads).
  ...AD_TEMPLATES,
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);

/** Templates built for, or also fitting, a catalogue deliverable. */
export const templatesFor = (deliverableId: string) =>
  TEMPLATES.filter((t) => t.deliverableId === deliverableId || t.alsoFits.includes(deliverableId));
