// The plants of a garden, in the scene. Each plant keeps its own merged meshes for its current
// stage, and rebuilds only when its stage changes. A stage is plantState() with its values rounded
// (see stageOf), so most day steps change few plants. Plants are drawn in chunks of nearby plants:
// a chunk's plants merge into a few meshes (few draw calls), and a changed plant re-merges only its
// chunk. While the season plays, this work spreads over frames, so the camera stays smooth.
import * as THREE from 'three';
import { makeRng } from '../parts.js';
import { plantCalendar, plantState } from '../season.js';
import { mergeByMaterial, disposeMerged } from './merge.js';
import { sizeAt, supportOf, reachOf } from '../footprint.js';
import { habitOf, stepOf, STEPS } from '../habit.js';

const CELL = 72; // Chunk size, inches: about 12 plants at usual garden spacing.
const HIDDEN_WEIGHT = 0.2; // Chunks out of view wait longer than chunks in view.
const round = (v, step) => Math.round(v / step) * step;

// step: how fine the stages are. The season plays with larger steps (0.2), which need about 40% fewer rebuilds.
export function stageOf(cal, day, age, step = 0.1) {
  const st = plantState(cal, day, age);
  return { ...st, leafGrow: round(st.leafGrow, step), fall: round(st.fall, step), stemGrow: round(st.stemGrow, step),
    head: round(st.head, step), oldDecay: round(st.oldDecay, 0.2), winter: round(st.winter, 0.2), maturity: round(st.maturity, 0.05), lastMaturity: round(st.lastMaturity, 0.05) };
}

// Whether a plant that showed `a` on the last days of a year still looks so in state b, early in the next year.
// The audit (year-end change) checks that each model draws the same on both sides of New Year's night.
export function isAsleep(a, b) {
  return !!a.dead && !!b.dead && !a.gone && !b.gone && a.winter === b.winter && !b.leafGrow && a.support === b.support && JSON.stringify(a.reach) === JSON.stringify(b.reach)
    && a.bloomYear === b.oldBloomYear && a.maturity === b.lastMaturity;
}

export class PlantField {
  // species: id -> { mod, P, plant } from loadSpecies. soilAt(x, z): the ground height at a point.
  // sizes: id -> its rows in footprints.json. Without them, no plant leans on another.
  constructor(parent, { species, sizes = {}, dieOff = false, seed = 1, soilAt = () => 0 }) {
    Object.assign(this, { parent, species, sizes, dieOff, seed, soilAt, day: 0, age: 1, step: 0.1 });
    this.fates = null; // seed -> { last, vigor } from growth.js, when the garden grows
    this.spots = new Set();
    this.chunks = new Map();
    this.pending = new Set();
    this.merges = 0; // Counts scene changes, so the caller knows when to redraw shadows.
    for (const sp of Object.values(species)) this.prepare(sp);
  }

  prepare(sp) { sp.looks = sp.mod.sharedLooks(sp.P, this.seed); }

  addSpecies(id, sp) {
    if (this.species[id]) return;
    this.species[id] = sp;
    this.prepare(sp);
  }

  // A plant is { plant: species id, x, z (inches, in the site's frame), seed, yaw (radians), born }.
  // born: the garden year of its first spring, for a seedling (default 1).
  // Each plant has its own calendar (see season.js), so plants reach each stage on different days.
  add(plant) {
    const sp = this.species[plant.plant];
    const s = { ...plant, sp, cal: this.calendar(plant.plant, plant.seed), key: null, group: null };
    s.ownYears = s.cal.lifeYears;
    this.setFate(s);
    this.spots.add(s);
    this.join(s);
    this.check(s);
    return s;
  }

  calendar(id, seed) {
    const sp = this.species[id];
    return plantCalendar(sp.plant, sp.P.season, makeRng(seed * 7 + 3));
  }

  // A plant's own age in the garden's year (0 or less: not there yet), and whether it lives in that year.
  ageOf(s, year = this.age) { return year - (s.born ?? 1) + 1; }
  lives(s, year = this.age) { return this.ageOf(s, year) >= 1 && (!this.dieOff || this.ageOf(s, year) <= s.cal.lifeYears); }

  remove(s) {
    this.leave(s);
    this.spots.delete(s);
    this.pending.delete(s);
    if (s.group) disposeMerged(s.group);
    s.group = null;
  }

  move(s, x, z) {
    this.leave(s);
    Object.assign(s, { x, z });
    this.join(s);
    if (s.group) this.place(s);
  }

