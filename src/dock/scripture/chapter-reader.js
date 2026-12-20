import { nextPage, prevPage } from '../../scripture/pages.js';
import { BIBLE_BOOKS } from '../../scripture/books.js';
import { buildReference } from '../../scripture/reference.js';

/**
 * Holds one loaded chapter and the page being shown. No DOM.
 * next() / prev() resolve to { page } | { end: true } | { error } | { stale: true }.
 * A snapshot is { bookId, chapter, verses, page, nextPos }; next() pushes the one it leaves
 * onto a history stack so prev() returns to exactly the page that was there before.
 */
/** The shown verse numbers as runs of neighbours in the chapter: [[3, 5], [9, 9]]. */
function runsOf(numbers, chapterVerses) {
  const place = new Map(chapterVerses.map((v, i) => [v.n, i]));
  const runs = [];
  for (const n of numbers) {
    const last = runs[runs.length - 1];
    if (last && place.get(n) === place.get(last[1]) + 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs;
}

export function createChapterReader({ api, getTranslation, getBudget, getSingle = () => false }) {
  // With "one verse per page" on, anything without an explicit range stops after its first verse.
  const cap = (verse, through = Infinity) => (through === Infinity && getSingle() ? verse : through);
  let cur = null;
  let history = [];
  let token = 0;

  async function load(bookId, chapter) {
    const mine = ++token;
    const translation = getTranslation();
    const result = await api.fetchChapter(translation, bookId, chapter);
    if (mine !== token) return { stale: true };
    return result.error ? result : { ...result, translation };
  }

  const firstPos = (verses) => ({ verse: verses[0].n, part: 0 });

  async function open({ bookId, chapter, verse, through = Infinity }) {
    const result = await load(bookId, chapter);
    if (result.stale) return false;
    history = [];
    cur = null;
    if (result.error) return false;
    const { page, nextPos } = nextPage(result.verses, { verse, part: 0 }, getBudget(), cap(verse, through));
    if (!page) return false;
    cur = { bookId, chapter, verses: result.verses, translation: result.translation, page, nextPos };
    return true;
  }

  function startAt(verse, through = Infinity) {
    if (!cur) return null;
    const { page, nextPos } = nextPage(cur.verses, { verse, part: 0 }, getBudget(), cap(verse, through));
    if (!page) return null;
    history = [];
    cur = { ...cur, page, nextPos, sel: null };
    return page;
  }

  const afterVerse = (verses, max) => {
    const v = verses.find((x) => x.n > max);
    return v ? { verse: v.n, part: 0 } : null;
  };

  /** Show separate verses together (Ctrl-tap). Too many for one page are paged; Next then carries on after the highest. */
  function startSet(numbers) {
    if (!cur) return null;
    const wanted = new Set(numbers);
    const sel = cur.verses.filter((v) => wanted.has(v.n));
    if (!sel.length) return null;
    const { page, nextPos } = nextPage(sel, { verse: sel[0].n, part: 0 }, getBudget());
    const selMax = sel[sel.length - 1].n;
    history = [];
    cur = { ...cur, page, nextPos: nextPos || afterVerse(cur.verses, selMax), sel: nextPos ? sel : null, selMax };
    return page;
  }

  async function next() {
    if (!cur) return { error: 'No chapter is loaded.' };
    if (cur.nextPos && cur.sel) {   // still inside a Ctrl-tap selection that needs more than one page
      const { page, nextPos } = nextPage(cur.sel, cur.nextPos, getBudget());
      history.push(cur);
      cur = { ...cur, page, nextPos: nextPos || afterVerse(cur.verses, cur.selMax), sel: nextPos ? cur.sel : null };
      return { page };
    }
    if (cur.nextPos) {
      const { page, nextPos } = nextPage(cur.verses, cur.nextPos, getBudget(), cap(cur.nextPos.verse));
      history.push(cur);
      cur = { ...cur, page, nextPos };
      return { page };
    }
    let bookId = cur.bookId, chapter = cur.chapter + 1;
    if (chapter > BIBLE_BOOKS[bookId - 1][2]) {
      bookId += 1;
      chapter = 1;
      if (bookId > BIBLE_BOOKS.length) return { end: true };
    }
    const result = await load(bookId, chapter);
    if (result.stale || result.error) return result;
    const { page, nextPos } = nextPage(result.verses, firstPos(result.verses), getBudget(), cap(result.verses[0].n));
    history.push(cur);
    cur = { bookId, chapter, verses: result.verses, translation: result.translation, page, nextPos };
    return { page };
  }

  async function prev() {
    if (!cur) return { error: 'No chapter is loaded.' };
    if (history.length) {
      cur = history.pop();
      return { page: cur.page };
    }
    const before = prevPage(cur.verses, cur.page.startPos, getBudget(), getSingle());
    if (before) {
      cur = { ...cur, page: before, nextPos: cur.page.startPos, sel: null };
      return { page: before };
    }
    let bookId = cur.bookId, chapter = cur.chapter - 1;
    if (chapter < 1) {
      bookId -= 1;
      if (bookId < 1) return { end: true };
      chapter = BIBLE_BOOKS[bookId - 1][2];
    }
    const result = await load(bookId, chapter);
    if (result.stale || result.error) return result;
    const last = result.verses[result.verses.length - 1].n;
    const page = prevPage(result.verses, { verse: last + 1, part: 0 }, getBudget(), getSingle());
    cur = { bookId, chapter, verses: result.verses, translation: result.translation, page, nextPos: null };
    return { page };
  }

  function current() {
    if (!cur) return null;
    const { bookId, chapter, verses, page, translation } = cur;
    const book = BIBLE_BOOKS[bookId - 1][0];
    const groups = runsOf(page.verses, verses);
    const span = buildReference(book, chapter, page.startVerse, page.endVerse);
    const part = page.parts > 1 ? ` (${page.part} of ${page.parts})` : '';
    const reference = groups.length === 1
      ? span + part
      : `${book} ${chapter}:` + groups.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(', ');
    return { page, bookId, chapter, verses, translation, groups, span, reference };
  }

  /** Load the same chapter again (a translation change), keeping the page's first verse. */
  function reload() {
    if (!cur) return Promise.resolve(false);
    const { bookId, chapter, page } = cur;
    return open({ bookId, chapter, verse: page.startVerse, through: page.endVerse });
  }

  /** Forget the chapter (and drop any load still in flight), so stepping falls back to one verse at a time. */
  function reset() {
    token += 1;
    cur = null;
    history = [];
  }

  return { open, startAt, startSet, next, prev, current, reload, reset, active: () => cur !== null };
}
