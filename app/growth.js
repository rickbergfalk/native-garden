// How a garden grows and spreads over the years: seedlings, and shoots from roots. Pure functions, no three.js.
//
// This is an estimate, not a forecast. It uses each species' self_seeding, ease_from_seed, aggressiveness
// and spread_methods from its data file (all best-effort estimates), and the constants below are our own.
//   * A new plant comes up only in a bed (isOpen), not on the ground that another plant covers, and with enough light on
//     the soil. Base leaves close the soil. High leaves shade it less. The sizes come from footprint.js.
//   * Crowding: each spring, a plant loses strength when taller, wider or more aggressive neighbors cover it. It gets smaller,
//     and after some years it gives way, also when the user placed it. Base leaves of its own protect it.
//   * Roots: a living plant with rhizomes, stolons or root sprouts sends shoots a short way out. The shoots do
//     the same when they are old enough, so a patch gets wider at its edge.
//   * Seed: a plant that has bloomed drops seedlings, most of them close. Seed of a dead plant still comes up for a few years.
//   * Short-lived plants die at the end of their life (lifeYears in season.js), and their soil is open again.
//     They live only by seed, so many more of their seedlings live.
//   * Soil: a bed can have a soil type and a moisture (soil.js). A plant that does not suit them stays smaller, gives way
//     sooner and has fewer seedlings. If the bed has no moisture, the owner's choice of plants stands for it: a species
//     comes up less often next to plants of the garden that like another moisture.
import { makeRng } from './rng.js';
import { soilFit } from './soil.js';
import { sizeAt, lightAt, overlap, smooth } from './footprint.js';

// Index: the score in the data file, 1 to 5. A score that nobody has researched counts as 3.
const SHOOTS = [0, 0.05, 0.2, 0.5, 1, 1.4]; // root shoots of one plant in a year, by aggressiveness
const SHOOT_REACH_IN = [0, 3, 5, 8, 14, 26]; // how far past its own edge most shoots come up
const SEEDLINGS = [0, 5, 10, 16, 24, 32]; // seedlings that one long-lived plant tries to start in a year, by self_seeding. Most find no room or no light.
const EASE = [0, 0.6, 0.8, 1, 1.1, 1.2]; // a small factor, because self_seeding already shows part of it
const SHORT_LIVED = 2, ANNUAL = 1; // times as many seedlings. A short-lived plant lives only by seed
const REACH_IN = { seed_wind: 72, seed_animal: 40, seed_explosive: 30, seed_gravity: 24 }; // how far most of the seed goes
export const BY_ROOTS = ['rhizome', 'stolon', 'root_sprout'];
const RUNNERS = 2; // times as many shoots by stolons: they root in many places along the ground
const ROOT_AGE = 2; // a plant sends its first shoots in the spring of this year of its life
const BANK_YEARS = 3; // seed of a dead plant stays alive in the soil this long, and half of it is lost each year
// The light on the soil (0..1) at which none and all of the new plants live. A root shoot gets food from its parent. An annual
// starts from seed each spring, so it needs the most: annuals fill a young garden, and fade when the long-lived plants close it.
const LIGHT = { roots: [0.2, 0.7], seed: [0.4, 0.9], annual: [0.7, 1] };
// A new plant keeps this far from the ground of each neighbor, as a share of its own full foliage: it needs room to grow.
const OWN_ROOM = { roots: 0.25, mat: -0.3, seed: 0.2, short: 0.25, annual: 0.9 }; // mat: stolons knit one plant into the next
// Many plants of its own kind this close make a seedling live less often. So one good seeder does not take the whole bed.
const KIN_NEAR_IN = 30, KIN_LOSS = 0.5;
// Crowding. PRESS: how much the pressure of the neighbors counts. The strength (vigor, 0..1) goes this share of the way to its new value in a year.
const SUITS = 1.2; // a plant that suits the soil better presses this much more on one that does not suit it
const FREE = 1.4, PRESS = 2.1, PACE = 0.3, GIVES_WAY = 0.3, KIN = 0.5; // KIN: plants of one species share the ground
export const MOST_PLANTS = 1000; // no new plants above this number, so that a phone can draw the garden. It fills about 700 square feet of small plants
const value = (fact) => fact?.value ?? null;
// A plant with no facts about its spread drops its seed close by, like most plants. (The public site is without the facts of some sources.)
const methods = (plant) => value(plant.simulation?.spread_methods) ?? ['seed_gravity'];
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
  return { count: SHOOTS[a] * (methods(plant).includes('stolon') ? RUNNERS : 1), reach: SHOOT_REACH_IN[a] };
}

