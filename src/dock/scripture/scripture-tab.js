import { $, highlightMatch } from '../shared/util.js';
import { LANGUAGES, TRANSLATIONS } from '../../scripture/translations.js';
import { buildReference, stepReference } from '../../scripture/reference.js';
import { initSmartBox } from './smart-box.js';
import { BIBLE_BOOKS } from '../../scripture/books.js';
import { pageBudget, getScale } from '../../overlay/style-math.js';
import { createChapterReader } from './chapter-reader.js';
import { createVerseList } from './verse-list.js';

export function initScriptureTab({ session, scripture, store, setStatus, refresh, addToPlan, isPicking = () => false }) {
  const verseText = $('verse-text'), languageSel = $('language-sel'), translationSel = $('translation-sel'),
        autoShowCb = $('auto-show-cb'), onePerPageCb = $('one-per-page-cb'), randomScope = $('random-scope'), btnRandom = $('btn-random'), btnToPlan = $('btn-verse-to-plan'),
        results = $('search-results');

  let plainRef = '';   // "John 3:16", used for stepping
  let refLabel = '';   // "John 3:16 - KJV", what goes on screen
  let busy = false;
  let anchor = null;   // { verse, page }: the verse a Shift-tap ranges from
  let listKey = '';    // which chapter the Verses list is showing, so it is only redrawn when that changes

  const translation = () => translationSel.value || 'KJV';
  const reader = createChapterReader({
    api: scripture,
    getTranslation: translation,
    getBudget: () => pageBudget('fs-' + (store.get().fontSize || 'md'), getScale(store.get())),
    getSingle: () => onePerPageCb.checked,
  });
  const list = createVerseList({
    root: $('verses'),
    onPick: (verse, keys) => pickVerse(verse, keys),
    onChapter: (e) => addChapterToPlan(e),
    onToggle: (versesCollapsed) => store.update({ versesCollapsed }),
  });

  function fillLanguages() {
    LANGUAGES.forEach((lang) => {
      const option = document.createElement('option');
      option.value = lang;
      option.textContent = lang;
      languageSel.appendChild(option);
    });
  }

  function fillTranslations(keepKey) {
    translationSel.replaceChildren(...TRANSLATIONS.filter((t) => t.lang === languageSel.value).map((t) => {
      const option = document.createElement('option');
      option.value = t.key;
      option.textContent = t.key + ' - ' + t.label;
      return option;
    }));
    if (keepKey && [...translationSel.options].some((o) => o.value === keepKey)) translationSel.value = keepKey;
  }

  function hideResults() {
    results.classList.add('hidden');
    results.replaceChildren();
  }

  function apply(result) {
    verseText.value = result.text;
    plainRef = result.rawRef;
    refLabel = result.reference;
    btnToPlan.disabled = false;
    smart.setValue(result.rawRef);
    hideResults();
    refresh();
    setStatus(result.reference, 'success');
  }

  /** True when the verse loaded, false when the lookup failed, null when another lookup was still running. */
  async function lookup(reference, { autoShow = autoShowCb.checked && !isPicking() } = {}) {
    if (busy) return null;
    busy = true;
    setStatus('Looking up ' + reference + '...', 'loading');
    const result = await scripture.fetchVerse(reference, translation());
    if (result.error) { busy = false; setStatus(result.error, 'error'); return false; }
    const opened = await reader.open({
      bookId: result.bookId, chapter: result.chapter, verse: result.verse, through: result.endVerse || result.verse,
    });
    busy = false;
    if (opened) {
      renderList();
      showPage();
    } else {
      list.render({ title: chapterTitle(result.bookId, result.chapter), verses: null });
      listKey = '';
      apply(result);
    }
    if (autoShow) session.show();
    return true;
  }

  const chapterTitle = (bookId, chapter, tr = translation()) => `${BIBLE_BOOKS[bookId - 1][0]} ${chapter} · ${tr}`;

  /** Draw the chapter's verse rows, but only when the chapter or translation changed. */
  function renderList() {
    const cur = reader.current();
    const key = `${cur.translation}|${cur.bookId}|${cur.chapter}`;
    if (key === listKey) return;
    listKey = key;
    list.render({ title: chapterTitle(cur.bookId, cur.chapter, cur.translation), verses: cur.verses });
  }

  /** Put the reader's current page in the text box and the live bar. */
  function showPage() {
    const cur = reader.current();
    verseText.value = cur.page.text;
    plainRef = cur.span;   // always a plain range the lookup box and one-verse stepping can read
    refLabel = cur.reference + ' — ' + cur.translation;   // the translation the text really came from
    btnToPlan.disabled = false;
    smart.setValue(plainRef);
    hideResults();
    list.highlight(cur.page.verses);
    refresh();
    setStatus(refLabel, 'success');
  }

  function pickVerse(verse, { shift = false, toggle = false } = {}) {
    if (busy) return;
    const cur = reader.current();
    if (!cur) return;
    if (cur.translation !== translation()) {   // the list is still the old translation: look the verse up afresh
      lookup(`${BIBLE_BOOKS[cur.bookId - 1][0]} ${cur.chapter}:${verse}`, { autoShow: session.isLive || autoShowCb.checked });
      return;
    }
    if (toggle) {
      // Ctrl/Cmd-tap adds the verse to what is on screen, or takes it out again (the last verse stays).
      const shown = new Set(cur.page.verses);
      if (!shown.delete(verse)) shown.add(verse);
      if (!shown.size || !reader.startSet([...shown])) return;
      anchor = { verse, page: reader.current().page };
    } else {
      // A tap picks that one verse and remembers it. Shift-tap shows everything between that verse and this one.
      const same = anchor && anchor.page === cur.page;   // the anchor only counts while its page is still on screen
      const from = shift ? (same ? anchor.verse : cur.page.startVerse) : verse;
      if (!reader.startAt(Math.min(from, verse), Math.max(from, verse))) return;
      anchor = { verse: from, page: reader.current().page };
    }
    showPage();
    if (session.isLive || autoShowCb.checked) session.show();
  }

  function addChapterToPlan(e) {
    const cur = reader.current();
    if (!cur) return;
    const book = BIBLE_BOOKS[cur.bookId - 1][0];
    addToPlan(`${book} ${cur.chapter}:${cur.verses[0].n}-${cur.verses[cur.verses.length - 1].n}`, translation(), e.shiftKey);
  }

  /** Put a plan reading in the tab, in the translation it was planned with, without showing it. */
  async function loadReading(reference, translationKey) {
    if (busy) { setStatus('Still loading a verse, try again in a moment.', ''); return null; }
    const entry = TRANSLATIONS.find((t) => t.key === translationKey);
    if (entry && entry.key !== translation()) {
      languageSel.value = entry.lang;
      fillTranslations(entry.key);
      store.update({ language: languageSel.value, translation: translation() });
    }
    return lookup(reference, { autoShow: false });
  }

  async function step(dir) {
    if (!plainRef || busy) return;
    busy = true;
    // The chapter on hand is in another translation than the one now chosen: step by single verses in the chosen one.
    if (reader.active() && reader.current().translation !== translation()) reader.reset();
    if (reader.active()) {
      setStatus(dir > 0 ? 'Next page...' : 'Previous page...', 'loading');
      const moved = dir > 0 ? await reader.next() : await reader.prev();
      busy = false;
      if (moved.stale) return;
      if (moved.end) { setStatus('That is the end of the Bible.', ''); return; }
      if (moved.error) { setStatus(moved.error, 'error'); return; }
      renderList();
      showPage();
      if (session.isLive || autoShowCb.checked) session.show();
      return;
    }
    setStatus(dir > 0 ? 'Next verse...' : 'Previous verse...', 'loading');
    const next = await stepReference(plainRef, dir,
      (bookId, chapter) => scripture.fetchVerseCount(translation(), bookId, chapter));
    if (!next) { busy = false; setStatus('That is the end of the Bible.', ''); return; }
    const result = await scripture.fetchVerse(next, translation());
    busy = false;
    if (result.error) { setStatus(result.error, 'error'); return; }
    apply(result);
    if (session.isLive || autoShowCb.checked) session.show();
  }

  async function runSearch(query) {
    setStatus('Searching ' + translation() + '...', 'loading');
    const found = await scripture.searchScripture(translation(), query);
    if (found.error) { hideResults(); setStatus(found.error, 'error'); return; }
    if (!found.length) { hideResults(); setStatus('No results for "' + query + '".', ''); return; }
    results.replaceChildren(...found.map((r) => {
      const ref = buildReference(r.book, r.chapter, r.verse);
      const li = document.createElement('li');
      const refEl = document.createElement('span');
      refEl.className = 'ref';
      refEl.textContent = ref;
      const textEl = document.createElement('span');
      textEl.innerHTML = highlightMatch(r.text, query);
      li.append(refEl, textEl);
      li.addEventListener('click', () => { lookup(ref); });
      return li;
    }));
    results.classList.remove('hidden');
    setStatus(found.length + ' result' + (found.length === 1 ? '' : 's') + '.', 'success');
  }

  const smart = initSmartBox({ onReference: lookup, onSearch: runSearch, setStatus });

  const saved = store.get();
  fillLanguages();
  languageSel.value = LANGUAGES.includes(saved.language) ? saved.language : 'English';
  fillTranslations(saved.translation || 'KJV');
  autoShowCb.checked = !!saved.autoShow;
  onePerPageCb.checked = !!saved.onePerPage;
  list.setCollapsed(!!saved.versesCollapsed);

  languageSel.addEventListener('change', () => {
    fillTranslations();
    store.update({ language: languageSel.value, translation: translation() });
  });
  translationSel.addEventListener('change', () => {
    store.update({ translation: translation() });
    if (plainRef) lookup(plainRef);
  });
  autoShowCb.addEventListener('change', () => store.update({ autoShow: autoShowCb.checked }));
  onePerPageCb.addEventListener('change', () => store.update({ onePerPage: onePerPageCb.checked }));
  verseText.addEventListener('input', refresh);
  btnToPlan.addEventListener('click', (e) => {
    if (!plainRef) return;
    // A Ctrl-tap selection of separate verses becomes one reading per run (a reading is a single range).
    const cur = reader.current();
    const refs = cur && cur.groups.length > 1
      ? cur.groups.map(([a, b]) => buildReference(BIBLE_BOOKS[cur.bookId - 1][0], cur.chapter, a, b))
      : [plainRef];
    refs.forEach((ref, i) => addToPlan(ref, translation(), i < refs.length - 1 ? true : e.shiftKey));
  });
  btnRandom.addEventListener('click', async () => {
    setStatus('Picking a verse...', 'loading');
    const picked = await scripture.randomReference(translation(), randomScope.value);
    if (picked.error) { setStatus(picked.error, 'error'); return; }
    await lookup(picked.reference);
  });

  return {
    getContent: () => ({ body: verseText.value.trim(), reference: refLabel }),
    preview() {
      const body = verseText.value.trim();
      return {
        has: body.length > 0,
        text: body || 'Nothing loaded',
        sub: body ? (refLabel || 'Edited text') : 'Look up a verse to preview',
        canNav: !!plainRef,
      };
    },
    step,
    loadReading,
    focus: () => smart.focus(),
  };
}
