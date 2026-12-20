# Chapter Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a whole Bible chapter one page at a time from a clickable Verses list inside the Scripture tab, with the overlay card never growing past a height cap.

**Architecture:** The dock splits a loaded chapter into pages by a character budget derived from text size and scale (pure code in `src/scripture/pages.js`). A dock-side `chapter-reader` holds the chapter and a cursor and moves across chapters. The overlay stays a pure renderer plus a fit guard that shrinks text until the card is under the cap. The existing one-verse stepping stays as the fallback.

**Tech Stack:** Classic IIFE bundles via esbuild (`npm run build`), Vitest + jsdom (`npx vitest run`), Playwright (`npm run e2e`, needs a build first).

**Spec:** `docs/superpowers/specs/2026-12-20-chapter-reader-design.md`

## Global Constraints

- Plan file format and plan readings stay as a reference plus translation. No migration.
- Typed `John 3:16` shows exactly that verse; a typed range shows that range (paged if long).
- Pages hold whole verses; a verse is split only when it alone exceeds the budget. Split order: sentence ends, then `,` and `;`, then words, then characters (no-space text).
- Split label reads `John 3:16 (1 of 2)`.
- Fit guard: `MAX_CARD_VH = 50`, font floor `18` px; applies to verse, song and announcement kinds only (not timer, not lowerthird).
- Dock stays the sole authority; overlay never reports back.
- Bible API: `https://bolls.life` via the existing `createScriptureApi`; bundled `KJV`/`WEB` served first.
- Verses list: fixed height about 220px, scrolls, works at a 380px dock with no sideways scroll.
- Files stay under 800 lines; coverage stays at or above 80%; new `src/` modules are listed in `vitest.config.js` coverage include if that list names folders individually.
- TDD: every test is watched failing before its code. Commit after each task.

## Review Focus

Failure modes the spec implies; each has a pinning test in the owning task.

1. A verse longer than the budget, or text with no spaces (Task 1).
2. Previous then Next must land on the same page (Task 4).
3. Chapter data with gaps in verse numbers, or verse 0, or an empty chapter (Task 3 and Task 1).
4. A slow chapter load finishing after a translation change or a second tap must not overwrite newer state (Task 4).
5. Psalm 119 (176 verses): list renders all rows, current page in view; and a small or non-16:9 OBS source keeps the card under the cap (Tasks 2, 5, 8).

## File Structure

- Create `src/scripture/pages.js` (pure paging), `src/dock/scripture/chapter-reader.js` (chapter + cursor + history), `src/dock/scripture/verse-list.js` (list UI).
- Modify `src/overlay/style-math.js` (`MAX_CARD_VH`, `pageBudget`, `fitFontSize`), `src/overlay/render.js` (fit guard), `src/scripture/api.js` (`fetchChapter`, range via chapter), `src/dock/scripture/scripture-tab.js`, `src/html/dock.html`, `src/css/dock/*.css` (list styles; add to an existing sheet, no new sheet), `README.md`, `vitest.config.js` if needed.
- Tests: `tests/scripture/pages.test.js`, `tests/overlay/style-math.test.js`, `tests/overlay/render-fit.test.js`, `tests/scripture/api.test.js`, `tests/dock/scripture/chapter-reader.test.js`, `tests/dock/scripture/verse-list.test.js`, `tests/dock/scripture/scripture-tab.test.js`, `e2e/dock/chapter-reader.spec.js`.

Conventions: follow the jsdom setup used by `tests/dock/plan/lowerthird-tab.test.js` for any DOM test.

---

### Task 1: Page splitting (pure)

**Files:** Create `src/scripture/pages.js`; Test `tests/scripture/pages.test.js`

