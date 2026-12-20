import { describe, expect, it } from 'vitest';
import { actionFor, isTypingTarget, keyLabel, SHORTCUTS } from './shortcuts';

describe('actionFor', () => {
  it('maps Ctrl and Cmd the same way', () => {
    expect(actionFor({ key: 'c', ctrlKey: true })).toBe('copy');
    expect(actionFor({ key: 'c', metaKey: true })).toBe('copy');
  });

  it('lets the more specific binding win', () => {
    expect(actionFor({ key: 'g', ctrlKey: true })).toBe('group');
    expect(actionFor({ key: 'G', ctrlKey: true, shiftKey: true })).toBe('ungroup');
    expect(actionFor({ key: 'z', ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(actionFor({ key: 'c', ctrlKey: true, altKey: true })).toBe('copyStyle');
  });

  it('reads the shifted bracket the keyboard actually reports', () => {
    expect(actionFor({ key: ']', ctrlKey: true })).toBe('forward');
    expect(actionFor({ key: '}', ctrlKey: true, shiftKey: true })).toBe('toFront');
    expect(actionFor({ key: '{', ctrlKey: true, shiftKey: true })).toBe('toBack');
  });

  it('accepts ? with or without Shift reported', () => {
    expect(actionFor({ key: '?', shiftKey: true })).toBe('help');
    expect(actionFor({ key: '?' })).toBe('help');
    expect(actionFor({ key: '/', shiftKey: true })).toBe('help');
    expect(actionFor({ key: '/' })).toBeNull();
  });

  it('ignores plain letters, so typing on the canvas does nothing', () => {
    expect(actionFor({ key: 'c' })).toBeNull();
    expect(actionFor({ key: 'g', shiftKey: true })).toBeNull();
  });

  it('every action in the table is reachable by its own binding', () => {
    for (const b of SHORTCUTS) {
      expect(actionFor({ key: b.key, ctrlKey: b.mod, shiftKey: b.shift, altKey: b.alt })).toBe(b.action);
    }
  });
});

describe('keyLabel', () => {
  it('writes Windows and Mac labels', () => {
    expect(keyLabel({ key: 'g', mod: true, shift: true }, false)).toBe('Ctrl+Shift+G');
    expect(keyLabel({ key: 'g', mod: true, shift: true }, true)).toBe('⌘⇧G');
    expect(keyLabel({ key: 'Escape' }, false)).toBe('Esc');
  });
});

describe('isTypingTarget', () => {
  it('treats text fields as typing and sliders as not', () => {
    const text = document.createElement('input');
    const range = document.createElement('input');
    range.type = 'range';
    expect(isTypingTarget(text)).toBe(true);
    expect(isTypingTarget(range)).toBe(false);
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true);
    expect(isTypingTarget(document.createElement('button'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
