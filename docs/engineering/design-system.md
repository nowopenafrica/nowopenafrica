# NowOpen design system

Introduced 2026-12-07 (Premium Experience Refinement, Stage 2). Audit and plan: `Documents\Claude\docs\premium-refinement\STAGE-1-AUDIT-2026-12-07.md`.

**Rule: adopt as you touch.** Existing classes keep working. When you change a page, move what you touch onto these tokens and components. Never bulk-rewrite: one sweep across 588 files would be impossible to review.

## Type

| Role | Face | How |
|---|---|---|
| Everything: body, labels, buttons, headings, logo | **Coolvetica** 300/400/700 | `font-sans` (the default on `html`); `font-display` is an alias |

- Coolvetica is the official site face. Outfit was the body face briefly on 2026-12-07; the founder restored Coolvetica the same day.
- Outfit remains a design-canvas face only (below).
- Design canvases (Studio, Create, Spotlight) set their own `font-family` on the artwork and are not affected by the site faces.
- Outfit is built by `scripts/build-studio-fonts.py` from a pinned google/fonts commit. It includes ₦, ₵ and the Yoruba/Igbo/Hausa letters. To add a weight, add it to `FAMILIES`, then run `--fetch --only outfit` followed by `--only outfit`. Restore any rebuilt existing weights afterwards: Studio exports depend on those exact files.
- Preloads in `index.html`: `outfit-400` (body) and `Coolvetica-Bold` (headings).

## Colour roles

| Token | Use |
|---|---|
| `brand-*` | Primary actions, links, focus rings. Identical to `nowopen-*`, and a test keeps the two equal. |
| `ink` | Near-black text on light surfaces. |
| `success-*` | Open, confirmed, sent. Built on emerald. Prefer it over a mix of green and emerald. |
| `warning-*` | Needs attention, unconfirmed. Built on amber. |
| `danger-*` | Destructive actions and errors only. A control the user might want, such as Sign Out, is not danger. |
| `gray-*` | Surfaces, borders, secondary text. |

Accent families (purple, pink, orange and so on) are for content, such as industry or category accents, not for interface chrome.

## Radius

| Token | Value | Use |
|---|---|---|
| `rounded-control` | 0.5rem | buttons, inputs, chips |
| `rounded-card` | 0.75rem | cards, tiles |
| `rounded-panel` | 1rem | sheets, modals, large panels |
| `rounded-full` | — | avatars, pills, round icon buttons |

## Elevation

| Token | Use |
|---|---|
| `shadow-card` | resting card |
| `shadow-raised` | hover/focus on an interactive card |
| `shadow-overlay` | menus, popovers, dialogs, the only place a heavy shadow belongs |

## Components: `src/components/ui`

- **`Button` / `ButtonLink` / `buttonClasses()`.** Variants: `primary | secondary | ghost | danger | inverse`. Sizes: `sm` 36px, `md` 44px, `lg` 48px. Defaults to `type="button"`. `loading` shows a spinner, sets `aria-busy` and blocks a second click. Use `ButtonLink` for navigation. Use `buttonClasses()` where an element must be rendered by something else, such as `<Editable to>`.
- **`Card` / `cardClasses()`.** Hairline border plus `shadow-card`. Set `interactive` to lift on hover. Motion only runs under `motion-safe`.
- **`Input`.** Always labelled (`hideLabel` for a visually hidden label). `hint` and `error` are wired with `aria-describedby`, and an error sets `aria-invalid` and is announced.

## Sizing trap

The root font-size changes with width (13.5px on phones up to 16px), so Tailwind's rem spacing shrinks on phones. **Touch minimums must be px**: `min-h-[44px]`, never `min-h-11`. The components above already follow this.

## Motion

Use `motion-safe:` for anything that moves. Keep transitions to 150–200ms on colour, shadow and transform. Avoid parallax and looping decoration.
