/**
 * The Verses list under the lookup box: one button per verse of the loaded chapter.
 * `root` holds #verses-toggle, #verses-title, #btn-chapter-to-plan and #verse-list.
 */
export function createVerseList({ root, onPick, onChapter, onToggle }) {
  const toggle = root.querySelector('#verses-toggle');
  const arrow = root.querySelector('#verses-arrow');
  const title = root.querySelector('#verses-title');
  const chapterBtn = root.querySelector('#btn-chapter-to-plan');
  const list = root.querySelector('#verse-list');
  let collapsed = false;
  let rows = [];

  function setCollapsed(value) {
    collapsed = !!value;
    list.classList.toggle('hidden', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    arrow.textContent = collapsed ? '▸' : '▾';
  }

  function makeRow(verse) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'verse-row';
    button.dataset.verse = String(verse.n);
    const number = document.createElement('b');
    number.textContent = String(verse.n);
    const text = document.createElement('span');
    text.textContent = verse.text;
    button.append(number, text);
    button.addEventListener('click', (e) => onPick(verse.n, { shift: e.shiftKey, toggle: e.ctrlKey || e.metaKey }));
    li.appendChild(button);
    return { li, button, n: verse.n };
  }

  function render({ title: heading, verses }) {
    root.classList.remove('hidden');
    title.textContent = heading;
    chapterBtn.disabled = !verses;
    if (!verses) {
      rows = [];
      const li = document.createElement('li');
      li.className = 'verse-empty';
      li.textContent = 'Verse list unavailable';
      list.replaceChildren(li);
      return;
    }
    rows = verses.map(makeRow);
    list.replaceChildren(...rows.map((r) => r.li));
  }

  function highlight(numbers) {
    const shown = new Set(numbers);
    let first = null;
    for (const row of rows) {
      const on = shown.has(row.n);
      row.button.classList.toggle('on', on);
      if (on && !first) first = row;
    }
    if (!first || collapsed) return;
    const top = first.li.offsetTop;
    if (top < list.scrollTop || top + first.li.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, top - 4);
    }
  }

  toggle.addEventListener('click', () => { setCollapsed(!collapsed); onToggle(collapsed); });
  chapterBtn.addEventListener('click', (e) => onChapter(e));

  return { render, highlight, setCollapsed };
}