**Interfaces:**
- Produces:
  - `type Verse = { n: number, text: string }` (sorted ascending; gaps allowed)
  - `type Pos = { verse: number, part: number }` (`part` is 0-based)
  - `type Page = { startVerse, endVerse, part, parts, text, startPos: Pos, endPos: Pos }`
  - `splitVerse(text: string, budget: number): string[]` (one element when it fits)
  - `nextPage(verses: Verse[], pos: Pos, budget: number, through?: number): { page: Page, nextPos: Pos | null }`; `through` caps the last verse of this page.
  - `prevPage(verses: Verse[], pos: Pos, budget: number): Page | null`; builds the page that ends immediately before `pos` (null when `pos` is the first verse/part).

- [ ] **Step 1: Write failing tests** covering: whole verses fill a page up to `budget` characters and `nextPage` returns the following position; a verse longer than `budget` splits at sentence ends first, then commas, then words, and a no-space string splits by characters, every part `<= budget`, parts rejoin to the original text ignoring whitespace; `part`/`parts` set for split verses; `through` stops the page at that verse; gaps (verses 1, 2, 4) skip cleanly and `[]` returns `{ page: null, nextPos: null }`; `prevPage` fills backward from the verse before `pos`; `nextPage` from the last verse gives `nextPos: null`.
- [ ] **Step 2: Run** `npx vitest run tests/scripture/pages.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the three functions as specified. Page text joins verse texts with a single space. Always include at least one verse or one part.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add src/scripture/pages.js tests/scripture/pages.test.js && git commit -m "feat: pure chapter paging"`.

### Task 2: Page budget and overlay fit guard

**Files:** Modify `src/overlay/style-math.js`, `src/overlay/render.js`; Test `tests/overlay/style-math.test.js`, create `tests/overlay/render-fit.test.js`

**Interfaces:**
- Produces in `style-math.js`:
  - `export const MAX_CARD_VH = 50`
  - `pageBudget(sizeClass: string, scale: number): number` (integer characters per page)
  - `fitFontSize(startPx: number, floorPx: number, measure: (px: number) => number, maxHeightPx: number): number`; returns the largest `px <= startPx` (stepping down) whose `measure(px) <= maxHeightPx`, never below `floorPx`.

- [ ] **Step 1: Write failing tests.** `pageBudget`: integer; at scale 1 `fs-sm` budget is greater than `fs-xl`; a larger scale gives a smaller or equal budget; never below 40; unknown class falls back to `fs-md`. `fitFontSize`: with `measure = px => px * 10` and cap 300 starting at 46 returns 30; returns the start when already fitting; returns the floor when nothing fits.
- [ ] **Step 2: Run** `npx vitest run tests/overlay/style-math.test.js`. Expected: FAIL (exports missing).
- [ ] **Step 3: Implement.** `pageBudget` formula (1920x1080 reference): `capPx = max(MAX_CARD_VH, MIN_HEIGHT_VH[class] * scale) / 100 * 1080`; usable height = `capPx - (28 + 24) * scale - LABEL_REM[class] * 16 * 1.7`; font = `SIZE_RANGE[class].min * scale`; lines = `floor(usable / (font * 1.7))`; chars per line = `floor(1560 / (font * 0.55))`; result = `max(40, floor(lines * charsPerLine * 0.85))`. `fitFontSize` steps down 1px at a time. `SIZE_RANGE` is currently not exported; export it or compute from the class min via a small exported helper.
- [ ] **Step 4: Write failing test for the guard in render.** In `tests/overlay/render-fit.test.js` (jsdom, mock `offsetHeight`), assert that for kind `verse` a tall card makes `#ov-body` font size shrink to fit `innerHeight * 0.5`, and for kinds `timer` and `lowerthird` the font size is untouched. The guard cap is `max(MAX_CARD_VH vh, the card's own min-height)` so a large scale cannot make it impossible. Read `render.js` around `scaleText` first to see what it exports and how existing tests drive it.
- [ ] **Step 5: Implement** the guard in `render.js` right after `scaleText` is applied for text kinds, calling `fitFontSize` with a `measure` that sets the body font size and returns `card.offsetHeight`.
- [ ] **Step 6: Run** `npx vitest run tests/overlay`. Expected: PASS.
- [ ] **Step 7: Commit** `git add -A src/overlay tests/overlay && git commit -m "feat: page budget and overlay fit guard"`.

