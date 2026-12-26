// The plant guide: find plants with filters, see one plant through its seasons and years, and read its
// facts with their sources. The garden editor also uses it to choose plants.
import yaml from 'js-yaml';
import { GROUPS, scoreText, spreadText, SORTS, MONTHS, search, monthText, sizeText, stageOfYear } from '../catalog.js';
import { SEASON as MONTHS_OF_BLOOM, bloomCount, fitsBed, fills, chooseSet } from '../suggest.js';
import { statusIn, stateName, stateOptions } from '../states.js';
import { loadText } from '../load.js';
import { loadSpecies } from '../species.js';
import { PlantModel, PlantView } from '../preview.js';
import { CHOICES } from '../view.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (textContent, onclick, props = {}) => el('button', { type: 'button', textContent, onclick, ...props });
const dayText = (day) => new Date(Date.UTC(2026, 0, 1 + Math.round(day))).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const STILL = 240, TRIES = 5; // one size for all small pictures, so the view that draws them never changes its size
const big = (t) => t[0].toUpperCase() + t.slice(1);
const DAYS_A_SECOND = 30;
const SEASON = { grow: '#86a862', winter: '#cbc3b2', seed: '#8d8558', gone: '#eeeae0' }; // bloom and fall use the plant's own colors

let sources = null;
const loadSources = () => (sources ??= loadText('../data/sources.yaml').then((t) => new Map(yaml.load(t).map((s) => [s.id, s]))).catch((e) => { sources = null; throw e; }));
function link(href, text) {
  return /^https?:\/\//.test(href || '') ? el('a', { href, target: '_blank', rel: 'noreferrer', textContent: text }) : el('span', { textContent: text });
}

export class Picker {
  // index: the species cards (species/index.json). root: where the guide goes (default: a dialog over the page).
  // choice(): the current size and lifespan choices (see view.js). onChoice(key, value): the user changed one here.
  // home(): { state, nativeOnly } (see states.js). onHome(change): the user changed one of the two here.
  constructor({ index, root = null, choice, onChoice, home, onHome }) {
    Object.assign(this, { index, root, choice, onChoice, home, onHome, chosen: {}, text: '', sort: 'name', mode: 'guide', picked: new Set(), year: 5, day: 0, playing: false });
    this.models = new Map();
    this.pictures = new Map(); // species id -> its card picture, a canvas
    this.box = el('div', { className: 'guide' });
    if (!root) {
      this.dialog = el('dialog', { className: 'guide-dialog', ariaLabel: 'Plant guide' }, this.box);
      this.dialog.addEventListener('close', () => { this.setPlaying(false); this.done?.(null); this.done = null; });
      // The page's own keys (Delete, Escape, undo) must not act while the guide is open.
      this.dialog.addEventListener('keydown', (e) => e.stopPropagation());
      document.body.append(this.dialog);
    } else root.append(this.box);
  }

  get isOpen() { return !!this.root || this.dialog.open; }

  // mode: 'guide' (only look), 'one' (choose one plant) or 'many' (choose a set). id: the plant to show first.
  // bed: suggest plants for this bed ({ sun, room_in, area_in2, see suggest.js; have: the ids of its species }).
  // Resolves to the chosen id, to a Set of ids, or to null if the user closes the guide.
  async open({ mode = 'guide', id = null, picked = [], title = 'Plant guide', bed = null } = {}) {
    Object.assign(this, { mode, title, bed, picked: new Set(picked) });
    const result = new Promise((r) => { this.done = r; });
    this.dialog?.showModal();
    try {
      if (!this.entries) {
        this.box.replaceChildren(el('p', { className: 'wait', textContent: 'Loading…' }));
        [this.entries, this.sources] = await Promise.all([Promise.all(Object.entries(this.index).map(async ([key, card]) => {
          const sp = await loadSpecies(key);
          return { id: key, name: card.name, card, sp, plant: sp.plant };
        })), loadSources()]);
        this.layout();
      }
    } catch (e) {
      this.entries = null;
      this.box.replaceChildren(el('p', { className: 'wait', textContent: `The guide cannot load: ${e.message}` }), button('Close', () => this.dialog?.close()));
      return result;
    }
    this.titleText.textContent = title;
    this.sortBox.options[0].text = bed ? 'Sort: best for the bed' : 'Sort: name';
    this.setOf = [];
    if (bed) {
      const have = this.plantsOf(bed.have);
      this.fit = new Map(this.entries.map((e) => [e.id, { ...fitsBed(e.plant, bed), fills: fills(e.plant, have).length }]));
    }
    // On a phone, the list and one plant are two screens. A plant that the caller names opens at once.
    this.box.classList.remove('filtering');
    this.showHome();
    this.showOne(!!id && mode === 'guide');
    this.filter();
    this.select(id || (bed ? this.shown[0]?.id : this.current?.id) || this.shown[0]?.id || this.entries[0].id);
    this.ready = this.drawPictures();
    return result;
  }

