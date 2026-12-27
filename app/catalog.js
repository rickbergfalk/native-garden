// The plant catalog: which facts the plant picker can filter by, and how it finds plants.
// Pure functions, no three.js and no page. A plant here is a data file (data/plants/<id>.yaml) as an object.
import { BY_ROOTS } from './growth.js';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const value = (fact) => fact?.value ?? null;
const list = (fact) => value(fact);

// The tallest height decides the height group, because that is what a gardener must leave room for.
const HEIGHTS = [['low', 'To 1½ ft', 18], ['knee', '1½ to 3 ft', 36], ['chest', '3 to 5 ft', 60], ['tall', 'Over 5 ft', Infinity]];
const MONARCH = 'Danaus plexippus';

// The words for the 1 to 5 scores in the data files (see data/schema/plant.schema.json).
export const SCORES = {
  self_seeding: ['Seldom or never', 'A little', 'Moderate', 'Freely', 'Profuse, can get weedy'],
  ease_from_seed: ['Very hard or slow', 'Hard', 'Average', 'Easy', 'Very easy'],
  aggressiveness: ['Stays where planted', 'Spreads a little', 'Spreads moderately', 'Spreads fast', 'Crowds out neighbors'],
};
const SPREAD = { rhizome: 'underground stems (rhizomes)', stolon: 'runners', root_sprout: 'root sprouts', seed_wind: 'seed in the wind', seed_animal: 'seed on animals', seed_gravity: 'seed that drops', seed_explosive: 'pods that throw seed' };
export const spreadText = (methods) => methods.map((m) => SPREAD[m] || m).join(', ');
export const scoreText = (key) => (v) => `${SCORES[key][v - 1]} (${v} of 5)`;
const band = (fact) => { const v = value(fact); return v && [v <= 2 ? 'low' : v === 3 ? 'mid' : 'high']; };

// A hellstrip is the strip between a sidewalk and a street: dry, sunny, and low so that drivers can see.
// The 3 ft limit is that of the lists in docs/hellstrip.md. Road salt is not a part, because most plants have no source for it.
const STRIP_IN = 36;
function forStrip(p) {
  const h = value(p.height_in), sun = list(p.sun), moisture = list(p.moisture);
  if ((h && h.max > STRIP_IN) || (sun && !sun.includes('full')) || (moisture && !moisture.includes('dry'))) return [];
  return h && sun && moisture ? ['strip'] : null;
}

// Each group: its options as [value, label, color], and of(plant): the plant's values, or null if no source gives the fact.
// Within a group, one match is enough. All groups with a choice must match.
export const GROUPS = [
  { key: 'place', label: 'Place', options: [['strip', 'For a hellstrip']], of: forStrip },
  { key: 'type', label: 'Kind of plant', options: [['forb', 'Flower'], ['grass', 'Grass'], ['sedge', 'Sedge'], ['rush', 'Rush'], ['shrub', 'Shrub'], ['vine', 'Vine'], ['tree', 'Tree']], of: (p) => value(p.type) && [value(p.type)] },
  { key: 'bloom', label: 'Bloom time', options: [3, 4, 5, 6, 7, 8, 9, 10].map((m) => [m, MONTHS[m - 1].slice(0, 3)]), of: (p) => list(p.bloom_months) },
  { key: 'color', label: 'Flower color', options: [['white', 'White', '#ffffff'], ['cream', 'Cream', '#f3ebc8'], ['yellow', 'Yellow', '#f6cf1f'], ['orange', 'Orange', '#f28a1c'], ['red', 'Red', '#d23a35'], ['pink', 'Pink', '#eb9cc0'], ['purple', 'Purple', '#9458c8'], ['blue', 'Blue', '#6f8fe0'], ['green', 'Green', '#8fb35c'], ['brown', 'Brown', '#8c6a45']], of: (p) => list(p.bloom_colors) },
  { key: 'height', label: 'Height', options: HEIGHTS.map(([v, label]) => [v, label]), of: (p) => { const h = value(p.height_in); return h && [HEIGHTS.find(([, , max]) => h.max <= max)[0]]; } },
  { key: 'sun', label: 'Sun', options: [['full', 'Full sun'], ['part', 'Part sun'], ['shade', 'Shade']], of: (p) => list(p.sun) },
  { key: 'moisture', label: 'Soil moisture', options: [['dry', 'Dry'], ['medium', 'Medium'], ['wet', 'Wet']], of: (p) => list(p.moisture) },
  { key: 'soil', label: 'Soil', options: [['sand', 'Sand'], ['loam', 'Loam'], ['clay', 'Clay'], ['rocky', 'Rocky']], of: (p) => list(p.soil) },
  { key: 'visitors', label: 'Visitors', options: [['bees', 'Bees'], ['butterflies', 'Butterflies'], ['hummingbirds', 'Hummingbirds'], ['moths', 'Moths'], ['wasps', 'Wasps'], ['flies', 'Flies'], ['beetles', 'Beetles'], ['monarch', 'Monarch caterpillars']],
    of: (p) => { const a = list(p.wildlife?.pollinators), b = list(p.wildlife?.specialists); return a || b ? [...(a || []), ...((b || []).includes(MONARCH) ? ['monarch'] : [])] : null; } },
  { key: 'fall', label: 'Fall color', options: [['red', 'Red', '#b8402f'], ['purple', 'Purple', '#7b3b63'], ['orange', 'Orange', '#d9772b'], ['bronze', 'Bronze', '#a8683a'], ['yellow', 'Yellow', '#e3bb35'], ['tan', 'Tan', '#cdb68c'], ['brown', 'Brown', '#8c6a45'], ['green', 'Stays green', '#7fa35a']], of: (p) => list(p.season?.fall_color) },
  { key: 'winter', label: 'In winter', options: [['standing', 'Stands'], ['evergreen', 'Keeps green leaves'], ['collapsed', 'Falls flat']], of: (p) => value(p.season?.winter_form) && [value(p.season.winter_form)] },
  { key: 'first', label: 'First bloom from seed', options: [['1', 'Year 1'], ['2', 'Year 2'], ['3', 'Year 3 or later']], of: (p) => { const y = value(p.season?.years_to_first_bloom); return y && [y.min <= 1 ? '1' : y.min === 2 ? '2' : '3']; } },
  { key: 'seeds', label: 'Self-seeding (estimate)', options: [['low', 'Little or none'], ['mid', 'Moderate, or no hint'], ['high', 'Freely']], of: (p) => band(p.simulation?.self_seeding) },
  { key: 'sow', label: 'Ease from seed (estimate)', options: [['high', 'Easy'], ['mid', 'Average, or no hint'], ['low', 'Hard or slow']], of: (p) => band(p.simulation?.ease_from_seed) },
  { key: 'roots', label: 'Spreads by roots', options: [['yes', 'Yes'], ['no', 'No']], of: (p) => { const m = value(p.simulation?.spread_methods); return m && [m.some((x) => BY_ROOTS.includes(x)) ? 'yes' : 'no']; } },
];

