// The garden part of the menu: the way to "My gardens" (gardens.js), a new garden, and the editor.
// Another garden opens as a new page load, so nothing carries over by accident.
import { PLACES, emptyGarden } from '../garden.js';
import { stateOptions } from '../states.js';

// The first bed of a new garden: width and depth in feet.
const BEDS = [['8,4', 'Small bed, 8 × 4 ft'], ['12,6', 'Medium bed, 12 × 6 ft'], ['20,10', 'Large bed, 20 × 10 ft'], ['', 'Empty land (I draw the beds)']];

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export function gardenMenu(root, { G, editable, store, siteInfo, edit, open, gardens, share, state, setState }) {
  const states = el('select', { onchange: () => setState(states.value) }, ...stateOptions('Not chosen').map(([v, t]) => new Option(t, v)));
  const showState = () => { states.value = state(); };
  showState();
  let editing = false, form = false;
  const error = el('p', { className: 'error' }), note = el('p', { className: 'note', role: 'status' });
  const add = (g, more = '&edit=1') => {
    try { open(`saved=${encodeURIComponent(store.add(g))}${more}`); } catch (e) { error.textContent = `Not saved: ${e.message}`; }
  };
  const copy = () => add({ ...G(), name: store.newName(`My ${G().name.toLowerCase()}`) });
  const button = (textContent, onclick, props = {}) => el('button', { textContent, onclick, ...props });

  function draw() {
    const row = (...kids) => el('div', { className: 'row' }, ...kids), n = Object.keys(store.all()).length;
    const stateRow = el('label', { className: 'state' }, 'State ', states);
    if (form) {
      // The form for a new garden stands alone: the rest is about the garden on show.
      const name = el('input', { value: store.newName('My garden'), ariaLabel: 'Garden name', maxLength: 80 });
      const place = el('select', { ariaLabel: 'Place' }, ...siteInfo.places.map((id) => new Option(PLACES[id], id)));
      place.value = 'open-land';
      const bed = el('select', { ariaLabel: 'First bed' }, ...BEDS.map(([v, t]) => new Option(t, v)));
      bed.value = '12,6';
      // At the house, the beds are along its walls, so the user draws them.
      place.onchange = () => { bed.hidden = place.value !== 'open-land'; };
      const go = () => {
        const g = { ...emptyGarden(name.value.trim() || store.newName('My garden'), place.value), ...(state() ? { state: state() } : {}) }, [w, d] = bed.hidden ? [] : bed.value.split(',').map(Number);
        if (d) g.beds.push({ name: 'Bed 1', x0_ft: -w / 2, x1_ft: w / 2, z0_ft: -d / 2, z1_ft: d / 2 });
        add(g);
      };
      name.onkeydown = (e) => { if (e.key === 'Enter') go(); };
      root.replaceChildren(el('h3', { textContent: 'A new garden' }), el('label', { className: 'state' }, 'Name ', name), stateRow, ...(siteInfo.places.length > 1 ? [place] : []), bed,
        row(button('Create', go, { className: 'main' }), button('Cancel', () => { form = false; draw(); })), error);
      name.select();
      return;
    }
    root.replaceChildren(el('h3', { textContent: G().name }),
      button(n ? `My gardens (${n})` : 'Gardens and examples', gardens, { className: 'main fresh' }), button('Start a new garden', () => { form = true; draw(); }, { className: 'fresh' }), stateRow,
      row(editable ? button(editing ? 'Done' : 'Edit this garden', () => setEdit(!editing)) : button('Edit a copy', copy), button('Share a link', async () => note.replaceChildren(await share(G())))), note, error);
  }

  function setEdit(on) { editing = on; form = false; edit(on); draw(); }
  draw();
  return {
    setEdit,
    newGarden: () => { form = true; draw(); },
    draw,
    copy,
    showState,
    message: (t) => { error.textContent = t; },
  };
}