  showOne(on) { this.box.classList.toggle('one', on); }

  finish(value) { const done = this.done; this.done = null; done?.(value); this.dialog?.close(); }

  layout() {
    this.titleText = el('h2');
    const find = el('input', { type: 'search', placeholder: 'Search by name', ariaLabel: 'Search by name', oninput: () => { this.text = find.value; this.filter(); } });
    const sort = el('select', { ariaLabel: 'Sort by', onchange: () => { this.sort = sort.value; this.filter(); } }, ...SORTS.map(([v, t]) => new Option(`Sort: ${t.toLowerCase()}`, v)));
    this.sortBox = sort;
    this.clear = button('Clear all filters', () => { this.chosen = {}; this.text = find.value = ''; this.filter(); }, { className: 'clear' });
    this.count = el('span', { className: 'count' });
    this.filters = el('div', { className: 'filters' });
    this.advice = el('div', { className: 'advice' });
    this.states = el('select', { ariaLabel: 'State', onchange: () => this.setHome({ state: this.states.value, nativeOnly: true }) });
    this.onlyBox = el('input', { type: 'checkbox', onchange: () => this.setHome({ nativeOnly: this.onlyBox.checked }) });
    this.only = el('label', {}, this.onlyBox, 'Only native plants');
    this.homeRow = el('div', { className: 'home' }, this.states, this.only);
    this.stripNote = el('p', { className: 'strip', textContent: 'A hellstrip is the strip between a sidewalk and a street. These plants take full sun and dry soil, and grow to 3 ft or lower. Most have no source about road salt. Some cities have rules for this strip.' });
    this.cards = el('div', { className: 'cards' });
    this.detail = el('div', { className: 'detail' });
    this.foot = el('div', { className: 'foot' });
    this.box.replaceChildren(
      el('header', {}, this.titleText, find, sort, this.count, this.more = button('Filters', () => { this.box.classList.toggle('filtering'); this.nameFilters(); }, { className: 'more' }), this.clear, ...(this.dialog ? [button('Close', () => this.dialog.close(), { className: 'close' })] : [])),
      el('div', { className: 'cols' }, this.filters, el('div', { className: 'middle' }, this.homeRow, this.stripNote, this.advice, this.cards, this.foot), this.detail));
    // The filter buttons stay in place, so the focus and the scroll position stay too.
    this.chips = [];
    for (const g of GROUPS) {
      const row = el('div', { className: 'chips' });
      for (const [v, label, color] of g.options) {
        const n = el('small'), chip = button('', () => this.toggle(g.key, v), { className: 'chip' });
        if (color) { const dot = el('i'); dot.style.background = color; chip.append(dot); }
        chip.append(label, n);
        row.append(chip);
        this.chips.push({ g, v, chip, n });
      }
      if (g.key === 'place') this.homeRow.append(...row.children); // always in view, also on a phone
      else this.filters.append(el('fieldset', {}, el('legend', { textContent: g.label }), row));
    }
    this.layoutDetail();
  }

  toggle(key, v) {
    const set = (this.chosen[key] ??= new Set());
    if (!set.delete(v)) set.add(v);
    this.filter();
  }

