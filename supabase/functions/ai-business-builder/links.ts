/**
 * Photos and videos behind a link. "find" lists them; "fetch" hands one file to
 * the signed-in person's browser, which saves it as a private material. Nothing
 * here writes to a business, or to the workspace.
 *
 * Instagram: Meta does not let us re-host a stranger's posts. Files are offered
 * only when the business has agreed (always so for an owner); otherwise a post
 * can be added as a link. Meta's addresses are fetched only with a pass this
 * file signed for this workspace, so the fetcher cannot be pointed at Meta's
 * servers by hand.
 */

import { safeGet } from "../_shared/enrichment/safeFetch.ts";
import { assertSafeToFetch } from "../_shared/discovery/safeUrl.ts";
import { termsRefusedBy } from "../_shared/discovery/platformTerms.ts";
import type { InstagramProfile } from "../_shared/discovery/instagram.ts";
import { directFile, findMedia, instagramMedia, isMetaFile, MAX_PICTURE_BYTES, MAX_VIDEO_BYTES, sniff } from "../_shared/builderMedia.ts";

const PASS_SECONDS = 3600;
const FILE_MS = 75_000;
const enc = new TextEncoder();

async function sign(sessionId: string, until: number, url: string): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!secret) throw new Error("The link reader is not set up.");
  const key = await crypto.subtle.importKey("raw", enc.encode(`builder-media:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`${sessionId}|${until}|${url}`));
  return `${until}.${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

async function passes(pass: string, sessionId: string, url: string): Promise<boolean> {
  const until = Number(pass.split(".")[0]);
  if (!Number.isInteger(until) || until * 1000 < Date.now()) return false;
  const want = enc.encode(await sign(sessionId, until, url));
  const got = enc.encode(pass);
  let diff = want.length ^ got.length;
  for (let i = 0; i < want.length; i++) diff |= want[i] ^ (got[i] ?? 0);
  return diff === 0;
}

export async function findBehind(
  src: { kind: string; url: string | null },
  sessionId: string,
  agreed: boolean,
  openPage: (url: string, maxHtml?: number) => Promise<{ html: string; finalUrl: string }>,
  readInstagram: (url: string, opts: { mediaLimit: number; liveMedia: boolean }) => Promise<InstagramProfile>,
) {
  if (src.kind === "website") {
    const page = await openPage(src.url ?? "", 1_500_000);
    return findMedia(page.html, page.finalUrl).map((f) => ({ ...f, file: f.kind === "embed" ? null : f.url, pass: "" }));
  }
  if (src.kind !== "instagram") throw new Error("Only a website or Instagram link has photos to fetch.");
  const profile = await readInstagram(src.url ?? "", { mediaLimit: 25, liveMedia: true });
  const until = Math.floor(Date.now() / 1000) + PASS_SECONDS;
  return await Promise.all(instagramMedia(profile, agreed).map(async (f) => ({ ...f, pass: f.file ? await sign(sessionId, until, f.file) : "" })));
}

/** The file's bytes, or a sentence saying why not. */
export async function fetchMedia(raw: string, pass: string, sessionId: string, agreed: boolean): Promise<Uint8Array> {
  let url: string;
  try { url = pass ? raw : directFile(raw); } catch { throw new Error("That does not look like a web address."); }
  const refuse = (at: string) => {
    let host: string;
    try { host = new URL(assertSafeToFetch(at)).hostname; } catch { throw new Error("That address cannot be opened from here."); }
    if (!pass && (termsRefusedBy(host) || isMetaFile(host))) {
      throw new Error("This platform does not let us copy files. Paste the post's own link, or save the picture and upload it.");
    }
    if (pass && !isMetaFile(host)) throw new Error("Instagram gave an address we do not recognise.");
  };
  refuse(url);
  if (pass) {
    if (!agreed) throw new Error("Tick that the business agreed first.");
    if (!await passes(pass, sessionId, url)) throw new Error("This list is over an hour old. Close it and open it again.");
  }

  const deadline = Date.now() + FILE_MS;
  let res: Response | null;
  try { res = await safeGet(url, 20_000); } catch { throw new Error("The site did not answer. Try again, or save the file and upload it."); }
  if (!res) throw new Error("That address cannot be opened from here.");
  try {
    if (res.url) refuse(res.url); // where it ended up after redirects
    if (!res.ok || !res.body) throw new Error(res.status === 403 || res.status === 401 ? "The site does not let us copy this file. Save it and upload it instead." : `The file could not be opened (${res.status}).`);
  } catch (e) {
    await res.body?.cancel().catch(() => {});
    throw e;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let max = 0;
  try {
    while (true) {
      let timer: number | undefined;
      const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("The file took too long to download. Save it and upload it instead.")), Math.max(1, deadline - Date.now())); });
      const { done, value } = await Promise.race([reader.read(), late]).finally(() => clearTimeout(timer));
      if (value) { chunks.push(value); size += value.byteLength; }
      if (!max && (size >= 16 || done)) max = limitFor(join(chunks, Math.min(size, 16)));
      if (max && size > max) throw new Error(`The file is over ${max / 1024 / 1024} MB.`);
      if (done) break;
    }
  } catch (e) {
    await reader.cancel().catch(() => {});
    throw e;
  }
  return join(chunks, size);
}

function limitFor(head: Uint8Array): number {
  const type = sniff(head);
  if (type === "image/heic") throw new Error("That is an iPhone HEIC photo. Save it as JPG and upload it.");
  if (type === "video/quicktime") throw new Error("That is a MOV video, which many phones cannot play. Save it as MP4 and link to that.");
  if (!type) throw new Error("That link opens a page, not a photo or video. Open the picture on its own and copy its address, or upload the file.");
  return type.startsWith("video/") ? MAX_VIDEO_BYTES : MAX_PICTURE_BYTES;
}

function join(chunks: Uint8Array[], length: number): Uint8Array {
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    if (at >= length) break;
    out.set(c.subarray(0, length - at), at);
    at += c.byteLength;
  }
  return out;
}
