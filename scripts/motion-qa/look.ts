// Debug view: one template at its poster moment with optional value overrides, scene boxes drawn on top.
import { createInstance, renderInstance } from '../../src/vendor/motion-templates/src/editorAdapter.ts';
import { traceScene, layersAt } from '../../src/vendor/motion-templates/src/sceneTrace.ts';
import { templateById } from '../../src/vendor/motion-templates/src/templates/index.ts';
(window as any).look = (id: string, over: Record<string, string>, boxes: boolean, size?: string) => {
  const tpl = templateById(id)!; const inst = createInstance(id, size ? { size: size as any } : {});
  Object.assign(inst.values, over);
  const sv = (tpl.sizes ?? []).find((s) => s.key === inst.size) ?? { width: tpl.width, height: tpl.height };
  const k = 540 / Math.max(sv.width, sv.height); const c = document.createElement('canvas');
  c.width = Math.round(sv.width * k); c.height = Math.round(sv.height * k);
  const g = c.getContext('2d')!; const t = Math.min(tpl.posterTime ?? inst.duration / 2, inst.duration);
  renderInstance(g, inst, t, {}, { width: c.width, height: c.height });
  if (boxes) { const sc = traceScene(inst, { step: 0.25 }); g.strokeStyle = '#ff00ff'; g.lineWidth = 2;
    for (const { layer, key } of layersAt(sc, t, {})) if (layer.kind === 'text') g.strokeRect(key.x * k, key.y * k, key.w * k, key.h * k);
    if (sv.height / sv.width >= 1.6) { g.strokeStyle = '#00ffff'; g.strokeRect(0, c.height - 420 * sv.height / 1920 * k, c.width - 120 * sv.width / 1080 * k, 420 * sv.height / 1920 * k); } }
  return c.toDataURL('image/png');
};
(window as any).ready = true;
