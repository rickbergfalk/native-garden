// The first visit: what this page is, the garden's state, and three ways to begin. It shows once in each browser.
// And a notice that the site is not finished. It shows once a day, on the welcome screen or by itself.
import { Click } from '../phone.js';
import { stateOptions } from '../states.js';

const KEY = 'plant-welcome', NOTICE = 'plant-notice';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export function isFirstVisit(storage) {
  try { return !storage.getItem(KEY); } catch { return false; }
}

const today = () => new Date().toLocaleDateString('en-CA'); // the user's own date: 2026-12-27
export function isNoticeDue(storage, day = today()) {
  try { return storage.getItem(NOTICE) !== day; } catch { return true; }
}
export function noticeSeen(storage, day = today()) { try { storage.setItem(NOTICE, day); } catch { /* it shows again next time */ } }
const noticeText = () => [el('b', { textContent: 'Work in progress' }), el('span', { textContent: 'This site is not finished. Plants, facts and features can change at any time.' })];

export function notice(storage) {
  const box = el('dialog', { id: 'notice', ariaLabel: 'Work in progress' });
  box.append(...noticeText(), el('button', { textContent: 'OK', onclick: () => box.close() }));
  box.addEventListener('close', () => { noticeSeen(storage); box.remove(); });
  document.body.append(box);
  box.showModal();
}

// does: { season(), garden(), plants(), state(code) }. state: the state that the browser remembers.
export function welcome(storage, count, state, does) {
  const box = el('dialog', { id: 'welcome', ariaLabel: 'Welcome' });
  const choice = (text, more, act, className = '') => el('button', { className, onclick: () => { box.close(); act?.(); } }, el('b', { textContent: text }), el('span', { textContent: more }));
  const states = el('select', { onchange: () => does.state(states.value) }, ...stateOptions('Choose a state').map(([v, t]) => new Option(t, v)));
  states.value = state;
  box.append(el('h1', { textContent: 'Plan a native garden' }),
    el('p', { textContent: `Choose from ${count} native plants, put them in a bed, and see how they look in each week of the year.` }),
    el('div', { className: 'notice' }, ...noticeText()),
    el('label', {}, 'Where is your garden?', states, el('span', { textContent: 'The plant lists then show what is native there.' })),
    choice('Watch the season', 'See this garden from spring to winter', does.season, 'go'),
    choice('Start my own garden', 'Begin with empty land or an empty bed', does.garden),
    choice('Look at the plants', 'Flowers, grasses, shrubs and a tree', does.plants),
    choice('Just look around', `${Click} a plant to see its name`, null, 'plain'));
  box.addEventListener('close', () => { try { storage.setItem(KEY, '1'); } catch { /* it shows again next time */ } noticeSeen(storage); box.remove(); });
  document.body.append(box);
  box.showModal();
}
