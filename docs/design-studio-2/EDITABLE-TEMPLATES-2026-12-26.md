# Every template opens as separate layers

Every design on NowOpen Create opens in the Design Studio with each painted
thing as its own layer. Nothing is locked and no artwork is flattened.

## How it works

| Piece | What it does |
|---|---|
| `src/lib/studio/walkPage.js` | Follows the browser's painting order and lists each box, line, drawing, picture and run of words. |
| `src/lib/studio/layersFromWalk.ts` | Turns that list into Studio layers and groups. |
| `src/lib/create/openTemplate.tsx` | Gallery layouts: draws the card off screen, then uses the two above. Falls back to `documentFromTemplate` with a console warning if that fails. |
| `scripts/template-bank/layers.cjs` | Template Bank boards: the same two files, run once, then compared with the board pixel by pixel. |
| `src/lib/studio/qrCode.ts` | A card's QR is a real code: change its link in the side panel and it redraws. |

All new document fields are optional, so `SCHEMA_VERSION` stays at 2.

## Results (12-26)

- Template Bank: 882 boards (866 designs), 0 failures, 0 locked layers. 838 are
  within 2% of the board. The other 44 are nearly all promo brands set in
  typefaces the Studio does not have.
- Gallery layouts: 201 of 201 open. 198 are within 0.5% of the card. Two of
  the rest used to cut long words with "…" and now show them whole.
- Downloads: 45 bank boards were downloaded as PNG and compared. Every one that
  is not a promo brand was within 1.5% of the board.

## Downloads

Two faults in `html-to-image` changed every PNG, JPG, WebP and PDF, not only
templates. Both are handled in `src/lib/studio.ts`:

- it packed no typefaces for words inside SVG, so curved words came out in a
  substitute face;
- it rounded type sizes down, so small words came out up to 10% too small.

## Known limits

- Missing typefaces: Sora, Figtree, Gloock, Bowlby One, Manrope, and some
  weights and italics of faces the Studio already has.
- Film grain on a few promo boards stays a picture layer (it can be moved,
  hidden or deleted).
- Three `type3d-*-tilt` boards are approximated.
- Designs already saved from an older template keep their old layers.

## Releasing

Upload `layers/`, `art/` and `preview/` (see `scripts/template-bank/stage.cjs`)
BEFORE deploying the site. Never delete the bucket's old `doc/` and
`art/<id>.webp` files: designs customers have saved still use them.
