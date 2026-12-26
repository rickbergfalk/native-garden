// New plants in the empty spots of a garden, year by year: seedlings, and shoots from the roots of a
// neighbor. Pure functions, no three.js.
//
// This is an estimate, not a forecast. It uses each species' self_seeding, ease_from_seed, aggressiveness
// and spread_methods from its data file (all best-effort estimates), and the constants below are our own.
//   * A spot is empty after its plant's last year (lifeYears in season.js). Only empty spots get new plants,
//     so a garden never gets denser than its owner planted it.
//   * Seed: each spring, every plant that has bloomed sends seed to the spot. A dead plant counts too, for a
//     few years. More seed means better odds, and near plants count more.
//   * Roots: a living plant with rhizomes, stolons or root sprouts, two years old or more, can send a shoot
//     into a spot close to it.
//   * A species must fit the space of the plant that the owner put there, and it does better when it likes
//     the same soil moisture. The garden file does not know its soil, so the owner's choice stands for it.
import { makeRng } from './rng.js';

// Index: the score in the data file, 1 to 5. A score that nobody has researched counts as 3.
const SELF_SEEDING = [0, 0.03, 0.15, 0.45, 0.9, 1.5];
const EASE = [0, 0.6, 0.8, 1, 1.1, 1.2]; // a small factor, because self_seeding already shows part of it
const ROOTS = [0, 0.1, 0.25, 0.5, 1, 1.6]; // by aggressiveness, only for a plant that spreads by its roots
const ROOT_REACH_IN = [0, 8, 10, 14, 20, 30];
const REACH_IN = { seed_wind: 72, seed_animal: 48, seed_explosive: 48, seed_gravity: 24 }; // how far most of the seed goes
export const BY_ROOTS = ['rhizome', 'stolon', 'root_sprout'];
// The odds that an empty spot gets a plant in one spring: MOST, less when little arrives (TAKE). The seed
// of annuals does better (MOST_ANNUAL), because they live only by seed and form dense stands.
const MOST = 0.5, MOST_ANNUAL = 0.85, TAKE = 0.8;
const ROOM = 2; // a new plant's garden spacing may be this much larger than the spot's first plant had
const BANK_YEARS = 3; // seed of a dead plant stays alive in the soil this long, and half of it is lost each year
const JITTER_IN = 4;
const value = (fact) => fact?.value ?? null;
const methods = (plant) => value(plant.simulation?.spread_methods) || [];
const score = (plant, key) => value(plant.simulation?.[key]) ?? 3;

// How much seed a plant of this species sends to a spot at a distance (inches).
export function seedAt(plant, distance) {
  const reach = Math.max(0, ...methods(plant).map((m) => REACH_IN[m] || 0));
  return reach && SELF_SEEDING[score(plant, 'self_seeding')] * EASE[score(plant, 'ease_from_seed')] * Math.exp(-distance / reach);
}

// How strongly its roots reach that spot, on the same scale.
export function rootsAt(plant, distance) {
  if (!methods(plant).some((m) => BY_ROOTS.includes(m))) return 0;
  const a = score(plant, 'aggressiveness');
  return distance > 3 * ROOT_REACH_IN[a] ? 0 : ROOTS[a] * Math.exp(-distance / ROOT_REACH_IN[a]); // no shoot far from its plant
}

// How much two species agree on soil moisture: 1 for the same needs, 0 for none in common.
function sameSoil(a, b) {
  const x = value(a.moisture), y = value(b.moisture);
  if (!x || !y) return 1;
  return x.filter((m) => y.includes(m)).length / new Set([...x, ...y]).size;
}

// first: the garden's plants, [{ plant: species id, x, z (inches), seed }]. years: how many years to run.
// dataOf(id): the data file. spacingOf(id): garden spacing, inches. calOf(id, seed): the plant's calendar.
// Returns the new plants: [{ plant, x, z, seed, yaw, born, by }]. born: the garden year of the first spring.
// by: 'seed' or 'roots'.
export function newPlants(first, years, { dataOf, spacingOf, calOf }) {
  const grow = (p, born) => { const cal = calOf(p.plant, p.seed); return { ...p, born, annual: !!cal.annual, last: born + cal.lifeYears - 1, blooms: born + cal.firstBloomYear - 1 }; };
  const spots = first.map((p) => ({ home: p, room: spacingOf(p.plant) * ROOM, now: grow(p, 1) }));
  const out = [], ever = spots.map((s) => s.now);
  for (let year = 2; year <= years; year++) {
    const empty = spots.filter((s) => s.now.last < year);
    if (!empty.length) continue;
    const parents = ever.filter((p) => p.last >= year - 1 - BANK_YEARS);
    for (const s of empty) {
      // The spot's own random numbers, so that a change elsewhere in the garden changes little here.
      const rng = makeRng(s.home.seed * 1009 + year * 31), odds = new Map(), home = dataOf(s.home.plant);
      let total = 0, ofAnnuals = 0;
      const add = (plant, by, w) => { if (w > 0) { const o = odds.get(plant + by) || { plant, by, w: 0 }; o.w += w; odds.set(plant + by, o); total += w; } };
      for (const p of parents) {
        if (spacingOf(p.plant) > s.room) continue;
        const data = dataOf(p.plant), far = Math.hypot(p.x - s.home.x, p.z - s.home.z), soil = sameSoil(data, home);
        if (p.blooms <= year - 1) {
          const w = seedAt(data, far) * soil * 0.5 ** Math.max(0, year - 1 - p.last);
          add(p.plant, 'seed', w);
          if (p.annual) ofAnnuals += w;
        }
        if (p.last >= year && p.born <= year - 1) add(p.plant, 'roots', rootsAt(data, far) * soil);
      }
      const most = total && MOST + (MOST_ANNUAL - MOST) * (ofAnnuals / total);
      if (rng.next() >= most * (1 - Math.exp(-TAKE * total))) continue;
      let pick = rng.next() * total, from = null;
      for (const o of odds.values()) { from = o; pick -= o.w; if (pick < 0) break; }
      const child = { plant: from.plant, by: from.by, x: s.home.x + rng.uniform(-JITTER_IN, JITTER_IN), z: s.home.z + rng.uniform(-JITTER_IN, JITTER_IN),
        seed: 1e8 + s.home.seed * 100 + (year % 100), yaw: rng.next() * Math.PI * 2 };
      s.next = grow(child, year);
      out.push({ ...child, born: year });
    }
    for (const s of empty) if (s.next) { ever.push(s.next); s.now = s.next; s.next = null; } // after all spots, so the order does not matter
  }
  return out;
}