// How much two species agree on soil moisture: 1 for the same needs, 0 for none in common.
function sameSoil(a, b) {
  const x = value(a.moisture), y = value(b.moisture);
  if (a === b || !x || !y) return 1;
  return x.filter((m) => y.includes(m)).length / new Set([...x, ...y]).size;
}

// How a species stands shade: from its sun needs.
function shadeLoss(plant) {
  const sun = value(plant.sun) ?? [];
  return sun.includes('shade') ? 0.7 : sun.includes('part') ? 1 : 1.2;
}

// first: the garden's plants, [{ plant: species id, x, z (inches), seed }]. years: how many years to run.
// dataOf(id): the data file. sizeOf(id): its rows in footprints.json. calOf(id, seed): the plant's calendar.
// isOpen(x, z): whether a plant can come up there: 'soil' (or true), 'mulch' (only from roots), or false.
// groundAt(x, z): the bed there, with its soil and moisture if the user gave them (see soil.js).
// Returns { plants, fates }. plants: the new plants, [{ plant, x, z, seed, yaw, born, by }]. born: the garden year of the
// first spring. by: 'seed' or 'roots'. fates: seed -> { last, vigor, crowded } for every plant. last: the last garden year of a plant that
// gives way or gets old. vigor: its strength in each garden year. crowded: true when its neighbors pushed it out, 'soil' when it died because the soil does not suit it.
export function growth(first, years, { dataOf, sizeOf, calOf, isOpen = () => true, groundAt = () => null }) {
  const seeds = new Set(first.map((p) => p.seed)), out = [], fates = new Map();
  const start = (p, born) => {
    const cal = calOf(p.plant, p.seed), data = dataOf(p.plant), seed = seedOf(data), short = cal.lifeYears !== Infinity;
    const fate = { last: born + cal.lifeYears - 1, vigor: [], crowded: false };
    fate.vigor[born] = 1;
    fates.set(p.seed, fate);
    return { ...p, born, data, rows: sizeOf(p.plant), full: sizeAt(sizeOf(p.plant), 5).wide, fate, strength: 1, blooms: born + cal.firstBloomYear - 1, push: score(data, 'aggressiveness'), loss: shadeLoss(data), fit: soilFit(data, groundAt(p.x, p.z)),
      annual: !!cal.annual, short, seedlings: { ...seed, count: seed.count * (cal.annual ? ANNUAL : short ? SHORT_LIVED : 1) }, shoots: shootsOf(data) };
  };
  const placed = first.map((p) => start(p, 1));
  let ever = placed; // every plant that lives or that still has seed in the soil
  for (let year = 2; year <= years; year++) {
    ever = ever.filter((p) => p.fate.last >= year - 1 - BANK_YEARS);
    const standing = ever.filter((p) => p.fate.last >= year), tries = [];
    for (const p of standing) p.size = sizeAt(p.rows, p.annual ? 1 : year - p.born + 1, p.strength);
    const near = new Near(standing);
    for (const p of standing) { p.most = p.fit ** 0.5; p.next = Math.max(0, Math.min(p.most, FREE - PRESS * p.loss * pressure(p, near.at(p.x, p.z)))); }
    for (const p of standing) {
      p.strength += (p.next - p.strength) * PACE;
      p.fate.vigor[year] = p.strength;
      if (p.strength < GIVES_WAY) Object.assign(p.fate, { last: year, crowded: p.most < GIVES_WAY ? 'soil' : true });
    }
    // Each plant has its own random numbers in each year, so a change in one corner of the garden changes little in another.
    for (const p of ever) {
      const rng = makeRng(p.seed * 1009 + year * 31);
      const send = (by, count, near, reach) => {
        for (let n = Math.floor(count + rng.next()); n > 0; n--) {
          const far = near + Math.min(3, -Math.log(1 - rng.next())) * reach, way = rng.next() * Math.PI * 2;
          tries.push({ plant: p.plant, by, x: p.x + Math.cos(way) * far, z: p.z + Math.sin(way) * far, yaw: rng.next() * Math.PI * 2, luck: rng.next(), turn: rng.next(), of: p });
        }
      };
      if (p.fate.last >= year && year - p.born + 1 >= ROOT_AGE) send('roots', p.shoots.count * p.strength, p.size.ground + 2, p.shoots.reach);
      if (p.blooms <= year - 1) send('seed', p.seedlings.count * p.strength * 0.5 ** Math.max(0, year - 1 - p.fate.last), 0, p.seedlings.reach);
    }
    tries.sort((a, b) => a.turn - b.turn);
    for (const { of, luck, turn, ...t } of tries) {
      if (standing.length >= MOST_PLANTS) break;
      const ground = isOpen(t.x, t.z);
      if (!ground || (ground === 'mulch' && t.by === 'seed')) continue;
      const way = t.by === 'roots' ? 'roots' : of.annual ? 'annual' : 'seed';
      const room = OWN_ROOM[way === 'seed' && of.short ? 'short' : way === 'roots' && methods(of.data).includes('stolon') ? 'mat' : way] * of.full;
      let light = 1, kin = 0;
      for (const p of near.at(t.x, t.z)) {
        const d = Math.hypot(p.x - t.x, p.z - t.z);
        if (p.plant === t.plant && d < KIN_NEAR_IN) kin++;
        light *= d < p.size.ground + room ? 0 : lightAt(p.size, d);
        if (!light) break;
      }
      const [none, all] = LIGHT[way];
      if (light <= none) continue;
      const bed = groundAt(t.x, t.z), fit = soilFit(of.data, bed);
      const home = placed.reduce((a, b) => (Math.hypot(b.x - t.x, b.z - t.z) < Math.hypot(a.x - t.x, a.z - t.z) ? b : a));
      const soil = (t.by === 'roots' ? fit : fit ** 3) * (bed?.moisture ? 1 : sameSoil(of.data, home.data)); // a shoot gets help from its parent, but a seedling is on its own
      if (luck >= soil * smooth(none, all, light) / (t.by === 'seed' ? 1 + KIN_LOSS * Math.max(0, kin - 1) : 1)) continue;
      let seed = 1e8 + Math.floor(turn * 9e8);
      while (seeds.has(seed)) seed++;
      seeds.add(seed);
      const child = { ...t, seed }, p = start(child, year);
      p.size = sizeAt(p.rows, 1);
      standing.push(p); near.add(p); ever.push(p);
      out.push({ ...child, born: year });
    }
  }
  return { plants: out, fates };
}

