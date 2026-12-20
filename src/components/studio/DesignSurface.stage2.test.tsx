import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';

import DesignSurface from './DesignSurface';
import type { DesignObject, DesignPage } from '../../lib/studio/designDocument';

const base = { rotation: 0, opacity: 1, visible: true, locked: false, z: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2 };

const page = (objects: DesignObject[], over: Partial<DesignPage> = {}): DesignPage => ({
  id: 'p1', name: 'Page 1', width: 1080, height: 1080, objects,
  background: '#ff0000',
  backgroundMedia: { assetId: 'user/studio/bg.png', kind: 'image', fit: 'cover', dim: 0.3 },
  ...over,
} as DesignPage);

const icon = (over: Record<string, unknown> = {}) => ({
  ...base, id: 'ic', type: 'icon', name: 'Phone', icon: 'Phone',
  elements: [['path', { d: 'M5 12h14' }], ['script', { src: 'x' }], ['circle', { cx: '12', cy: '12', r: '3', onload: 'x' }]],
  colour: '#e11d48', strokeWidth: 3, ...over,
} as unknown as DesignObject);

describe('transparent export surface', () => {
  it('draws the page colour and background picture normally', () => {
    const { container } = render(<DesignSurface page={page([])} accent="#000" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.background).toContain('rgb(255, 0, 0)');
    expect(container.querySelector('img')).not.toBeNull();
  });

  it('leaves out page colour, background picture and its veil when transparent', () => {
    const { container } = render(<DesignSurface page={page([icon()])} accent="#000" transparent />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.background).toBe('transparent');
    expect(container.querySelector('img')).toBeNull();
    /* The objects are still there. */
    expect(container.querySelector('[data-object-id="ic"]')).not.toBeNull();
  });
});

describe('icon objects', () => {
  it('draw only whitelisted shapes in their own colour and weight', () => {
    const { container } = render(<DesignSurface page={page([icon()], { backgroundMedia: undefined })} accent="#000" />);
    const svg = container.querySelector('svg[data-object-id="ic"]') as SVGElement;
    expect(svg.getAttribute('stroke')).toBe('#e11d48');
    expect(svg.getAttribute('stroke-width')).toBe('3');
    expect(svg.getAttribute('fill')).toBe('none');
    expect(svg.querySelector('script')).toBeNull();
    expect(svg.querySelector('circle')?.getAttribute('onload')).toBeNull();
    expect(svg.children.length).toBe(2);
  });

  it('fills when asked, and refuses a colour that is not hex', () => {
    const { container } = render(<DesignSurface page={page([icon({ filled: true, colour: 'url(#x)' })], { backgroundMedia: undefined })} accent="#000" />);
    const svg = container.querySelector('svg[data-object-id="ic"]') as SVGElement;
    expect(svg.getAttribute('fill')).toBe('#111827');
    expect(svg.getAttribute('stroke')).toBe('#111827');
  });
});
