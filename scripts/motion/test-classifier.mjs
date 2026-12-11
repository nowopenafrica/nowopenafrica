// Runs every classification example against the classifier.
//   node scripts/motion/test-classifier.mjs        (exit code 1 on any failure)
import { classifyMotionRequest } from '../../src/lib/motionClassifier.ts';
import { CLASSIFICATION_EXAMPLES } from '../../src/data/motion/examples.ts';

let pass = 0;
const fails = [];
for (const ex of CLASSIFICATION_EXAMPLES) {
  const r = classifyMotionRequest(ex.request);
  const want = ex.status ?? 'classified';
  const got = r.top?.deliverable.id ?? '';
  const idOk = ex.status === 'static_request' ? true : got === ex.expect || got.startsWith(ex.expect + '.') || (ex.expect && got.startsWith(ex.expect));
  if (r.status === want && idOk) pass++;
  else fails.push({ request: ex.request, want: `${want} ${ex.expect}`, got: `${r.status} ${got}`, alts: r.alternatives.map((a) => a.deliverable.id).slice(0, 3) });
}
for (const f of fails) console.log('FAIL', JSON.stringify(f, null, 1));
console.log(`\n${pass}/${CLASSIFICATION_EXAMPLES.length} classification examples pass`);
process.exit(fails.length ? 1 : 0);
