import { describe, it, expect, vi } from 'vitest';
import { createChapterReader } from '../../../src/dock/scripture/chapter-reader.js';

// Ten verses per chapter: "word1" ... "word10". With a budget of 25, pages hold 1-4, 5-8, 9-10 from verse 1.
const chapterOf = (count = 10) => Array.from({ length: count }, (_, i) => ({ n: i + 1, text: 'word' + (i + 1) }));

function setup({ translation = 'KJV', fetchChapter } = {}) {
  const state = { translation };
  const api = { fetchChapter: vi.fn(fetchChapter || (async () => ({ verses: chapterOf() }))) };
  const reader = createChapterReader({ api, getTranslation: () => state.translation, getBudget: () => 25, getSingle: () => !!state.single });
  return { reader, api, state };
}
const JOHN = 43;
const start = (r) => r.current().page.startVerse;
const end = (r) => r.current().page.endVerse;

describe('open and current', () => {
  it('shows the page that starts at the verse, with a reference', async () => {
    const { reader } = setup();
    expect(await reader.open({ bookId: JOHN, chapter: 3, verse: 1 })).toBe(true);
    expect(reader.active()).toBe(true);
    expect(reader.current().reference).toBe('John 3:1-4');
    expect(reader.current().verses).toHaveLength(10);
  });

  it('through limits the first page only', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1, through: 2 });
    expect(end(reader)).toBe(2);
    await reader.next();
    expect(start(reader)).toBe(3);
    expect(end(reader)).toBe(6);
  });

  it('labels the parts of a split verse', async () => {
    const long = { verses: [{ n: 1, text: 'one two three four five six seven eight nine' }] };
    const { reader } = setup({ fetchChapter: async () => long });
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    expect(reader.current().reference).toMatch(/^John 3:1 \(1 of \d+\)$/);
  });

  it('a failed load makes the reader inactive', async () => {
    const { reader } = setup({ fetchChapter: async () => ({ error: 'No connection.' }) });
    expect(await reader.open({ bookId: JOHN, chapter: 3, verse: 1 })).toBe(false);
    expect(reader.active()).toBe(false);
    expect(reader.current()).toBeNull();
  });
});

describe('translation of the loaded chapter', () => {
  it('current() reports the translation the chapter was loaded in, even after the setting changes', async () => {
    const { reader, state } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    state.translation = 'WEB';
    expect(reader.current().translation).toBe('KJV');
  });

  it('reset() makes the reader inactive', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    reader.reset();
    expect(reader.active()).toBe(false);
    expect(reader.current()).toBeNull();
  });
});

describe('one verse per page', () => {
  it('Next and Previous step a verse at a time, from a typed lookup, a tap and across chapters', async () => {
    const { reader, state } = setup();
    state.single = true;
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    expect([start(reader), end(reader)]).toEqual([1, 1]);
    await reader.next();
    expect([start(reader), end(reader)]).toEqual([2, 2]);
    reader.startAt(5, 5);
    await reader.prev();
    expect([start(reader), end(reader)]).toEqual([4, 4]);
    await reader.next();
    expect([start(reader), end(reader)]).toEqual([5, 5]);
    await reader.next();
    expect([start(reader), end(reader)]).toEqual([6, 6]);
    reader.startAt(10, 10);
    await reader.next();
    expect(reader.current().reference).toBe('John 4:1');
    await reader.prev();
    expect(reader.current().reference).toBe('John 3:10');
  });

  it('a typed range still shows what was asked for, then Next steps one verse at a time', async () => {
    const { reader, state } = setup();
    state.single = true;
    await reader.open({ bookId: JOHN, chapter: 3, verse: 2, through: 6 });
    expect([start(reader), end(reader)]).toEqual([2, 5]);
    await reader.next();
    expect([start(reader), end(reader)]).toEqual([6, 6]);
  });

  it('turning it off goes back to filling the card', async () => {
    const { reader, state } = setup();
    state.single = true;
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    state.single = false;
    await reader.next();
    expect([start(reader), end(reader)]).toEqual([2, 5]);
  });
});

