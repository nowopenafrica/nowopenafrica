// Click-to-edit over a template preview, using a scene file.
//
// The preview canvas shows renderInstance() output scaled to the canvas. A
// click finds the top-most bound layer under the pointer at the playhead and
// tells the inspector which field (or media slot) to focus; the selection box
// is drawn on an overlay canvas from the same keyframe.
import { type MotionScene, type SceneLayer, layersAt } from '../src/sceneTrace.ts';

export function hitTest(scene: MotionScene, t: number, px: number, py: number, canvasW: number, canvasH: number): SceneLayer | null {
  // Pointer in template pixels.
  const x = (px / canvasW) * scene.width;
  const y = (py / canvasH) * scene.height;
  const hits = layersAt(scene, t).filter(({ key }) => x >= key.x && x <= key.x + key.w && y >= key.y && y <= key.y + key.h);
  // Prefer text over media, and bound layers over fixed text: the smallest box wins among the rest.
  hits.sort((a, b) => Number(!!b.layer.bind) - Number(!!a.layer.bind) || (a.layer.kind === b.layer.kind ? a.key.w * a.key.h - b.key.w * b.key.h : a.layer.kind === 'text' ? -1 : 1));
  return hits[0]?.layer ?? null;
}

export function drawSelection(overlay: CanvasRenderingContext2D, scene: MotionScene, t: number, layer: SceneLayer) {
  const hit = layersAt(scene, t).find((h) => h.layer.id === layer.id);
  const sx = overlay.canvas.width / scene.width;
  const sy = overlay.canvas.height / scene.height;
  overlay.clearRect(0, 0, overlay.canvas.width, overlay.canvas.height);
  if (!hit) return;
  overlay.save();
  overlay.strokeStyle = '#3A86FF';
  overlay.lineWidth = 2;
  overlay.setLineDash([6, 4]);
  overlay.strokeRect(hit.key.x * sx, hit.key.y * sy, hit.key.w * sx, hit.key.h * sy);
  overlay.restore();
}

// Wiring, roughly:
//   const scene = await (await fetch('scenes/clinic-services-promo/portrait.scene.json')).json();
//   preview.onclick = (e) => {
//     const layer = hitTest(scene, playhead, e.offsetX, e.offsetY, preview.clientWidth, preview.clientHeight);
//     if (layer?.bind) inspector.focus(layer.bind.key);
//     if (layer) drawSelection(overlayCtx, scene, playhead, layer);
//   };
// After the customer edits values, re-trace in a worker: traceScene(instance, { step: 0.2 }).
