/**
 * The Studio's typefaces as the Template Bank converter needs them: the CSS
 * stack and every weight that is really shipped (library + bank weights).
 *
 *   npx vite-node scripts/template-bank/faces.ts > faces.json
 *
 * The converter re-draws each design with these, the same way the editor
 * does (DesignSurface: fontStack + nearestWeight), to check that what opens in
 * the Studio is what the card on Create shows.
 */
import { TYPEFACES } from '../../src/lib/design/typefaces';

const out: Record<string, { stack: string; weights: number[]; italics: number[] }> = {};
for (const face of TYPEFACES) {
  out[face.key] = { stack: face.stack, weights: [...face.weights, ...(face.bankWeights ?? [])], italics: Object.keys(face.italicFiles ?? {}).map(Number) };
}
process.stdout.write(JSON.stringify(out));
