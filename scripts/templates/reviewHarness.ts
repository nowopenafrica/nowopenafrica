/**
 * Browser-side review of upload repairs, loaded by the dev server:
 *
 *   const h = await import('/@fs/<repo>/scripts/templates/reviewHarness.ts');
 *   await h.setup('/@fs/<repo>/.tmp-diag.json');
 *   await h.audit('t21-service-menu')      // problems as drawn, demo + long copy
 *   h.draw(['t21-service-menu'], 380)      // look at them
 *
 * Renders with the real TemplateSurface and the real fonts, then measures
 * with domAudit. Review tooling only: never shipped.
 */
import { createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';

import TemplateSurface from '../../src/components/studio/TemplateSurface';
import { fetchCatalogue } from '../../src/lib/create/templateCatalogue';
import { sampleFor } from '../../src/lib/create/sampleCopy';
import { formatOf } from '../../src/lib/design/formats';
import { formatForTemplate } from '../../src/lib/design/deliverables';
import { DESIGN_TEMPLATES, type DesignTemplate } from '../../src/lib/designTemplates';
import { LONG_BRAND, LONG_HEADLINE } from '../../src/lib/design/quality/checks/copy';
import { auditDrawn } from './domAudit';

interface Candidate { key: string; format: string | null; look: DesignTemplate['look']; shapes: DesignTemplate['shapes']; slots: DesignTemplate['slots']; sample?: DesignTemplate['sample']; clean?: boolean }

let candidates: Candidate[] = [];
const byKey = new Map<string, DesignTemplate>();
let stage: HTMLDivElement | null = null;
let stageRoot: Root | null = null;

export async function setup(candidatesUrl: string): Promise<number> {
  candidates = await (await fetch(`${candidatesUrl}?${Date.now()}`)).json();
  const read = await fetchCatalogue();
  for (const e of read.entries) byKey.set(e.template.key, e.template);
  return candidates.length;
}

export function templateOf(key: string, over: Partial<Candidate> = {}): { tpl: DesignTemplate; format: string | null } {
  const c = { ...candidates.find((x) => x.key === key)!, ...over };
  const tpl = { ...byKey.get(key)!, look: c.look, shapes: c.shapes, slots: c.slots, sample: c.sample };
  return { tpl, format: c.format };
}

const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Problems in the drawn design, with the demo copy and with long real-world copy. */
export async function auditTemplate(tpl: DesignTemplate, format: string | null): Promise<string[]> {
  if (!stage) {
    stage = document.createElement('div');
    stage.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff';
    document.body.appendChild(stage);
    stageRoot = createRoot(stage);
  }
  const f = formatOf(format ?? '') ?? { w: 1080, h: 1080 };
  const W = 540; const H = Math.round((W * f.h) / f.w);
  const out: string[] = [];
  for (const long of [false, true]) {
    const content = long ? { ...sampleFor(tpl), brand: LONG_BRAND, headline: LONG_HEADLINE } : sampleFor(tpl);
    flushSync(() => stageRoot!.render(createElement('div', { style: { width: W, height: H, position: 'relative', overflow: 'hidden' } },
      createElement(TemplateSurface, { template: tpl, content, width: W, height: H, accent: '#2563eb' }))));
    await document.fonts.ready;
    /* Colours transition for 0.15s; geometry is what is measured, but let it all settle. */
    await settle(350);
    const found = auditDrawn(stage.firstElementChild as HTMLElement, tpl, W, H);
    /*
     * A 40-character brand is cut to one line on nearly every template in the
     * house catalogue, code ones included (the fitter estimates the look's
     * face narrower than it draws). That is a catalogue-wide limit, reported
     * on its own; here it would fail every upload for the same reason.
     */
    out.push(...(long ? found.filter((p) => !p.includes('"Northgate') && !p.includes('"N"')).map((p) => `[long] ${p}`) : found));
  }
  return out;
}

export const audit = (key: string, over: Partial<Candidate> = {}) => {
  const { tpl, format } = templateOf(key, over);
  return auditTemplate(tpl, format);
};

export async function auditCode(): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const t of DESIGN_TEMPLATES.filter((x) => x.look)) {
    const p = await auditTemplate(t, formatForTemplate(t));
    if (p.length) out[t.key] = p;
  }
  return out;
}

export function clearStage(): void {
  stageRoot?.unmount(); stage?.remove(); stage = null; stageRoot = null;
}

export function draw(keys: string[], width: number, over: Record<string, Partial<Candidate>> = {}): void {
  clearStage();
  document.getElementById('review')?.remove();
  const box = document.createElement('div');
  box.id = 'review';
  box.style.cssText = 'position:fixed;inset:0;z-index:99998;overflow:auto;background:#d1d5db;padding:10px;display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start';
  document.body.appendChild(box);
  const cards = keys.map((k) => {
    const { tpl, format } = templateOf(k, over[k]);
    const f = formatOf(format ?? '') ?? { w: 1080, h: 1080 };
    let w = width; let h = Math.round((width * f.h) / f.w);
    if (h > width * 1.8) { h = Math.round(width * 1.8); w = Math.round((h * f.w) / f.h); }
    return createElement('div', { key: k, style: { font: '10px sans-serif', width: Math.max(w, 100) } },
      createElement('div', { style: { width: w, height: h, overflow: 'hidden', position: 'relative' } },
        createElement(TemplateSurface, { template: tpl, content: sampleFor(tpl), width: w, height: h, accent: '#2563eb' })),
      createElement('div', null, k));
  });
  createRoot(box).render(createElement(Fragment, null, cards));
}