  join(s) {
    const key = `${Math.floor(s.x / CELL)},${Math.floor(s.z / CELL)}`;
    if (!this.chunks.has(key)) this.chunks.set(key, { spots: new Set(), dirty: false, mesh: null, wait: 0, box: new THREE.Box3() });
    s.chunk = this.chunks.get(key);
    s.chunk.spots.add(s);
    if (s.group) s.chunk.dirty = true; // a plant with nothing to draw changes no mesh
  }

  leave(s) {
    s.chunk.spots.delete(s);
    if (s.group) s.chunk.dirty = true;
  }

  place(s) {
    const g = s.group, r = s.reach;
    g.position.set(s.x, this.soilAt(s.x, s.z), s.z);
    g.rotation.y = s.yaw;
    if (!r) return;
    // The lean is a slant of the whole plant: each part moves sideways by its height, so the base stays on its spot.
    g.matrixAutoUpdate = false;
    g.matrix.makeRotationY(s.yaw).scale(new THREE.Vector3(r.thin, r.tall, r.thin));
    g.matrix.premultiply(new THREE.Matrix4().set(1, r.x, 0, 0, 0, 1, 0, 0, 0, r.z, 1, 0, 0, 0, 0, 1)).setPosition(g.position);
  }

  // Whether plants die at the end of their life (see lifeYears in season.js), and what crowding does to them (see growth.js).
  // Call it before the plants of a new growth plan come in, and then setTime().
  setFates(dieOff, fates) {
    Object.assign(this, { dieOff, fates });
    for (const s of this.spots) this.setFate(s);
  }
  setFate(s) {
    const fate = this.fates?.get(s.seed);
    s.cal.dieOff = this.dieOff;
    s.cal.lifeYears = Math.min(s.ownYears, fate ? fate.last - (s.born ?? 1) + 1 : Infinity);
    s.vigor = fate?.vigor ?? null;
  }
  vigorOf(s, year) { return s.vigor?.[year] ?? s.vigor?.at(-1) ?? 1; }