describe('startSet', () => {
  it('shows separate verses together, in order, with a grouped reference', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    reader.startSet([7, 3]);
    expect(reader.current().page.verses).toEqual([3, 7]);
    expect(reader.current().page.text).toBe('word3 word7');
    expect(reader.current().reference).toBe('John 3:3, 7');
    reader.startSet([3, 4, 5, 9]);
    expect(reader.current().reference).toBe('John 3:3-5, 9');
    expect(reader.current().groups).toEqual([[3, 5], [9, 9]]);
    reader.startSet([4, 5]);
    expect(reader.current().reference).toBe('John 3:4-5');
  });

  it('Next carries on after the highest selected verse', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    reader.startSet([2, 4]);
    await reader.next();
    expect(start(reader)).toBe(5);
  });

  it('a selection too big for one page is paged, then carries on', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    reader.startSet([1, 2, 3, 4, 5, 6, 8]);
    expect(reader.current().page.verses).toEqual([1, 2, 3, 4]);
    await reader.next();
    expect(reader.current().page.verses).toEqual([5, 6, 8]);
    await reader.next();
    expect(start(reader)).toBe(9);
    await reader.prev();
    expect(reader.current().page.verses).toEqual([5, 6, 8]);
  });

  it('ignores an empty or unknown selection', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    expect(reader.startSet([])).toBeNull();
    expect(reader.startSet([99])).toBeNull();
    expect(start(reader)).toBe(1);
  });
});

describe('startAt', () => {
  it('begins a page at the tapped verse', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    expect(reader.startAt(5).startVerse).toBe(5);
    expect(end(reader)).toBe(8);
  });

  it('with through, shows only that verse and Next carries on after it', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    reader.startAt(5, 5);
    expect([start(reader), end(reader)]).toEqual([5, 5]);
    await reader.next();
    expect(start(reader)).toBe(6);
    await reader.prev();
    expect([start(reader), end(reader)]).toEqual([5, 5]);
  });
});

describe('next and prev', () => {
  it('carries on into the next chapter after the last page', async () => {
    const { reader, api } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 9 });
    const r = await reader.next();
    expect(r.page.startVerse).toBe(1);
    expect(reader.current().reference).toBe('John 4:1-4');
    expect(api.fetchChapter).toHaveBeenLastCalledWith('KJV', JOHN, 4);
  });

  it('goes back into the last page of the previous chapter', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 4, verse: 1 });
    await reader.prev();
    expect(reader.current().reference).toBe('John 3:7-10');
  });

  it('crosses from one book into the next', async () => {
    const { reader, api } = setup();
    await reader.open({ bookId: JOHN, chapter: 21, verse: 9 });
    await reader.next();
    expect(api.fetchChapter).toHaveBeenLastCalledWith('KJV', JOHN + 1, 1);
  });

  it('stops at the ends of the Bible', async () => {
    const { reader } = setup();
    await reader.open({ bookId: 1, chapter: 1, verse: 1 });
    expect(await reader.prev()).toEqual({ end: true });
    expect(reader.current().reference).toBe('Genesis 1:1-4');
    await reader.open({ bookId: 66, chapter: 22, verse: 9 });
    expect(await reader.next()).toEqual({ end: true });
  });

  it('reports a failed chapter load without losing the current page', async () => {
    let fail = false;
    const { reader } = setup({ fetchChapter: async () => (fail ? { error: 'No connection.' } : { verses: chapterOf() }) });
    await reader.open({ bookId: JOHN, chapter: 3, verse: 9 });
    fail = true;
    expect(await reader.next()).toEqual({ error: 'No connection.' });
    expect(start(reader)).toBe(9);
  });

  it('previous then next lands on the same page, from the start and from a tapped verse', async () => {
    const { reader } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    await reader.next(); await reader.next();
    expect([start(reader), end(reader)]).toEqual([9, 10]);
    await reader.prev();
    expect([start(reader), end(reader)]).toEqual([5, 8]);
    await reader.prev();
    expect([start(reader), end(reader)]).toEqual([1, 4]);
    await reader.next();
    expect([start(reader), end(reader)]).toEqual([5, 8]);

    reader.startAt(3);
    expect([start(reader), end(reader)]).toEqual([3, 6]);
    await reader.prev();
    expect([start(reader), end(reader)]).toEqual([1, 2]);
    await reader.next();
    expect([start(reader), end(reader)]).toEqual([3, 6]);
  });
});

describe('races and reloads', () => {
  it('a slow load that finishes last does not overwrite the newer open', async () => {
    const gates = {};
    const { reader } = setup({ fetchChapter: (tr, book, ch) => new Promise((resolve) => { gates[ch] = () => resolve({ verses: chapterOf() }); }) });
    const first = reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    const second = reader.open({ bookId: JOHN, chapter: 5, verse: 1 });
    gates[5]();
    expect(await second).toBe(true);
    gates[3]();
    expect(await first).toBe(false);
    expect(reader.current().chapter).toBe(5);
  });

  it('reload fetches the same chapter in the new translation and keeps the verse', async () => {
    const { reader, api, state } = setup();
    await reader.open({ bookId: JOHN, chapter: 3, verse: 1 });
    reader.startAt(5);
    state.translation = 'WEB';
    expect(await reader.reload()).toBe(true);
    expect(api.fetchChapter).toHaveBeenLastCalledWith('WEB', JOHN, 3);
    expect(start(reader)).toBe(5);
  });
});
