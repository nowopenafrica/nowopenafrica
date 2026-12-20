import { describe, expect, it } from 'vitest';
import {
  adjustmentsCss, blendCss, copyStyle, cropCss, dropShadowCss, maskCss, outlineBorderCss,
  pasteStyle, readCrop, restoreOriginal, applyCutout, readMask, readShadow, replacePicture, safeColour, textShadowCss,
  textStrokeCss, transformCss,
} from './appearance';

describe('appearance readers', () => {
  it('refuses anything but a hex colour, so no url() can ride in through a style', () => {
    expect(safeColour('#ff0000', '#000')).toBe('#ff0000');
    expect(safeColour('red; background:url(x)', '#000')).toBe('#000');
    expect(safeColour(undefined, '#123')).toBe('#123');
  });

  it('whitelists blend modes and drops normal', () => {
    expect(blendCss('multiply')).toBe('multiply');
    expect(blendCss('normal')).toBeUndefined();
    expect(blendCss('plus-darker; x')).toBeUndefined();
  });

  it('clamps a shadow from a damaged document instead of refusing the design', () => {
    const s = readShadow({ x: 9, y: -9, blur: -1, colour: 'nope', opacity: 4 });
    expect(s).toEqual({ x: 0.2, y: -0.2, blur: 0, colour: '#000000', opacity: 1 });
    expect(readShadow(null)).toBeNull();
  });

  it('clamps crop zoom to 1..5 and the focal point to the picture', () => {
    expect(readCrop({ zoom: 0.2, x: -1, y: 3 })).toEqual({ zoom: 1, x: 0, y: 1 });
    expect(readCrop(undefined)).toEqual({ zoom: 1, x: 0.5, y: 0.5 });
  });

  it('turns an unknown mask into none', () => {
    expect(readMask({ shape: 'blob' }).shape).toBe('none');
  });
});

describe('appearance CSS', () => {
  it('rotates then mirrors, and says nothing when there is nothing to do', () => {
    expect(transformCss(0)).toBeUndefined();
    expect(transformCss(15, true, false)).toBe('rotate(15deg) scaleX(-1)');
    expect(transformCss(0, false, true)).toBe('scaleY(-1)');
  });

  it('draws shadows in page units so they scale with the design', () => {
    expect(dropShadowCss({ x: 0.01, y: 0.02, blur: 0.03, colour: '#000000', opacity: 0.5 }))
      .toBe('drop-shadow(1cqw 2cqw 3cqw rgba(0, 0, 0, 0.5))');
    expect(textShadowCss({ x: 0, y: 0.01, blur: 0, colour: '#fff', opacity: 1 }))
      .toBe('0cqw 1cqw 0cqw rgba(255, 255, 255, 1)');
    expect(dropShadowCss({ opacity: 0 })).toBeUndefined();
  });

  it('emits only the adjustments that change something', () => {
    expect(adjustmentsCss(undefined)).toBeUndefined();
    expect(adjustmentsCss({ brightness: 1, contrast: 1 })).toBeUndefined();
    expect(adjustmentsCss({ brightness: 1.2, grayscale: 1, blur: 0.01 }))
      .toBe('brightness(1.2) grayscale(1) blur(1cqw)');
  });

  it('keeps the focal point fixed while zooming', () => {
    expect(cropCss({ zoom: 2, x: 0.25, y: 0.75 })).toEqual({
      objectPosition: '25% 75%', transform: 'scale(2)', transformOrigin: '25% 75%',
    });
    expect(cropCss(undefined).transform).toBeUndefined();
  });

  it('makes a true circle in any box, and feathers with a mask image', () => {
    expect(maskCss({ shape: 'circle' }).clipPath).toBe('circle(closest-side at 50% 50%)');
    expect(maskCss({ shape: 'hexagon' }).clipPath).toMatch(/^polygon\(/);
    expect(maskCss({ shape: 'circle', feather: 0.1 }).maskImage).toContain('radial-gradient(circle closest-side');
    expect(maskCss({ shape: 'none' })).toEqual({});
  });

  it('draws no outline at zero width', () => {
    expect(outlineBorderCss({ colour: '#000', width: 0 })).toBeUndefined();
    expect(outlineBorderCss({ colour: '#000000', width: 0.005 })).toBe('0.5cqw solid #000000');
    expect(textStrokeCss({ colour: '#000000', width: 0.002 })).toMatchObject({ WebkitTextStroke: '0.2cqw #000000' });
  });
});

describe('copy and paste style', () => {
  const text = { type: 'text', id: 't', x: 0.1, text: 'Hello', colour: '#ff0000', size: 0.08, shadow: { x: 0, y: 0.01, blur: 0, colour: '#000', opacity: 1 }, opacity: 0.8 };
  const image = { type: 'image', id: 'i', x: 0.5, assetId: 'a', fit: 'cover', opacity: 1 };

  it('never copies content or position', () => {
    const s = copyStyle(text);
    expect(s.values).not.toHaveProperty('text');
    expect(s.values).not.toHaveProperty('x');
    expect(s.values.colour).toBe('#ff0000');
  });

  it('carries only shared fields across types', () => {
    const out = pasteStyle(image, copyStyle(text));
    expect(out.opacity).toBe(0.8);
    expect(out).toHaveProperty('shadow');
    expect(out).not.toHaveProperty('colour');
    expect(out.assetId).toBe('a');
  });

  it('returns the same object when nothing applies, so no empty undo is recorded', () => {
    const group = { type: 'group', id: 'g' };
    expect(pasteStyle(group, copyStyle(text))).toBe(group);
  });

  it('pasted values are copies, not shared references', () => {
    const out = pasteStyle({ ...text, id: 't2' }, copyStyle(text)) as typeof text;
    out.shadow.opacity = 0.1;
    expect(text.shadow.opacity).toBe(1);
  });
});

describe('smart replace', () => {
  it('keeps the frame and every effect, resets only the crop', () => {
    const img = { assetId: 'old', x: 0.1, y: 0.2, w: 0.3, h: 0.4, rotation: 12, mask: { shape: 'circle' }, adjust: { brightness: 1.2 }, crop: { zoom: 3, x: 0.1, y: 0.9 } };
    const out = replacePicture(img, 'new');
    expect(out).toEqual({ assetId: 'new', x: 0.1, y: 0.2, w: 0.3, h: 0.4, rotation: 12, mask: { shape: 'circle' }, adjust: { brightness: 1.2 } });
  });
});

describe('cut-outs', () => {
  it('keeps the crop, remembers the FIRST original, and restores it', () => {
    const img = { assetId: 'photo', crop: { zoom: 2, x: 0.4, y: 0.4 } };
    const once = applyCutout(img, 'cut-1');
    const twice = applyCutout(once, 'cut-2');
    expect(twice).toEqual({ assetId: 'cut-2', crop: img.crop, originalAssetId: 'photo' });
    expect(restoreOriginal(twice)).toEqual({ assetId: 'photo', crop: img.crop });
    expect(restoreOriginal(img)).toBe(img);
  });
  it('replacing the picture forgets the original', () => {
    expect(replacePicture({ assetId: 'cut', originalAssetId: 'photo' }, 'new')).toEqual({ assetId: 'new' });
  });
});
