// Magnific (formerly Freepik) stock search: the pure half of the
// creative-assets edge function. Request building, response trimming and error
// mapping live here so they are typechecked with _shared and tested in vitest;
// the function itself only adds the key, the network and the rate limit.
//
// Source: docs.magnific.com, read 2026-12-07.
//   Base   https://api.magnific.com      header  x-magnific-api-key
//   GET /v1/resources  photos, vectors, PSD    (title, licenses[].type)
//   GET /v1/icons      icons                   (name, free_svg)
//   GET /v1/videos     stock video, term required (name, premium)
//
// STAGE 01a IS SEARCH AND PREVIEW ONLY. Nothing here downloads a file. The
// licence question (Terms §8.1: a User may not "authorize any third parties to
// use the Magnific Content") is open, so placing an asset in a customer's
// design is not built. See docs/create-studio-upgrade/STAGE-0-AUDIT-2026-12-07.md.

export const MAGNIFIC_BASE = "https://api.magnific.com";

export const STOCK_KINDS = ["photo", "vector", "psd", "icon", "video"] as const;
export type StockKind = (typeof STOCK_KINDS)[number];

export const STOCK_ORIENTATIONS = ["landscape", "portrait", "square"] as const;
export type StockOrientation = (typeof STOCK_ORIENTATIONS)[number];

/** The colour filter values /v1/resources accepts. */
export const STOCK_COLOURS = [
  "black", "blue", "gray", "green", "orange", "red", "white", "yellow", "purple", "cyan", "pink",
] as const;
export type StockColour = (typeof STOCK_COLOURS)[number];

/** free = only freemium content; all = free and premium. Premium-only is not offered. */
export type StockLicenceFilter = "free" | "all";

export interface StockSearch {
  kind: StockKind;
  term: string;
  page: number;
  orientation?: StockOrientation;
  colour?: StockColour;
  licence: StockLicenceFilter;
}

/** One result, trimmed to what the picker shows. */
export interface StockAsset {
  provider: "magnific";
  id: string;
  kind: StockKind;
  title: string;
  /** Thumbnail to show in the grid. */
  previewUrl: string;
  previewWidth: number | null;
  previewHeight: number | null;
  /** Short moving preview, videos only. */
  motionPreviewUrl: string | null;
  /** The asset's page on the provider's site: where licence and download live. */
  pageUrl: string | null;
  premium: boolean;
  creatorName: string | null;
  creatorUrl: string | null;
  /** Licence page the provider links for this asset, when it gives one. */
  licenceUrl: string | null;
  /** Video length in seconds. */
  durationSeconds: number | null;
}

export interface StockPage {
  assets: StockAsset[];
  page: number;
  lastPage: number;
  total: number;
}

export type StockFailure =
  | "not_configured"
  | "disabled"
  | "auth"
  | "rate_limited"
  | "quota"
  | "bad_request"
  | "unavailable";

export const PAGE_SIZE = 24;
const MAX_TERM = 120;
const MAX_PAGE = 100;

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/**
 * Validate a request body from the browser. Returns null for anything that is
 * not a well-formed search, so the function answers 400 without calling the
 * provider.
 */
export function parseSearch(body: unknown): StockSearch | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (!isOneOf(STOCK_KINDS, b.kind)) return null;
  const term = typeof b.term === "string" ? b.term.replace(/\s+/g, " ").trim().slice(0, MAX_TERM) : "";
  // Videos need a term; an empty search on the others returns the provider's
  // front page, which is useful as a starting point.
  if (b.kind === "video" && !term) return null;
  const pageNum = Math.floor(Number(b.page ?? 1));
  const page = Number.isFinite(pageNum) ? Math.min(MAX_PAGE, Math.max(1, pageNum)) : 1;
  return {
    kind: b.kind,
    term,
    page,
    orientation: isOneOf(STOCK_ORIENTATIONS, b.orientation) ? b.orientation : undefined,
    colour: isOneOf(STOCK_COLOURS, b.colour) ? b.colour : undefined,
    licence: b.licence === "all" ? "all" : "free",
  };
}

