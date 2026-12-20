import { test, expect } from '@playwright/test';
import { openPair, lookup, blockBibleApi, setupOverlay } from '../helpers.js';

test.beforeEach(async ({ context }) => { await blockBibleApi(context); });

const rows = (dock) => dock.locator('#verse-list .verse-row');

test('looking up a verse opens the Verses list for its chapter', async ({ context }) => {
  const { dock } = await openPair(context);
  await lookup(dock, 'John 3:16');
  await expect(dock.locator('#verses-title')).toHaveText('John 3 · KJV');
  await expect(rows(dock)).toHaveCount(36);
  await expect(dock.locator('#verse-text')).toHaveValue(/^For God so loved the world/);
  await expect(dock.locator('#verse-text')).not.toHaveValue(/For God sent not his Son/);
});

test('tapping a verse puts a page starting there on the overlay when something is live', async ({ context }) => {
  const { dock, overlay } = await openPair(context);
  await lookup(dock, 'John 3:1');
  await expect(rows(dock)).toHaveCount(36);
  await dock.click('#btn-show');
  await rows(dock).nth(4).click();
  await expect(overlay.locator('#ov-body')).toContainText('Jesus answered');
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:5');
  await expect(overlay.locator('#ov-ref')).not.toContainText('John 3:5-');   // just the one verse
  await expect(overlay.locator('#ov-body')).not.toContainText('Marvel not');   // verse 7 is not pulled in
  await dock.click('#btn-next');
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:6');
});

test('Shift-tapping a second verse shows the whole range between them, in either direction', async ({ context }) => {
  const { dock, overlay } = await openPair(context);
  await lookup(dock, 'John 3:1');
  await expect(rows(dock)).toHaveCount(36);
  await dock.click('#btn-show');
  await rows(dock).nth(6).click();
  await rows(dock).nth(8).click({ modifiers: ['Shift'] });
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:7-9');
  await expect(overlay.locator('#ov-body')).toContainText('Marvel not');
  await expect(overlay.locator('#ov-body')).toContainText('How can these things be');
  // the anchor stays at verse 7: Shift-tapping an earlier verse reaches back from it
  await rows(dock).nth(4).click({ modifiers: ['Shift'] });
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:5-7');
  // a plain tap starts over with just that verse
  await rows(dock).nth(10).click();
  await expect(overlay.locator('#ov-ref')).not.toContainText('John 3:11-');
});

test('Ctrl-tap adds and removes separate verses, which show together', async ({ context }) => {
  const { dock, overlay } = await openPair(context);
  await lookup(dock, 'John 3:1');
  await expect(rows(dock)).toHaveCount(36);
  await dock.click('#btn-show');
  await rows(dock).nth(2).click();
  await rows(dock).nth(6).click({ modifiers: ['Control'] });
  await rows(dock).nth(11).click({ modifiers: ['Control'] });
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:3, 7, 12');
  await expect(overlay.locator('#ov-body')).toContainText('Marvel not');
  await expect(overlay.locator('#ov-body')).toContainText('earthly things');
  await expect(overlay.locator('#ov-body')).not.toContainText('How can a man be born');
  await expect(rows(dock).nth(6)).toHaveClass(/on/);
  await expect(rows(dock).nth(3)).not.toHaveClass(/on/);
  // Ctrl-tap a selected verse takes it out again
  await rows(dock).nth(6).click({ modifiers: ['Control'] });
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:3, 12');
  // Next carries on after the highest selected verse
  await dock.click('#btn-next');
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:13');
});

test('+ Plan adds each run of a Ctrl-tap selection as its own reading', async ({ context }) => {
  const { dock } = await openPair(context);
  await lookup(dock, 'John 3:1');
  await expect(rows(dock)).toHaveCount(36);
  await rows(dock).nth(2).click();
  await rows(dock).nth(3).click({ modifiers: ['Control'] });
  await rows(dock).nth(11).click({ modifiers: ['Control'] });
  await dock.click('#btn-verse-to-plan');
  await dock.click('#tab-plan');
  await expect(dock.locator('.plan-item')).toHaveCount(2);
  await expect(dock.locator('#plan-list')).toContainText('John 3:3-4');
  await expect(dock.locator('#plan-list')).toContainText('John 3:12');
});

test('One verse per page makes Next and Previous step one verse at a time, and is remembered', async ({ context }) => {
  const { dock, overlay } = await openPair(context);
  await dock.click('#tab-scripture');
  await dock.check('#one-per-page-cb');
  await lookup(dock, 'John 3:1');
  await expect(rows(dock)).toHaveCount(36);
  await dock.click('#btn-show');
  await dock.click('#btn-next');
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:2');
  await expect(overlay.locator('#ov-ref')).not.toContainText('John 3:2-');
  await dock.click('#btn-next');
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:3');
  await expect(overlay.locator('#ov-ref')).not.toContainText('John 3:3-');
  await dock.click('#btn-prev');
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:2');
  await dock.reload();
  await dock.click('#tab-scripture');
  await expect(dock.locator('#one-per-page-cb')).toBeChecked();
});

test('Shift-tap with nothing tapped yet ranges from the verse on screen', async ({ context }) => {
  const { dock } = await openPair(context);
  await lookup(dock, 'John 3:7');
  await expect(rows(dock)).toHaveCount(36);
  await rows(dock).nth(8).click({ modifiers: ['Shift'] });
  await expect(dock.locator('#verse-text')).toHaveValue(/^Marvel not.*How can these things be/s);
});