  // The state of the garden, and whether the list has only its native plants.
  showHome() {
    const { state, nativeOnly } = this.home(), native = (code) => this.entries.filter((e) => statusIn(e.plant, code) === 'native').length;
    this.states.replaceChildren(...stateOptions('Plants of any state', (code, name) => `${name} (${native(code)})`).map(([v, t]) => new Option(t, v)));
    this.states.value = state;
    this.only.hidden = !state;
    this.onlyBox.checked = nativeOnly;
  }

  setHome(change) {
    this.onHome(change);
    this.showHome();
    this.filter();
    if (this.current) this.drawFacts();
  }

  filter() {
    const { state, nativeOnly } = this.home();
    const pool = this.entries.filter((e) => (!this.bed || this.fit.get(e.id).ok) && (!state || !nativeOnly || statusIn(e.plant, state) === 'native'));
    const { shown, unknown, counts } = search(pool, this);
    // The set that the page chose comes first, then the plants that fill the most empty months.
    if (this.bed && this.sort === 'name') shown.sort((a, b) => this.setOf.includes(b.id) - this.setOf.includes(a.id) || this.fit.get(b.id).fills - this.fit.get(a.id).fills);
    this.shown = shown;
    for (const { g, v, chip, n } of this.chips) {
      const on = !!this.chosen[g.key]?.has(v), c = counts[g.key][v];
      chip.ariaPressed = String(on);
      chip.classList.toggle('none', !c && !on);
      n.textContent = c;
    }
    this.count.textContent = shown.length === pool.length ? `${shown.length} plants` : `${shown.length} of ${pool.length} plants`;
    this.stripNote.hidden = !this.chosen.place?.has('strip');
    this.nameFilters();
    this.clear.disabled = !this.text && !Object.values(this.chosen).some((s) => s.size);
    const kids = shown.map((e) => this.card(e));
    if (!shown.length) kids.push(el('p', { className: 'wide', textContent: pool.length || this.bed ? 'No plant fits all of these filters.' : `None of the ${this.entries.length} plants here is native to ${stateName(state)}. Most of them are from the middle and the east of the country.` }));
    if (unknown.length) kids.push(el('p', { className: 'wide', textContent: `${unknown.length} more could fit, but no source gives one of the facts that you filter by:` }), ...unknown.map((e) => this.card(e)));
    this.cards.replaceChildren(...kids);
    this.drawAdvice();
    this.drawFoot();
  }

  // The phone's button for the filters: how many are on, or, while they show, how many plants fit.
  nameFilters() {
    const on = Object.values(this.chosen).reduce((n, s) => n + s.size, 0);
    this.more.textContent = this.box.classList.contains('filtering') ? `Show ${this.shown.length} plants` : on ? `Filters (${on})` : 'Filters';
  }

  plantsOf(ids) { return this.entries.filter((e) => ids.includes(e.id)).map((e) => e.plant); }

  // For a bed: its sun, the plants that do not fit, and how many kinds bloom in each month (the bed's plants and the chosen ones).
  drawAdvice() {
    this.advice.style.display = this.bed ? '' : 'none';
    if (!this.bed) return;
    const { sun, have } = this.bed, out = (why) => this.entries.filter((e) => this.fit.get(e.id).why === why);
    const shares = [['full', 'full sun'], ['part', 'part sun'], ['shade', 'shade']].filter(([k]) => sun[k] > 0.005).map(([k, t]) => `${Math.round(sun[k] * 100)}% ${t}`).join(', ');
    const names = (list) => list.map((e) => e.name).join(', ');
    const count = bloomCount(this.plantsOf([...new Set([...have, ...this.picked])]));
    const hidden = [['sun', 'for its sun'], ['room', 'for its size'], ['unknown', 'because a fact is missing']].filter(([w]) => out(w).length).map(([w, t]) => el('span', { textContent: `${out(w).length} ${t}`, title: names(out(w)) }));
    this.advice.replaceChildren(
      el('p', {}, el('b', { textContent: `This bed: ${shares}. ` }), 'Only plants that fit are here. ', ...(hidden.length ? ['Not shown: ', ...hidden.flatMap((h, i) => (i ? [', ', h] : [h])), '. '] : []),
        el('span', { className: 'muted', textContent: 'The page does not know your soil: choose its moisture in the filters.' })),
      el('div', { className: 'row' }, el('span', { textContent: 'Kinds in flower:' }), ...MONTHS_OF_BLOOM.map((m) => el('span', { className: `month${count.get(m) ? '' : ' empty'}`, title: `${MONTHS[m - 1]}: ${count.get(m) || 'nothing'} in flower`, textContent: `${MONTHS[m - 1].slice(0, 3)} ${count.get(m)}` })),
        button('Choose a set for me', () => {
          const moisture = this.chosen.moisture?.size ? [...this.chosen.moisture] : null;
          this.setOf = chooseSet(this.shown, this.bed, { have: this.plantsOf(have), moisture });
          this.picked = new Set(this.setOf);
          this.filter();
          if (this.current) this.drawHead();
          this.cards.scrollTop = 0;
        }, { className: 'go', title: 'If possible: two kinds in flower in each month, plants that like the same soil, and a grass or sedge for the winter' })));
  }

