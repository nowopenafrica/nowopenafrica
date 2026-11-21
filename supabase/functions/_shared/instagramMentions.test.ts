import { describe, expect, it } from 'vitest';
import { mentionedHandles } from './instagramMentions';

describe('mentionedHandles', () => {
  it('finds the accounts a caption tags, once each, in order', () => {
    expect(mentionedHandles('Cake by @sweetbites_ng, venue @the.loft.lagos and again @SweetBites_NG!'))
      .toEqual(['sweetbites_ng', 'the.loft.lagos']);
  });

  it('skips the business itself, platforms and our own account', () => {
    expect(mentionedHandles('Follow @meatclubng and @nowopenafrica on @instagram', 'meatclubng')).toEqual([]);
  });

  it('does not read an email address as a handle', () => {
    expect(mentionedHandles('Write to orders@meatclub.com or hello@shop.ng')).toEqual([]);
    expect(mentionedHandles('Email us @ orders.meatclub.com')).toEqual([]);
  });

  it('ignores numbers, trailing dots and very short tags', () => {
    expect(mentionedHandles('@12345 @ab @realshop.')).toEqual(['realshop']);
  });

  it('caps how many it returns', () => {
    const caption = Array.from({ length: 20 }, (_, i) => `@shop${i}x`).join(' ');
    expect(mentionedHandles(caption, null, 5)).toHaveLength(5);
  });
});