// The plants by place, so that a plant looks only at the plants near it.
const CELL = 48; // inches: no plant reaches farther to another one
class Near {
  constructor(list) { this.cells = new Map(); for (const p of list) this.add(p); }
  key(x, z) { return Math.floor(x / CELL) * 100003 + Math.floor(z / CELL); }
  add(p) { const k = this.key(p.x, p.z), c = this.cells.get(k); if (c) c.push(p); else this.cells.set(k, [p]); }
  at(x, z) {
    const out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = this.cells.get(this.key(x + i * CELL, z + j * CELL)); if (c) for (const p of c) out.push(p); }
    return out;
  }
}

// How much the neighbors cover a plant: 0 alone. A taller plant counts most, and one of the same height half.
function pressure(p, others) {
  const a = p.size, held = 1 - 0.6 * a.baseCover * Math.min(1, a.base / a.wide) ** 2;
  let sum = 0;
  for (const q of others) {
    const b = q.size, dx = q.x - p.x, dz = q.z - p.z, reach = a.wide + b.wide;
    if (q === p || Math.abs(dx) >= reach || Math.abs(dz) >= reach) continue;
    const over = overlap(a.wide, b.wide, Math.hypot(dx, dz));
    if (over) sum += over * b.cover * smooth(-0.8, 0.8, (b.high - a.high) / (b.high + a.high)) * (1 + 0.12 * (q.push - p.push)) * (1 + SUITS * (q.fit - p.fit)) * (q.plant === p.plant ? KIN : 1);
  }
  return sum * held;
}
