// Entry for the kit's standalone demo page (demo/index.html): exposes the
// templates and player on window.Motion for the page script.
import { TEMPLATES } from '../../../src/motion/templates/index.ts';
import { drawFrame, loadImage, loadVideo, syncClips, pauseClips } from '../../../src/motion/player.ts';
import { sized, sizesOf, durationOf, shapeOf } from '../../../src/motion/engine.ts';
// Written by export-create-kit.mjs before bundling: deliverable id → name.
import names from './.names.json';

(window as unknown as { Motion: unknown }).Motion = { TEMPLATES, drawFrame, loadImage, loadVideo, syncClips, pauseClips, sized, sizesOf, durationOf, shapeOf, names };
