/**
 * Search-engine crawlers, matched on the user agent. Shared by middleware.ts
 * (which decides who gets server-rendered HTML) and api/business/[slug].ts
 * (which answers search engines 503 + Retry-After while serving a saved copy,
 * so an outage never replaces an indexed profile with a thinner one).
 *
 * Spoofable, and that is fine: a spoofer gets the same public profile.
 */
export const SEARCH_CRAWLER =
  /(googlebot|bingbot|yandex|duckduckbot|baiduspider|applebot|slurp|google-inspectiontool|petalbot|ia_archiver|semrushbot|ahrefsbot|screaming frog|lighthouse|chrome-lighthouse|w3c_validator)/i;
