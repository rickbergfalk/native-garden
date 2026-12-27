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