/** Cache key: the same search from anyone returns the same public results. */
export function searchKey(s: StockSearch): string {
  return [s.kind, s.term.toLowerCase(), s.page, s.orientation ?? "", s.colour ?? "", s.licence].join("|");
}

/** Path + query for the provider. The caller adds MAGNIFIC_BASE and the key. */
export function buildSearchPath(s: StockSearch): string {
  const p = new URLSearchParams();
  if (s.term) p.set("term", s.term);
  p.set("page", String(s.page));
  p.set("order", "relevance");

  if (s.kind === "icon") {
    p.set("per_page", String(PAGE_SIZE));
    p.set("thumbnail_size", "256");
    if (s.licence === "free") p.set("filters[free_svg]", "free");
    return `/v1/icons?${p}`;
  }

  if (s.kind === "video") {
    // /v1/videos takes no page-size parameter; the provider decides.
    if (s.licence === "free") p.set("filters[license][free]", "1");
    const ratio = s.orientation === "landscape" ? "horizontal" : s.orientation === "portrait" ? "vertical" : s.orientation;
    if (ratio) p.set("filters[orientation][]", ratio);
    return `/v1/videos?${p}`;
  }

  p.set("limit", String(PAGE_SIZE));
  p.set(`filters[content_type][${s.kind}]`, "1");
  if (s.licence === "free") p.set("filters[license][freemium]", "1");
  if (s.orientation) p.set(`filters[orientation][${s.orientation}]`, "1");
  if (s.colour) p.set("filters[color]", s.colour);
  return `/v1/resources?${p}`;
}

// --- Response trimming ------------------------------------------------------

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
/** Only https links reach the browser; anything else is dropped, not rewritten. */
const httpsUrl = (v: unknown): string | null => {
  const s = str(v);
  return s && /^https:\/\//i.test(s) ? s : null;
};

/** "WxH" → [w, h]. */
function sizeOf(v: unknown): [number | null, number | null] {
  const m = typeof v === "string" ? /^(\d+)x(\d+)$/.exec(v.trim()) : null;
  return m ? [Number(m[1]), Number(m[2])] : [null, null];
}

