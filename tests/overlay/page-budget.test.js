import { describe, it, expect } from 'vitest';
import { pageBudget, fitFontSize, cardCapPx, MAX_CARD_VH } from '../../src/overlay/style-math.js';

describe('cardCapPx', () => {
  it('is half the screen height', () => {
    expect(cardCapPx(1080, 0)).toBe(540);
  });
  it('is the card minimum height when that is taller', () => {
    expect(cardCapPx(1080, 680)).toBe(680);
  });
});

describe('pageBudget', () => {
  it('is an integer of at least 40', () => {
    for (const c of ['fs-sm', 'fs-md', 'fs-lg', 'fs-xl']) {
      for (const s of [0.5, 1, 1.5]) {
        const b = pageBudget(c, s);
        expect(Number.isInteger(b)).toBe(true);
        expect(b).toBeGreaterThanOrEqual(40);
      }
    }
  });
  it('gives smaller text size classes more characters per page', () => {
    expect(pageBudget('fs-sm', 1)).toBeGreaterThan(pageBudget('fs-xl', 1));
  });
  it('shrinks or holds as the scale grows', () => {
    expect(pageBudget('fs-md', 1.5)).toBeLessThanOrEqual(pageBudget('fs-md', 1));
  });
  it('falls back to the medium class for an unknown one', () => {
    expect(pageBudget('nope', 1)).toBe(pageBudget('fs-md', 1));
  });
});

describe('fitFontSize', () => {
  it('steps down until the measured height fits', () => {
    expect(fitFontSize(46, 18, (px) => px * 10, 300)).toBe(30);
  });
  it('keeps the start size when it already fits', () => {
    expect(fitFontSize(46, 18, (px) => px * 10, 1000)).toBe(46);
  });
  it('never enlarges text that is already smaller than the floor', () => {
    expect(fitFontSize(13, 18, () => 0, 100)).toBe(13);
    expect(fitFontSize(13, 18, () => 999, 100)).toBe(13);
  });
  it('stops at the floor when nothing fits', () => {
    expect(fitFontSize(46, 18, (px) => px * 1000, 300)).toBe(18);
  });
});

describe('MAX_CARD_VH', () => {
  it('is half the screen', () => {
    expect(MAX_CARD_VH).toBe(50);
  });
});
