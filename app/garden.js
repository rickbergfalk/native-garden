// A garden: its place, its beds, and the position of every plant. Pure functions, no three.js, so
// node can test them. The format is in README.md ("Garden files").
//
// Positions are feet in the place's own frame: +x to the right and +z toward the viewer who faces
// the front of the house (or, on open land, who looks from the bottom of the plan to its top).
// A bed is bare soil, or `cover: 'mulch'`: then no seed comes up in it, and plants spread only by their roots (see growth.js).
// soil and moisture of a bed are optional (see soil.js).
// north_deg (open land only): where north is, in degrees clockwise from the top of the plan. 0 when it is missing.

import { isState } from './states.js';
import { inBed, fitBed } from './shape.js';
import { cleanThings } from './things.js';
import { SOILS, MOISTURES } from './soil.js';

export { inBed };

export const FORMAT = 1;
export const PLACES = { home: 'House yard', 'open-land': 'Open land' };
const FT = 12;
const r2 = (v) => Math.round(v * 100) / 100;

export function emptyGarden(name, place) {
  return { format: FORMAT, name, place, beds: [], plants: [] };
}

// The same setting for another design: everything but the plants. The note goes too, because it speaks of the plants.
export function withoutPlants({ waiting, note, ...g }) { return { ...structuredClone(g), plants: [] }; }

// Check a garden from a file or from the browser's storage, and return a clean copy. Throws an
// Error with a message for the user. `known` is the list of species ids that have models.
// A plant that is not known goes to `waiting`, with its place in the list (`at`). The garden opens without it and
// keeps it, and it comes back when a later version of the app knows it.
export function parseGarden(g, known) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) throw new Error('This is not a garden file.');
  if (g.format !== FORMAT) throw new Error(`This garden file has format ${g.format}. This page reads format ${FORMAT}.`);
  if (!Object.hasOwn(PLACES, g.place)) throw new Error(`Unknown place: ${g.place}.`);
  if (!Array.isArray(g.beds) || !Array.isArray(g.plants)) throw new Error('The garden file has no beds list or no plants list.');
  if (g.state && !isState(g.state)) throw new Error(`Unknown state: ${g.state}.`);
  const num = (v, what) => { if (!Number.isFinite(v)) throw new Error(`${what} is not a number.`); return v; };
  const beds = g.beds.map((b, i) => {
    const out = { name: String(b.name || `Bed ${i + 1}`) };
    for (const k of ['x0_ft', 'x1_ft', 'z0_ft', 'z1_ft']) out[k] = num(b[k], `Bed ${i + 1}, ${k}`);
    if (out.x1_ft <= out.x0_ft || out.z1_ft <= out.z0_ft) throw new Error(`Bed ${i + 1} has no area.`);
    if (b.cover === 'mulch') out.cover = 'mulch';
    if (Object.hasOwn(SOILS, b.soil ?? '')) out.soil = b.soil;
    if (Object.hasOwn(MOISTURES, b.moisture ?? '')) out.moisture = b.moisture;
    if (!b.points) return out;
    if (!Array.isArray(b.points) || b.points.length > 60) throw new Error(`Bed ${i + 1} has no list of points.`);
    const shaped = fitBed(out, b.points.map((p) => [num(p?.[0], `Bed ${i + 1}, a point`), num(p?.[1], `Bed ${i + 1}, a point`), p[2]]));
    if (!shaped) throw new Error(`Bed ${i + 1} has a shape without a clear inside.`);
    return shaped;
  });
  const things = cleanThings(Array.isArray(g.things) ? g.things : []);
  const north = g.place === 'open-land' ? ((Math.round(num(g.north_deg ?? 0, 'The direction of north')) % 360) + 360) % 360 : 0;
  const seeds = new Set();
  const listed = g.plants.map((p) => ({ p }));
  for (const w of [...(Array.isArray(g.waiting) ? g.waiting : [])].sort((a, b) => a.at - b.at)) listed.splice(Number.isInteger(w.at) ? w.at : listed.length, 0, { p: w });
  const waiting = [];
  const plants = listed.map(({ p }, i) => {
    if (typeof p?.plant !== 'string' || !/^[a-z0-9-]{1,80}$/.test(p.plant)) throw new Error(`Plant ${i + 1} has no name.`);
    const seed = num(p.seed, `Plant ${i + 1}, seed`);
    if (seeds.has(seed)) throw new Error(`Plant ${i + 1}: seed ${seed} is used twice.`);
    seeds.add(seed);
    const out = { plant: p.plant, x_ft: num(p.x_ft, `Plant ${i + 1}, x_ft`), z_ft: num(p.z_ft, `Plant ${i + 1}, z_ft`), seed, yaw_deg: num(p.yaw_deg ?? 0, `Plant ${i + 1}, yaw_deg`) };
    if (known.includes(p.plant)) return out;
    waiting.push({ ...out, at: i });
    return null;
  }).filter(Boolean);
  return { format: FORMAT, name: String(g.name || 'Garden'), place: g.place, ...(g.state ? { state: g.state } : {}), ...(north ? { north_deg: north } : {}), ...(g.note ? { note: String(g.note) } : {}), beds, ...(things.length ? { things } : {}), plants, ...(waiting.length ? { waiting } : {}) };
}

