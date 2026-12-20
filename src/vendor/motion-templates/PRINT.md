# Print designs (static posters, flyers, billboards, banners)

The kit has **print designs**, listed in `manifest/print-designs.json` (its `count` is the real number). The code is in `src/print/`.

They are **static print deliverables, not motion content.** Keep them apart from motion templates:
- Do not add them to the template browser as video items.
- Do not count them as motion templates.
- Do not write them into `motion_templates`.

## What they are

The ten launch-campaign designs exist for each industry in `src/ads/`: drinks, phones, sportswear, supermarkets, banks, telecoms, fast food, beauty, cars, fashion, pharmacies, electronics stores, airlines, hospitals, insurance, real estate developers, jewellery, furniture and home appliances. Two of the five product-showcase layouts (Product Spotlight and Side-by-side Compare) also have print versions; the other three are motion only.

- Every design has an **animated template** with the same id. It is in `manifest/templates.json`, in the group "Launch campaigns: <industry>" or "Product showcase: <layout>".
- Every design also has a **print design** with that id, drawn by the same layout at its finished frame.
- Brands, products and words are **fictional placeholders**. There are no real brand names, logos or slogans. The products are drawn shapes, not copies of real products. Customers replace everything with their own.

Each print design names:
- `kind`: the static product exactly as the catalogue lists it (`Printed poster`, `Printed flyer`, `Printed billboard (static artwork)` or `Printed lamppost banner`).
- `staticOf`: the catalogue deliverable that lists that static product among its related static products.

`npm run motion:print` in nowopenafrica checks that every pair is real.

| Design | Print kind | Sizes |
|---|---|---|
| Launch poster | Printed poster | A4–A1, portrait |
| Billboard | Printed billboard (static artwork) | Customer types the size from the media owner |
| Offer flyer | Printed flyer | A5, A4 |
| Feature poster | Printed poster | A4–A2 |
| Teaser poster | Printed poster | A3–A1 |
| Lifestyle poster | Printed poster | A3–A1 |
| Range poster | Printed poster | A4–A2, landscape |
| Big offer poster | Printed poster | A4–A2 |
| Event flyer | Printed flyer | A5, A4 |
| Street pole banner | Printed lamppost banner | Customer types the size |
| Product spotlight poster (product showcase) | Printed poster | A4–A2 |
| Comparison poster (product showcase) | Printed poster | A4–A2 |

## Sizes and output

- **A-series sizes** are ISO 216 trim sizes (`PAPERS`). They can be turned sideways.
- **Billboards and banners** have no universal size. The customer types the finished size in mm that their printer or media owner gives them. Do not ship preset billboard sizes.
- **Bleed:** 3 mm by default, and editable. Ask the printer.
- **Safe area:** 5 mm inside the trim, or 4% of the short side on large pieces. All text stays inside it.
- **Resolution:** 300, 150, 100, 72, 50 or 25 dpi. `printPixels()` lowers the dpi past 16,000 px a side or 72 MP, and says so (`reduced`). Tell the customer when that happens.
- **Draw:** with `drawPrint(ctx, design, values, images, printPixels(...))` on a canvas of `width` × `height`.
- **PNG:** `pngWithDpi()` writes the resolution into the file.
- **PDF:** `jpegPdf()` makes one page holding one RGB JPEG.
  - MediaBox and BleedBox cover the page with bleed; TrimBox is the finished size.
  - There is **no CMYK conversion and there are no crop marks.** Say so in the UI, and tell customers to check with their printer and ask for a proof.

Only offer PNG and PDF for print, and only if the editor's export can save them. These are not motion output formats.

## Reference implementation

`src/pages/PrintStudio.tsx` in nowopenafrica (routes `/print` and `/print/:id`) has:
- a gallery by industry and kind
- size, bleed and dpi controls
- trim and safe guides
- PNG and PDF download, all in the browser