  // How well its neighbors hold up each plant, and how it reaches for the light, in a year of the garden. The plants touch their neighbors in the same way for the whole year.
  // Last year's stems keep last year's form until the new shoots come up.
  leanOnNeighbors(year) {
    const all = [...this.spots].filter((s) => this.sizes[s.plant] && this.lives(s, year)), cells = new Map(), CELL_IN = 60;
    // The next year asks for this year again.
    const key = `${year}|` + all.map((s) => `${s.seed},${s.x},${s.z},${this.vigorOf(s, year)}`).join(';'), known = this.leans?.find((l) => l.key === key);
    if (known) return known.steps;
    const at = (x, z) => `${Math.floor(x / CELL_IN)},${Math.floor(z / CELL_IN)}`;
    const with_ = all.map((s) => ({ s, x: s.x, z: s.z, size: sizeAt(this.sizes[s.plant], s.cal.annual ? 1 : this.ageOf(s, year), this.vigorOf(s, year)) }));
    for (const o of with_) { const k = at(o.x, o.z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o); }
    const steps = new Map();
    for (const o of with_) {
      const near = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cells.get(at(o.x + i * CELL_IN, o.z + j * CELL_IN)) ?? []) if (q !== o) near.push({ size: q.size, x: q.x - o.x, z: q.z - o.z });
      steps.set(o.s, { support: stepOf(supportOf(o.size, near)), ...(o.s.sp.P.season.age_limit ? {} : { reach: reachOf(o.size, near) }) });
    }
    this.leans = [{ key, steps }, ...(this.leans ?? [])].slice(0, 2);
    return steps;
  }

  // Find the plants whose stage differs from what they show.
  setTime(day, age) {
    Object.assign(this, { day, age });
    this.settle();
    for (const s of this.spots) this.check(s);
  }

  // Find the supports again when a plant, a place or the year changed. A drag in the editor calls this once, at its end.
  settle() {
    const key = `${this.age}|${this.dieOff}|` + [...this.spots].map((s) => `${s.seed},${Math.round(s.x)},${Math.round(s.z)},${s.cal.lifeYears}`).join(';');
    if (key === this.settled) return;
    this.settled = key;
    const now = this.leanOnNeighbors(this.age), before = this.age > 1 ? this.leanOnNeighbors(this.age - 1) : now;
    for (const s of this.spots) s.form = [before.get(s) ?? now.get(s) ?? {}, now.get(s) ?? before.get(s) ?? {}];
  }

  check(s) {
    const st = stageOf(s.cal, this.day, this.ageOf(s), this.step);
    // A crowded plant is smaller and has fewer stems. Its old stems are from last year.
    const v = this.vigorOf(s, this.age), old = this.vigorOf(s, this.age - 1), fifth = (x) => round(x, 0.05);
    if (v < 0.95) Object.assign(st, { maturity: fifth(st.maturity * v), bloomYear: st.bloomYear && Math.max(1, Math.round(st.bloomYear * v)) });
    if (old < 0.95) Object.assign(st, { lastMaturity: fifth(st.lastMaturity * old), oldBloomYear: st.oldBloomYear && Math.max(1, Math.round(st.oldBloomYear * old)) });
    if (s.form) Object.assign(st, s.form[this.day < s.cal.emerge ? 0 : 1]);
    const key = JSON.stringify(st);
    // On New Year's night the numbers of the year move on (this year's stems are last year's), but a dormant plant looks the same.
    if (s.key !== null && key !== s.key && this.age === s.year + 1 && s.key === s.nextKey && isAsleep(s.next, st)) { s.key = s.nextKey = key; s.next = st; }
    s.year = this.age;
    if (key === s.key) { this.pending.delete(s); s.since = null; return; }
    s.next = st;
    s.nextKey = key;
    s.since ??= this.day; // the day the plant fell behind, for speed checks
    this.pending.add(s);
  }

  rebuild(s) {
    const had = !!s.group;
    if (s.group) disposeMerged(s.group);
    s.group = null;
    if (!s.next.gone) {
      const holder = new THREE.Group();
      holder.add(s.sp.mod.buildPlant(habitOf(s.sp.P, s.next.support ?? STEPS / 2), s.sp.plant, s.seed, s.sp.looks, s.next).root);
      s.group = mergeByMaterial(holder);
      s.reach = s.next.reach;
      this.place(s);
    }
    s.key = s.nextKey;
    s.since = null;
    this.pending.delete(s);
    if (had || s.group) s.chunk.dirty = true;
  }

  merge(c) {
    if (c.mesh) { this.parent.remove(c.mesh); disposeMerged(c.mesh); }
    c.mesh = null;
    const holder = new THREE.Group();
    for (const s of c.spots) if (s.group) holder.add(s.group);
    if (holder.children.length) {
      c.mesh = mergeByMaterial(holder);
      this.parent.add(c.mesh);
      c.mesh.updateMatrixWorld(true);
      c.box.setFromObject(c.mesh);
      for (const s of c.spots) if (s.group) holder.remove(s.group);
    }
    c.dirty = false;
    this.merges++;
  }

  // The plant that a ray hits first, or null. The plants of a chunk are one mesh, so take the plant nearest to the hit.
  plantAt(ray) {
    let best = null;
    for (const c of this.chunks.values()) {
      if (!c.mesh || !ray.ray.intersectsBox(c.box)) continue;
      const hit = ray.intersectObject(c.mesh, true)[0];
      if (hit && (!best || hit.distance < best.hit.distance)) best = { hit, c };
    }
    if (!best) return null;
    const p = this.parent.worldToLocal(best.hit.point.clone()), far = (s) => Math.hypot(s.x - p.x, s.z - p.z);
    return [...best.c.spots].filter((s) => s.group).reduce((a, s) => (!a || far(s) < far(a) ? s : a), null);
  }

  get busy() {
    if (this.pending.size) return true;
    for (const c of this.chunks.values()) if (c.dirty) return true;
    return false;
  }

  // Do pending plant work, one chunk at a time, until the time budget (ms) is used. Chunks that the
  // camera sees go first, but a chunk out of view gains priority as it waits. Returns the time used.
  work(budget, camera) {
    const t0 = performance.now();
    if (!this.busy) return 0;
    const waiting = new Map();
    for (const s of this.pending) {
      if (!waiting.has(s.chunk)) waiting.set(s.chunk, []);
      waiting.get(s.chunk).push(s);
    }
    const frustum = camera && new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const queue = [];
    for (const c of this.chunks.values()) {
      if (!waiting.has(c) && !c.dirty) { c.wait = 0; continue; }
      c.wait++;
      const seen = !frustum || !c.mesh || frustum.intersectsBox(c.box);
      queue.push({ c, rank: c.wait * (seen ? 1 : HIDDEN_WEIGHT) });
    }
    queue.sort((a, b) => b.rank - a.rank);
    const late = () => performance.now() - t0 >= budget;
    for (const { c } of queue) {
      for (const s of waiting.get(c) || []) {
        if (late()) return performance.now() - t0;
        this.rebuild(s);
      }
      if (late()) return performance.now() - t0;
      if (c.dirty) this.merge(c);
      c.wait = 0;
    }
    return performance.now() - t0;
  }
}
