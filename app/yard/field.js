// The plants of a garden, in the scene. Each plant keeps its own merged meshes for its current
// stage, and rebuilds only when its stage changes. A stage is plantState() with its values rounded
// (see stageOf), so most day steps change few plants. Plants are drawn in chunks of nearby plants:
// a chunk's plants merge into a few meshes (few draw calls), and a changed plant re-merges only its
// chunk. While the season plays, this work spreads over frames, so the camera stays smooth.
import * as THREE from 'three';
import { makeRng } from '../parts.js';
import { withSizes } from '../species.js';
import { plantCalendar, plantState } from '../season.js';
import { mergeByMaterial, disposeMerged } from './merge.js';

const CELL = 72; // Chunk size, inches: about 12 plants at usual garden spacing.
const HIDDEN_WEIGHT = 0.2; // Chunks out of view wait longer than chunks in view.
const round = (v, step) => Math.round(v / step) * step;

// step: how fine the stages are. The season plays with larger steps (0.2), which need about 40% fewer rebuilds.
export function stageOf(cal, day, age, step = 0.1) {
  const st = plantState(cal, day, age);
  return { ...st, leafGrow: round(st.leafGrow, step), fall: round(st.fall, step), stemGrow: round(st.stemGrow, step),
    head: round(st.head, step), oldDecay: round(st.oldDecay, 0.2), winter: round(st.winter, 0.2), maturity: round(st.maturity, 0.05), lastMaturity: round(st.lastMaturity, 0.05) };
}

export class PlantField {
  // species: id -> { mod, P, plant } from loadSpecies. soilAt(x, z): the ground height at a point.
  constructor(parent, { species, sizes, dieOff = false, seed = 1, soilAt = () => 0 }) {
    Object.assign(this, { parent, species, dieOff, seed, soilAt, day: 0, age: 1, step: 0.1 });
    this.spots = new Set();
    this.chunks = new Map();
    this.pending = new Set();
    this.retiredLooks = [];
    this.merges = 0; // Counts scene changes, so the caller knows when to redraw shadows.
    this.sizes = sizes;
    for (const sp of Object.values(species)) this.prepare(sp);
  }

  // sp.baseP is the look file; sp.P is the look for the size mode (see withSizes in species.js).
  prepare(sp) {
    sp.baseP ??= sp.P;
    sp.P = withSizes(sp.baseP, this.sizes);
    sp.looks = sp.mod.sharedLooks(sp.P, this.seed);
  }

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
    s.cal.dieOff = this.dieOff;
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
    s.chunk.dirty = true;
  }

  leave(s) {
    s.chunk.spots.delete(s);
    s.chunk.dirty = true;
  }

  place(s) {
    s.group.position.set(s.x, this.soilAt(s.x, s.z), s.z);
    s.group.rotation.y = s.yaw;
  }

  setSizes(sizes) {
    this.sizes = sizes;
    // The old looks stay until no plant uses them, then they are disposed.
    for (const sp of Object.values(this.species)) {
      this.retiredLooks.push(sp.looks);
      this.prepare(sp);
    }
    for (const s of this.spots) s.key = null;
    this.setTime(this.day, this.age);
  }

  // Whether plants die at the end of their life (see lifeYears in season.js).
  setDieOff(on) {
    this.dieOff = on;
    for (const s of this.spots) s.cal.dieOff = on;
    this.setTime(this.day, this.age);
  }

  // Find the plants whose stage differs from what they show.
  setTime(day, age) {
    Object.assign(this, { day, age });
    for (const s of this.spots) this.check(s);
  }

  check(s) {
    const st = stageOf(s.cal, this.day, this.ageOf(s), this.step), key = JSON.stringify(st);
    if (key === s.key) { this.pending.delete(s); s.since = null; return; }
    s.next = st;
    s.nextKey = key;
    s.since ??= this.day; // the day the plant fell behind, for speed checks
    this.pending.add(s);
  }

  rebuild(s) {
    if (s.group) disposeMerged(s.group);
    s.group = null;
    if (!s.next.gone) {
      const holder = new THREE.Group();
      holder.add(s.sp.mod.buildPlant(s.sp.P, s.sp.plant, s.seed, s.sp.looks, s.next).root);
      s.group = mergeByMaterial(holder);
      this.place(s);
    }
    s.key = s.nextKey;
    s.since = null;
    this.pending.delete(s);
    s.chunk.dirty = true;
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
    if (!this.busy) { this.retiredLooks.forEach(disposeLooks); this.retiredLooks = []; }
    return performance.now() - t0;
  }
}

function disposeLooks(looks) {
  for (const v of Object.values(looks)) {
    if (!v || typeof v !== 'object') continue;
    if (v.isMaterial) { for (const t of Object.values(v)) if (t && t.isTexture) t.dispose(); v.dispose(); }
    else if (v.isTexture || v.isBufferGeometry) v.dispose();
  }
}