### Task 3: Chapter loading and ranges without the 20-verse cap

**Files:** Modify `src/scripture/api.js`; Test `tests/scripture/api.test.js`

**Interfaces:**
- Produces on the api object: `fetchChapter(translationKey: string, bookId: number, chapter: number): Promise<{ verses: Verse[] } | { error: string }>`. Bundled Bible first (from `offline.getChapter`, keys are verse numbers), else online `get-chapter/<id>/<book>/<chapter>/` (array; use each item's `verse` and `buildDisplayText(item.text)`, falling back to index+1), cached under key `ch|<id>|<book>|<chapter>`. Verses sorted ascending, empty-text verses dropped, verse numbers below 1 dropped.
- Changes: `fetchVerse` for a range (`endVerse > verse`) loads through `fetchChapter` and slices; the `MAX_RANGE_VERSES` cap and export are removed (grep importers first and update them).

- [ ] **Step 1: Write failing tests:** bundled chapter returns sorted verses with no network call; online chapter maps `{verse,text}` and caches (second call offline works); 404 and network failure return `{ error }` with the same messages `fetchVerse` uses; a gap chapter (1,2,4) returns three verses; `fetchVerse('John 3:1-30','KJV')` now succeeds (replace the old cap test) and a range missing a verse returns the existing "not found" error; single-verse behaviour unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/scripture/api.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `fetchChapter` and the range path in `src/scripture/api.js`, reusing `fetchWithTimeout`, the error mapping in `fetchVerse`, and `cache`.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS (whole suite).
- [ ] **Step 5: Commit** `git add -A src/scripture tests/scripture && git commit -m "feat: load whole chapters, lift the range cap"`.

### Task 4: Chapter reader (cursor, history, chapter edges)

**Files:** Create `src/dock/scripture/chapter-reader.js`; Test `tests/dock/scripture/chapter-reader.test.js`

**Interfaces:**
- Consumes: `fetchChapter` (Task 3), `nextPage` / `prevPage` (Task 1), `BIBLE_BOOKS` from `src/scripture/books.js`, `buildReference` from `src/scripture/reference.js`.
- Produces `createChapterReader({ api, getTranslation: () => string, getBudget: () => number })` returning:
  - `open({ bookId, chapter, verse, through? }): Promise<boolean>`; loads the chapter, sets the first page starting at `verse` (not past `through`); resolves false on load failure (reader becomes inactive).
  - `startAt(verse: number): Page | null` (tap in the list; page fills forward without `through`).
  - `next(): Promise<Page | null>` / `prev(): Promise<Page | null>`; cross chapters (and books); null only at the ends of the Bible.
  - `current(): { page: Page, reference: string, bookId, chapter, verses: Verse[] } | null`; `reference` built with `buildReference` plus ` (n of m)` when `parts > 1`.
  - `active(): boolean`; `reload(): Promise<boolean>` for a translation change (keeps the current verse).
  - History: `next()` pushes the page shown onto a stack; `prev()` pops it when present, otherwise builds with `prevPage`; `startAt`/`open` clear the stack.
  - Race guard: every load carries a token; a result arriving after a newer `open`/`reload` is discarded.

- [ ] **Step 1: Write failing tests** with a fake api: `open` then `current` shows verses from the start; `through` limits the first page only; `next` past the last page loads page 1 of the next chapter; `prev` before page 1 loads the last page of the previous chapter; Genesis 1 `prev` and Revelation 22 end `next` return null; **`next` then `prev` then `next` lands on the same pages** (history), including after a `startAt` mid-chapter; `startAt(5)` begins at verse 5; load failure makes `open` resolve false and `active()` false; two `open` calls where the first resolves last leave the second's state; `reload` keeps the current verse in a new translation.
- [ ] **Step 2: Run** `npx vitest run tests/dock/scripture/chapter-reader.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `createChapterReader` as specified (no DOM).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A src/dock/scripture tests/dock/scripture && git commit -m "feat: chapter reader with cursor and history"`.

### Task 5: Verses list UI

**Files:** Create `src/dock/scripture/verse-list.js`; Modify `src/html/dock.html` (inside `#panel-scripture`, between `#quick-books` and the Verse text block), the dock CSS sheet that already styles scripture (add `.verse-list` rules; check `src/css/dock/` first and add to an existing sheet in `DOCK_SHEETS`); Test `tests/dock/scripture/verse-list.test.js`

**Interfaces:**
- Produces `createVerseList({ root: HTMLElement, onPick: (verse: number) => void, onChapter: () => void, onToggle: (collapsed: boolean) => void })` returning:
  - `render({ title: string, verses: Verse[] | null })`; `null` shows "Verse list unavailable".
  - `highlight(startVerse: number, endVerse: number)`; marks those rows and scrolls the first into view.
  - `setCollapsed(boolean)`.
- DOM: header `<button>` with arrow plus text "John 3 · KJV", a `+ Chapter` button (`#btn-chapter-to-plan`), and `<ul class="verse-list">`; each row is a `<button>` with the number and the first line, ellipsised in CSS (`text-overflow`), fixed list height about 220px with `overflow-y:auto`.

- [ ] **Step 1: Write failing tests** (jsdom): renders one row button per verse (176 for Psalm 119); row click calls `onPick(n)`; `highlight(3,5)` marks exactly rows 3 to 5 and clears earlier marks; `render({verses:null})` shows the unavailable text and no rows; header toggle hides the list and calls `onToggle(true)`; `+ Chapter` calls `onChapter`.
- [ ] **Step 2: Run** `npx vitest run tests/dock/scripture/verse-list.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the module, HTML block, and CSS. Use `textContent` only (verse text is untrusted data). Rows are real buttons so Tab and Enter work.
- [ ] **Step 4: Run** the same command, then `npm run build`. Expected: PASS, build OK.
- [ ] **Step 5: Commit** `git add -A src tests && git commit -m "feat: verses list in the scripture tab"`.

### Task 6: Wire the Scripture tab

**Files:** Modify `src/dock/scripture/scripture-tab.js` (and `src/dock/main.js` if new dependencies are needed, e.g. the style size class and scale getters; find how existing code reads them from the style settings store); Test `tests/dock/scripture/scripture-tab.test.js`

**Interfaces:**
- Consumes: `createChapterReader` (Task 4), `createVerseList` (Task 5), `pageBudget` (Task 2).
- Behaviour pinned:
  - `lookup(reference)`: keep `fetchVerse` for validation and error messages; on success `reader.open({ bookId, chapter, verse, through: endVerse || verse })`. If the reader opens, the textarea, `plainRef` and `refLabel` come from `reader.current()` (label `<reference> — <TR>`); otherwise fall back to the old `apply(result)`. The list renders the chapter (`title = "<Book> <ch> · <TR>"`) or `verses: null`.
  - Tapping a verse: `reader.startAt(n)`, update textarea and list highlight, show only if `session.isLive || autoShowCb.checked` (same rule as Next).
  - `step(dir)`: if `reader.active()` use `reader.next()`/`reader.prev()` (status "That is the end of the Bible." on null); else the existing verse stepping. Show rule unchanged.
  - Translation change: `reader.reload()`, keep the verse.
  - `+ Plan` adds `plainRef` (the page's reference without the translation label); `+ Chapter` calls `addToPlan('<Book> <ch>:1-<lastVerse>', translation(), shiftKey)`.
  - Collapse state saved with `store.update({ versesCollapsed })` and restored; check the settings store used here allows that key and extend its allowed keys if it filters.

- [ ] **Step 1: Write failing tests** with fake `session`, `scripture`, `store`, `setStatus`, `refresh`, `addToPlan`: typed `John 3:16` shows exactly verse 16; typed range longer than a page shows its first page; tap verse 5 sets text to start at verse 5 and does not call `session.show` when nothing is live and auto-show is off, and does when live; `step(1)` from the last page loads page 1 of the next chapter; chapter load failure shows "Verse list unavailable" and `step` still moves one verse; translation change reloads and keeps the verse; `+ Chapter` calls `addToPlan('John 3:1-36','KJV',false)`; `+ Plan` after a tap adds the page reference.
- [ ] **Step 2: Run** `npx vitest run tests/dock/scripture`. Expected: FAIL.
- [ ] **Step 3: Implement** the wiring.
- [ ] **Step 4: Run** `npx vitest run`. Expected: whole suite PASS.
- [ ] **Step 5: Commit** `git add -A src tests && git commit -m "feat: scripture tab reads pages and lists verses"`.

### Task 7: Plan readings with long ranges

**Files:** Modify `src/dock/plan/plan-tab.js` or `src/plan/model.js` only if a length limit exists on readings; Test the nearest existing plan test (`tests/plan/*.test.js`).

**Interfaces:** Consumes `loadReading(reference, translationKey)` in the Scripture tab (Task 6), which now opens the first page of a long range.

- [ ] **Step 1: Search** `grep -rn "MAX_RANGE_VERSES" src` and the reading validation in `src/plan` for any limit on reading ranges. If none, add one test that a reading `John 3:1-36` is accepted by the plan model and loads page 1 via `loadReading` (extend the Task 6 test file), and skip steps 2 and 3.
- [ ] **Step 2: Write a failing test** for each limit found, then **Step 3: remove it** and run `npx vitest run tests/plan tests/dock`.
- [ ] **Step 4: Commit** `git add -A src tests && git commit -m "feat: plan readings can be whole chapters"`.

### Task 8: End to end, README, full run

**Files:** Create `e2e/dock/chapter-reader.spec.js`; Modify `README.md`; Modify `vitest.config.js` if new folders need coverage listing.

- [ ] **Step 1: Write failing e2e specs** following `e2e/dock/scripture.spec.js` and `e2e/helpers.js`: tapping verse 5 of John 3 puts verse 5 text in the overlay; Next repeatedly pages through John 3 and into John 4; Psalm 119 at `fs-lg` and scale 150 keeps the overlay card at or under `max(50vh, its min-height)`; `+ Chapter` adds a plan reading `John 3:1-36` and loading it shows page 1; at a 380px dock width the list causes no horizontal scroll; with the Bible API blocked and a non-bundled translation the list says "Verse list unavailable" and Next still moves one verse.
- [ ] **Step 2: Run** `npm run build && npx playwright test e2e/dock/chapter-reader.spec.js`. Expected: FAIL before fixes, then iterate until PASS (the only new production edits allowed here are bug fixes the specs reveal, each with a unit test).
- [ ] **Step 3: Update README** with a short "Chapter reader" section (tap a verse, pages, `+ Chapter`, Next across chapters).
- [ ] **Step 4: Full verification:** `npm run build`, `npx vitest run --coverage` (thresholds 80% pass), `npm run e2e`. Expected: all green; record counts.
- [ ] **Step 5: Commit** `git add -A && git commit -m "test: chapter reader e2e; docs"` and `git push -u origin feat/chapter-reader`.

---

## Self-review notes

- Spec coverage: paging (T1), budget and fit guard (T2), chapter loading and cap removal (T3), reader and chapter edges and history (T4), list UI and collapse (T5), tab wiring including tap/show rule/fallback/translation/Plan (T6), plan readings (T7), tests, README, rollout (T8). The "online chapter returns verse text" assumption is handled in T3 (`verse` with index fallback).
- Ruling baked in: the spec's "card under half the screen" conflicts with the card's own min-height at fs-xl and scale 150 (63vh). The guard and the budget therefore cap at `max(50vh, min-height)`; the e2e uses `fs-lg`.
- Types: `Verse`, `Pos`, `Page`, `fetchChapter`, `pageBudget`, `fitFontSize`, `createChapterReader`, `createVerseList` are defined once and reused with the same names.
