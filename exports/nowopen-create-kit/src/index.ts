// Public entry of the kit.
export * from './engine.ts';
export * from './player.ts';
export * from './editorAdapter.ts';
export * from './sceneTrace.ts';
export { TEMPLATES, templateById, templatesFor } from './templates/index.ts';
export { AD_DESIGNS, AD_GROUPS, SHOWCASE_GROUPS } from './ads/index.ts';
// Print designs are static print deliverables, not motion templates.
export { PRINT_DESIGNS, printDesignById, printDefaults, drawPrint, paperSize, KIND_LABEL } from './print/designs.ts';
export { PAPERS, DPI_CHOICES, DEFAULT_BLEED_MM, printPixels, safeMarginMm } from './print/sizes.ts';
export { jpegPdf, pngWithDpi } from './print/pdf.ts';
