// The dial that sets north: the garden from above, which the user turns until it lies as on a map, with north at the top.
// Whole degrees. The garden file keeps where north is, clockwise from the top of the plan, so the garden's turn is
// the opposite of that. The plan and the editor stay as they are; only the sun turns around the garden.
import { drawPlan } from './gardens.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const SNAP = 3; // near its first position the garden goes to exactly 0
const whole = (v) => ((Math.round(v) % 360) + 360) % 360;
export function turnText(turn) {
  if (!turn) return 'Not turned';
  if (turn === 180) return 'Turned around';
  return turn < 180 ? `Turned ${turn}° to the right` : `Turned ${360 - turn}° to the left`;
}

// set(deg) runs when a step is complete.
export function northDial(garden, index, set) {
  let turn = whole(-(garden.north_deg ?? 0)), from = null;
  const plan = el('canvas', { width: 300, height: 300, ariaHidden: 'true' }), text = el('output');
  drawPlan(plan, garden, index, 0.7); // the corners are cut off
  const land = el('div', { className: 'land' }, plan, el('i'));
  const dial = el('div', { className: 'dial', role: 'slider', tabIndex: 0, ariaLabel: 'Turn of the garden on a map', ariaValueMin: '0', ariaValueMax: '359' }, el('b', { textContent: 'N' }), land);
  const show = () => { land.style.transform = `rotate(${turn}deg)`; text.textContent = turnText(turn); dial.ariaValueNow = String(turn); dial.ariaValueText = text.textContent; };
  const done = () => set(whole(-turn));
  const step = (by) => { turn = whole(turn + by); show(); done(); };
  const angle = (e) => { const r = dial.getBoundingClientRect(); return (Math.atan2(e.clientX - r.x - r.width / 2, r.y + r.height / 2 - e.clientY) * 180) / Math.PI; };
  // The garden turns with the finger, from any place on the dial.
  dial.onpointerdown = (e) => { dial.setPointerCapture(e.pointerId); from = { angle: angle(e), turn }; };
  dial.onpointermove = (e) => {
    if (!from || !dial.hasPointerCapture(e.pointerId)) return;
    turn = whole(from.turn + angle(e) - from.angle);
    if (Math.min(turn, 360 - turn) <= SNAP) turn = 0;
    show();
  };
  dial.onpointerup = dial.onpointercancel = () => { if (from && from.turn !== turn) done(); from = null; };
  dial.onkeydown = (e) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (by) { e.preventDefault(); step(by); } };
  show();
  const by = (textContent, n, ariaLabel) => el('button', { textContent, ariaLabel, onclick: () => step(n) });
  return el('div', { className: 'north' }, dial, el('div', { className: 'turn' }, by('−', -1, 'One degree to the left'), text, by('+', 1, 'One degree to the right')));
}
