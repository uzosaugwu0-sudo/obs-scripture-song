import { describe, it, expect } from 'vitest';
import { splitVerse, nextPage, prevPage } from '../../src/scripture/pages.js';

const V = (n, text) => ({ n, text });
const chapter = [V(1, 'aaaa aaaa'), V(2, 'bbbb bbbb'), V(3, 'cccc cccc'), V(4, 'dddd dddd')];

describe('splitVerse', () => {
  it('returns one part when it fits', () => {
    expect(splitVerse('short one', 50)).toEqual(['short one']);
  });
  it('splits at sentence ends first', () => {
    const t = 'First sentence here. Second sentence here. Third one.';
    const parts = splitVerse(t, 25);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0]).toBe('First sentence here.');
    parts.forEach((p) => expect(p.length).toBeLessThanOrEqual(25));
  });
  it('falls back to commas, then words', () => {
    const commas = splitVerse('alpha beta gamma, delta epsilon zeta, eta theta', 22);
    commas.forEach((p) => expect(p.length).toBeLessThanOrEqual(22));
    expect(commas[0]).toBe('alpha beta gamma,');
    const words = splitVerse('one two three four five six seven', 10);
    words.forEach((p) => expect(p.length).toBeLessThanOrEqual(10));
    expect(words.join(' ')).toBe('one two three four five six seven');
  });
  it('splits text with no spaces by characters', () => {
    const t = '天地起初神創造天地起初神創造';
    const parts = splitVerse(t, 5);
    parts.forEach((p) => expect(p.length).toBeLessThanOrEqual(5));
    expect(parts.join('')).toBe(t);
  });
});

describe('nextPage', () => {
  it('fills whole verses up to the budget and returns the following position', () => {
    const { page, nextPos } = nextPage(chapter, { verse: 1, part: 0 }, 20);
    expect(page.startVerse).toBe(1);
    expect(page.endVerse).toBe(2);
    expect(page.text).toBe('aaaa aaaa bbbb bbbb');
    expect(page.parts).toBe(1);
    expect(nextPos).toEqual({ verse: 3, part: 0 });
  });
  it('lists the verse numbers on the page', () => {
    expect(nextPage(chapter, { verse: 1, part: 0 }, 20).page.verses).toEqual([1, 2]);
    const gap = [V(1, 'a'), V(3, 'c'), V(7, 'g')];
    expect(nextPage(gap, { verse: 1, part: 0 }, 1000).page.verses).toEqual([1, 3, 7]);
    const long = [V(1, 'One two three four five six seven eight')];
    expect(nextPage(long, { verse: 1, part: 0 }, 15).page.verses).toEqual([1]);
  });
  it('always takes at least one verse', () => {
    const { page } = nextPage(chapter, { verse: 2, part: 0 }, 3);
    expect(page.startVerse).toBe(2);
    expect(page.endVerse).toBe(2);
  });
  it('splits a verse longer than the budget and labels the parts', () => {
    const long = [V(1, 'One two three four five six seven eight')];
    const first = nextPage(long, { verse: 1, part: 0 }, 15);
    expect(first.page.parts).toBeGreaterThan(1);
    expect(first.page.part).toBe(1);
    expect(first.nextPos).toEqual({ verse: 1, part: 1 });
    const second = nextPage(long, first.nextPos, 15);
    expect(second.page.part).toBe(2);
  });
  it('stops at through', () => {
    const { page, nextPos } = nextPage(chapter, { verse: 1, part: 0 }, 1000, 2);
    expect(page.endVerse).toBe(2);
    expect(nextPos).toEqual({ verse: 3, part: 0 });
  });
  it('skips gaps in verse numbers', () => {
    const gap = [V(1, 'a'), V(2, 'b'), V(4, 'd')];
    const { page, nextPos } = nextPage(gap, { verse: 2, part: 0 }, 1000);
    expect(page.endVerse).toBe(4);
    expect(nextPos).toBeNull();
    expect(nextPage(gap, { verse: 3, part: 0 }, 1000).page.startVerse).toBe(4);
  });
  it('gives nextPos null from the last verse and handles an empty chapter', () => {
    expect(nextPage(chapter, { verse: 4, part: 0 }, 1000).nextPos).toBeNull();
    expect(nextPage([], { verse: 1, part: 0 }, 100)).toEqual({ page: null, nextPos: null });
  });
});

describe('prevPage', () => {
  it('fills backward from the verse before pos', () => {
    const page = prevPage(chapter, { verse: 3, part: 0 }, 20);
    expect(page.startVerse).toBe(1);
    expect(page.endVerse).toBe(2);
  });
  it('with single, takes only the one verse before pos', () => {
    const page = prevPage(chapter, { verse: 3, part: 0 }, 1000, true);
    expect([page.startVerse, page.endVerse]).toEqual([2, 2]);
  });
  it('returns null at the very start', () => {
    expect(prevPage(chapter, { verse: 1, part: 0 }, 20)).toBeNull();
  });
  it('returns the last part of a split verse when pos is the next verse', () => {
    const long = [V(1, 'One two three four five six seven eight'), V(2, 'x')];
    const page = prevPage(long, { verse: 2, part: 0 }, 15);
    expect(page.startVerse).toBe(1);
    expect(page.part).toBe(page.parts);
  });
});
