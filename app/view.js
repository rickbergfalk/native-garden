// How the user looks at the plants: the same in the yard and in the plant guide, and remembered in this
// browser. A URL option (sizes=, lives=) wins, but only for that page view.
//   sizes: 'exaggerated' (some parts larger than life, to show at yard distance) or 'realistic' (life size)
//   lives: 'return' (every plant comes back each year, as if it seeded itself), 'dieoff' (see lifeYears in season.js),
//     or 'reseed' (die off, and seedlings and root shoots fill some of the empty spots; see reseed.js)
const KEY = 'plant-view';
export const CHOICES = {
  sizes: [['exaggerated', 'Exaggerated (some parts larger than life, to show from far)'], ['realistic', 'Realistic (life size)']],
  lives: [['return', 'Come back each year'], ['dieoff', 'Die off at the end of their life'], ['reseed', 'Die off, and new plants fill some gaps']],
};
const valid = (k, v) => CHOICES[k].some(([x]) => x === v);

export function loadView(storage, query) {
  let saved = {};
  try { saved = JSON.parse(storage?.getItem(KEY)) || {}; } catch { /* an unreadable value counts as none */ }
  return Object.fromEntries(Object.keys(CHOICES).map((k) => [k, [query.get(k), saved[k]].find((v) => valid(k, v)) ?? CHOICES[k][0][0]]));
}

// Saves one choice. The other choice stays as it is in the storage, because it may come from the URL.
export function saveView(storage, key, value) {
  let saved = {};
  try { saved = JSON.parse(storage.getItem(KEY)) || {}; } catch { /* start again */ }
  try { storage.setItem(KEY, JSON.stringify({ ...saved, [key]: value })); } catch { /* the choice still holds for this page */ }
}
