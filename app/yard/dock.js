// The bar at the bottom. On a phone: play the season, move through the year, and open the other parts.
// In season play (also on a computer): pause, the year, the speed, and Close.
// The ribbon over the slider shows the garden's flower colors through the year.
import { COLUMNS } from '../bloom.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ICONS = {
  view: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  plants: 'M12 21v-9M12 12c0-5 3-8 8-8 0 5-3 8-8 8zM12 15c0-4-3-6-7-6 0 4 3 6 7 6z',
  edit: 'M4 20l1-4L16 5l3 3L8 19l-4 1z',
  menu: 'M4 7h16M4 12h16M4 17h16',
};
const icon = (d) => { const s = el('span', { className: 'icon' }); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return s; };

const SPEEDS = [['Slow', 3], ['Normal', 7], ['Fast', 21]]; // days in a second

export class Dock {
  // does: { day(d), play(), close(), year(n), view(), plants(), edit(), menu() }. editText: the words on the edit button.
  constructor(root, { does, editText }) {
    Object.assign(this, { root, year: 1, speed: 7 });
    this.play = el('button', { className: 'play', onclick: does.play });
    this.date = el('b');
    this.yearText = el('span');
    this.back = el('button', { textContent: '‹', ariaLabel: 'Year before', onclick: () => does.year(this.year - 1) });
    this.ribbon = el('canvas', { width: 720, height: 60 });
    this.slider = el('input', { type: 'range', min: 0, max: 364, step: 1, ariaLabel: 'Day of the year', oninput: () => does.day(Number(this.slider.value), false), onchange: () => does.day(Number(this.slider.value), true) });
    this.tabs = Object.fromEntries([['view', 'View'], ['plants', 'Plants'], ['edit', editText], ['menu', 'Menu']].map(([k, t]) => [k, el('button', { onclick: does[k] }, icon(ICONS[k]), t)]));
    this.speeds = SPEEDS.map(([textContent, n]) => el('button', { textContent, ariaPressed: String(n === this.speed), onclick: () => {
      this.speed = n;
      this.speeds.forEach((b, i) => { b.ariaPressed = String(SPEEDS[i][1] === n); });
    } }));
    root.replaceChildren(
      el('div', { className: 'when' }, this.play, this.date,
        el('div', { className: 'year', role: 'group', ariaLabel: 'Year' }, this.back, this.yearText, el('button', { textContent: '›', ariaLabel: 'Next year', onclick: () => does.year(this.year + 1) }))),
      el('div', { className: 'track' }, this.ribbon, el('div', { className: 'letters' }, ...'JFMAMJJASOND'.split('').map((t) => el('span', { textContent: t }))), this.slider),
      el('div', { className: 'tabs' }, ...Object.values(this.tabs)),
      el('div', { className: 'playing' }, el('div', { className: 'speeds', role: 'group', ariaLabel: 'Speed' }, ...this.speeds), el('button', { className: 'close', textContent: 'Close', onclick: does.close })));
    // The page keeps other parts clear of this bar.
    new ResizeObserver(() => document.documentElement.style.setProperty('--dock', `${root.offsetHeight}px`)).observe(root);
  }

  set({ day, date, year, playing }) {
    this.slider.value = day;
    this.date.textContent = date;
    this.year = year;
    this.yearText.textContent = `Year ${year}`;
    this.back.disabled = year <= 1;
    this.play.classList.toggle('on', playing);
    this.play.ariaLabel = playing ? 'Pause' : 'Play the season';
  }

  // rows: from yearOfColor. The height of a color is the number of plants in bloom.
  show(rows, index) {
    const g = this.ribbon.getContext('2d'), W = this.ribbon.width, H = this.ribbon.height, w = W / COLUMNS.length;
    const total = COLUMNS.map((_, i) => rows.reduce((n, r) => n + r.bloom[i] * r.count, 0)), most = Math.max(1, ...total);
    g.clearRect(0, 0, W, H);
    COLUMNS.forEach((_, i) => {
      let y = H;
      for (const r of rows) {
        const h = (r.bloom[i] * r.count * H) / most;
        g.fillStyle = index[r.plant].bloom;
        g.fillRect(Math.floor(i * w), y - h, Math.ceil(w), h);
        y -= h;
      }
    });
  }
}

// The day on which the most plants bloom.
export function bestDay(rows) {
  const total = COLUMNS.map((_, i) => rows.reduce((n, r) => n + r.bloom[i] * r.count, 0)), most = Math.max(0, ...total);
  return most > 0 ? COLUMNS[total.indexOf(most)] : null;
}
