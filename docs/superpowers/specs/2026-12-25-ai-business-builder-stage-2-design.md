# AI Business Builder, stage 2 (founder: "Build stage 2", 2026-12-25)

**Intent.** Stage 1 turns materials into a page. Stage 2 makes the pictures on that page right, and reads the Office files African businesses actually send (company profiles in Word, price lists in Excel). Same workspace, same rule: nothing is live until an admin approves it.

**Scope, from the approved split:** logo cut-out, visual duplicates, collections, Word/Excel/PowerPoint (and CSV). Bulk (3) and the owner version (4) stay out.

## Approaches
| Part | Considered | Picked, and why |
|---|---|---|
| Logo cut-out | AI matting (the Studio's remove-background); flat-background removal in the browser | **Flat background.** It only deletes background and can never redraw a mark ("never invent a logo"). It is free, and private materials stay out of the public bucket that remove-background reads from. A logo on a photo is cropped, not cut out, and the screen says so. |
| Duplicates | Perceptual hash; AI comparison; small colour thumbnails | **16x16 colour thumbnails** plus shape and the numbers read from each picture. A bare hash merges two flyers that differ only in price, or two paper colours. |
| Collections | New tables; the portfolio entry's own picture list | **`business_projects.images`**, which public pages already show. |
| Office files | Server parser; new library | **In the browser with fflate** (already installed). |

## Behaviour
- **Office files.** DOCX, PPTX, XLSX, CSV. Text is split into parts of up to 8,500 characters (max 5) so none is cut off mid-reading. A price-list part repeats its heading row. Currency symbols and dates come from the cell format. Up to 10 embedded pictures are added as pictures.
- **Never read:** hidden sheets, rows, columns and slides, speaker notes, comments, deleted text. Cost prices live there.
- **Logo maker.** Pick any picture or PDF page, drag a box, take off a flat background (outside only, or inside letters too), see it on light and dark, save. The saved logo is a new material; the original is untouched. It warns when the logo is small or too pale for a white page.
- **Duplicates.** The largest copy is used; the others are still read for facts and marked "Same picture as ...", with "Use both".
- **Collections.** With three or more portfolio photos the AI proposes groups; a title must be made of words describing the pictures. An admin can make one, add or remove pictures, and choose the cover. A picture taken out returns to the gallery. A picture is never in two places.

## Limits
- Old .doc/.xls/.ppt and locked files are refused with what to do.
- The Office file itself is not stored, only its text and pictures (as with PDFs in stage 1).
- Duplicates are checked among the materials, not against pictures already on the page.