test('tapping a verse while nothing is live only loads it', async ({ context }) => {
  const { dock, overlay } = await openPair(context);
  await lookup(dock, 'John 3:1');
  await rows(dock).nth(4).click();
  await expect(dock.locator('#verse-text')).toHaveValue(/^Jesus answered/);
  await expect(overlay.locator('#stage')).toHaveClass(/hidden/);
});

test('Next carries on into the next chapter and the list follows', async ({ context }) => {
  const { dock, overlay } = await openPair(context);
  await lookup(dock, 'John 3:36');
  await dock.click('#btn-show');
  await dock.click('#btn-next');
  await expect(overlay.locator('#ov-ref')).toContainText('John 4:1');
  await expect(dock.locator('#verses-title')).toHaveText('John 4 · KJV');
  await dock.click('#btn-prev');
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:36');
  await expect(dock.locator('#verses-title')).toHaveText('John 3 · KJV');
});

test('Psalm 119 fits: the list holds every verse and a long page keeps the card under half the screen', async ({ context }) => {
  const { dock } = await openPair(context);
  await lookup(dock, 'Psalm 119:1');
  await expect(rows(dock)).toHaveCount(176);

  const page = await context.newPage();
  const { push, stage } = await setupOverlay(page);
  await push({ kind: 'verse', body: 'word '.repeat(60).trim(), reference: 'Psalm 119:1-9', fontSize: 'lg', scale: 150, animation: 'cut' });
  await expect(stage).not.toHaveClass(/hidden/);
  const box = await page.locator('#card').boundingBox();
  expect(box.height).toBeLessThanOrEqual(page.viewportSize().height * 0.5 + 1);
});

test('+ Chapter adds the whole chapter to the plan', async ({ context }) => {
  const { dock } = await openPair(context);
  await lookup(dock, 'John 3:16');
  await expect(rows(dock)).toHaveCount(36);
  await dock.click('#btn-chapter-to-plan');
  await dock.click('#tab-plan');
  await expect(dock.locator('#plan-list')).toContainText('John 3:1-36');
});

test('the Verses list fits a 380px dock and can be collapsed, and stays collapsed after a reload', async ({ context }) => {
  const { dock } = await openPair(context);
  await dock.setViewportSize({ width: 380, height: 900 });
  await lookup(dock, 'John 3:16');
  await expect(rows(dock)).toHaveCount(36);
  const overflow = await dock.evaluate(() => { const p = document.getElementById('panel-scripture'); return p.scrollWidth - p.clientWidth; });
  expect(overflow).toBeLessThanOrEqual(0);
  await dock.click('#verses-toggle');
  await expect(dock.locator('#verse-list')).toBeHidden();
  await dock.reload();
  await lookup(dock, 'John 3:16');
  await expect(dock.locator('#verses-title')).toHaveText('John 3 · KJV');
  await expect(dock.locator('#verse-list')).toBeHidden();
});

test('without a loadable chapter the list says so and Next still steps one verse', async ({ context }) => {
  await context.route('https://bolls.life/get-chapter/**', (route) => route.fulfill({ status: 500, body: '[]' }));
  await context.route('https://bolls.life/get-verse/NIV/43/3/*/', (route) => {
    const verse = route.request().url().split('/').filter(Boolean).pop();
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ text: 'Mocked verse ' + verse }) });
  });
  const { dock, overlay } = await openPair(context);
  await dock.click('#tab-scripture');
  await dock.selectOption('#translation-sel', 'NIV');
  await lookup(dock, 'John 3:16');
  await expect(dock.locator('#verse-text')).toHaveValue('Mocked verse 16');
  await expect(dock.locator('#verse-list')).toContainText('Verse list unavailable');
  await dock.click('#btn-show');
  await dock.click('#btn-next');
  await expect(overlay.locator('#ov-ref')).toContainText('John 3:17');
  await expect(overlay.locator('#ov-body')).toContainText('Mocked verse 17');
});

test('after a translation change whose lookup failed, Next never shows the old translation under the new label', async ({ context }) => {
  await context.route('https://bolls.life/get-chapter/**', (route) => route.fulfill({ status: 500, body: '[]' }));
  await context.route('https://bolls.life/get-verse/NIV/43/3/16/', (route) => route.fulfill({ status: 500, body: '{}' }));
  await context.route('https://bolls.life/get-verse/NIV/43/3/17/', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ text: 'NIV seventeen' }),
  }));
  const { dock, overlay } = await openPair(context);
  await lookup(dock, 'John 3:16');
  await expect(dock.locator('#verse-text')).toHaveValue(/For God so loved/);
  await dock.click('#btn-show');
  await dock.selectOption('#translation-sel', 'NIV');
  await dock.click('#btn-next');
  await expect(overlay.locator('#ov-body')).toContainText('NIV seventeen');
  await expect(overlay.locator('#ov-ref')).toContainText('NIV');
});

test('a whole-chapter plan reading loads as page 1 of that chapter', async ({ context }) => {
  const { dock } = await openPair(context);
  await lookup(dock, 'John 3:16');
  await dock.click('#btn-chapter-to-plan');
  await dock.click('#tab-plan');
  await dock.locator('.plan-item .plan-title').click();
  await expect(dock.locator('#verse-text')).toHaveValue(/^There was a man of the Pharisees/);
  await expect(dock.locator('#verses-title')).toHaveText('John 3 · KJV');
});
