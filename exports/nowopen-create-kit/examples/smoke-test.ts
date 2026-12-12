// Example: a smoke test to run in NowOpen Create's test setup (any runner with
// a real Canvas 2D, e.g. a browser test or Playwright page).
//
// Renders every template, in every size and length, at five moments with no
// media, and checks that defaults validate and instances survive save/load.
import { createInstance, listTemplates, outputOf, parseInstance, renderInstance, serializeInstance, validateInstance } from '../src/editorAdapter.ts';

export function smokeTest(ctx: CanvasRenderingContext2D) {
  const report = { frames: 0, errors: [] as string[], blank: [] as string[] };
  const canvas = ctx.canvas;
  for (const s of listTemplates()) {
    for (const z of s.sizes) {
      for (const d of s.durations) {
        const inst = createInstance(s.id, { size: z.key, duration: d });
        const out = outputOf(inst);
        canvas.width = out.width / 4;
        canvas.height = out.height / 4;
        for (const f of [0, 0.25, 0.5, 0.75, 0.999]) {
          const tag = `${s.id}/${z.key}/${d}s@${Math.round(f * d * 10) / 10}s`;
          try {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            renderInstance(ctx, inst, f * d, {}, { width: canvas.width, height: canvas.height });
            report.frames++;
            const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            let alpha = 0;
            for (let i = 3; i < px.length; i += 400) alpha += px[i];
            if (alpha === 0) report.blank.push(tag);
          } catch (e) {
            report.errors.push(`${tag}: ${(e as Error).message}`);
          }
        }
        const bad = validateInstance(inst).filter((i) => i.level === 'error');
        if (bad.length) report.errors.push(`${s.id}: defaults do not validate: ${bad.map((b) => b.message).join('; ')}`);
        if (serializeInstance(parseInstance(serializeInstance(inst))) !== serializeInstance(inst)) report.errors.push(`${s.id}: save/load changes the instance`);
      }
    }
  }
  return report; // expect errors = [] and blank = []
}