// Between a garden's plant (feet, degrees) and the scene's plant (inches, radians; see yard/field.js).
export const toScene = (p) => ({ plant: p.plant, x: p.x_ft * FT, z: p.z_ft * FT, seed: p.seed, yaw: (p.yaw_deg * Math.PI) / 180 });
export const fromScene = (p) => ({ plant: p.plant, x_ft: r2(p.x / FT), z_ft: r2(p.z / FT), seed: p.seed, yaw_deg: Math.round((p.yaw * 180) / Math.PI) });

// The seed is a plant's identity: its shape and its calendar come from it, so it never changes.
export const nextSeed = (g) => [...g.plants, ...(g.waiting || [])].reduce((m, p) => Math.max(m, p.seed), 0) + 1;

// The nearest plant within reach_ft of a point, or null.
export function plantNear(g, x_ft, z_ft, reach_ft) {
  let best = null, d = reach_ft;
  for (const p of g.plants) {
    const e = Math.hypot(p.x_ft - x_ft, p.z_ft - z_ft);
    if (e <= d) { best = p; d = e; }
  }
  return best;
}

// The plants that stand closer to a spot than the mean of the two garden spacings.
// spacing(id) gives a species' spacing in inches. `skip` is a plant to leave out (the one that moves).
export function tooClose(g, id, x_ft, z_ft, spacing, skip = null) {
  return g.plants.filter((p) => p !== skip
    && Math.hypot(p.x_ft - x_ft, p.z_ft - z_ft) * FT < (spacing(id) + spacing(p.plant)) / 2 - 0.01);
}

// The seeds of the plants in a rectangle (two opposite corners, feet).
export function inBox(g, a, b) {
  const box = { x0_ft: Math.min(a.x, b.x), x1_ft: Math.max(a.x, b.x), z0_ft: Math.min(a.z, b.z), z1_ft: Math.max(a.z, b.z) };
  return g.plants.filter((p) => inBed(box, p.x_ft, p.z_ft)).map((p) => p.seed);
}

// The drift that a plant is in: the seeds of the plants of its species that connect to it, each
// at most `reach` garden spacings from the next one.
export function driftOf(g, seed, spacing, reach = 1.6) {
  const first = g.plants.find((p) => p.seed === seed);
  if (!first) return [];
  const far = (spacing(first.plant) * reach) / FT, left = new Set(g.plants.filter((p) => p.plant === first.plant)), found = [first];
  left.delete(first);
  for (const a of found) for (const b of left) if (Math.hypot(a.x_ft - b.x_ft, a.z_ft - b.z_ft) <= far) { left.delete(b); found.push(b); }
  return found.map((p) => p.seed);
}

