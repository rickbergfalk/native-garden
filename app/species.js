// Loads a species: its code (species/<id>.js), its look file (plants/<id>.json) and its data
// file (../data/plants/<id>.yaml). Paths are relative to the app folder.
import { loadJson, loadText } from './load.js';
import yaml from 'js-yaml';

const cache = new Map();
export function loadSpecies(id) {
  if (!cache.has(id)) {
    cache.set(id, (async () => {
      const [mod, P, text] = await Promise.all([
        import(`./species/${id}.js`),
        loadJson(`plants/${id}.json`),
        loadText(`../data/plants/${id}.yaml`),
      ]);
      return { id, mod, P, plant: yaml.load(text) };
    })());
    cache.get(id).catch(() => cache.delete(id)); // so that a later call tries again
  }
  return cache.get(id);
}

// The look values for a size mode. 'exaggerated' (the default) is the look file as it is: some
// parts are larger than life, so they show at yard distance. 'realistic' puts the look file's
// `realistic` block over it: life-size values for those parts. A nested object (for example
// `season`) merges key by key; any other value replaces the one under it.
export const SIZE_MODES = ['exaggerated', 'realistic'];
export function withSizes(P, mode) {
  if (mode !== 'realistic' || !P.realistic) return P;
  const merge = (base, over) => {
    const out = { ...base };
    for (const [k, v] of Object.entries(over)) {
      if (k === 'note') continue;
      const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
      out[k] = isObj(v) && isObj(base[k]) ? merge(base[k], v) : v;
    }
    return out;
  };
  return merge(P, P.realistic);
}
