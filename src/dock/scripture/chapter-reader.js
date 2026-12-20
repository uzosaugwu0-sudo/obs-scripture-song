import { nextPage, prevPage } from '../../scripture/pages.js';
import { BIBLE_BOOKS } from '../../scripture/books.js';
import { buildReference } from '../../scripture/reference.js';

/**
 * Holds one loaded chapter and the page being shown. No DOM.
 * next() / prev() resolve to { page } | { end: true } | { error } | { stale: true }.
 * A snapshot is { bookId, chapter, verses, page, nextPos }; next() pushes the one it leaves
 * onto a history stack so prev() returns to exactly the page that was there before.
 */
export function createChapterReader({ api, getTranslation, getBudget }) {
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
    const { page, nextPos } = nextPage(result.verses, { verse, part: 0 }, getBudget(), through);
    if (!page) return false;
    cur = { bookId, chapter, verses: result.verses, translation: result.translation, page, nextPos };
    return true;
  }

  function startAt(verse, through = Infinity) {
    if (!cur) return null;
    const { page, nextPos } = nextPage(cur.verses, { verse, part: 0 }, getBudget(), through);
    if (!page) return null;
    history = [];
    cur = { ...cur, page, nextPos };
    return page;
  }

  async function next() {
    if (!cur) return { error: 'No chapter is loaded.' };
    if (cur.nextPos) {
      const { page, nextPos } = nextPage(cur.verses, cur.nextPos, getBudget());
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
    const { page, nextPos } = nextPage(result.verses, firstPos(result.verses), getBudget());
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
    const before = prevPage(cur.verses, cur.page.startPos, getBudget());
    if (before) {
      cur = { ...cur, page: before, nextPos: cur.page.startPos };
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
    const page = prevPage(result.verses, { verse: last + 1, part: 0 }, getBudget());
    cur = { bookId, chapter, verses: result.verses, translation: result.translation, page, nextPos: null };
    return { page };
  }

  function current() {
    if (!cur) return null;
    const { bookId, chapter, verses, page, translation } = cur;
    const part = page.parts > 1 ? ` (${page.part} of ${page.parts})` : '';
    return {
      page, bookId, chapter, verses, translation,
      reference: buildReference(BIBLE_BOOKS[bookId - 1][0], chapter, page.startVerse, page.endVerse) + part,
    };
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

  return { open, startAt, next, prev, current, reload, reset, active: () => cur !== null };
}
