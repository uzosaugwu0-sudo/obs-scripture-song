import { describe, it, expect, vi } from 'vitest';
import { createScriptureApi, memoryCache } from '../../src/scripture/api.js';

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

function setup({ fetchImpl, offline = null } = {}) {
  const fetchSpy = vi.fn(fetchImpl || (async () => json([])));
  const api = createScriptureApi({ fetchImpl: fetchSpy, cache: memoryCache(), offline });
  return { api, fetchSpy };
}

describe('fetchChapter', () => {
  it('serves a bundled chapter sorted, without the network', async () => {
    const offline = { getChapter: async (id, book, chapter) => (id === 'KJV' && book === 43 && chapter === 3 ? { 2: 'two', 1: 'one', 3: 'three' } : null) };
    const { api, fetchSpy } = setup({ offline });
    const r = await api.fetchChapter('KJV', 43, 3);
    expect(r.verses).toEqual([{ n: 1, text: 'one' }, { n: 2, text: 'two' }, { n: 3, text: 'three' }]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('maps the online chapter, cleans the text and caches it', async () => {
    let online = true;
    const { api, fetchSpy } = setup({ fetchImpl: async () => { if (!online) throw new TypeError('offline'); return json([{ verse: 1, text: 'In the <S>1</S>beginning' }, { verse: 2, text: 'Second' }]); } });
    const first = await api.fetchChapter('NIV', 1, 1);
    expect(first.verses).toEqual([{ n: 1, text: 'In the beginning' }, { n: 2, text: 'Second' }]);
    expect(fetchSpy.mock.calls[0][0]).toBe('https://bolls.life/get-chapter/NIV/1/1/');
    online = false;
    expect((await api.fetchChapter('NIV', 1, 1)).verses).toHaveLength(2);
  });

  it('keeps gaps, drops empty text and verse 0, and numbers by position when the number is missing', async () => {
    const gap = setup({ fetchImpl: async () => json([{ verse: 1, text: 'a' }, { verse: 2, text: 'b' }, { verse: 4, text: 'd' }, { verse: 5, text: '  ' }, { verse: 0, text: 'zero' }]) });
    expect((await gap.api.fetchChapter('NIV', 1, 1)).verses.map((v) => v.n)).toEqual([1, 2, 4]);
    const bare = setup({ fetchImpl: async () => json([{ text: 'a' }, { text: 'b' }]) });
    expect((await bare.api.fetchChapter('NIV', 1, 1)).verses.map((v) => v.n)).toEqual([1, 2]);
  });

  it('reports 404, other statuses, timeouts, no connection and an empty chapter', async () => {
    expect((await setup({ fetchImpl: async () => json({}, 404) }).api.fetchChapter('NIV', 1, 1)).error).toMatch(/not found in NIV/);
    expect((await setup({ fetchImpl: async () => json({}, 500) }).api.fetchChapter('NIV', 1, 1)).error).toBe('Lookup failed (500). Try again.');
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    expect((await setup({ fetchImpl: async () => { throw abort; } }).api.fetchChapter('NIV', 1, 1)).error).toMatch(/Timed out after 10s/);
    expect((await setup({ fetchImpl: async () => { throw new TypeError('x'); } }).api.fetchChapter('NIV', 1, 1)).error).toMatch(/No connection/);
    expect((await setup({ fetchImpl: async () => json([]) }).api.fetchChapter('NIV', 1, 1)).error).toMatch(/not found in NIV/);
  });
});
