// Pictures and videos behind a link, for the AI Business Builder. No I/O: what
// counts as a usable picture on a page is decided and tested here.

export type MediaKind = "image" | "video" | "embed";
export interface FoundMedia {
  kind: MediaKind;
  /** The file, or for an embed the post's own page. */
  url: string;
  /** Something to show in the grid, when it is not the file itself. */
  thumb: string | null;
  alt: string;
  hint: "logo" | "cover" | null;
}

export const MAX_FOUND = 80;
export const MAX_PICTURE_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const safeChar = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");

function attrsOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1].toLowerCase()] ??= decode(m[2] ?? m[3] ?? m[4] ?? "").trim();
  }
  return out;
}

/** The largest file in a srcset. Addresses may hold commas, so split on the size, not the comma. */
export function largestInSrcset(srcset: string): string | null {
  let best: string | null = null;
  let size = -1;
  for (const m of srcset.matchAll(/(\S+?)(?:\s+([\d.]+)([wx]))?\s*(?:,\s+|,$|$)/g)) {
    const n = m[2] ? Number(m[2]) * (m[3] === "x" ? 1000 : 1) : 0;
    if (m[1] && n > size) { best = m[1]; size = n; }
  }
  return best;
}

const pathOf = (url: string) => url.split(/[?#]/)[0];
export const isPictureLink = (url: string) => /\.(jpe?g|png|webp|gif|avif)$/i.test(pathOf(url));
export const isVideoLink = (url: string) => /\.(mp4|m4v|webm)$/i.test(pathOf(url));

/**
 * The canonical page of a post the site can play in the platform's own player,
 * or null. A Facebook or Instagram profile is not a post.
 */
export function embedLink(raw: string): string | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`); } catch { return null; }
  const h = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const seg = u.pathname.split("/").filter(Boolean);
  if (h === "youtube.com" || h === "youtube-nocookie.com" || h === "youtu.be") {
    const id = h === "youtu.be" ? seg[0] : u.searchParams.get("v") ?? (["shorts", "embed", "live", "v"].includes(seg[0]) ? seg[1] : "");
    return id && /^[\w-]{11}$/.test(id) && id !== "videoseries" ? `https://www.youtube.com/watch?v=${id}` : null;
  }
  if (h === "vimeo.com" || h === "player.vimeo.com") {
    const id = seg.find((s) => /^\d{5,}$/.test(s));
    return id ? `https://vimeo.com/${id}` : null;
  }
  if (h === "instagram.com") {
    const at = seg.findIndex((s) => /^(p|reels?|tv)$/.test(s));
    const code = at >= 0 ? seg[at + 1] : "";
    return code && /^[\w-]{5,40}$/.test(code) ? `https://www.instagram.com/${seg[at] === "p" ? "p" : "reel"}/${code}/` : null;
  }
  if (h === "tiktok.com") {
    return /^@[\w.-]+$/.test(seg[0] ?? "") && seg[1] === "video" && /^\d+$/.test(seg[2] ?? "") ? `https://www.tiktok.com/${seg[0]}/video/${seg[2]}` : null;
  }
  if (h === "facebook.com") {
    const v = u.searchParams.get("v");
    if (seg[0] === "watch" && v && /^\d+$/.test(v)) return `https://www.facebook.com/watch/?v=${v}`;
    const at = seg.findIndex((s) => s === "videos" || s === "reel");
    const id = at >= 0 ? seg.slice(at + 1).find((s) => /^\d+$/.test(s)) : "";
    return id ? `https://www.facebook.com/${seg.slice(0, at + 1).map(encodeURIComponent).join("/")}/${id}/` : null;
  }
  return null;
}

/** Only these play cleanly behind a page's title. */
export const embedCanCover = (url: string) => /^https:\/\/(www\.youtube\.com|vimeo\.com)\//.test(url);

/** A share page's address turned into the file behind it. */
export function directFile(raw: string): string {
  const s = raw.trim();
  const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  if (h === "drive.google.com") {
    const id = u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get("id");
    if (id) return `https://drive.google.com/uc?export=download&id=${id}`;
  }
  if (h === "dropbox.com") { u.searchParams.delete("dl"); u.searchParams.set("raw", "1"); }
  return u.toString();
}

/** Counters, share buttons and the like. */
const JUNK = /(?:pixel|spacer|blank|loading|loader|placeholder|sprite|captcha|gravatar|emoji|badge|payment|visa|mastercard|paypal|flag[s_-]|facebook|twitter|whatsapp|linkedin|tiktok|googletagmanager|google-analytics|doubleclick)/i;
const SMALL = 100;

/** Each stretch from `open` to its `close`, in one pass: a page that never closes its tags must not stall us. */
function stretches(html: string, open: RegExp, close: string): string[] {
  return html.split(open).slice(1).map((s) => { const end = s.toLowerCase().indexOf(close); return end < 0 ? s.slice(0, 5000) : s.slice(0, end); });
}
function without(html: string, open: RegExp, close: string): string {
  const [first, ...rest] = html.split(open);
  return first + rest.map((s) => { const end = s.toLowerCase().indexOf(close); return end < 0 ? "" : ` ${s.slice(end + close.length)}`; }).join("");
}

