// The editor's panel for the things that are not plants: the list of kinds, and the choices of the selected thing.
import { KINDS, BUILDING, FENCE, COLORS, DOOR, doorOf, groupOf, joins, nameOf, turned } from '../things.js';
import { click } from '../phone.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const r1 = (v) => Math.round(v * 10) / 10;
// only: these kinds, in one row.
export const kindRow = (active, act, only) => el('div', { className: only ? 'tools shapes' : 'tools', role: 'group', ariaLabel: 'Kind' }, ...(only ?? Object.keys(KINDS)).map((k) => el('button', { textContent: KINDS[k][0], className: k === active ? 'active' : '', onclick: () => act(k) })));

export function kindHint(kind, shape, touch) {
  const group = groupOf(kind);
  if (group === 'tree') return `${click[0].toUpperCase()}${click.slice(1)} the ground to add a tree. Then set its height and width.`;
  if (group === 'fence') return 'Drag from one end of the fence to the other. An end that comes near another fence joins it.';
  if (group === 'building') return `Drag on the ground to set its size, or ${click} once for a common size. ${joins(kind) ? 'Near a house, it joins the wall.' : 'Then choose how it looks.'}`;
  return shape === 'freehand' ? `Draw the edge with ${touch ? 'your finger' : 'the mouse'}, all the way around.` : `Choose a shape. Then drag on the ground to set its size, or ${click} once.`;
}

export function sizeText(t) {
  const group = groupOf(t.kind);
  if (group === 'fence') return `${r1(Math.hypot(t.to[0] - t.from[0], t.to[1] - t.from[1]))} ft long`;
  if (group === 'tree') return `${r1(t.height_ft)} ft tall`;
  return group === 'building' ? `${r1(t.width_ft)} × ${r1(t.depth_ft)} ft` : `${r1(t.x1_ft - t.x0_ft)} × ${r1(t.z1_ft - t.z0_ft)} ft`;
}

// set(thing): show and save the changed thing. button(text, onclick, props): a button of the editor.
// joined: this porch or garage stands at the wall of a house.
// near: the user looks at the thing from its front, not from above. look(): change between the two.
export function thingPanel(t, { set, button, remove, near, look, joined }) {
  const group = groupOf(t.kind), kids = [];
  const pick = (heading, field, options) => [el('h3', { textContent: heading }), el('div', { className: 'tools shapes', role: 'group', ariaLabel: heading }, ...Object.entries(options).map(([k, text]) => button(text, () => set({ ...t, [field]: k }), { className: t[field] === k ? 'active' : '' })))];
  const paint = (heading, field) => [el('h3', { textContent: heading }), el('div', { className: 'tools paint', role: 'group', ariaLabel: heading }, ...Object.entries(COLORS[field]).map(([k, [text, color]]) => {
    const b = button('', () => set({ ...t, [field]: k }), { className: t[field] === k ? 'active' : '', title: text, ariaLabel: text });
    b.style.setProperty('--paint', color);
    return b;
  }))];
  const feet = (text, k, max = 120) => {
    const box = el('input', { type: 'number', min: 1, max, step: 0.5, inputMode: 'decimal', value: r1(t[k]) });
    box.onchange = () => { const v = Number(box.value), least = k === 'height_ft' ? 1 : 2; if (v >= least && v <= max) set({ ...t, [k]: v }); else box.value = r1(t[k]); };
    return el('label', {}, text, box);
  };
  const doorWide = () => {
    const box = el('input', { type: 'number', min: DOOR[0], max: DOOR[1], step: 0.5, inputMode: 'decimal', value: r1(doorOf(t).width) });
    box.onchange = () => { const v = Number(box.value); if (v >= DOOR[0] && v <= DOOR[1]) set({ ...t, door_width_ft: v }); else box.value = r1(doorOf(t).width); };
    return el('label', {}, 'Door, ft', box);
  };
  const yes = (text, field) => button(text, () => set({ ...t, [field]: !t[field] }), { className: t[field] ? 'active' : '', ariaPressed: String(t[field]) });
  if (group !== 'ground') kids.push(button(near ? 'Look from above' : 'Look at it', look, { className: 'main' }));
  if (group === 'fence') kids.push(...pick(...[FENCE.style[0], 'style', FENCE.style[1]]), ...paint('Color', 'color'), el('div', { className: 'size' }, feet('Height, ft', 'height_ft', 12)));
  if (group === 'tree') kids.push(el('div', { className: 'size' }, feet('Height, ft', 'height_ft'), feet('Width, ft', 'width_ft')),
    el('p', { className: 'muted', textContent: t.kind === 'tree' ? 'A general tree, not a species. It has no leaves from late fall to spring.' : 'A general tree, not a species. It gives shade all year.' }));
  if (t.kind === 'porch') kids.push(el('div', { className: 'size' }, feet('Width, ft', 'width_ft'), feet('Depth, ft', 'depth_ft'), ...(t.covered ? [feet('Roof high, ft', 'height_ft', 60)] : [])), yes('Roof', 'covered'), ...(t.covered ? paint('Roof color', 'roof_color') : []));
  else if (group === 'building') {
    kids.push(el('div', { className: 'size' }, feet('Width, ft', 'width_ft'), feet('Depth, ft', 'depth_ft'), feet('Walls high, ft', 'height_ft', 60), ...(doorOf(t) ? [doorWide()] : [])), ...pick(BUILDING.roof[0], 'roof', BUILDING.roof[1]), ...paint('Roof color', 'roof_color'),
      ...pick(BUILDING.siding[0], 'siding', BUILDING.siding[1]), ...paint('Wall color', 'wall'), el('h3', { textContent: 'More' }), ...(t.kind === 'house' ? [yes('Garage door', 'garage')] : []), ...(t.roof === 'flat' ? [] : [yes('Turn the roof', 'roof_turned')]));
  }
  // At a wall, a porch always looks away from the house, and a garage turns only by 90 degrees.
  if (group !== 'tree' && !(joined && t.kind === 'porch')) kids.push(button('Turn 90°', () => set(turned(t, 90))), ...(joined ? [] : [button('Turn 15°', () => set(turned(t, 15)))]));
  kids.push(button(`Delete the ${nameOf(t).toLowerCase()}`, remove));
  return kids;
}
