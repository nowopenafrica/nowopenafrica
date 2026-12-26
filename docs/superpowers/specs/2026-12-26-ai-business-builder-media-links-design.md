# AI Business Builder: photos and videos from links

Founder, 2026-12-26: "the website and instagram link provided on the AI Business Builder page should also be able to
fetch direct images/video from the site and instagram link, which can be used as cover photo, profile logo, gallery,
portfolio, product etc. option for any manual image/video link also."

## What a person sees

- Every website and Instagram material has a **Get photos and videos** button. It opens a grid of what is there. The
  person ticks what they want, says where each goes (or "Let the AI sort it"), and adds them.
- A separate **Any other link** box (founder: "also option to add from external links aside from website and
  instagram") opens the same grid for any other page, such as a shop or portfolio. That page's words are never read as
  the business's own. It also takes a direct file link, a Google Drive or Dropbox share link, or a YouTube,
  Vimeo, TikTok, Instagram or Facebook video link.
- What is added is a draft like any other. `builder_approve()` is still the only way onto a page.

## Rules

| | Copied | Goes in |
|---|---|---|
| Picture | yes, private bucket, original kept | logo, cover, gallery, portfolio, product, service |
| Video file (MP4, WebM, up to 50 MB) | yes | cover, gallery, portfolio; a still from it can be any picture |
| YouTube, Vimeo | no, plays in their player | cover, gallery, portfolio |
| TikTok, Instagram, Facebook post | no, plays in their player | gallery |

- **Instagram files are copied only when the business has agreed** (`supplied_by_business`, always true for an owner).
  Meta's terms do not let us re-host a stranger's posts. Without agreement a post is added as a link, which is what the
  gallery sync already does. Enforced in the function, not just the screen.
- A video never becomes a logo, product or service picture. Enforced by a trigger.
- A cover video is written to `cover_video_url`; the cover photo stays as its poster.
- Choosing a place skips the AI, so it costs none of the daily picture allowance.

## Approaches

1. **Function finds and hands back the bytes; the browser saves them through the existing upload path (chosen).**
   Duplicate marks, the model's JPEG copy and the size rules already live there.
2. Function saves files itself. It would need a second image pipeline in Deno.
3. Take everything found automatically. Pages are full of icons, partner logos and stock, and each would cost an AI reading.

## Safety

Every hop of every fetch is re-checked (`safeGet`), platform hosts are refused, the first bytes must be a real picture or
video (never SVG), and size is capped while streaming. Meta's file addresses are only fetched when this function signed
them for this workspace. An owner may fetch 100 files a day.

Known limit, as elsewhere in this codebase: a hostname that resolves to a private address is not caught by name. The
file check means only a real picture or video could ever come back.
