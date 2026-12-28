// What happens to a garden over the years. This browser remembers the choice. A URL option (lives=) wins, but only for that page view.
//   lives: 'planted' (the plants that the user placed, each back every year, as if a short-lived one seeded itself on its spot),
//     or 'grows' (plants spread by roots and seed over open soil, and short-lived plants die; see growth.js)
const KEY = 'plant-view';
export const CHOICES = {
  lives: [['grows', 'Grows and spreads'], ['planted', 'As planted']], // the first one is the default
};
const OLD = { return: 'planted', dieoff: 'grows', reseed: 'grows' }; // names from before 2026-12-27, in saved choices and links
const valid = (k, v) => CHOICES[k].some(([x]) => x === v);

export function loadView(storage, query) {
  let saved = {};
  try { saved = JSON.parse(storage?.getItem(KEY)) || {}; } catch { /* an unreadable value counts as none */ }
  return Object.fromEntries(Object.keys(CHOICES).map((k) => [k, [query.get(k), saved[k]].map((v) => OLD[v] ?? v).find((v) => valid(k, v)) ?? CHOICES[k][0][0]]));
}

// Saves one choice.
export function saveView(storage, key, value) {
  let saved = {};
  try { saved = JSON.parse(storage.getItem(KEY)) || {}; } catch { /* start again */ }
  try { storage.setItem(KEY, JSON.stringify({ ...saved, [key]: value })); } catch { /* the choice still holds for this page */ }
}