  // What a plant does for the bed, in a few words.
  reason(e) {
    if (this.bed.have.includes(e.id)) return 'Already in this bed';
    const others = this.plantsOf([...this.bed.have, ...this.picked].filter((id) => id !== e.id)), months = fills(e.plant, others);
    return months.length ? `${this.picked.has(e.id) ? 'The only bloom in' : 'Fills'} ${monthText(months)}` : '';
  }

  card(e) {
    const months = el('span', { className: 'months', title: `Blooms ${monthText(e.plant.bloom_months?.value)}` }, ...MONTHS.map((_, i) => {
      const m = el('i');
      if (e.plant.bloom_months?.value.includes(i + 1)) m.style.background = e.card.bloom;
      return m;
    }));
    const h = e.plant.height_in?.value;
    const main = button('', () => { this.select(e.id); this.showOne(true); }, { className: 'card', ondblclick: () => { if (this.mode === 'one') this.finish(e.id); } });
    main.dataset.id = e.id;
    main.classList.toggle('active', e.id === this.current?.id);
    main.append(this.picture(e.id), el('b', { textContent: e.name }), el('em', { textContent: e.plant.scientific_name }), months, el('span', { className: 'muted', textContent: h ? sizeText(h) : '' }));
    const { state, nativeOnly } = this.home(), status = state && !nativeOnly && statusIn(e.plant, state);
    if (status && status !== 'native') main.append(el('span', { className: 'away', textContent: status === 'introduced' ? `Introduced in ${stateName(state)}` : `Not native to ${stateName(state)}` }));
    if (this.bed) main.append(el('span', { className: 'why', textContent: this.reason(e) }));
    if (this.mode !== 'many') return main;
    const tick = el('input', { type: 'checkbox', checked: this.picked.has(e.id), ariaLabel: `Choose ${e.name}`, onchange: () => this.pick(e.id, tick.checked) });
    return el('div', { className: 'cardbox' }, main, tick);
  }

  picture(id) {
    if (!this.pictures.has(id)) this.pictures.set(id, el('canvas', { width: STILL, height: STILL }));
    return this.pictures.get(id);
  }

  model(entry, sizes = 'exaggerated') {
    const key = `${entry.id} ${sizes}`;
    if (!this.models.has(key)) this.models.set(key, new PlantModel(entry.sp, sizes));
    return this.models.get(key);
  }

  // Draw one small picture. When the drawing does not arrive, wait a little and try again. wanted(): false stops.
  async still(wanted, ...shot) {
    for (let i = 0; i < TRIES; i++) {
      await pause(i * 150);
      if (!wanted()) return false;
      if (this.stills.shot(...shot)) return true;
    }
    return false;
  }

