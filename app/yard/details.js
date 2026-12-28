// "Garden details": what belongs to one garden (name, state, share, export, delete), and the form for a new garden.
// Another garden opens as a new page load, so nothing carries over by accident.
import { PLACES, emptyGarden } from '../garden.js';
import { stateOptions } from '../states.js';
import { exportFile } from './gardens.js';
import { northDial } from './north.js';
import { cleanThings, coverAt } from '../things.js';

// The first bed of a new garden: width and depth in feet.
const BEDS = [['8,4', 'Small bed, 8 × 4 ft'], ['12,6', 'Medium bed, 12 × 6 ft'], ['20,10', 'Large bed, 20 × 10 ft'], ['', 'Empty land (I draw the beds)']];

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (textContent, onclick, className = '') => el('button', { textContent, onclick, className });

export class Details {
  // editable: the garden on show is the user's own. garden(), state(): as they are now.
  // index: the species cards. does: { rename(name), state(code), north(deg), things(list), share() (what to tell the user), copy(), gardens(), remove(), create(garden) }.
  constructor({ garden, editable, store, siteInfo, index, state, does }) {
    Object.assign(this, { garden, editable, store, siteInfo, index, state, does, isNew: false });
    this.title = el('h2');
    this.body = el('div');
    this.note = el('p', { className: 'note', role: 'status' });
    this.box = el('dialog', { id: 'details', className: 'sheet' }, el('div', { className: 'top' }, this.title, button('Close', () => this.box.close())), this.body, this.note);
    this.box.addEventListener('click', (e) => { if (e.target === this.box) this.box.close(); });
    this.box.addEventListener('close', () => this.keepName());
    document.body.append(this.box);
  }

  open() { this.show(false); }
  fresh() { this.show(true); this.name.select(); }

  show(isNew) {
    this.isNew = isNew;
    this.note.textContent = '';
    this.draw();
    if (!this.box.open) this.box.showModal();
    this.box.scrollTop = 0;
  }

  // Each change saves at once. A closed dialog sends no "change" for the field that had the cursor, so close asks too.
  keepName() {
    const n = this.name?.value.trim();
    if (!this.isNew && this.name && n && n !== this.garden().name) this.does.rename(n);
  }

  states(onchange) {
    const s = el('select', { ariaLabel: 'State' }, ...stateOptions('Not chosen').map(([v, t]) => new Option(t, v)));
    s.value = this.state();
    s.onchange = () => onchange(s.value);
    return s;
  }

  // The other things (house, paving, fences, trees) of another garden at the same place, for a correction that belongs in
  // each design. The beds and the plants stay. Only gardens whose things differ are in the list.
  others(field) {
    const g = this.garden(), now = JSON.stringify(g.things ?? []);
    const from = this.store.list().flatMap(({ g: o }) => {
      try { const things = cleanThings(o.things ?? []); return o.place === g.place && things.length && JSON.stringify(things) !== now ? [{ name: o.name, things }] : []; } catch { return []; }
    });
    if (!from.length) return [];
    const s = el('select', { ariaLabel: 'Other things' }, new Option('Keep them as they are', ''), ...from.map((o, i) => new Option(`Use those of "${o.name}"`, i)));
    s.onchange = () => {
      const { name, things } = from[s.value], was = g.things ?? [];
      const put = (list, ...say) => { this.does.things(list); this.draw(); this.note.replaceChildren(...say); this.note.scrollIntoView({ block: 'nearest' }); };
      const under = g.plants.filter((p) => coverAt(things, p.x_ft, p.z_ft) >= 0).length;
      put(things, `This garden now has the other things of "${name}".${under ? ` ${under} of its plants now ${under === 1 ? 'stands' : 'stand'} inside a building.` : ''} `, button('Undo', () => put(was, 'The other things are as before.')));
    };
    return [field('Other things', s, 'House, paving, fences and trees. The beds and the plants stay.')];
  }

  draw() {
    const g = this.garden(), n = Object.keys(this.store.all()).length;
    const field = (text, input, more = '') => el('label', {}, text, input, ...(more ? [el('small', { textContent: more })] : []));
    this.title.textContent = this.isNew ? 'A new garden' : this.editable ? 'Garden details' : g.name;
    this.box.ariaLabel = this.title.textContent;
    this.name = null;
    if (this.isNew) { this.body.replaceChildren(...this.form(field)); return; }
    const all = button(n ? `My gardens (${n})` : 'Gardens and examples', () => { this.box.close(); this.does.gardens(); }, 'wide');
    const share = button('Share a link', async () => { this.note.replaceChildren(await this.does.share()); });
    if (!this.editable) {
      this.body.replaceChildren(el('p', { textContent: g.note || 'This garden is not one of yours. To change it, edit a copy.' }), el('div', { className: 'do' }, button('Edit a copy', () => this.does.copy(), 'main'), share), all);
      return;
    }
    this.name = el('input', { value: g.name, ariaLabel: 'Garden name', maxLength: 80, onchange: () => this.keepName() });
    this.name.onkeydown = (e) => { if (e.key === 'Enter') this.name.blur(); };
    this.body.replaceChildren(field('Name', this.name), field('State', this.states((code) => this.does.state(code)), 'For the sun and the list of native plants.'),
      // A house yard has its own direction.
      ...(g.place === 'open-land' ? [el('h3', { textContent: 'North' }), el('small', { textContent: 'Turn the garden until it lies as on a map. North is up, and the sun follows.' }), northDial(g, this.index, (deg) => this.does.north(deg))] : []),
      ...this.others(field),
      el('div', { className: 'do' }, share, button('Export a file', () => exportFile(this.garden())), button('Delete', () => { this.box.close(); this.does.remove(); })), all);
  }

  form(field) {
    const { store, siteInfo } = this;
    let code = this.state();
    this.name = el('input', { value: store.newName('My garden'), ariaLabel: 'Garden name', maxLength: 80 });
    const place = el('select', { ariaLabel: 'Place' }, ...siteInfo.places.map((id) => new Option(PLACES[id], id)));
    place.value = 'open-land';
    const bed = el('select', { ariaLabel: 'First bed' }, ...BEDS.map(([v, t]) => new Option(t, v)));
    bed.value = '12,6';
    const bedField = field('First bed', bed);
    // At the house, the beds are along its walls, so the user draws them.
    place.onchange = () => { bedField.hidden = place.value !== 'open-land'; };
    const go = () => {
      const g = { ...emptyGarden(this.name.value.trim() || store.newName('My garden'), place.value), ...(code ? { state: code } : {}) }, [w, d] = bedField.hidden ? [] : bed.value.split(',').map(Number);
      if (d) g.beds.push({ name: 'Bed 1', x0_ft: -w / 2, x1_ft: w / 2, z0_ft: -d / 2, z1_ft: d / 2 });
      try { this.does.create(g); } catch (e) { this.note.textContent = `Not saved: ${e.message}`; }
    };
    this.name.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    return [field('Name', this.name), field('State', this.states((v) => { code = v; }), 'For the sun and the list of native plants.'), ...(siteInfo.places.length > 1 ? [field('Place', place)] : []), bedField,
      el('div', { className: 'do' }, button('Create', go, 'main'))];
  }
}
