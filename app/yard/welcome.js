// The first visit: what this page is, the garden's state, and three ways to begin. It shows once in each browser.
import { Click } from '../phone.js';
import { stateOptions } from '../states.js';

const KEY = 'plant-welcome';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export function isFirstVisit(storage) {
  try { return !storage.getItem(KEY); } catch { return false; }
}

// does: { season(), garden(), plants(), state(code) }. state: the state that the browser remembers.
export function welcome(storage, count, state, does) {
  const box = el('dialog', { id: 'welcome', ariaLabel: 'Welcome' });
  const choice = (text, more, act, className = '') => el('button', { className, onclick: () => { box.close(); act?.(); } }, el('b', { textContent: text }), el('span', { textContent: more }));
  const states = el('select', { onchange: () => does.state(states.value) }, ...stateOptions('Choose a state').map(([v, t]) => new Option(t, v)));
  states.value = state;
  box.append(el('h1', { textContent: 'Plan a native garden' }),
    el('p', { textContent: `Choose from ${count} native plants, put them in a bed, and see how they look in each week of the year.` }),
    el('label', {}, 'Where is your garden?', states, el('span', { textContent: 'The plant lists then show what is native there.' })),
    choice('Watch the season', 'See this garden from spring to winter', does.season, 'go'),
    choice('Start my own garden', 'Begin with empty land or an empty bed', does.garden),
    choice('Look at the plants', 'Flowers, grasses, shrubs and a tree', does.plants),
    choice('Just look around', `${Click} a plant to see its name`, null, 'plain'));
  box.addEventListener('close', () => { try { storage.setItem(KEY, '1'); } catch { /* it shows again next time */ } box.remove(); });
  document.body.append(box);
  box.showModal();
}