/** Everything on one page worth offering: the largest copy of each, logo first. */
export function findMedia(html: string, pageUrl: string): FoundMedia[] {
  const page = without(html, /<!--/, "-->");
  let base = pageUrl;
  const baseHref = page.match(/<base\b[^>]*>/i);
  if (baseHref) try { base = new URL(attrsOf(baseHref[0]).href ?? "", pageUrl).toString(); } catch { /* keep the page's */ }
  const abs = (raw: string | null | undefined): string | null => {
    if (!raw || /^(data|blob|javascript|about):/i.test(raw)) return null;
    try {
      const u = new URL(raw, base);
      u.hash = "";
      return /^https?:$/.test(u.protocol) ? u.toString() : null;
    } catch { return null; }
  };

  const found = new Map<string, FoundMedia & { area: number }>();
  // WordPress and Shopify print one picture at many sizes: photo-300x200.jpg, photo_600x.jpg, ?w=300.
  const keyOf = (url: string) => decodeURIComponent(pathOf(url).replace(/%(?![0-9a-f]{2})/gi, "%25")).toLowerCase()
    .replace(/[-_]\d{2,4}x(?:\d{2,4})?(?=\.\w+$)/, "").replace(/^https?:\/\/(www\.)?/, "");
  const add = (kind: MediaKind, url: string | null, more: Partial<FoundMedia> = {}) => {
    if (!url || (kind !== "embed" && /\.(svg|ico)$/i.test(pathOf(url)))) return;
    const query = kind === "image" && !isPictureLink(url); // image.php?id=3: the query is the picture
    const key = kind === "embed" || query ? url : keyOf(url);
    const sized = Number(url.match(/[-_](\d{2,4})x\d*\.\w+$/)?.[1] ?? 0) || 5000; // no size in the name = the original
    const had = found.get(key);
    if (!had) { found.set(key, { kind, url, thumb: null, alt: "", hint: null, ...more, area: sized }); return; }
    if (sized > had.area) { had.url = url; had.area = sized; }
    had.alt ||= more.alt ?? "";
    had.thumb ??= more.thumb ?? null;
    if (more.hint === "logo" || !had.hint) had.hint = more.hint ?? had.hint;
  };

  for (const s of stretches(page, /<script\b/i, "</script")) {
    const start = s.indexOf(">");
    if (!/application\/ld\+json/i.test(s.slice(0, start))) continue;
    let data: unknown;
    try { data = JSON.parse(s.slice(start + 1)); } catch { continue; }
    const walk = (v: unknown, depth: number) => {
      if (!v || typeof v !== "object" || depth > 6) return;
      for (const [k, x] of Object.entries(v)) {
        const at = typeof x === "string" ? x : x && typeof x === "object" ? (x as { url?: unknown }).url : null;
        if (k === "logo" && typeof at === "string") add("image", abs(at), { hint: "logo" });
        else walk(x, depth + 1);
      }
    };
    walk(data, 0);
  }
  const body = without(page, /<script\b/i, "</script>");

  // The site's own name, to tell its logo from its customers'.
  const site = new URL(pageUrl).hostname.replace(/^www\./, "").split(".")[0].replace(/[^a-z0-9]/gi, "").toLowerCase();
  const headerEnd = body.search(/<\/header\b/i);
  let icon: { url: string; size: number } | null = null;

  for (const [tag] of body.matchAll(/<(?:meta|link)\b[^>]*>/gi)) {
    const a = attrsOf(tag);
    const name = (a.property ?? a.name ?? "").toLowerCase();
    if (/^(og:image|og:image:url|og:image:secure_url|twitter:image|twitter:image:src)$/.test(name)) add("image", abs(a.content), { hint: /logo/i.test(a.content ?? "") ? "logo" : "cover" });
    if (/^og:video(:url|:secure_url)?$/.test(name) && isVideoLink(a.content ?? "")) add("video", abs(a.content));
    if (/^link$/i.test(tag.slice(1, 5)) && /apple-touch-icon/i.test(a.rel ?? "")) {
      const url = abs(a.href);
      const size = Number(`${a.sizes ?? ""} ${a.href ?? ""}`.match(/(\d{2,4})x\d/)?.[1] ?? 0);
      if (url && (!icon || size > icon.size)) icon = { url, size };
    }
  }
  if (icon) add("image", icon.url, { hint: "logo", alt: "Site icon" });

  for (const s of stretches(body, /<video\b/i, "</video")) {
    const a = attrsOf(s.split(">")[0]);
    const files = [a.src ?? a["data-src"], ...[...s.matchAll(/<source\b[^>]*>/gi)].map((t) => { const x = attrsOf(t[0]); return x.src ?? x["data-src"]; })]
      .filter((x) => x && isVideoLink(x));
    add("video", abs(files.find((x) => /\.(mp4|m4v)/i.test(x!)) ?? files[0]), { thumb: abs(a.poster) });
  }

  for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
    const a = attrsOf(m[0]);
    const src = largestInSrcset(a["data-srcset"] ?? a["data-lazy-srcset"] ?? a.srcset ?? "")
      ?? a["data-large_image"] ?? a["data-original"] ?? a["data-lazy-src"] ?? a["data-src"] ?? a.src;
    const url = abs(src);
    if (!url) continue;
    const about = `${a.alt ?? ""} ${a.class ?? ""} ${a.id ?? ""} ${pathOf(url).split("/").pop()}`;
    const logo = /\blogo|logo\b|brand-?mark/i.test(about) && !/client|partner|sponsor/i.test(about);
    const own = logo && (m.index < headerEnd || (site.length > 2 && `${a.alt ?? ""} ${pathOf(url).split("/").pop()}`.replace(/[^a-z0-9]/gi, "").toLowerCase().includes(site)));
    const [w, h] = [Number(a.width), Number(a.height)];
    if (!logo && ((w > 0 && w < SMALL) || (h > 0 && h < SMALL) || JUNK.test(about))) continue;
    add("image", url, { alt: (a.alt ?? "").slice(0, 120), hint: own ? "logo" : null });
  }
  for (const p of stretches(body, /<picture\b/i, "</picture")) {
    if (/<img\b[^>]*\b(?:src|srcset|data-src)\s*=\s*["']?(?!data:)/i.test(p)) continue; // its <img> is already in
    for (const s of p.matchAll(/<source\b[^>]*>/gi)) { const a = attrsOf(s[0]); add("image", abs(largestInSrcset(a.srcset ?? a["data-srcset"] ?? ""))); }
  }
  for (const m of body.matchAll(/background(?:-image)?\s*:[^;"'{}]{0,300}?url\(\s*(?:&quot;|["'])?([^"')&]+(?:&amp;[^"')&]+)*)/gi)) {
    const url = abs(decode(m[1]));
    if (url && isPictureLink(url) && !JUNK.test(pathOf(url).split("/").pop() ?? "")) add("image", url);
  }
  // A gallery usually links its thumbnails to the full picture.
  for (const m of body.matchAll(/<(?:a|iframe)\b[^>]*>/gi)) {
    const a = attrsOf(m[0]);
    const url = abs(a.href ?? a.src ?? a["data-src"]);
    if (!url) continue;
    const post = embedLink(url);
    if (post) add("embed", post, { alt: (a.title ?? "").slice(0, 120) });
    else if (a.href && isPictureLink(url)) add("image", url);
    else if (a.href && isVideoLink(url)) add("video", url);
  }

  const rank = (f: FoundMedia) => (f.hint === "logo" ? 0 : f.hint === "cover" ? 1 : f.kind === "image" ? 3 : 2);
  return [...found.values()].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_FOUND)
    .map(({ kind, url, thumb, alt, hint }) => ({ kind, url, thumb, alt, hint }));
}

export interface InstagramPost { permalink: string | null; caption: string | null; mediaType: string | null; mediaUrl?: string | null; thumbnailUrl?: string | null }
/** `file` is Meta's own short-lived address, given only when the business has agreed. */
export type InstagramFound = FoundMedia & { file: string | null };

/** An account's picture and recent posts. A post with no file can still be added as a link. */
export function instagramMedia(p: { username: string; profilePictureUrl: string | null; media?: InstagramPost[] }, agreed: boolean): InstagramFound[] {
  const out: InstagramFound[] = [];
  if (agreed && p.profilePictureUrl) {
    out.push({ kind: "image", url: `https://www.instagram.com/${p.username}/`, thumb: p.profilePictureUrl, alt: "Profile picture", hint: "logo", file: p.profilePictureUrl });
  }
  for (const m of p.media ?? []) {
    const post = embedLink(m.permalink ?? "");
    if (!post) continue;
    const file = agreed ? m.mediaUrl ?? null : null;
    const alt = (m.caption ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    out.push({ kind: !file ? "embed" : m.mediaType === "VIDEO" ? "video" : "image", url: post, thumb: m.thumbnailUrl ?? (m.mediaType === "VIDEO" ? null : m.mediaUrl ?? null), alt, hint: null, file });
  }
  return out;
}

/** Meta's file servers. Fetched only from an address this function signed. */
export const isMetaFile = (host: string) => /(^|\.)(fbcdn\.net|cdninstagram\.com)$/i.test(host);

/** Said when a link is a page. The screen then offers the photos on that page instead. */
export const OPENS_A_PAGE = "That link opens a page, not a photo or video.";

/** What the bytes are, whatever the server called them. SVG can carry script and is never one of these. */
export function sniff(b: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && text(1, 4) === "PNG") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(0, 4) === "GIF8") return "image/gif";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  if (text(4, 8) === "ftyp") {
    const brand = text(8, 12);
    if (/^(avif|avis)$/.test(brand)) return "image/avif";
    if (/^(heic|heix|mif1|hevc)$/.test(brand)) return "image/heic";
    return brand === "qt  " ? "video/quicktime" : "video/mp4";
  }
  return null;
}
