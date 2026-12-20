/*
 * The motion template code, loaded on demand: 134 template files are far too
 * much for the Create page's first load, so nothing imports them statically.
 */
import type * as Adapter from '../../vendor/motion-templates/src/editorAdapter.ts';
import type { MotionTemplate } from '../../vendor/motion-templates/src/engine.ts';

export interface MotionKit {
  createInstance: typeof Adapter.createInstance;
  renderInstance: typeof Adapter.renderInstance;
  describeTemplate: typeof Adapter.describeTemplate;
  validateInstance: typeof Adapter.validateInstance;
  clipSourceTime: typeof Adapter.clipSourceTime;
  audioSlot: typeof Adapter.audioSlot;
  outputOf: typeof Adapter.outputOf;
  templateById: (id: string) => MotionTemplate | undefined;
}

let pending: Promise<MotionKit> | null = null;

export function loadMotionKit(): Promise<MotionKit> {
  pending ??= Promise.all([
    import('../../vendor/motion-templates/src/editorAdapter.ts'),
    import('../../vendor/motion-templates/src/templates/index.ts'),
  ]).then(([a, t]) => ({
    createInstance: a.createInstance,
    renderInstance: a.renderInstance,
    describeTemplate: a.describeTemplate,
    validateInstance: a.validateInstance,
    clipSourceTime: a.clipSourceTime,
    audioSlot: a.audioSlot,
    outputOf: a.outputOf,
    templateById: t.templateById,
  })).catch((e) => { pending = null; throw e; });
  return pending;
}

export type TemplateInstance = Adapter.TemplateInstance;