// Undo and redo, as whole copies of the garden. A garden is small, so copies are cheap.
export class History {
  constructor(g) { this.done = [JSON.stringify(g)]; this.undone = []; }
  save(g) {
    const s = JSON.stringify(g);
    if (s === this.done.at(-1)) return false;
    this.done.push(s);
    if (this.done.length > 200) this.done.shift();
    this.undone = [];
    return true;
  }
  undo() { if (this.done.length < 2) return null; this.undone.push(this.done.pop()); return JSON.parse(this.done.at(-1)); }
  redo() { if (!this.undone.length) return null; this.done.push(this.undone.pop()); return JSON.parse(this.done.at(-1)); }
}

// Gardens saved in the browser: { id: garden } under one storage key. The dates and the deleted gardens have their
// own keys, so a garden keeps the format of a garden file.
const KEY = 'plant-simulator-gardens', INFO = 'plant-gardens-info', GONE = 'plant-gardens-deleted', LAST = 'plant-last-garden';
const KEEP_DAYS = 30; // a deleted garden can come back for this long
export class Store {
  constructor(storage, now = Date.now) { Object.assign(this, { storage, now }); }
  read(key) { try { return JSON.parse(this.storage.getItem(key)) || {}; } catch { return {}; } }
  write(key, v) { this.storage.setItem(key, JSON.stringify(v)); }
  all() { return JSON.parse(this.storage.getItem(KEY) || '{}'); }
  get(id) { const a = this.all(); return Object.hasOwn(a, id) ? a[id] : null; }
  put(id, g) { this.write(KEY, { ...this.all(), [id]: g }); this.stamp(id); }
  add(g) { const id = this.newId(g.name); this.put(id, g); return id; }
  // The date is a help, not the garden: a full storage must not stop a save that worked.
  stamp(id) { try { this.write(INFO, { ...this.read(INFO), [id]: { changed: this.now() } }); } catch { /* no date */ } }
  // The gardens, the last changed one first. One that was saved before there were dates has none.
  list() {
    const info = this.read(INFO);
    return Object.entries(this.all()).map(([id, g]) => ({ id, g, changed: info[id]?.changed ?? 0 })).sort((a, b) => b.changed - a.changed || a.g.name.localeCompare(b.g.name));
  }
  remove(id) {
    const a = this.all(), g = a[id];
    if (!g) return;
    this.write(GONE, { ...this.kept(), [id]: { g, at: this.now(), changed: this.read(INFO)[id]?.changed } });
    delete a[id];
    this.write(KEY, a);
  }
  kept() { return Object.fromEntries(Object.entries(this.read(GONE)).filter(([, x]) => this.now() - x.at < KEEP_DAYS * 864e5)); }
  removed() { return Object.entries(this.kept()).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.at - a.at); }
  restore(id) {
    const gone = this.kept(), x = gone[id];
    if (!x) return null;
    const to = this.get(id) ? this.newId(x.g.name) : id;
    this.write(KEY, { ...this.all(), [to]: x.g });
    if (x.changed) this.write(INFO, { ...this.read(INFO), [to]: { changed: x.changed } });
    delete gone[id];
    this.write(GONE, gone);
    return x.g;
  }
  // The garden that was open last. If it is gone, the one that changed last.
  last() { const id = this.storage.getItem(LAST); return id && this.get(id) ? id : this.list()[0]?.id ?? null; }
  opened(id) { try { this.storage.setItem(LAST, id); } catch { /* the next visit starts at an example */ } }
  newId(name) {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'garden', a = { ...this.kept(), ...this.all() };
    let id = base;
    for (let n = 2; Object.hasOwn(a, id); n++) id = `${base}-${n}`;
    return id;
  }
  // A name that no other garden has: "My garden", "My garden 2", ...
  newName(name) {
    const names = new Set(Object.values(this.all()).map((g) => g.name));
    let out = name;
    for (let n = 2; names.has(out); n++) out = `${name} ${n}`;
    return out;
  }
}
