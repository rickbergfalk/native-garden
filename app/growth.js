// How a garden grows and spreads over the years: seedlings, and shoots from roots. Pure functions, no three.js.
//
// This is an estimate, not a forecast. It uses each species' self_seeding, ease_from_seed, aggressiveness
// and spread_methods from its data file (all best-effort estimates), and the constants below are our own.
//   * A new plant comes up only on open soil: in a bed (isOpen), with enough room to each plant that stands there.
//     It never pushes out another plant.
//   * Roots: a living plant with rhizomes, stolons or root sprouts sends shoots a short way out. The shoots do
//     the same when they are old enough, so a patch gets wider at its edge.
//   * Seed: a plant that has bloomed drops seedlings, most of them close. Seed of a dead plant still comes up for a few years.
//   * Short-lived plants die at the end of their life (lifeYears in season.js), and their soil is open again.
//     They live only by seed, so many more of their seedlings live.
//   * Soil: a species comes up less often next to plants of the garden that like another moisture. The garden
//     file does not know its soil, so the owner's choice of plants stands for it.
import { makeRng } from './rng.js';

// Index: the score in the data file, 1 to 5. A score that nobody has researched counts as 3.
const SHOOTS = [0, 0.05, 0.2, 0.5, 1, 2]; // root shoots of one plant in a year, by aggressiveness
const SHOOT_REACH_IN = [0, 3, 5, 8, 14, 26]; // how far past its own edge most shoots come up
const SEEDLINGS = [0, 0.02, 0.06, 0.15, 0.3, 0.45]; // seedlings of one long-lived plant in a year, by self_seeding
const EASE = [0, 0.6, 0.8, 1, 1.1, 1.2]; // a small factor, because self_seeding already shows part of it
const SHORT_LIVED = 10, ANNUAL = 9; // times as many seedlings
const REACH_IN = { seed_wind: 40, seed_animal: 30, seed_explosive: 24, seed_gravity: 12 }; // how far most of the seed goes
export const BY_ROOTS = ['rhizome', 'stolon', 'root_sprout'];
const ROOT_AGE = 3; // a plant sends its first shoots in the spring of this year of its life
const BANK_YEARS = 3; // seed of a dead plant stays alive in the soil this long, and half of it is lost each year
// The room that a new plant needs to a neighbor, as a share of the mean of their garden spacings. A root shoot and its own kind stand closer.
const ROOM = 0.62, ROOM_OWN = 0.5;
// An annual starts from seed each spring, so it needs more light: this share next to a plant that is ROOT_AGE years old or more.
// So annuals fill a young garden, and fade when the long-lived plants close the ground.
const ROOM_ANNUAL = 0.95;
export const MOST_PLANTS = 400; // no new plants above this number, so that a phone can draw the garden
const value = (fact) => fact?.value ?? null;
const methods = (plant) => value(plant.simulation?.spread_methods) || [];
const score = (plant, key) => value(plant.simulation?.[key]) ?? 3;

// The seedlings of one long-lived plant in a year, and how far they go (inches).
export function seedOf(plant) {
  const reach = Math.max(0, ...methods(plant).map((m) => REACH_IN[m] || 0));
  return { count: reach && SEEDLINGS[score(plant, 'self_seeding')] * EASE[score(plant, 'ease_from_seed')], reach };
}
// The same for its root shoots.
export function shootsOf(plant) {
  if (!methods(plant).some((m) => BY_ROOTS.includes(m))) return { count: 0, reach: 0 };
  const a = score(plant, 'aggressiveness');
  return { count: SHOOTS[a], reach: SHOOT_REACH_IN[a] };
}

// How much two species agree on soil moisture: 1 for the same needs, 0 for none in common.
function sameSoil(a, b) {
  const x = value(a.moisture), y = value(b.moisture);
  if (a === b || !x || !y) return 1;
  return x.filter((m) => y.includes(m)).length / new Set([...x, ...y]).size;
}

// first: the garden's plants, [{ plant: species id, x, z (inches), seed }]. years: how many years to run.
// dataOf(id): the data file. spacingOf(id): garden spacing, inches. calOf(id, seed): the plant's calendar.
// isOpen(x, z): whether a plant can come up there.
// Returns the new plants: [{ plant, x, z, seed, yaw, born, by }]. born: the garden year of the first spring.
// by: 'seed' or 'roots'.
export function growth(first, years, { dataOf, spacingOf, calOf, isOpen = () => true }) {
  const seeds = new Set(first.map((p) => p.seed)), out = [];
  const start = (p, born) => {
    const cal = calOf(p.plant, p.seed), data = dataOf(p.plant), seed = seedOf(data), short = cal.lifeYears !== Infinity;
    return { ...p, born, data, space: spacingOf(p.plant), last: born + cal.lifeYears - 1, blooms: born + cal.firstBloomYear - 1,
      annual: !!cal.annual, seedlings: { ...seed, count: seed.count * (cal.annual ? ANNUAL : short ? SHORT_LIVED : 1) }, shoots: shootsOf(data) };
  };
  const placed = first.map((p) => start(p, 1));
  let ever = placed; // every plant that lives or that still has seed in the soil
  for (let year = 2; year <= years; year++) {
    ever = ever.filter((p) => p.last >= year - 1 - BANK_YEARS);
    const standing = ever.filter((p) => p.last >= year), tries = [];
    // Each plant has its own random numbers in each year, so a change in one corner of the garden changes little in another.
    for (const p of ever) {
      const rng = makeRng(p.seed * 1009 + year * 31);
      const send = (by, count, near, reach) => {
        for (let n = Math.floor(count + rng.next()); n > 0; n--) {
          const far = near + Math.min(3, -Math.log(1 - rng.next())) * reach, way = rng.next() * Math.PI * 2;
          tries.push({ plant: p.plant, by, x: p.x + Math.cos(way) * far, z: p.z + Math.sin(way) * far, yaw: rng.next() * Math.PI * 2, luck: rng.next(), turn: rng.next(), of: p });
        }
      };
      if (p.last >= year && year - p.born + 1 >= ROOT_AGE) send('roots', p.shoots.count, p.space * ROOM_OWN, p.shoots.reach);
      if (p.blooms <= year - 1) send('seed', p.seedlings.count * 0.5 ** Math.max(0, year - 1 - p.last), 0, p.seedlings.reach);
    }
    tries.sort((a, b) => a.turn - b.turn);
    for (const { of, luck, turn, ...t } of tries) {
      if (standing.length >= MOST_PLANTS) break;
      if (!isOpen(t.x, t.z)) continue;
      const share = (p) => (p.plant === t.plant ? (t.by === 'roots' ? ROOM_OWN : ROOM) : of.annual && year - p.born + 1 >= ROOT_AGE ? ROOM_ANNUAL : ROOM);
      if (standing.some((p) => Math.hypot(p.x - t.x, p.z - t.z) < ((p.space + of.space) / 2) * share(p))) continue;
      const home = placed.reduce((a, b) => (Math.hypot(b.x - t.x, b.z - t.z) < Math.hypot(a.x - t.x, a.z - t.z) ? b : a));
      if (luck >= sameSoil(of.data, home.data)) continue;
      let seed = 1e8 + Math.floor(turn * 9e8);
      while (seeds.has(seed)) seed++;
      seeds.add(seed);
      const child = { ...t, seed };
      const p = start(child, year);
      standing.push(p); ever.push(p);
      out.push({ ...child, born: year });
    }
  }
  return out;
}