  // One picture at a time, so the page stays quick.
  async drawPictures() {
    if (this.drawing) return this.drawing;
    this.stills ??= new PlantView();
    this.drawing = (async () => {
      const failed = new Set(), open = (e) => !this.picture(e.id).dataset.done && !failed.has(e.id); // a failed one gets new tries when the guide opens again
      // The plants that show in the list now go first.
      for (let e; this.isOpen && (e = this.shown.find(open) || this.entries.find(open));) {
        const c = this.picture(e.id);
        await pause();
        const m = new PlantModel(e.sp);
        if (!this.models.has(`${e.id} exaggerated`)) this.models.set(`${e.id} exaggerated`, m);
        if (await this.still(() => this.isOpen, m, m.fullYear, m.showDay, c)) c.dataset.done = '1'; else failed.add(e.id);
      }
    })().finally(() => { this.drawing = null; });
    return this.drawing;
  }

  pick(id, on) {
    if (on) this.picked.add(id); else this.picked.delete(id);
    this.filter();
    if (this.current) this.drawHead();
  }

  drawFoot() {
    this.foot.style.display = this.mode === 'many' ? '' : 'none';
    if (this.mode !== 'many') return;
    const n = this.picked.size;
    this.foot.replaceChildren(el('b', { textContent: `${n} chosen` }),
      button(`Add all ${this.shown.length} shown`, () => { for (const e of this.shown) this.picked.add(e.id); this.filter(); this.drawHead(); }),
      button('Choose none', () => { this.picked.clear(); this.filter(); this.drawHead(); }, { disabled: !n }),
      button('Use these plants', () => this.finish(new Set(this.picked)), { className: 'go', disabled: !n }));
  }

