# Chapter reader — design

Status: draft for review. Branch `feat/chapter-reader`. Nothing is built yet.

## Goal

Put a whole Bible chapter on screen one readable piece (a *page*) at a time, and let the operator jump to any verse from a list. Today a long passage makes the overlay card grow until it covers the screen, and the Scripture tab can only step one verse at a time.

Who it is for: whoever runs OBS during a service and must find a verse quickly while someone is speaking. Success looks like this:

- A page never grows the card past a fixed share of the screen, at any text size or scale.
- Tapping a verse in a list starts a page there; Next and Previous move through pages, across chapters.
- Existing plans and the existing one-verse behaviour keep working.

Feedback this answers: "show whole chapters without exceeding the lower third", "use the song lyric boxes as a base to show a piece of scripture at a time", "all the verses in a list so they can be easily clicked on".

## Decisions already made with the user

1. Tapping a verse shows **that verse and the verses after it, as many as fit the card** (a page). Next moves to the next page.
2. The verse list lives **inside the Scripture tab**, not a new tab (five tabs already fill the 380px dock).
3. Next on the last page of a chapter **carries on into the next chapter** (and Previous into the previous one). It stops only at the ends of the Bible.
4. Pages are decided by **the dock estimating, plus an overlay fit guard** as a backstop.

## Non-goals

- Selecting a range by tapping two verses, or long-press gestures.
- A separate Chapter tab.
- A "stop at the end of this reading" mode for plan readings.
- Any change to the plan file format, or to songs, lower thirds or timers.
- The song-site integration (a separate project).

## How it behaves

**Typed lookups stay as they are.** `John 3:16` shows exactly that verse; `John 3:16-18` shows exactly that range. The 20-verse cap is removed, because chapters are read locally. A range too long for one page is paged.

**Verses list.** Under the quick-book chips, a header "John 3 · KJV" with a collapse arrow (state remembered), then one button per verse: the verse number and the first line, cut off with an ellipsis. The list scrolls inside a fixed height (about 220px) so Psalm 119 does not push the tab off screen. Verses on the current page are highlighted and kept in view as pages change.

**Tapping a verse** starts a page there. It goes on air if something is already live or "Auto Show on lookup" is ticked, exactly as Next does today; otherwise it loads into the preview.

**Next / Previous** (live bar, keyboard) move by page. After a typed single verse, Next gives the page that starts at the following verse. The Plan tab's "Next item" is separate and unchanged.

**Chapter edges.** Past the last page, Next loads page 1 of the next chapter and the list switches to it. Previous before the first page loads the last page of the previous chapter.

**Plan.** `+ Plan` adds the reference of the page you are looking at (for example `John 3:16-18`). A new `+ Chapter` button in the Verses header adds the whole chapter, stored as an ordinary range such as `John 3:1-36` using the known verse count. Plan readings are still a reference plus a translation, so old plans need no migration. Loading a long reading from the plan shows its first page.

**When a chapter cannot be loaded** (offline with a translation that is not bundled), the list says "Verse list unavailable" and Next and Previous fall back to today's one-verse stepping.

## Design

### Units

| Unit | Responsibility | Depends on |
|---|---|---|
| `src/scripture/pages.js` (pure) | `splitVerse(text, budget)`, `nextPage(verses, pos, budget)`, `prevPage(verses, pos, budget)`. A position is `{ verse, part }`; a page is `{ start, end, text, label }`. | nothing |
| `pageBudget(sizeClass, scale)` in `src/overlay/style-math.js` | Characters that fit one page, from the card geometry at a 1920×1080 reference. | existing size tables |
| `fetchChapter(translationKey, bookId, chapter)` in `src/scripture/api.js` | `{ verses: [{ n, text }] }` or `{ error }`. Bundled Bible first, then the online chapter endpoint, cached per chapter. | existing offline provider, cache |
| `src/dock/scripture/chapter-reader.js` | Holds the loaded chapter and cursor; `load`, `startAt(n)`, `next`, `prev`, `current`. Crosses chapter boundaries using `stepReference` and `fetchVerseCount`. | pages, api |
| `src/dock/scripture/verse-list.js` | Renders the list, highlights the page, reports taps. | none |
| `scripture-tab.js` | Wires lookup, list, reader and the existing textarea and live bar. Keeps today's verse stepping as the fallback. | the above |
| `render.js` fit guard | After the text is placed, shrink the body font until the card is at most `MAX_CARD_VH` (50) of the viewport tall, to a floor of 18px. Applies to text kinds (verse, song, announcement), not timers or lower thirds. | `style-math` |

