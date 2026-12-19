/**
 * A finished spotlight from research, built on the server.
 *
 * The same steps the public Spotlight page runs in the browser, from the same
 * code (the _shared/spotlight copies are generated from src/lib):
 *   facts   — only what the business states about itself (ownWordsFacts)
 *   copy    — the house writer, then the guard that strikes anything the facts
 *             do not support; plain rules copy when the writer is unavailable
 *   media   — the listing's own photo, the business's best recent Instagram
 *             post (a link that plays from Instagram, never a copy), the logo
 *             uploaded to its listing
 *   quality — the Studio's own score; a spotlight with no name, no
 *             introduction or no picture at all is not worth a reviewer's time
 *
 * Nothing here publishes or sends anything.
 */
import { ownWordsFacts, type IgResult, type ListingRow, type PageResult } from "./spotlight/facts.ts";
import { bestInstagramPost, linkedVideo, newMedia, pickListingHero, type GalleryRow } from "./spotlight/media.ts";
import { scoreSpotlight } from "./spotlight/quality.ts";
import { DEFAULT_DESIGN, readProject, type MediaItem, type SpotlightProject } from "./spotlight/types.ts";
import { guardCopy, parseWriterOutput, rulesCopy, writerBrief } from "./spotlight/writer.ts";
import { taskAgent } from "./nowopenAi.ts";
import { isDailyCapRefusal } from "./aiGateway.ts";
import { sanitiseFacts, SPOTLIGHT_MAX_TOKENS, SPOTLIGHT_SYSTEM, spotlightUserPrompt } from "./spotlightWriter.ts";

/** Codes that make a spotlight not worth queueing. Everything else is the reviewer's call. */
export const QUEUE_BLOCKERS = new Set(["no_name", "no_intro", "no_hero", "no_headline"]);

export interface BuildInput {
  instagram: IgResult | null;
  website: PageResult | null;
  listing: ListingRow | null;
  gallery: GalleryRow[];
  /** Skip the AI writer (rules copy only), e.g. when its quota is spent. */
  noWriter?: boolean;
  /** How long to wait before the one retry after a rate limit. */
  retryWaitMs?: number;
}

export interface Built {
  project: SpotlightProject;
  writer: "ai" | "rules";
  /** Why the writer was not used, when it was not. */
  writerNote: string | null;
  queueable: boolean;
  reason: string | null;
}

const STORAGE_LOGO = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\//i;

export async function buildSpotlight(input: BuildInput, now = new Date()): Promise<Built> {
  const { instagram: ig, website: site, listing: lst } = input;
  const facts = ownWordsFacts({ instagram: ig, website: site, listing: lst });
  const name = facts.name?.value ? String(facts.name.value) : "";

  let copy = rulesCopy(facts);
  let writer: Built["writer"] = "rules";
  let writerNote: string | null = input.noWriter ? "writer resting after the AI provider refused (rules copy used)" : null;
  if (name && !input.noWriter) {
    const brief = sanitiseFacts(writerBrief(facts));
    const ask = () => taskAgent("media.spotlight_write")(SPOTLIGHT_SYSTEM, [{ role: "user", content: spotlightUserPrompt(brief, null, null) }], [], undefined, { maxTokens: SPOTLIGHT_MAX_TOKENS });
    let out = await ask();
    // The free model allows a few calls a minute: wait once and try again.
    if (!out.ok && out.reason === "rate_limited" && !isDailyCapRefusal(out) && (input.retryWaitMs ?? 20_000) > 0) { await new Promise((r) => setTimeout(r, input.retryWaitMs ?? 20_000)); out = await ask(); }
    if (out.ok) {
      const parsed = parseWriterOutput(String(out.text ?? ""));
      if (parsed.ok) { copy = { ...copy, ...parsed.copy }; writer = "ai"; }
      else writerNote = "the writer's answer could not be read";
    } else writerNote = `writer unavailable (${out.reason}${out.status ? ` ${out.status}` : ""}${out.detail ? `: ${String(out.detail).slice(0, 300)}` : ""})`;
  }
  copy = guardCopy(copy, facts).copy;

  const media: MediaItem[] = [];
  if (lst) {
    const hero = pickListingHero(input.gallery, lst);
    if (hero) media.push(hero);
    if (lst.logo_url && STORAGE_LOGO.test(lst.logo_url)) {
      media.push(newMedia({ role: "logo", kind: "image", provenance: "listing", url: lst.logo_url, note: "Logo from their NowOpen listing" }, now));
    }
  }
  const posts = ig?.profile?.media ?? [];
  const best = bestInstagramPost(posts as Array<{ permalink: string | null; mediaType?: string | null; likeCount?: number | null; commentsCount?: number | null; mediaUrl?: string | null }>);
  const video = best?.permalink ? linkedVideo(best.permalink, now) : null;
  if (video) media.push({ ...video, note: "Their best recent Instagram post" });

  const project: SpotlightProject = {
    ...readProject({ id: crypto.randomUUID(), status: "needs_review", title: name || "Spotlight" }),
    businessId: lst?.id ?? null,
    instagramHandle: ig?.handle ?? null,
    websiteUrl: site?.url ?? null,
    facts, copy, media,
    design: { ...DEFAULT_DESIGN, showClaimCta: !!lst && lst.claim_status !== "claimed", igName: ig?.profile?.name ?? null },
  };

  const report = scoreSpotlight(project, { overflow: [], mediaErrors: [], profileLive: !!lst, nameMismatch: false });
  project.quality = {
    score: report.score,
    blocking: report.blocking.map((b) => b.message),
    warnings: report.warnings.map((w) => w.message),
    checkedAt: now.toISOString(),
  };
  // A video-only spotlight is fine: the post's cover frame becomes the still when it is downloaded.
  const stopper = report.blocking.find((b) => QUEUE_BLOCKERS.has(b.code) && !(b.code === "no_hero" && video));
  return { project, writer, writerNote, queueable: !stopper, reason: stopper ? stopper.message : null };
}
