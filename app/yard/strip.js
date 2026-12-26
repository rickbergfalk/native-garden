// The year of color: a row for each species in the garden, and a column for each third of a month.
// A full cell is bloom, a low bar is fall color, and a thin gray line is seed heads. The strength
// shows the share of the plants. A click on a cell goes to that day.
import { gaps, COLUMNS } from '../bloom.js';
import { isPhone } from '../phone.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export class ColorStrip {
  constructor(root, index, goTo) {
    Object.assign(this, { root, index, day: 0 });
    if (isPhone()) root.classList.add('folded'); // a phone has no room for it at the start
    root.onclick = (e) => {
      if (e.target.closest('.fold')) { root.classList.toggle('folded'); this.foldText(); return; }
      const d = e.target.closest('[data-day]')?.dataset.day; if (d) goTo(Number(d));
    };
  }

  // rows: from yearOfColor.
  show(rows) {
    const none = gaps(rows);
    this.root.style.display = rows.length ? '' : 'none';
    const cell = (r, i, card) => {
      const bar = (h, color, share) => (share > 0 ? `<i style="height:${h}px;background:${color};opacity:${(0.35 + 0.65 * share).toFixed(2)}"></i>` : '');
      return `<span class="cell${i % 3 ? '' : ' first'}" data-day="${COLUMNS[i]}">${bar(2, '#a59a86', r.seed[i])}${bar(5, card.fall, r.fall[i])}${bar(12, card.bloom, r.bloom[i])}</span>`;
    };
    this.root.innerHTML = `<button class="fold"></button><b>Year of color</b><div class="grid"><span></span>${MONTHS.map((m) => `<span class="month">${m[0]}</span>`).join('')}`
      + rows.map((r) => `<span class="name">${this.index[r.plant].name} (${r.count})</span>${COLUMNS.map((_, i) => cell(r, i, this.index[r.plant])).join('')}`).join('')
      + `<div class="now"></div></div><div class="muted"><span class="key">Tall: bloom. Low: fall color. Line: seed heads.</span> ${none.length ? `<b>No bloom in ${none.map((m) => MONTHS[m]).join(', ')}.</b>` : 'Something blooms in every month from April to October.'}</div>`;
    this.foldText();
    this.setDay(this.day);
  }

  foldText() { this.root.querySelector('.fold').textContent = this.root.classList.contains('folded') ? 'Show' : 'Hide'; }

  setDay(day) {
    this.day = day;
    const now = this.root.querySelector('.now');
    if (now) now.style.left = `calc(var(--names) + (100% - var(--names)) * ${(day / 365).toFixed(4)})`; // the names take the first column
  }
}