The fit guard's maths lives in a pure function that takes a measuring callback, so it can be unit tested without a layout engine.

### Paging

- **Budget.** `pageBudget` multiplies the lines that fit by the characters per line, with a safety margin. Lines come from the card's available height (the height cap minus padding and the reference label) divided by line height at the *minimum* size for the chosen text-size class, since text beyond about 220 characters is always at the minimum size. Characters per line come from the body width at that size with a conservative average glyph width. Exact numbers are calibrated against the real overlay while building, and recorded in the plan.
- **Forward fill.** From a position, add whole verses until the next one would pass the budget. A page always has at least one verse (or one part of a verse).
- **Long verses.** A verse longer than the budget splits at sentence ends, then commas and semicolons, then words, and for text without spaces by characters. Its label reads `John 3:16 (1 of 2)`.
- **Backward fill.** Previous builds the page that ends immediately before the current page's start, by the same rules in reverse. Pages are therefore a function of where you start, not a fixed list.
- **Label.** The page reference uses the existing `buildReference` (`John 3:16-18`), so the live bar and plan keep working.

### Overlay

The overlay stays a pure renderer. The only change is the fit guard. It also protects today's long typed passages.

### Data and storage

No new stored data except one remembered setting: whether the Verses list is collapsed (in the existing scripture settings). Chapter text is cached with a new `ch|translation|book|chapter` key.

## Errors

- Unknown book, chapter out of range, or missing verse: the same messages as today.
- Chapter fetch fails or times out: status line explains, the list shows "Verse list unavailable", stepping falls back to verses.
- Translation changed mid-reading: the list reloads and keeps the current verse.
- A second tap while a load is in flight is ignored, as `busy` does today.

## Testing

Written test-first.

- **Unit:** page splitting (whole verses, long-verse split order, no-space languages), forward and backward paging from any start including across chapters and at the first and last verses of the Bible and Psalm 119; `fetchChapter` (bundled, online, cached, 404, timeout); budget and fit-guard maths; the scripture tab (tap starts a page, show rule, fallback, translation change keeps place, `+ Plan` and `+ Chapter` references).
- **End to end (Playwright):** tap verse 5 and the overlay starts at verse 5; Next pages through and into John 4; Psalm 119 at the largest text size with scale 150% keeps the card under half the screen height; `+ Chapter` adds `John 3:1-36` and loading it shows page 1; the list works at 380px with no sideways scroll; the fallback works with the Bible API blocked.
- Coverage stays at 80% or above; new modules are added to the coverage include list.

## Rollout

Branch `feat/chapter-reader`; build order: pages and budget, chapter loading, fit guard, reader and list, plan changes, README. An independent code review, then a push, then the operator checks in OBS (very long chapter at the usual text size, a typed single verse, tapping into the middle of a chapter, Next across a chapter boundary, adding a whole chapter to a plan). Merging waits for the operator's say-so. Rollback is reverting the merge; there is no data migration.

## Review focus

- Text that is much wider or narrower than the budget assumes (wide fonts, CJK, very long unbroken words).
- A non-16:9 or small OBS browser source.
- Psalm 119 (176 verses) rendering and scrolling.
- Backward paging giving a different split from forward paging at the same boundary (Previous then Next must land on the same page).
- The chapter fetch racing with a translation change or a fast second tap.
- The existing one-verse stepping and plan readings regressing.

## Assumptions to confirm during build

- A reference with a long verse range passes through the existing lookup code with no other hidden limit.
- The online chapter endpoint returns verse text (today only the count is used), or the reader falls back to per-verse requests.
