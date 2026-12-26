import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DesignObject, DesignPage } from '../../lib/studio/designDocument';
import { templateByKey } from '../../lib/designTemplates';
import DesignSurface from './DesignSurface';
import TemplateSurface, { type TemplateContent } from './TemplateSurface';

describe('a picture in two colours', () => {
  const page = (duotone: unknown) => ({
    id: 'p', name: 'P', width: 1000, height: 1000,
    objects: [{ id: 'i', type: 'image', name: 'Photo', assetId: 'https://x.test/a.jpg', fit: 'cover', x: 0, y: 0, w: 1, h: 1, z: 1, rotation: 0, opacity: 1, visible: true, locked: false, duotone } as unknown as DesignObject],
  } as DesignPage);
  it('draws the two colours, and ignores ones that are not colours', () => {
    expect(render(<DesignSurface page={page(['#000000', '#ffcc00'])} accent="#000" />).container.innerHTML).toContain('-duo');
    expect(render(<DesignSurface page={page(['url(#x)', '#ffcc00'])} accent="#000" />).container.innerHTML).not.toContain('-duo');
  });
});

describe('a card drawn to be taken apart', () => {
  const content: TemplateContent = {
    brand: 'Mama Put', eyebrow: 'Now', headline: 'Two plates', subline: 'Friday', meta: 'nowopenafrica.com', cta: 'Book now',
    services: ['Rice'], stats: [], contact: ['0803 000 0000'], price: [{ label: 'Rice', price: '₦2,000' }], logoUrl: null, qrUrl: null,
  };
  it('says which slot is which only when asked', () => {
    const template = templateByKey('price-list')!;
    const plain = render(<TemplateSurface template={template} content={content} width={640} height={640} accent="#2563eb" />).container.innerHTML;
    const marked = render(<TemplateSurface template={template} content={content} width={640} height={640} accent="#2563eb" forLayers />).container;
    expect(plain).not.toMatch(/data-(slot|group|ground)/);
    expect(marked.querySelector('[data-slot="headline"]')).not.toBeNull();
    expect(marked.querySelector('[data-ground]')).not.toBeNull();
  });
});
