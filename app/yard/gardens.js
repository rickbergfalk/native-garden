// "My gardens": every garden of this browser as a card with a picture from above, and what to do with it.
import { emptyGarden, parseGarden, withoutPlants } from '../garden.js';
import { outlineOf } from '../shape.js';
import { COLORS, boxOf, edgeOf, groupOf } from '../things.js';
import { stateName } from '../states.js';
import { Click, isPhone } from '../phone.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const count = (n, one) => `${n}\u00a0${one}${n === 1 ? '' : 's'}`;
const link = (id) => `saved=${encodeURIComponent(id)}`;

// "today, 3:05 PM", "yesterday" or "Dec 3, 2026".
export function when(ms, now = Date.now()) {
  const day = (t) => new Date(t).setHours(0, 0, 0, 0), days = Math.round((day(now) - day(ms)) / 864e5), d = new Date(ms);
  if (days <= 0) return `today, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  return days === 1 ? 'yesterday' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// The garden from above: its beds, and a dot in the flower color for each plant.
// part: how much of the picture the garden fills.
export function drawPlan(canvas, g, index, part = 1) {
  const c = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  c.fillStyle = '#9aad68';
  c.fillRect(0, 0, W, H);
  const things = g.things ?? [];
  let spots = [...g.beds.flatMap((b) => [[b.x0_ft, b.z0_ft], [b.x1_ft, b.z1_ft]]), ...g.plants.map((p) => [p.x_ft, p.z_ft])];
  if (!spots.length) spots = things.map(boxOf).flatMap((b) => [[b.x0_ft, b.z0_ft], [b.x1_ft, b.z1_ft]]);
  if (!spots.length) return;
  const [xs, zs] = [0, 1].map((a) => spots.map((s) => s[a])), mid = (v) => (Math.min(...v) + Math.max(...v)) / 2, size = (v) => Math.max(...v) - Math.min(...v);
  const k = part * Math.min(W / (size(xs) + 3), H / (size(zs) + 3), W / 9), at = (x, z) => [W / 2 + (x - mid(xs)) * k, H / 2 + (z - mid(zs)) * k];
  const trace = (t) => { c.beginPath(); for (const p of edgeOf(t)) c.lineTo(...at(...p)); };
  for (const t of things) if (groupOf(t.kind) === 'ground') { c.fillStyle = FLAT[t.kind]; trace(t); c.fill(); }
  for (const b of g.beds) { c.fillStyle = b.cover ? '#4f4135' : SOIL[b.soil] ?? '#6e5a43'; c.beginPath(); for (const p of outlineOf(b)) c.lineTo(...at(...p)); c.fill(); }
  for (const [r, color] of [[0.75, () => '#4f7a3f'], [0.45, (p) => index[p.plant]?.bloom ?? '#888']]) for (const p of g.plants) {
    c.fillStyle = color(p);
    c.beginPath();
    c.arc(...at(p.x_ft, p.z_ft), Math.max(1.5, r * k), 0, 7);
    c.fill();
  }
  for (const t of things) {
    trace(t);
    if (groupOf(t.kind) === 'building') { c.fillStyle = COLORS.roof_color[t.roof_color][1]; c.fill(); }
    if (groupOf(t.kind) === 'fence') { c.strokeStyle = COLORS.color[t.color][1]; c.lineWidth = Math.max(2, 0.4 * k); c.stroke(); }
    if (groupOf(t.kind) === 'tree') { c.fillStyle = '#3f6a3966'; c.fill(); }
  }
}

const SOIL = { sand: '#b59a6c', loam: '#54422f', clay: '#8a5f43', rocky: '#7a6c5a' };
const FLAT = { concrete: '#c4c1b8', asphalt: '#4b4b4d', gravel: '#a39a89', pavers: '#b5a893', brick: '#97543f', deck: '#a87d55' };

export class Gardens {
  // now: the address part of the garden on show. does: { open(query), fresh() }.
  constructor({ store, index, siteInfo, savedId, now, load, does }) {
    Object.assign(this, { store, index, siteInfo, savedId, now, load, does, known: Object.keys(index), deleted: null });
    this.list = el('div', { className: 'cards' });
    this.mine = el('h2', { textContent: 'My gardens' });
    this.note = el('p', { className: 'note', role: 'status' });
    this.old = el('details', {});
    this.examples = el('div', { className: 'cards' });
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => this.importFile(file) });
    this.box = el('dialog', { id: 'gardens', className: 'sheet', ariaLabel: 'My gardens' },
      el('div', { className: 'top' }, this.mine, el('button', { textContent: 'Close', onclick: () => this.box.close() })),
      this.note,
      el('div', { className: 'do' }, el('button', { className: 'main', textContent: 'Start a new garden', onclick: () => { this.box.close(); this.does.fresh(); } }), el('button', { textContent: 'Import a file', onclick: () => file.click() }), file),
      this.list, this.old,
      el('p', { className: 'muted', textContent: `Your gardens are saved only in this browser, on this device. To share one or to keep it as a file, open it, then ${isPhone() ? 'tap its name' : 'choose "Garden details"'}.` }),
      el('h2', { textContent: 'Examples' }), this.examples);
    // The garden on show can be deleted here. Then the page needs another one.
    this.box.addEventListener('close', () => { if (this.savedId && !this.store.get(this.savedId)) this.does.open(''); });
    this.box.addEventListener('click', (e) => { if (e.target === this.box) this.box.close(); });
    document.body.append(this.box);
  }

  open(message = '') {
    this.deleted = null;
    this.draw(message);
    if (!this.box.open) this.box.showModal();
    this.box.scrollTop = 0;
  }

  draw(message = '') {
    const all = this.store.list();
    this.mine.textContent = all.length ? `My gardens (${all.length})` : 'My gardens';
    this.note.replaceChildren(message);
    if (this.deleted) this.note.append(` `, el('button', { textContent: 'Undo', onclick: () => this.restore(this.deleted) }));
    this.list.replaceChildren(...(all.length ? all.map((x) => this.card(x)) : [el('p', { className: 'muted', textContent: 'No garden yet. Start a new one, or open an example and edit a copy of it.' })]));
    const old = this.store.removed();
    this.old.hidden = !old.length;
    this.old.replaceChildren(el('summary', { textContent: `Recently deleted (${old.length})` }), el('p', { className: 'muted', textContent: 'A deleted garden stays here for 30 days.' }),
      ...old.map((x) => el('div', { className: 'gone' }, el('span', { textContent: `${x.g.name}, ${count(x.g.plants.length, 'plant')}, deleted ${when(x.at)}` }), el('button', { textContent: 'Restore', onclick: () => this.restore(x.id) }))));
    if (!this.examples.childElementCount) this.examples.append(...this.siteInfo.examples.map(([query, name]) => this.example(query, name)));
  }

  picture(g) {
    const canvas = el('canvas', { width: 240, height: 180, ariaHidden: 'true' });
    try { drawPlan(canvas, g, this.index); } catch { /* a garden that cannot be read has no picture */ }
    return canvas;
  }

  card({ id, g, changed }) {
    const here = id === this.savedId, act = (textContent, onclick) => el('button', { textContent, onclick });
    const facts = [stateName(g.state), count(g.beds?.length ?? 0, 'bed'), count(g.plants?.length ?? 0, 'plant')].filter(Boolean).join(' · ');
    const title = el('b', { textContent: g.name });
    const card = el('div', { className: here ? 'card here' : 'card' },
      el('button', { className: 'go', title: 'Open this garden', onclick: () => (here ? this.box.close() : this.does.open(link(id))) }, this.picture(g),
        el('span', {}, title, el('span', { textContent: facts }), el('span', { textContent: changed ? `Changed ${when(changed)}` : 'No date: saved before dates were kept' }), ...(here ? [el('span', { className: 'now', textContent: 'On show now' })] : []))));
    const copy = (from, more) => this.try(() => { this.store.add({ ...from, name: this.store.newName(`${g.name} (copy)`) }); this.draw(`Made a copy of "${g.name}"${more}.`); });
    card.append(el('div', { className: 'acts' }, act('Copy', () => copy(g, '')),
      ...(g.plants?.length || g.waiting?.length ? [act('Copy without plants', () => copy(withoutPlants(g), ' without its plants'))] : []), act('Delete', () => this.remove(id))));
    return card;
  }

  example(query, name) {
    const here = query === this.now, [kind, file] = query.split('='), pic = el('canvas', { width: 240, height: 180, ariaHidden: 'true' }), facts = el('span');
    if (kind === 'garden') this.load(`gardens/${file}.json`).then((g) => { drawPlan(pic, g, this.index); facts.textContent = `${count(g.plants.length, 'plant')}, ${new Set(g.plants.map((p) => p.plant)).size} species`; }, () => {});
    else drawPlan(pic, emptyGarden('', 'open-land'), this.index);
    return el('div', { className: here ? 'card here' : 'card' }, el('button', { className: 'go', title: `${Click} to open`, onclick: () => (here ? this.box.close() : this.does.open(query)) }, pic,
      el('span', {}, el('b', { textContent: name }), facts, ...(here ? [el('span', { className: 'now', textContent: 'On show now' })] : []))));
  }

  try(act) { this.deleted = null; try { act(); } catch (e) { this.draw(`Not saved: ${e.message}`); } }

  remove(id) {
    const { name } = this.store.get(id);
    this.try(() => { this.store.remove(id); this.deleted = id; this.draw(`Deleted "${name}".`); });
    this.box.scrollTop = 0;
  }

  restore(id) {
    this.try(() => { const g = this.store.restore(id); this.draw(g ? `"${g.name}" is back.` : ''); });
    this.box.scrollTop = 0;
  }

  async importFile(input) {
    this.deleted = null;
    try {
      const g = parseGarden(JSON.parse(await input.files[0].text()), this.known);
      this.store.add({ ...g, name: this.store.newName(g.name) });
      this.draw(`Imported "${g.name}".`);
    } catch (e) { this.draw(`Cannot import: ${e.message}`); }
    input.value = '';
  }
}

export function exportFile(g) {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(g, null, 2)}\n`], { type: 'application/json' }));
  el('a', { href: url, download: `${g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
