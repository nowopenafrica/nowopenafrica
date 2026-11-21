import { describe, expect, it } from 'vitest';
import { shrinkToFit } from './fit';
import { exportFileName } from './formats';

describe('shrinkToFit', () => {
  it('keeps the maximum when it fits', () => {
    expect(shrinkToFit(() => true, 96, 40)).toEqual({ px: 96, overflow: false });
  });
  it('reports overflow at the minimum when nothing fits', () => {
    expect(shrinkToFit(() => false, 96, 40)).toEqual({ px: 40, overflow: true });
  });
  it('finds the largest size that fits', () => {
    expect(shrinkToFit((px) => px <= 71, 96, 40)).toEqual({ px: 71, overflow: false });
  });
});

describe('exportFileName', () => {
  it('names files by business and format', () => {
    expect(exportFileName('MeatClub NG', 'portrait')).toBe('nowopen-spotlight-meatclub-ng-portrait.png');
    expect(exportFileName('MeatClub NG', 'pdf')).toBe('nowopen-spotlight-meatclub-ng-pdf.pdf');
    expect(exportFileName('', 'mp4')).toBe('nowopen-spotlight-business-mp4.mp4');
  });
});

describe('exportFileName for long names', () => {
  it('keeps the shape and length whole however long the name', () => {
    expect(exportFileName("Gemmy's Men's Clothing & Fashion House Lagos", 'mp4', undefined, 'portrait-10s'))
      .toBe('nowopen-spotlight-gemmy-s-men-s-clothing-fashion-house-lag-portrait-10s-mp4.mp4');
    expect(exportFileName('Meatclub', 'mp4', undefined, 'story-15s')).toBe('nowopen-spotlight-meatclub-story-15s-mp4.mp4');
  });
});

