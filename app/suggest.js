// Plant suggestions for a bed: which plants fit its sun and its size, and which of them bloom in the
// months when nothing else in the bed does. Pure functions, no three.js and no page.
// A plant is a data file (data/plants/<id>.yaml) as an object. The limits here are our own choices.
import { unsuited } from './soil.js';
export const SEASON = [4, 5, 6, 7, 8, 9, 10]; // April to October
const SUN_SHARE = 0.6; // A plant fits if this share of the bed has a sun class that the plant takes.
const value = (fact) => fact?.value ?? null;
const middle = (r) => (r.min + r.max) / 2;
// The room of a plant, in inches. Without a source: the usual 18 in of a bed fill (yard/planting.js), but nothing for a tree, a shrub or a vine.
const gapOf = (p) => (value(p.spacing_in) ? middle(value(p.spacing_in)) : ['tree', 'shrub', 'vine', null].includes(value(p.type)) ? null : 18);

// A grass, a sedge and a rush have no showy flowers, so they do not fill a month without bloom.
export const showy = (p) => !['grass', 'sedge', 'rush'].includes(value(p.type));

// The number of showy species in bloom, for each month of SEASON.
export function bloomCount(plants) {
  return new Map(SEASON.map((m) => [m, plants.filter((p) => showy(p) && value(p.bloom_months)?.includes(m)).length]));
}

// bed: { sun: { full, part, shade } as shares of its area, room_in: its shorter side, soil, moisture (optional, see soil.js) }.
// Returns { ok, why ('sun', 'room', 'soil' or 'unknown'), share (of the bed with enough sun) }.
export function fitsBed(plant, bed) {
  const sun = value(plant.sun), gap = gapOf(plant);
  if (!sun || !gap) return { ok: false, why: 'unknown', share: 0 };
  const share = sun.reduce((n, s) => n + (bed.sun[s] || 0), 0);
  if (share < SUN_SHARE) return { ok: false, why: 'sun', share };
  if (gap > bed.room_in) return { ok: false, why: 'room', share };
  if (unsuited(plant, bed).length) return { ok: false, why: 'soil', share };
  return { ok: true, share };
}

// The months that a plant adds: no other showy plant of `others` blooms then.
export function fills(plant, others) {
  if (!showy(plant)) return [];
  const count = bloomCount(others);
  return SEASON.filter((m) => !count.get(m) && value(plant.bloom_months)?.includes(m));
}

const both = (a, b) => (a && b ? a.filter((v) => b.includes(v)) : a || b);

// Choose a set from entries ([{ id, name, plant }], all fit the bed). First every month gets one kind in
// bloom, then a second kind, then the set gets a low grass or sedge, if possible one that shows in winter. All plants of
// the set (and of the bed: have) share at least one soil moisture. moisture: the user's choice, or null.
export function chooseSet(entries, bed, { have = [], moisture = null } = {}) {
  let soil = have.reduce((s, p) => both(s, value(p.moisture)), moisture);
  if (!soil?.length) soil = moisture; // the bed's own plants already disagree
  const set = [], all = () => [...have, ...set.map((e) => e.plant)];
  const area = (e) => gapOf(e.plant) ** 2;
  const free = (e) => !set.includes(e) && !have.includes(e.plant)
    && (!soil || !value(e.plant.moisture) || both(soil, value(e.plant.moisture)).length)
    && [...set, e].reduce((n, x) => n + area(x), 0) <= bed.area_in2; // room for one of each
  const add = (e) => { set.push(e); soil = both(soil, value(e.plant.moisture)); };
  const best = (score) => {
    const r = entries.filter(free).map((e) => ({ e, s: score(e) })).filter((x) => x.s > 0);
    return r.sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name))[0]?.e;
  };
  for (;;) {
    const count = bloomCount(all()), colors = new Set(all().flatMap((p) => value(p.bloom_colors) || []));
    const e = best((x) => {
      const months = showy(x.plant) ? SEASON.filter((m) => value(x.plant.bloom_months)?.includes(m)) : [];
      const s = months.reduce((n, m) => n + (count.get(m) === 0 ? 10 : count.get(m) === 1 ? 1 : 0), 0);
      return s && s + fitsBed(x.plant, bed).share / 2 + ((value(x.plant.bloom_colors) || []).some((c) => !colors.has(c)) ? 0.4 : 0);
    });
    if (!e) break;
    add(e);
  }
  if (!all().some((p) => !showy(p))) {
    const e = best((x) => (showy(x.plant) ? 0 : (['standing', 'evergreen'].includes(value(x.plant.season?.winter_form)) ? 1 : 0) + 1 / (value(x.plant.height_in)?.max ?? 99)));
    if (e) add(e);
  }
  return set.map((e) => e.id);
}