/** "HH:MM:SS" or a number → seconds. */
export function durationSeconds(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const parts = v.split(":").map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

function creator(a: Json): { creatorName: string | null; creatorUrl: string | null } {
  const author = obj(a.author);
  const slug = str(author.slug);
  return {
    creatorName: str(author.name),
    creatorUrl: slug ? `https://www.freepik.com/author/${encodeURIComponent(slug)}` : null,
  };
}

/** Largest thumbnail at or under 512px wide, else the first. */
function pickThumb(list: unknown[]): Json {
  const items = list.map(obj).filter((t) => httpsUrl(t.url));
  const fit = items.filter((t) => (num(t.width) ?? 0) <= 512).sort((x, y) => (num(y.width) ?? 0) - (num(x.width) ?? 0));
  return fit[0] ?? items[0] ?? {};
}

function trimResource(raw: unknown, kind: StockKind): StockAsset | null {
  const a = obj(raw);
  const id = num(a.id);
  const image = obj(a.image);
  const source = obj(image.source);
  const previewUrl = httpsUrl(source.url);
  if (id === null || !previewUrl) return null;
  const licences = arr(a.licenses).map(obj);
  // No licence entry at all counts as premium: never call something free
  // without the provider saying so.
  const free = licences.some((l) => l.type === "freemium");
  const premium = !free;
  const licence = licences.find((l) => l.type === (free ? "freemium" : "premium")) ?? licences[0] ?? {};
  const [w, h] = sizeOf(source.size);
  return {
    provider: "magnific",
    id: String(id),
    kind,
    title: str(a.title) ?? "Untitled",
    previewUrl,
    previewWidth: w,
    previewHeight: h,
    motionPreviewUrl: null,
    pageUrl: httpsUrl(a.url),
    premium,
    ...creator(a),
    licenceUrl: httpsUrl(licence.url),
    durationSeconds: null,
  };
}

function trimIcon(raw: unknown): StockAsset | null {
  const a = obj(raw);
  const id = num(a.id);
  const thumb = pickThumb(arr(a.thumbnails));
  const previewUrl = httpsUrl(thumb.url);
  if (id === null || !previewUrl) return null;
  const slug = str(a.slug);
  return {
    provider: "magnific",
    id: String(id),
    kind: "icon",
    title: str(a.name) ?? "Icon",
    previewUrl,
    previewWidth: num(thumb.width),
    previewHeight: num(thumb.height),
    motionPreviewUrl: null,
    pageUrl: slug ? `https://www.freepik.com/icon/${encodeURIComponent(slug)}_${id}` : null,
    // free_svg true = SVG free to download. Anything else is treated as premium.
    premium: a.free_svg !== true,
    ...creator(a),
    licenceUrl: null,
    durationSeconds: null,
  };
}

function trimVideo(raw: unknown): StockAsset | null {
  const a = obj(raw);
  const id = num(a.id);
  const thumb = pickThumb(arr(a.thumbnails));
  const preview = pickThumb(arr(a.previews));
  const previewUrl = httpsUrl(thumb.url);
  if (id === null || !previewUrl) return null;
  // The schema says 1/0, the example says true/false: accept both, and treat
  // a missing flag as premium.
  const premium = !(a.premium === 0 || a.premium === false);
  return {
    provider: "magnific",
    id: String(id),
    kind: "video",
    title: str(a.name) ?? "Video",
    previewUrl,
    previewWidth: num(thumb.width),
    previewHeight: num(thumb.height),
    motionPreviewUrl: httpsUrl(preview.url),
    pageUrl: httpsUrl(a.url),
    premium,
    ...creator(a),
    licenceUrl: null,
    durationSeconds: durationSeconds(a.duration),
  };
}

/** Provider JSON → the picker's page. Malformed items are dropped, never guessed at. */
export function trimResults(kind: StockKind, body: unknown, requestedPage: number): StockPage {
  const b = obj(body);
  const meta = obj(b.meta);
  const pagination = obj(meta.pagination);
  const trim = kind === "icon" ? trimIcon : kind === "video" ? trimVideo : (r: unknown) => trimResource(r, kind);
  const assets = arr(b.data).map(trim).filter((x): x is StockAsset => x !== null);
  const page = num(pagination.current_page ?? meta.current_page) ?? requestedPage;
  const lastPage = num(pagination.last_page ?? meta.last_page) ?? page;
  const total = num(pagination.total ?? meta.total) ?? assets.length;
  return { assets, page, lastPage: Math.min(lastPage, MAX_PAGE), total };
}

/** Provider HTTP status → a reason the editor can explain. */
export function failureFor(status: number): StockFailure {
  if (status === 401) return "auth";
  if (status === 403) return "auth";
  if (status === 429) return "rate_limited";
  if (status === 402) return "quota";
  if (status === 400 || status === 404 || status === 422) return "bad_request";
  return "unavailable";
}

// --- Settings ---------------------------------------------------------------

/** One row of creative_asset_providers, or the defaults when there is none. */
export interface ProviderSettings {
  searchEnabled: boolean;
  enabledKinds: StockKind[];
  showPremium: boolean;
}

/**
 * Defaults when the settings table or row is absent: search on, every kind,
 * premium hidden. Premium is hidden by default because nothing in 01a lets a
 * customer use one, and a grid of things they cannot have is noise.
 */
export const DEFAULT_SETTINGS: ProviderSettings = {
  searchEnabled: true,
  enabledKinds: [...STOCK_KINDS],
  showPremium: false,
};

export function readSettings(row: unknown): ProviderSettings {
  if (!row || typeof row !== "object") return DEFAULT_SETTINGS;
  const r = row as Json;
  const kinds = arr(r.enabled_kinds).filter((k): k is StockKind => isOneOf(STOCK_KINDS, k));
  return {
    searchEnabled: r.search_enabled !== false,
    enabledKinds: Array.isArray(r.enabled_kinds) ? kinds : DEFAULT_SETTINGS.enabledKinds,
    showPremium: r.show_premium === true,
  };
}
