// Pure paging of a chapter: whole verses per page, a verse split only when it alone is too long.
// Verse = { n, text }; Pos = { verse, part } (part is 0-based);
// Page = { startVerse, endVerse, verses (the numbers shown), part, parts, text, startPos, endPos }.

const SENTENCE = /[^.!?。！？]+[.!?。！？]+["'”’)\]]*|[^.!?。！？]+$/g;
const CLAUSE = /[^,;，；、]+[,;，；、]?/g;

// Splitters from coarse to fine. The last one always makes progress.
const LEVELS = [
  (t) => t.match(SENTENCE) || [t],
  (t) => t.match(CLAUSE) || [t],
  (t) => t.split(/\s+/),
  (t) => Array.from(t),
];

function pack(units, budget, level) {
  const sep = level >= LEVELS.length - 1 ? '' : ' ';
  const out = [];
  let cur = '';
  for (const raw of units) {
    const u = raw.trim();
    if (!u) continue;
    if (u.length > budget) {
      if (cur) { out.push(cur); cur = ''; }
      out.push(...splitAt(u, budget, level + 1));
    } else if (cur && (cur + sep + u).length > budget) {
      out.push(cur);
      cur = u;
    } else {
      cur = cur ? cur + sep + u : u;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function splitAt(text, budget, level) {
  const lvl = Math.min(level, LEVELS.length - 1);
  return pack(LEVELS[lvl](text), budget, lvl);
}

/** Split one verse's text into parts of at most `budget` characters. */
export function splitVerse(text, budget) {
  const t = (text || '').trim();
  if (t.length <= budget) return [t];
  return splitAt(t, budget, 0);
}

const posOf = (verse, part = 0) => ({ verse, part });

function splitPage(v, parts, part) {
  const p = Math.min(part, parts.length - 1);
  return {
    startVerse: v.n, endVerse: v.n, verses: [v.n], part: p + 1, parts: parts.length, text: parts[p],
    startPos: posOf(v.n, p), endPos: posOf(v.n, p),
  };
}

function wholePage(group, text) {
  const first = group[0], last = group[group.length - 1];
  return {
    startVerse: first.n, endVerse: last.n, verses: group.map((v) => v.n), part: 1, parts: 1, text,
    startPos: posOf(first.n), endPos: posOf(last.n),
  };
}

/** The page starting at `pos`, plus the position after it (null at the end of the chapter). */
export function nextPage(verses, pos, budget, through = Infinity) {
  const i = verses.findIndex((v) => v.n >= pos.verse);
  if (i === -1) return { page: null, nextPos: null };
  const v = verses[i];
  const part = v.n === pos.verse ? pos.part : 0;
  const parts = splitVerse(v.text, budget);
  const after = (j) => (verses[j] ? posOf(verses[j].n) : null);

  if (parts.length > 1) {
    const page = splitPage(v, parts, part);
    return { page, nextPos: page.part < parts.length ? posOf(v.n, page.part) : after(i + 1) };
  }
  const group = [v];
  let text = v.text.trim();
  let j = i + 1;
  while (verses[j] && verses[j].n <= through && verses[j].text.length <= budget
         && text.length + 1 + verses[j].text.trim().length <= budget) {
    group.push(verses[j]);
    text += ' ' + verses[j].text.trim();
    j += 1;
  }
  return { page: wholePage(group, text), nextPos: after(j) };
}

/** The page that ends just before `pos`, or null when `pos` is the very start. */
export function prevPage(verses, pos, budget, single = false) {
  if (pos.part > 0) {
    const v = verses.find((x) => x.n === pos.verse);
    return v ? splitPage(v, splitVerse(v.text, budget), pos.part - 1) : null;
  }
  let k = -1;
  verses.forEach((v, idx) => { if (v.n < pos.verse) k = idx; });
  if (k === -1) return null;
  const parts = splitVerse(verses[k].text, budget);
  if (parts.length > 1) return splitPage(verses[k], parts, parts.length - 1);

  const group = [verses[k]];
  let text = verses[k].text.trim();
  let s = k - 1;
  while (!single && s >= 0 && verses[s].text.length <= budget && text.length + 1 + verses[s].text.trim().length <= budget) {
    group.unshift(verses[s]);
    text = verses[s].text.trim() + ' ' + text;
    s -= 1;
  }
  return wholePage(group, text);
}