  // The right column: the preview stays in view, and the rest scrolls under it.
  layoutDetail() {
    this.head = el('div', { className: 'head' });
    this.view = new PlantView({ live: true, onChange: () => this.redraw() });
    this.stage = el('div', { className: 'stage' }, this.view.dom);
    this.now = el('span', { className: 'now' });
    this.scale = el('span', { className: 'scale' });
    // Each plant grows from a random number. The button is on the picture, so that the change shows where the user looks.
    const shuffle = button('Shuffle', () => { this.currentModel.setSeed(this.currentModel.seed + 1); this.reload(true); }, { className: 'shuffle', title: 'Grow another random plant of this species', ariaLabel: 'Shuffle: grow another random plant of this species' });
    shuffle.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 3.5-1.6 4.8-3.6M13.5 9.8C14.8 8.2 16.2 7 18 7h3M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>');
    this.stage.append(this.now, this.scale, shuffle);
    this.years = el('div', { className: 'years' });
    this.band = el('canvas', { width: 365, height: 1, className: 'band' });
    this.slider = el('input', { type: 'range', min: 0, max: 364, step: 1, ariaLabel: 'Day of the year', oninput: () => { this.setPlaying(false); this.setTime(this.year, Number(this.slider.value)); } });
    this.play = button('Play', () => this.setPlaying(!this.playing));
    this.choices = Object.entries(CHOICES).map(([key, options]) => {
      const box = el('select', { onchange: () => { this.onChoice(key, box.value); this.reload(); } }, ...options.map(([v, t]) => new Option(t.replace(/ \(.*/, ''), v)));
      return { key, box };
    });
    this.key = el('div', { className: 'key' });
    this.grid = el('div', { className: 'grid' });
    this.facts = el('div', { className: 'facts' });
    const letters = el('div', { className: 'letters' }, ...MONTHS.map((m) => el('span', { textContent: m[0], title: m })));
    this.detail.append(button('‹ All plants', () => this.showOne(false), { className: 'back' }), this.head, this.stage,
      el('div', { className: 'time' }, this.years, this.play),
      el('div', { className: 'line' }, this.band, this.slider, letters, this.key),
      el('div', { className: 'below' },
        el('div', { className: 'row' }, el('label', {}, 'Sizes ', this.choices[0].box), this.livesLabel = el('label', {}, 'Lifespan ', this.choices[1].box)),
        this.grid, this.facts));
    new ResizeObserver(() => this.resize()).observe(this.stage);
  }

  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h) return;
    this.view.setSize(w, h, Math.min(devicePixelRatio, 2));
    if (this.currentModel) this.view.aim(this.currentModel, this.currentModel.full, { ruler: true });
    this.redraw();
  }

  select(id) {
    this.current = this.entries.find((e) => e.id === id) || this.entries[0];
    for (const c of this.cards.querySelectorAll('.card')) c.classList.toggle('active', c.dataset.id === this.current.id);
    this.setPlaying(false);
    this.reload();
    this.drawFacts();
    this.detail.querySelector('.below').scrollTop = 0;
  }

  // After a change of the plant, its sizes or its seed. keep: stay at the same day and year.
  reload(keep = this.currentModel?.sp.id === this.current.id) {
    const seed = keep ? this.currentModel.seed : null;
    const m = this.currentModel = this.model(this.current, this.choice().sizes);
    m.dieOff = this.choice().lives !== 'return';
    for (const { key, box } of this.choices) box.value = this.choice()[key];
    if (seed && m.seed !== seed) m.setSeed(seed);
    this.shownState = null;
    this.years.replaceChildren(...Array.from({ length: Math.max(6, m.fullYear) }, (_, i) => button(String(i + 1), () => this.setTime(i + 1, this.day), { title: `Year ${i + 1}` })));
    this.view.aim(m, m.full, { ruler: true });
    this.scale.textContent = `Ruler: each band is ${{ 12: '1 foot', 6: '6 inches', 1: '1 inch' }[this.view.band]}`;
    this.drawHead();
    this.livesLabel.hidden = m.cal.lifeYears === Infinity; // this plant has no limit
    if (keep) this.setTime(this.year, this.day); else this.setTime(Math.min(m.fullYear, m.dieOff ? m.cal.lifeYears : Infinity), m.showDay);
    this.gridDone = this.drawGrid();
  }

  setTime(year, day) {
    const m = this.currentModel, st = m.state(year, day), newYear = year !== this.year || !this.shownState;
    Object.assign(this, { year, day });
    this.slider.value = day;
    this.now.textContent = `Year ${year}, ${dayText(day)}: ${stageOfYear(st)[1]}`;
    if (newYear) {
      [...this.years.children].forEach((b, i) => { b.ariaPressed = String(i + 1 === year); });
      this.drawBand();
    }
    // Build the plant again only when it looks different.
    const r = (v) => Math.round(v * 20) / 20, key = JSON.stringify(st, (k, v) => (typeof v === 'number' ? r(v) : v));
    if (key !== this.shownState) { this.shownState = key; this.view.show(m.build(year, day)); this.redraw(); }
  }

  redraw() {
    if (this.waiting) return;
    this.waiting = true;
    requestAnimationFrame(() => { this.waiting = false; if (this.isOpen) this.view.draw(); });
  }

  // The year as a color band: growth, bloom, seed, fall color and winter, for this plant in this year.
  drawBand() {
    const g = this.band.getContext('2d'), color = { ...SEASON, bloom: this.current.card.bloom, fall: this.current.card.fall };
    const gone = this.currentModel.dieOff && this.year > this.currentModel.cal.lifeYears;
    for (let d = 0; d < 365; d++) { g.fillStyle = color[stageOfYear(this.currentModel.state(this.year, d))[0]]; g.fillRect(d, 0, 1, 1); }
    this.key.replaceChildren(...[['grow', 'growth'], ['bloom', 'bloom'], ['seed', 'seed'], ...(this.currentModel.cal.fallStart < 213 ? [['fall', 'die-back'], ['winter', 'rest']] : [['fall', 'fall color'], ['winter', 'winter']]), ...(gone ? [['gone', 'died out']] : [])].map(([k, t]) => { const i = el('i'); i.style.background = color[k]; return el('span', {}, i, t); }));
  }

  setPlaying(on) {
    if (on === this.playing) return;
    this.playing = on;
    this.play.textContent = on ? 'Stop' : 'Play';
    if (!on) return;
    let last = performance.now(), day = this.day;
    const step = (now) => {
      if (!this.playing || !this.isOpen) return;
      day += Math.min(0.1, (now - last) / 1000) * DAYS_A_SECOND;
      last = now;
      const over = day >= 365;
      if (over) day -= 365;
      this.setTime(over ? (this.year % this.years.children.length) + 1 : this.year, Math.floor(day));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // Small pictures: a column for each season, a row for each year. A click shows that day in the preview.
  async drawGrid() {
    const m = this.currentModel, c = m.cal, blooms = m.fullYear >= c.firstBloomYear, id = (this.gridId = (this.gridId || 0) + 1);
    const cols = [['Spring', c.emerge + 14], ...(blooms ? [['Bloom', m.showDay], ['Seed', c.bloomEnd + c.fadeDays + 8]] : [['Early summer', 165], ['Late summer', 225]]), [c.fallStart < 213 ? 'Die-back' : 'Fall', (c.fallStart + c.dormant) / 2], ['Winter', 350]]
      .map(([t, d]) => [t, Math.min(364, Math.round(d))]).sort((a, b) => a[1] - b[1]);
    const rows = m.fullYear > 5 ? [1, 3, 5, m.fullYear] : [1, 2, 3, 5];
    const cells = rows.flatMap((year) => cols.map(([, day]) => ({ year, day, canvas: el('canvas', { width: STILL, height: STILL }) })));
    this.grid.style.gridTemplateColumns = `auto repeat(${cols.length}, 1fr)`;
    this.grid.replaceChildren(el('span'), ...cols.map(([t, d]) => el('span', { className: 'top' }, el('b', { textContent: t }), el('br'), dayText(d).replace(/^(\w{3})\w*/, '$1'))),
      ...rows.flatMap((year, r) => [el('span', { textContent: `Year ${year}` }), ...cells.slice(r * cols.length, (r + 1) * cols.length).map((x) => {
        const b = button('', () => { this.setPlaying(false); this.setTime(x.year, x.day); }, { title: `Year ${year}, ${dayText(x.day)}: ${stageOfYear(m.state(year, x.day))[1]}` });
        b.append(x.canvas);
        return b;
      })]));
    this.stills ??= new PlantView();
    for (const x of cells) {
      const wanted = () => id === this.gridId && this.isOpen;
      await this.still(wanted, m, x.year, x.day, x.canvas, m.full);
      if (!wanted()) return; // another plant is on show now
    }
  }

  drawHead() {
    const e = this.current, kids = [el('div', {}, el('h3', { textContent: e.name }), el('em', { textContent: e.plant.scientific_name }))];
    if (this.mode === 'one') kids.push(button('Plant this', () => this.finish(e.id), { className: 'go' }));
    if (this.mode === 'many') kids.push(button(this.picked.has(e.id) ? 'Take out of the mix' : 'Add to the mix', () => this.pick(e.id, !this.picked.has(e.id)), { className: 'go' }));
    this.head.replaceChildren(...kids);
  }

  // How long the plant lives. The number of years for a short-lived perennial is in its look file, with its source.
  lifeFact(fact) {
    const { plant, sp } = this.current, life = (sp.baseP ?? sp.P).season.life_years;
    const text = (v) => [v].flat().join(' or ');
    if (!life) return fact('Lifespan', plant.lifespan, text);
    return fact('Lifespan', { ...plant.lifespan, note: [plant.lifespan.note, `In the model: ${life.min === life.max ? life.min : `${life.min} to ${life.max}`} years${life.estimate ? ' (estimate)' : ''}. ${life.note}`].filter(Boolean).join(' ') }, (v) => `${text(v)}, short-lived`);
  }

  // Where the plant is native: in the chosen state, and in all states. The state's own checklist comes before the world checklist.
  nativeFacts(fact) {
    const p = this.current.plant, { state } = this.home(), own = p.state_native?.[state], world = p.native_states;
    const names = (f) => f.value.map(stateName).sort().join(', '), brought = p.introduced_states, status = statusIn(p, state);
    const other = own && world && world.value.includes(state) !== own.value ? [{ value: !own.value, sources: world.sources }] : [];
    const words = (v) => (v ? 'yes' : status === 'introduced' ? 'no, people brought it there' : 'no');
    return [
      ...(state ? [fact(`Native to ${stateName(state)}`, own ? { ...own, disagreements: [...(own.disagreements || []), ...other] } : world && { ...world, value: status === 'native' }, words)] : []),
      fact('Native range', world && { ...world, note: [`Native in ${names(world)}.`, brought?.value.length ? `Introduced in ${names(brought)}.` : '', world.note].filter(Boolean).join(' ') }, (v) => `${v.length} ${v.length === 1 ? 'state' : 'states'}`),
    ];
  }

  // Each fact opens to show its note, its sources, and what other sources say.
  drawFacts() {
    const p = this.current.plant, s = p.season || {}, sim = p.simulation || {}, w = p.wildlife || {};
    const label = (key) => (v) => { const o = GROUPS.find((g) => g.key === key).options; return [v].flat().map((x) => (o.find(([k]) => k === x)?.[1] || x).toLowerCase()).join(', '); };
    const words = (v) => [v].flat().join(', '), years = (v) => (v.min === v.max ? `year ${v.min}` : `year ${v.min} to ${v.max}`);
    const named = (ids) => (ids || []).flatMap((id, i) => [i ? ', ' : '', link(p.references?.[id] || this.sources.get(id)?.url, this.sources.get(id)?.name || id)]);
    const fact = (text, f, show) => {
      const has = f?.value != null && !(Array.isArray(f.value) && !f.value.length);
      if (!has) return el('div', { className: 'fact none' }, el('span', { textContent: text }), el('span', { textContent: 'No source gives this yet' }));
      return el('details', { className: 'fact' }, el('summary', {}, el('span', { textContent: text }), el('span', { textContent: big(show(f.value)) + (f.estimate ? ' (estimate)' : '') })),
        ...(f.note ? [el('p', { textContent: f.note })] : []),
        el('p', {}, ...(f.sources?.length ? ['Source: ', ...named(f.sources)] : ['No source: our own estimate.'])),
        ...(f.disagreements || []).map((d) => el('p', {}, `Another value: ${show(d.value)} (`, ...named(d.sources), `)${d.note ? `. ${d.note}` : ''}`)));
    };
    const photos = (p.art_references || []).map((a) => el('li', {}, link(a.url, big([a.stage].flat().filter(Boolean).join(', ') || 'photo')), ` by ${a.author}, ${a.license}`));
    this.facts.replaceChildren(
      el('p', { className: 'muted', textContent: 'Open a fact to see where it comes from.' }),
      fact('Height', p.height_in, sizeText), fact('Width', p.spread_in, sizeText), fact('Space between plants', p.spacing_in, sizeText),
      fact('Blooms', p.bloom_months, monthText), fact('Flower color', p.bloom_colors, words), fact('Sun', p.sun, label('sun')), fact('Soil moisture', p.moisture, label('moisture')), fact('Soil', p.soil, label('soil')),
      fact('Shoots come up', s.emergence_months, monthText), fact('Seed', s.fruit_months, monthText), fact('Fall color', s.fall_color, words), fact('In winter', s.winter_form, label('winter')), fact('First bloom from seed', s.years_to_first_bloom, years),
      fact('Ease from seed', sim.ease_from_seed, scoreText('ease_from_seed')), fact('Self-seeding', sim.self_seeding, scoreText('self_seeding')), fact('Spreads by', sim.spread_methods, spreadText), fact('How strongly it spreads', sim.aggressiveness, scoreText('aggressiveness')), this.lifeFact(fact),
      fact('Flower visitors', w.pollinators, words), fact('Insects that depend on it', w.specialists, words), fact('Wildlife', w.notes, words),
      ...this.nativeFacts(fact), fact('Plant family', { value: p.family, sources: ['mn-dnr-checklist'] }, words),
      ...(photos.length ? [el('details', { className: 'fact' }, el('summary', {}, el('span', { textContent: 'Photos of real plants' }), el('span', { textContent: String(photos.length) })), el('ul', {}, ...photos))] : []),
      el('p', { className: 'muted', textContent: 'The 3D plant is an artist\'s model from these facts and photos. Some parts are larger than life, so that they show in a garden view. First-year plants are guesses. The months come mostly from sources in the upper Midwest: in a warmer state, a plant can start and bloom earlier.' }));
  }
}
