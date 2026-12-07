/**
 * The one NowOpen brand gradient (Premium refinement rank 8, 2026-12-07).
 *
 * It used to be a six-stop spectrum (navy, violet, plum, rust, amber, green)
 * copied as a literal into seven places. Behind white text it fought every
 * card colour on the page. This keeps its first two stops, the deep navy and
 * the violet, and adds the brand's own darkest blue between them: one
 * controlled, dark field that holds white text at well over 7:1 everywhere.
 *
 * Use it for at most one large band per page. Previous value, for reference:
 * linear-gradient(135deg, #1e3a5f 0%, #4c1d95 20%, #831843 40%, #9a3412 60%,
 * #92400e 80%, #166534 100%).
 *
 * Studio, Create and video exports keep their own palettes: changing this does
 * not change anything a business has already designed.
 */
export const NOWOPEN_GRADIENT =
  'linear-gradient(135deg, #172554 0%, #1e3a5f 45%, #4c1d95 100%)';

/** The same field as a tint over hero video: dark enough to steady the headline. */
export const NOWOPEN_VIDEO_TINT =
  'linear-gradient(135deg, rgba(23,37,84,0.35) 0%, rgba(30,58,95,0.25) 45%, rgba(76,29,149,0.25) 100%)';