const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '');
function namesOf({ name, plant }) {
  return plain([name, plant.scientific_name, plant.family, ...(plant.common_names || []), ...(plant.synonyms?.value || plant.synonyms || [])].join(' '));
}

// 'yes', 'no', or 'unknown': the plant would fit, but no source gives one of the facts.
function fit(plant, chosen, skip) {
  let unknown = false;
  for (const g of GROUPS) {
    const want = chosen[g.key];
    if (g.key === skip || !want?.size) continue;
    const has = g.of(plant);
    if (has == null) unknown = true;
    else if (!has.some((v) => want.has(v))) return 'no';
  }
  return unknown ? 'unknown' : 'yes';
}

export const SORTS = [['name', 'Name'], ['bloom', 'Bloom time'], ['height', 'Height, low to tall']];
const order = {
  name: () => 0,
  bloom: (a, b) => { const first = (e) => list(e.plant.bloom_months)?.[0] ?? 13; return first(a) - first(b); },
  height: (a, b) => { const top = (e) => value(e.plant.height_in)?.max ?? Infinity; return top(a) - top(b); },
};

// entries: [{ id, name, plant }]. chosen: { group key: Set of values }.
// Returns the plants that fit, the plants that only miss a fact, and for each option how many plants it would show.
export function search(entries, { chosen = {}, text = '', sort = 'name' } = {}) {
  const words = plain(text).split(' ').filter(Boolean);
  const named = entries.filter((e) => { const n = namesOf(e); return words.every((w) => n.includes(w)); });
  const by = (a, b) => order[sort](a, b) || a.name.localeCompare(b.name);
  const pick = (want) => named.filter((e) => fit(e.plant, chosen) === want).sort(by);
  const counts = {};
  for (const g of GROUPS) {
    const others = named.filter((e) => fit(e.plant, chosen, g.key) === 'yes');
    counts[g.key] = Object.fromEntries(g.options.map(([v]) => [v, others.filter((e) => g.of(e.plant)?.includes(v)).length]));
  }
  return { shown: pick('yes'), unknown: pick('unknown'), counts };
}

// [6, 7, 8] -> "June to August"
export function monthText(months) {
  if (!months?.length) return '';
  const runs = [];
  for (const m of [...months].sort((a, b) => a - b)) { const r = runs.at(-1); if (r && m === r[1] + 1) r[1] = m; else runs.push([m, m]); }
  return runs.map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]} to ${MONTHS[b - 1]}`)).join(', ');
}

// Inches as text: small sizes in inches, larger ones in feet.
export function sizeText({ min, max }) {
  const [div, unit] = max >= 36 ? [12, 'ft'] : [1, 'in'];
  const f = (v) => String(Math.round((v / div) * 2) / 2).replace(/^0\.5$/, '½').replace('.5', '½');
  return f(min) === f(max) ? `${f(max)} ${unit}` : `${f(min)} to ${f(max)} ${unit}`;
}

// What a plant shows in a state from plantState (season.js): a key and a text.
export function stageOfYear(st) {
  if (st.gone) return ['gone', 'died out'];
  if (st.head >= 2 && st.head < 4 && !st.dead) return ['bloom', st.head < 3 ? 'in bloom' : 'the last flowers'];
  if (st.dead) return ['winter', st.summerRest ? 'at rest under the ground' : 'winter rest'];
  if (st.leafGrow === 0) return ['winter', 'not up yet'];
  if (st.fall > 0.25) return ['fall', st.summerRest ? 'the leaves die back' : 'fall color'];
  if (st.head >= 4) return ['seed', 'seed heads'];
  if (st.leafGrow < 0.6) return ['grow', 'new shoots'];
  return st.blooms ? ['grow', st.head >= 1 ? 'buds' : 'growing'] : ['grow', 'leaves only: too young to bloom'];
}
