// The dial that sets north: the garden from above, and a needle on the rim that the user drags. Whole degrees,
// clockwise from the top of the plan. The garden keeps its place on the plan; only the sun turns around it.
import { drawPlan } from './gardens.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const SNAP = 3; // near the top the needle goes to exactly 0
const whole = (d) => ((Math.round(d) % 360) + 360) % 360;
export function northText(deg) {
  if (!deg) return 'North is at the top';
  if (deg === 180) return 'North is at the bottom';
  return deg < 180 ? `North is ${deg}° to the right` : `North is ${360 - deg}° to the left`;
}

// set(deg) runs when a step is complete.
export function northDial(garden, index, set) {
  let deg = garden.north_deg ?? 0;
  const plan = el('canvas', { width: 300, height: 300, ariaHidden: 'true' }), needle = el('div', { className: 'needle' }, el('b', { textContent: 'N' })), text = el('output');
  drawPlan(plan, garden, index, 0.7); // the corners are cut off
  const dial = el('div', { className: 'dial', role: 'slider', tabIndex: 0, ariaLabel: 'Direction of north', ariaValueMin: '0', ariaValueMax: '359' }, plan, needle);
  const show = () => { needle.style.transform = `rotate(${deg}deg)`; needle.firstChild.style.transform = `rotate(${-deg}deg)`; text.textContent = northText(deg); dial.ariaValueNow = String(deg); dial.ariaValueText = text.textContent; };
  const step = (by) => { deg = whole(deg + by); show(); set(deg); };
  const follow = (e) => {
    const r = dial.getBoundingClientRect();
    deg = whole((Math.atan2(e.clientX - r.x - r.width / 2, r.y + r.height / 2 - e.clientY) * 180) / Math.PI);
    if (Math.min(deg, 360 - deg) <= SNAP) deg = 0;
    show();
  };
  dial.onpointerdown = (e) => { dial.setPointerCapture(e.pointerId); follow(e); };
  dial.onpointermove = (e) => { if (dial.hasPointerCapture(e.pointerId)) follow(e); };
  dial.onpointerup = dial.onpointercancel = () => set(deg);
  dial.onkeydown = (e) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (by) { e.preventDefault(); step(by); } };
  show();
  const by = (textContent, n, ariaLabel) => el('button', { textContent, ariaLabel, onclick: () => step(n) });
  return el('div', { className: 'north' }, dial, el('div', { className: 'turn' }, by('−', -1, 'One degree to the left'), text, by('+', 1, 'One degree to the right')));
}
