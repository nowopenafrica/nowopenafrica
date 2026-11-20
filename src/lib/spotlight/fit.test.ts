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
