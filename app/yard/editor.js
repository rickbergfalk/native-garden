// The garden editor: place, move and delete plants, draw, fill and delete beds, and add other things (see ../things.js).
// It changes the garden object (see garden.js) and calls back; main.js puts the change in the scene.
import * as THREE from 'three';
import { FT } from './site.js';
import { SOILS, MOISTURES, unsuited } from '../soil.js';
import { fillBed, spacingOf } from './planting.js';
import { paintStroke } from '../layout.js';
import { Click, click, touch } from '../phone.js';
import { SHAPES, outlineOf, pointsOf, middleOfSide, areaOf, roomOf, fitBed, reshape, resize, turnBed, turnSpot, traced } from '../shape.js';
import { Handles } from './handles.js';
import { groupOf, startOf, nameOf, boxOf, edgeOf, thingAt, coverAt, shifted, handlesOf, pulled, doorOf, doorTo, outOf, joined, isJoined, joinedTo, carried } from '../things.js';
import { kindRow, kindHint, thingPanel, sizeText } from './thing-panel.js';
import { nextSeed, inBed, inBox, driftOf, plantNear, tooClose, toScene, fromScene } from '../garden.js';

// How "Add plants" works: a click for one plant, or a drag that paints a drift with a brush (width in feet; 0 is a row).
const BRUSHES = [[null, 'One plant'], [0, 'Row'], [3, '3 ft'], [5, '5 ft'], [8, '8 ft']];
const TAP_BED = [10, 6]; // the bed that a tap makes: width and depth in feet
const half = (v) => Math.round(v * 2) / 2; // beds snap to half a foot
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;
const sizeOf = (b) => `${r1(b.x1_ft - b.x0_ft)} × ${r1(b.z1_ft - b.z0_ft)} ft`;
const HEIGHT = 4; // inches above the lawn, for the marks on the ground
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// ctx: site, cameras, dom (the canvas), panel (an element), index (species cards), dataOf(id),
// ensure(id) (loads a species), bedSun(bed) (its share of each sun class), pick(options) (opens the plant guide, see picker.js), garden() (the current garden), changed(done) (show the change;
// done = true when the step is complete and goes to the undo list), undo(), redo(), finish() (leave the editor),
// onLook(thing) (show this thing from its front; null: the plan again).
export class Editor {
  constructor(ctx) {
    Object.assign(this, ctx);
    this.on = false;
    this.tool = 'select';
    this.species = Object.keys(this.index)[0];
    this.brush = null; // see BRUSHES
    this.chosen = new Set(); // the seeds of the selected plants
    this.bed = null; // the index of the selected bed
    this.thing = null; // or the index of the selected thing that is not a plant
    this.kind = 'house'; // the kind of a new thing
    this.point = null; // the index of its selected point
    this.shaping = false; // the handles show on a bed with plants (an empty bed always has them)
    this.shape = 'rectangle'; // the shape of a new bed (see SHAPES), or 'freehand': the user draws its edge
    this.fillWith = null; // the species for a bed fill; null until the user chooses (see mix)
    this.drag = null;
    this.at = null;
    this.marks = new THREE.Group();
    this.marks.visible = false;
    this.site.add(this.marks);
    this.rings = new Map(); // ring shapes, by species
    this.ghost = this.mark(new THREE.BufferGeometry(), '#ffffff');
    this.ghost.visible = false;
    this.site.add(this.ghost);
    this.rect = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#6e5a43', transparent: true, opacity: 0.5, depthTest: false }));
    this.rect.visible = false;
    this.site.add(this.rect);
    this.handles = new Handles(this.site, this.cameras);
    this.line = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }));
    this.line.renderOrder = 10;
    this.line.frustumCulled = this.line.visible = false;
    this.site.add(this.line);
    // Capture, so a drag of a plant does not also move the camera.
    addEventListener('pointerdown', (e) => this.down(e), true);
    addEventListener('pointermove', (e) => this.moved(e));
    addEventListener('pointerup', (e) => this.up(e));
    addEventListener('pointercancel', (e) => { if (e.pointerId === this.drag?.pointer) this.cancel(); });
    addEventListener('keydown', (e) => this.key(e));
  }

  mark(geometry, color) {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false }));
    m.renderOrder = 10;
    return m;
  }

  spacing = (id) => spacingOf(this.dataOf(id));

  // A ring as wide as the species' garden spacing. The line has a limit, so that a tree's ring is not a wall.
  ringOf(id) {
    if (!this.rings.has(id)) {
      const r = this.spacing(id) / 2;
      this.rings.set(id, new THREE.RingGeometry(r - Math.min(r * 0.14, 2.5), r, r > 40 ? 96 : 40).rotateX(-Math.PI / 2));
    }
    return this.rings.get(id);
  }

  setOn(on) {
    this.near = false;
    this.on = on;
    this.marks.visible = on;
    this.ghost.visible = false;
    this.handles.group.visible = on;
    this.panel.style.display = on ? 'block' : 'none';
    if (on) this.refresh();
  }

  async setSpecies(id) {
    this.tool = 'plant';
    this.clear();
    this.species = id;
    this.drawMarks();
    this.drawPanel();
    await this.ensure(id);
    this.drawPanel();
  }

  clear() { this.chosen = new Set(); this.selectBed(null); }

  things() { return this.garden().things ?? []; }

  others(t) { return this.things().filter((o) => o !== t); }
  // A house takes the porch and the garage at its walls along. list: [[thing, how it was], ...].
  carry(was, now, list) { for (const [t, old] of list) Object.assign(t, carried(was, now, old)); }
  // A new porch or garage at a house starts with the colors of the house.
  likeHouse(t) {
    const h = this.things().find((o) => isJoined(t, [o]));
    return h ? { ...t, ...Object.fromEntries(['siding', 'wall', 'roof_color'].filter((k) => k in t).map((k) => [k, h[k]])) } : t;
  }
  // Give the selected thing (not an area) another form.
  setThing(t) {
    const list = this.things(), was = list[this.thing], top = this.panel.scrollTop, others = this.others(was);
    if (t.kind === 'house') this.carry(was, t, joinedTo(was, others).map((o) => [o, { ...o }]));
    list[this.thing] = isJoined(was, others) ? joined(t, others, { near: 60, ends: false }) : t;
    this.commit();
    this.panel.scrollTop = top;
  }
  selectThing(i) { this.chosen = new Set(); this.selectBed(null); this.thing = i; }

  // What has the handles of a bed: the selected bed, or ground such as paving.
  area() { const t = this.things()[this.thing]; return this.garden().beds[this.bed] ?? (t && groupOf(t.kind) === 'ground' ? t : undefined); }

  // A look at the selected thing from its front, to choose how it looks. Any other step goes back to the plan.
  look(on) {
    if (on === !!this.near) return;
    this.near = on;
    this.onLook(on ? this.things()[this.thing] : null);
  }

  selectBed(i) { this.look(false); this.thing = null; if (i !== this.bed || i == null) { this.point = null; this.shaping = false; } this.bed = i; }

  // The handles would cover the plants of a bed, so there the user asks for them.
  hasHandles() {
    const g = this.garden(), b = g.beds[this.bed];
    if (this.on && this.tool === 'select' && this.thing != null) return !this.near;
    return this.on && this.tool === 'select' && !!b && (this.shaping || !g.plants.some((p) => inBed(b, p.x_ft, p.z_ft)));
  }

  // The species of a bed fill: the user's choice, or else the species that the garden already has.
  mix() { return this.fillWith ?? new Set(this.garden().plants.map((p) => p.plant)); }

  async choosePlant() {
    const id = await this.pick({ mode: 'one', id: this.species, title: 'Choose a plant' });
    if (id) await this.setSpecies(id);
  }

  async chooseMix() {
    const b = this.garden().beds[this.bed];
    const ids = await this.pick({ mode: 'many', picked: this.mix(), title: 'Choose a mix for the bed', ...(b?.soil || b?.moisture ? { chosen: Object.fromEntries(['soil', 'moisture'].filter((k) => b[k]).map((k) => [k, new Set([b[k]])])) } : {}) });
    if (ids) this.useMix(ids);
  }

  // An empty bed gets the plants at once. In a bed with plants, the user decides (see the fill button).
  async useMix(ids) {
    const g = this.garden(), b = g.beds[this.bed];
    this.fillWith = ids;
    if (b && ids.size && !g.plants.some((p) => inBed(b, p.x_ft, p.z_ft))) await this.fill();
    else this.drawPanel();
  }

  async suggest() {
    const b = this.garden().beds[this.bed];
    const have = [...new Set(this.garden().plants.filter((p) => inBed(b, p.x_ft, p.z_ft)).map((p) => p.plant))];
    const ids = await this.pick({ mode: 'many', title: `Plants for "${b.name}"`, bed: { sun: this.bedSun(b), room_in: roomOf(b) * FT, area_in2: areaOf(b) * FT * FT, have, soil: b.soil, moisture: b.moisture } });
    if (ids) this.useMix(ids);
  }

  setTool(tool) {
    this.look(false);
    this.tool = tool;
    this.ghost.visible = false;
    if (tool === 'bed' || tool === 'thing') this.clear();
    if (tool === 'thing') this.shape = 'rectangle';
    if (tool === 'plant') this.setSpecies(this.species);
    else this.refresh();
  }

  // The point on the ground under the pointer, in feet in the site's frame, or null.
  ground(e) {
    const r = this.dom.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.cameras.current);
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!p) return null;
    this.site.worldToLocal(p);
    return { x: p.x / FT, z: p.z / FT };
  }

  down(e) {
    if (!this.on || !e.isTrusted || e.target !== this.dom || e.button !== 0) return;
    if (this.drag) { if (e.pointerType === 'touch' && e.pointerId !== this.drag.pointer) this.giveToCamera(); return; }
    this.start(e);
    if (this.drag) Object.assign(this.drag, { pointer: e.pointerId, touch: e.pointerType === 'touch', cx: e.clientX, cy: e.clientY });
  }

  // A second finger means "move the view": take back what the first finger did, and let the camera have both.
  giveToCamera() {
    const d = this.drag, g = this.garden();
    this.drag = null;
    this.rect.visible = this.line.visible = this.ghost.visible = false;
    if (d.kind === 'plants') for (const { q, x, z } of d.from) Object.assign(q, { x_ft: x, z_ft: z });
    else if (d.kind === 'paint') g.plants = g.plants.filter((p) => p.seed < d.seed);
    else if (d.kind === 'box') this.chosen = d.before;
    else if (d.kind === 'handle') this.restore(d);
    this.changed(false);
    this.refresh();
    // For a click, the camera got the first finger already.
    if (d.kind !== 'click') this.dom.dispatchEvent(new PointerEvent('pointerdown', { pointerId: d.pointer, pointerType: 'touch', isPrimary: true, clientX: d.cx, clientY: d.cy, button: 0, buttons: 1 }));
  }

  // How far from a plant's center a press still counts, in feet: at least a finger's width (22 px) on a touch screen.
  reach(e, at) {
    if (e.pointerType !== 'touch') return 0.8;
    const side = this.ground({ clientX: e.clientX + 22, clientY: e.clientY });
    return Math.max(0.8, side ? Math.hypot(side.x - at.x, side.z - at.z) : 0);
  }

  start(e) {
    if (this.near) return; // here the pointer only moves the view
    if (document.activeElement !== document.body) document.activeElement?.blur();
    const at = this.ground(e), g = this.garden();
    if (!at) return;
    // A handle of the selected bed comes before the plants under it.
    const h = this.handles.at(e, this.dom);
    if (h) {
      e.stopPropagation();
      const t = this.things()[this.thing], b = t ?? g.beds[this.bed], mine = t ? [] : g.plants.filter((p) => inBed(b, p.x_ft, p.z_ft)).map((q) => ({ q, x: q.x_ft, z: q.z_ft }));
      this.drag = { kind: 'handle', h, at, bed: b, was: { ...b }, mine, carry: t?.kind === 'house' ? joinedTo(t, this.things()).map((o) => [o, { ...o }]) : [], x: e.clientX, y: e.clientY, moved: false };
      return;
    }
    if (this.tool === 'plant' && this.brush != null) {
      e.stopPropagation(); // a drag paints, so it must not move the view
      if (!this.dataOf(this.species)) return;
      this.drag = { kind: 'paint', at, id: this.species, seed: nextSeed(g), n: 0 };
      this.paint(at);
      return;
    }
    if (this.tool === 'plant') { this.drag = { kind: 'click', x: e.clientX, y: e.clientY }; return; }
    const group = this.tool === 'thing' ? groupOf(this.kind) : null;
    if (group === 'tree') { this.drag = { kind: 'click', x: e.clientX, y: e.clientY }; return; }
    if (group === 'fence') { e.stopPropagation(); this.drag = { kind: 'fence', from: [half(at.x), half(at.z)], to: [at.x, at.z], x: e.clientX, y: e.clientY }; return; }
    if (this.tool === 'bed' || group) {
      e.stopPropagation();
      if (this.shape === 'freehand' && group !== 'building') { this.drag = { kind: 'trace', line: [[at.x, at.z]] }; return; }
      this.drag = { kind: 'bed', from: at, to: at, x: e.clientX, y: e.clientY };
      return;
    }
    // The group tool draws a box, also from a spot on a plant. Only a selected plant can start a move.
    // Without a drag, it adds one plant to the group or takes it out (see up).
    const near = plantNear(g, at.x, at.z, this.reach(e, at)), p = this.tool === 'group' && !this.chosen.has(near?.seed) ? null : near;
    if (p) {
      e.stopPropagation();
      this.selectBed(null);
      // A pointer event does not count clicks, so find the double click here.
      const twice = this.last?.seed === p.seed && e.timeStamp - this.last.time < 400;
      this.last = { seed: p.seed, time: e.timeStamp };
      if (e.shiftKey) { if (!this.chosen.delete(p.seed)) this.chosen.add(p.seed); }
      else if (twice) this.chosen = new Set(driftOf(g, p.seed, this.spacing));
      else if (!this.chosen.has(p.seed)) this.chosen = new Set([p.seed]);
      // A drag moves all selected plants. A click on one of several selects only that one (see up).
      if (this.chosen.has(p.seed)) {
        const from = g.plants.filter((q) => this.chosen.has(q.seed)).map((q) => ({ q, x: q.x_ft, z: q.z_ft }));
        this.drag = { kind: 'plants', from, at, only: e.shiftKey || twice ? null : p.seed, group: this.tool === 'group' && !e.shiftKey, x: e.clientX, y: e.clientY, moved: false };
      }
    } else if (this.tool === 'group' || e.shiftKey) {
      e.stopPropagation();
      this.selectBed(null);
      const before = new Set(this.chosen);
      // A finger has no Shift key, so there a new box always adds.
      if (!e.shiftKey && e.pointerType !== 'touch') this.chosen = new Set();
      this.drag = { kind: 'box', from: at, before: new Set(this.chosen), was: before, near: near?.seed, x: e.clientX, y: e.clientY };
    } else {
      this.chosen = new Set();
      // From the top down: a tree or a fence, a bed, then a building or paving.
      const reach = this.reach(e, at), list = this.things(), thin = thingAt(list, at.x, at.z, reach, true), i = g.beds.findIndex((b) => inBed(b, at.x, at.z)), house = coverAt(list, at.x, at.z), t = thin >= 0 ? thin : house >= 0 ? house : i >= 0 ? -1 : thingAt(list, at.x, at.z, reach, false);
      if (t >= 0) this.selectThing(t); else this.selectBed(i < 0 ? null : i);
    }
    this.refresh();
  }

  moved(e) {
    if (!this.on) return;
    const at = this.ground(e), d = this.drag;
    if (!at || (d && e.pointerId !== d.pointer)) return;
    if (d) Object.assign(d, { cx: e.clientX, cy: e.clientY });
    if (d?.kind === 'plants') {
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < (d.touch ? 9 : 4)) return;
      d.moved = true;
      for (const { q, x, z } of d.from) { q.x_ft = x + at.x - d.at.x; q.z_ft = z + at.z - d.at.z; }
      this.changed(false);
      this.drawMarks();
    } else if (d?.kind === 'handle') {
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < (d.touch ? 7 : 3)) return;
      d.moved = true;
      this.dragHandle(d, at);
      this.changed(false);
      this.drawMarks();
      this.title.textContent = d.bed.kind ? `${nameOf(d.bed)}, ${sizeText(d.bed)}` : `Bed, ${sizeOf(d.bed)}`;
    } else if (d?.kind === 'paint') {
      this.paint(at);
    } else if (d?.kind === 'box') {
      this.chosen = new Set([...d.before, ...inBox(this.garden(), d.from, at)]);
      this.showRect({ x0_ft: Math.min(d.from.x, at.x), x1_ft: Math.max(d.from.x, at.x), z0_ft: Math.min(d.from.z, at.z), z1_ft: Math.max(d.from.z, at.z) }, '#ffffff', 0.25);
      this.drawMarks();
      this.hint.textContent = `${this.chosen.size} selected`;
    } else if (d?.kind === 'trace') {
      const [x, z] = d.line.at(-1);
      if (Math.hypot(at.x - x, at.z - z) < 0.1) return;
      d.line.push([at.x, at.z]);
      this.showTrace(d.line);
    } else if (d?.kind === 'fence') {
      d.to = [at.x, at.z];
      this.showTrace([d.from, d.to]);
      this.hint.textContent = `${r1(Math.hypot(at.x - d.from[0], at.z - d.from[1]))} ft`;
    } else if (d?.kind === 'bed') {
      d.to = at;
      const b = this.dragBed(d);
      if (b.x1_ft > b.x0_ft && b.z1_ft > b.z0_ft) this.showRect(b, '#6e5a43', 0.5, this.newShape());
      this.hint.textContent = sizeOf(b);
    }
    // The ring that shows where a new plant goes, or the brush. For a plant: its garden spacing, red when it is too close to another plant.
    this.ghost.visible = this.tool === 'plant' && e.target === this.dom && !!this.dataOf(this.species);
    if (this.ghost.visible) {
      this.ghost.geometry = this.brush ? this.brushRing() : this.ringOf(this.species);
      this.ghost.position.set(at.x * FT, HEIGHT, at.z * FT);
      this.ghost.material.color.set(!this.brush && !d && tooClose(this.garden(), this.species, at.x, at.z, this.spacing).length ? '#ff3b30' : '#ffffff');
    }
  }

  // The shape of a new area. A building is always a rectangle.
  newShape() { return this.tool === 'thing' && groupOf(this.kind) === 'building' ? 'rectangle' : this.shape; }

  showRect(b, color, opacity, shape = 'rectangle') {
    this.rect.visible = true;
    // The shape in a square of 1, which the scale then stretches.
    this.flats ??= new Map();
    if (!this.flats.has(shape)) this.flats.set(shape, new THREE.ShapeGeometry(new THREE.Shape(outlineOf(reshape({ x0_ft: -2, x1_ft: 2, z0_ft: -2, z1_ft: 2 }, shape)).map(([x, z]) => new THREE.Vector2(x / 4, -z / 4)))).rotateX(-Math.PI / 2));
    this.rect.geometry = this.flats.get(shape);
    this.rect.material.color.set(color);
    this.rect.material.opacity = opacity;
    this.rect.scale.set((b.x1_ft - b.x0_ft) * FT, 1, (b.z1_ft - b.z0_ft) * FT);
    this.rect.position.set(((b.x0_ft + b.x1_ft) / 2) * FT, HEIGHT, ((b.z0_ft + b.z1_ft) / 2) * FT);
  }

  // The line under the finger, and the bed that it closes so far.
  showTrace(line) {
    this.line.visible = true;
    this.line.geometry.dispose();
    this.line.geometry = new THREE.BufferGeometry().setFromPoints(line.map(([x, z]) => new THREE.Vector3(x * FT, HEIGHT + 1, z * FT)));
    if (line.length < 3) return;
    this.traceFlat?.dispose();
    this.rect.geometry = this.traceFlat = new THREE.ShapeGeometry(new THREE.Shape(line.map(([x, z]) => new THREE.Vector2(x * FT, -z * FT)))).rotateX(-Math.PI / 2);
    this.rect.material.color.set('#6e5a43');
    this.rect.material.opacity = 0.5;
    this.rect.scale.setScalar(1);
    this.rect.position.set(0, HEIGHT, 0);
    this.rect.visible = true;
  }

  brushRing() {
    const key = `brush ${this.brush}`, r = (this.brush / 2) * FT;
    if (!this.rings.has(key)) this.rings.set(key, new THREE.RingGeometry(r - 1.5, r, 64).rotateX(-Math.PI / 2));
    return this.rings.get(key);
  }

  // Paint from the last point to this one. New plants keep the garden spacing from each other and from all other plants.
  paint(at) {
    const d = this.drag, g = this.garden(), before = d.n;
    paintStroke({ x: d.at.x, y: d.at.z }, { x: at.x, y: at.z }, {
      radius: this.brush / 2, spacing: this.spacing(d.id) / FT, random: Math.random,
      isFree: (x, z) => coverAt(this.things(), x, z) < 0 && !tooClose(g, d.id, x, z, this.spacing).length,
      add: (x, z) => g.plants.push(fromScene({ plant: d.id, x: x * FT, z: z * FT, seed: d.seed + d.n++, yaw: Math.random() * Math.PI * 2 })),
    });
    d.at = at;
    if (d.n > before) { this.changed(false); this.drawMarks(); }
    this.hint.textContent = d.n ? `${d.n} new plant${d.n === 1 ? '' : 's'}` : 'No free space here. Other plants are too close.';
  }

  // One step of a drag on a handle: from the bed at the start of the drag to its form now.
  dragHandle(d, at) {
    const { h, was, bed } = d, dx = half(at.x - d.at.x), dz = half(at.z - d.at.z);
    if (was.kind && groupOf(was.kind) !== 'ground') {
      if (h.kind === 'door') { Object.assign(bed, doorTo(was, at.x, at.z, this.things())); return; }
      const others = this.others(bed), move = h.kind === 'move';
      Object.assign(bed, joined(move ? shifted(was, dx, dz) : pulled(was, h.i, at.x, at.z, others), others, { ends: move }));
      this.carry(was, bed, d.carry);
      return;
    }
    const points = pointsOf(was);
    if (h.kind === 'move') {
      const by = ([x, z, round]) => [r2(x + dx), r2(z + dz), round];
      Object.assign(bed, was.points ? fitBed(was, was.points.map(by)) : { x0_ft: r2(was.x0_ft + dx), x1_ft: r2(was.x1_ft + dx), z0_ft: r2(was.z0_ft + dz), z1_ft: r2(was.z1_ft + dz) });
      for (const { q, x, z } of d.mine) Object.assign(q, { x_ft: r2(x + dx), z_ft: r2(z + dz) });
      return;
    }
    const to = [half(at.x), half(at.z)];
    if (h.kind === 'point' && !was.points) {
      // A rectangle stays a rectangle: the opposite corner holds.
      const [ox, oz] = points[(h.i + 2) % 4], b = { x0_ft: Math.min(ox, to[0]), x1_ft: Math.max(ox, to[0]), z0_ft: Math.min(oz, to[1]), z1_ft: Math.max(oz, to[1]) };
      if (b.x1_ft - b.x0_ft >= 1 && b.z1_ft - b.z0_ft >= 1) Object.assign(bed, b);
      return;
    }
    const next = h.kind === 'add' ? points.toSpliced(h.i + 1, 0, [...to, this.roundBeside(points, h.i)]) : points.with(h.i, [...to, points[h.i][2]]);
    const b = fitBed(was, next); // null when the edge would cross itself: then the last good form stays
    if (b) Object.assign(bed, b);
    this.point = h.kind === 'add' ? h.i + 1 : h.i;
  }

  // A new point is round if a neighbor is.
  roundBeside(points, i) { return points[i][2] || points[(i + 1) % points.length][2]; }

  restore(d) {
    delete d.bed.points;
    Object.assign(d.bed, d.was);
    for (const [t, old] of d.carry) Object.assign(t, old);
    for (const { q, x, z } of d.mine) Object.assign(q, { x_ft: x, z_ft: z });
    this.point = null;
  }

  // Give the selected bed another form. Null means that the form is not possible.
  setBed(b, message = 'That does not work with this shape.') {
    const g = this.garden();
    if (!b) { this.hint.textContent = message; return; }
    if (pointsOf(b).length !== pointsOf(this.area()).length) this.point = null;
    if (this.thing != null) g.things[this.thing] = b; else g.beds[this.bed] = b;
    this.commit();
  }

  turn(deg) {
    const g = this.garden(), b = g.beds[this.bed], next = turnBed(b, deg);
    if (next) for (const p of g.plants) if (inBed(b, p.x_ft, p.z_ft)) [p.x_ft, p.z_ft] = turnSpot(b, deg, p.x_ft, p.z_ft).map(r2);
    this.setBed(next);
  }

  dragBed({ from, to }) {
    const s = half;
    return { x0_ft: s(Math.min(from.x, to.x)), x1_ft: s(Math.max(from.x, to.x)), z0_ft: s(Math.min(from.z, to.z)), z1_ft: s(Math.max(from.z, to.z)) };
  }

  up(e) {
    const d = this.drag, g = this.garden();
    if (d && e.pointerId !== d.pointer) return;
    this.drag = null;
    this.rect.visible = this.line.visible = false;
    if (e.pointerType === 'touch') this.ghost.visible = false; // a lifted finger points at nothing
    if (!this.on || !d) return;
    const still = Math.hypot(e.clientX - d.x, e.clientY - d.y) < (d.touch ? 10 : 5);
    if (d.kind === 'plants' && d.moved) this.dropped(d);
    else if (d.kind === 'plants') {
      if (d.group) { this.chosen.delete(d.only); this.refresh(); }
      else if (d.only != null && this.chosen.size > 1) { this.chosen = new Set([d.only]); this.refresh(); }
    } else if (d.kind === 'handle') {
      if (d.moved) { this.commit(); return; }
      if (d.bed.kind && groupOf(d.bed.kind) !== 'ground') return;
      // Without a drag: a "+" adds a point where it is, and a point becomes the selected one.
      if (d.h.kind === 'add') {
        const points = pointsOf(d.bed), next = fitBed(d.bed, points.toSpliced(d.h.i + 1, 0, [...middleOfSide(points, d.h.i), this.roundBeside(points, d.h.i)]));
        if (next) { this.setBed(next); this.point = d.h.i + 1; }
      } else this.point = d.h.kind === 'point' && this.point !== d.h.i ? d.h.i : null;
      this.refresh();
    } else if (d.kind === 'paint') {
      if (d.n) this.commit();
    } else if (d.kind === 'box') {
      if (still && d.near != null) this.chosen = d.was.add(d.near);
      this.refresh();
    } else if (d.kind === 'click' && still) {
      const at = this.ground(e);
      if (at && this.tool === 'thing') { this.addThing({ ...startOf(this.kind), x_ft: r2(at.x), z_ft: r2(at.z) }); return; }
      if (!at || !this.dataOf(this.species)) return;
      const close = tooClose(g, this.species, at.x, at.z, this.spacing)[0];
      g.plants.push(fromScene({ plant: this.species, x: at.x * FT, z: at.z * FT, seed: nextSeed(g), yaw: Math.random() * Math.PI * 2 }));
      this.commit();
      if (close && d.touch) this.hint.textContent = `Added. It is closer to the ${this.index[close.plant].name.toLowerCase()} than usual.`;
    } else if (d.kind === 'bed') {
      // A tap makes a bed of a common size around that spot.
      const start = this.tool === 'thing' ? startOf(this.kind) : {}, [w, z] = [start.width_ft ?? TAP_BED[0], start.depth_ft ?? TAP_BED[1]].map((v) => v / 2), { x: mx, z: mz } = d.from;
      const b = still ? this.dragBed({ from: { x: half(mx) - w, z: half(mz) - z }, to: { x: half(mx) + w, z: half(mz) + z } }) : this.dragBed(d);
      const big = b.x1_ft - b.x0_ft >= 1 && b.z1_ft - b.z0_ft >= 1;
      if (this.tool === 'thing') {
        if (!big) this.refresh();
        else if (groupOf(this.kind) === 'ground') { const plain = { kind: this.kind, ...b }; this.addThing(reshape(plain, this.shape) ?? plain); }
        else this.addThing(this.likeHouse(joined({ ...start, x_ft: r2((b.x0_ft + b.x1_ft) / 2), z_ft: r2((b.z0_ft + b.z1_ft) / 2), width_ft: Math.max(2, r2(b.x1_ft - b.x0_ft)), depth_ft: Math.max(2, r2(b.z1_ft - b.z0_ft)) }, this.things(), { drawn: !still })));
        return;
      }
      const plain = { name: this.newBedName(), ...b };
      if (big) this.addBed(reshape(plain, this.shape) ?? plain); else this.refresh();
    } else if (d.kind === 'fence') {
      const [fx, fz] = d.from, from = { ...startOf('fence'), from: d.from, to: d.from };
      // A tap makes a short fence. A drag joins both ends to other fences that are near.
      let t = still ? { ...from, from: [fx - 4, fz], to: [fx + 4, fz] } : pulled(from, 1, ...d.to, this.things());
      if (!still && t !== from) t = pulled(t, 0, ...d.from, this.things());
      if (t !== from) this.addThing(t); else this.refresh();
    } else if (d.kind === 'trace') {
      const other = this.tool === 'thing', points = traced(d.line), b = points && fitBed(other ? { kind: this.kind } : { name: this.newBedName() }, points);
      if (b && other) this.addThing(b);
      else if (b) this.addBed(b); else { this.refresh(); this.hint.textContent = 'That line does not go around an area. Draw all the way around, back to where you started, and do not cross your line.'; }
    }
  }

  newBedName() {
    const names = new Set(this.garden().beds.map((b) => b.name));
    let n = names.size + 1;
    while (names.has(`Bed ${n}`)) n++;
    return `Bed ${n}`;
  }

  addBed(b) {
    const g = this.garden();
    g.beds.push(b);
    this.selectBed(g.beds.length - 1);
    this.tool = 'select';
    this.commit();
  }

  addThing(t) {
    const g = this.garden();
    (g.things ??= []).push(t);
    this.selectThing(g.things.length - 1);
    this.tool = 'select';
    this.commit();
    this.cameras.include(boxOf(t));
    this.panel.scrollTop = 0;
  }

  removeThing() { this.garden().things.splice(this.thing, 1); this.selectThing(null); this.commit(); }

  cancel() {
    const d = this.drag;
    this.drag = null;
    this.rect.visible = this.line.visible = false;
    if (d?.kind === 'plants' && d.moved) this.dropped(d);
    else if ((d?.kind === 'paint' && d.n) || (d?.kind === 'handle' && d.moved)) this.commit();
  }

  dropped(d) {
    for (const { q } of d.from) Object.assign(q, { x_ft: Math.round(q.x_ft * 100) / 100, z_ft: Math.round(q.z_ft * 100) / 100 });
    this.commit();
  }

  key(e) {
    if (!this.on || e.target.matches?.('input:not([type=range]):not([type=checkbox]), textarea, select')) return;
    const cmd = e.metaKey || e.ctrlKey;
    if (cmd && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); }
    else if (e.key === 'Escape') { this.cancel(); this.clear(); this.setTool('select'); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && (this.chosen.size || this.thing != null) && !this.drag) { e.preventDefault(); if (this.chosen.size) this.removeChosen(); else this.removeThing(); }
  }

  commit() { this.changed(true); this.refresh(); }

  removeChosen() {
    const g = this.garden();
    g.plants = g.plants.filter((p) => !this.chosen.has(p.seed));
    this.chosen = new Set();
    this.commit();
  }

  async fill() {
    const g = this.garden(), b = g.beds[this.bed], ids = [...this.mix()];
    await Promise.all(ids.map((id) => this.ensure(id)));
    if (this.garden() !== g || !g.beds.includes(b)) return;
    this.shaping = false;
    const seedBase = nextSeed(g);
    const more = fillBed(b, ids, this.dataOf, { seed: seedBase * 7919 + this.bed, seedBase, standing: g.plants.map(toScene) }).map(fromScene).filter((p) => coverAt(this.things(), p.x_ft, p.z_ft) < 0);
    g.plants.push(...more);
    this.commit();
    this.hint.textContent = more.length ? `${more.length} new plants. "Done" shows the garden.` : 'No free space for these plants. Delete some plants first, or draw a new bed.';
  }

  choose(seeds) { this.tool = 'select'; this.selectBed(null); this.chosen = new Set(seeds); this.refresh(); }

  // After any change from outside (undo, a new garden), the selection can be gone.
  refresh() {
    const g = this.garden();
    this.chosen = new Set(g.plants.filter((p) => this.chosen.has(p.seed)).map((p) => p.seed));
    if (this.bed != null && !g.beds[this.bed]) this.bed = null;
    if (!this.things()[this.thing]) { this.look(false); this.thing = null; }
    const area = this.area();
    if (!area?.points || this.point >= area.points.length) this.point = null;
    this.drawMarks();
    this.drawPanel();
  }

  drawMarks() {
    this.marks.visible = this.on && !this.near;
    this.onMarks?.();
    const g = this.garden();
    for (const m of [...this.marks.children]) { this.marks.remove(m); m.material.dispose(); if (m.isInstancedMesh) m.dispose(); else m.geometry.dispose(); }
    const m = new THREE.Matrix4(), c = new THREE.Color();
    for (const [id, plants] of Map.groupBy(g.plants, (p) => p.plant)) {
      const rings = new THREE.InstancedMesh(this.ringOf(id), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthTest: false }), plants.length);
      plants.forEach((p, i) => {
        rings.setMatrixAt(i, m.makeTranslation(p.x_ft * FT, HEIGHT, p.z_ft * FT));
        rings.setColorAt(i, c.set(this.chosen.has(p.seed) ? '#ffffff' : this.index[id].bloom));
      });
      rings.renderOrder = 9;
      rings.frustumCulled = false;
      this.marks.add(rings);
    }
    // A light disc under each selected plant.
    const picked = g.plants.filter((p) => this.chosen.has(p.seed));
    if (picked.length) {
      const discs = new THREE.InstancedMesh(this.disc ??= new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthTest: false }), picked.length);
      picked.forEach((p, i) => { const r = this.spacing(p.plant) / 2; discs.setMatrixAt(i, m.makeScale(r, 1, r).setPosition(p.x_ft * FT, HEIGHT, p.z_ft * FT)); });
      discs.renderOrder = 8;
      discs.frustumCulled = false;
      this.marks.add(discs);
    }
    g.beds.forEach((b, i) => {
      const pts = outlineOf(b).map(([x, z]) => new THREE.Vector3(x * FT, HEIGHT, z * FT));
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: i === this.bed ? '#ffffff' : '#c9b28e', depthTest: false, transparent: true }));
      line.renderOrder = 9;
      this.marks.add(line);
    });
    this.things().forEach((t, i) => {
      const pts = edgeOf(t).map(([x, z]) => new THREE.Vector3(x * FT, HEIGHT, z * FT));
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: i === this.thing ? 1 : 0.35 }));
      line.renderOrder = 9;
      this.marks.add(line);
      // The roof hides the garage door from above, so a bar shows where it is.
      const d = doorOf(t);
      if (!d) return;
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(d.width * FT, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: i === this.thing ? 1 : 0.6 })), [x, z] = outOf(t, d.at, t.depth_ft / 2);
      bar.position.set(x * FT, HEIGHT, z * FT);
      bar.rotation.y = THREE.MathUtils.degToRad(-t.turn_deg);
      bar.renderOrder = 9;
      this.marks.add(bar);
    });
    const t = this.things()[this.thing];
    this.handles.show(this.hasHandles() ? this.area() ?? t : null, this.point, t && !this.area() ? handlesOf(t) : null);
  }

  dot(id) {
    const d = el('span', { className: 'dot' });
    d.style.background = this.index[id].bloom;
    return d;
  }

  drawPanel() {
    const g = this.garden(), button = (text, onclick, props = {}) => el('button', { textContent: text, onclick, ...props });
    const counts = Map.groupBy(g.plants, (p) => p.plant);
    this.hint = el('p', { className: 'muted' });
    const kids = [
      el('div', { className: 'tools modes' }, ...[['select', 'Select and move'], ['group', 'Select a group'], ['plant', 'Add plants'], ['bed', 'Draw a bed'], ['thing', 'Other things']].map(([t, text]) =>
        button(text, () => this.setTool(t), { className: this.tool === t ? 'active' : '' }))),
      this.hint,
    ];
    this.hint.textContent = { select: `${Click} a plant or a bed. Drag a plant to move it. Double-${click} a plant to select its whole drift.${touch ? ' Use two fingers to zoom.' : ' Hold Shift to select more plants.'}`,
      group: `${Click} plants one by one, or drag a box around them. Then drag one of them to move them all.${touch ? '' : ' Hold Shift to add a box to the selection.'}`,
      plant: this.brush == null ? `${Click} the ground to add a plant.${touch ? '' : ' The ring is its garden spacing. A red ring is closer to another plant than usual.'}` : 'Drag on the ground to paint a drift. The plants keep their garden spacing and stay clear of other plants. To move the view, ' + (touch ? 'use two fingers.' : 'drag with the right button.'), bed: this.shape === 'freehand' ? `Draw the edge of the bed with ${touch ? 'your finger' : 'the mouse'}, all the way around. The page makes the line smooth.${touch ? ' Zoom in with two fingers first for a small bed.' : ''}` : `Choose a shape. Then drag on the ground to set its size, or ${click} once for a bed of ${TAP_BED.join(' × ')} ft.`, thing: kindHint(this.kind, this.shape, touch) }[this.tool];
    const thing = this.things()[this.thing], area = this.area();
    if (this.hasHandles()) this.hint.textContent = area ? `Drag a square or a circle to change the edge. A + adds a point. The arrows move the ${thing ? 'area' : 'bed'}.` : { fence: 'Drag a square to move one end. The arrows move the fence.', building: `Drag a square to change its size. The arrows move it${thing && doorOf(thing) ? ', and the small arrows move the garage door along its wall' : ''}.`, tree: 'The arrows move the tree.' }[groupOf(thing.kind)];
    if (this.near) this.hint.textContent = `Choose how it looks. ${touch ? 'Two fingers turn the view.' : 'Drag to turn the view.'}`;
    const shapes = (active, act, more = []) => el('div', { className: 'tools shapes', role: 'group', ariaLabel: 'Shape' }, ...[...more, ...Object.entries(SHAPES)].map(([k, [text]]) => button(text, () => act(k), { className: k === active ? 'active' : '' })));
    if (this.tool === 'thing') kids.push(kindRow(this.kind, (k) => { this.kind = k; this.drawPanel(); }));
    if (this.tool === 'bed' || (this.tool === 'thing' && groupOf(this.kind) === 'ground')) kids.push(shapes(this.shape, (k) => { this.shape = k; this.drawPanel(); }, [['freehand', ['Freehand']]]));
    if (this.tool === 'plant') {
      // The chosen plant, and the plants that the garden already has, for a quick change.
      const ids = [...new Set([this.species, ...[...counts.keys()].sort((a, c) => this.index[a].name.localeCompare(this.index[c].name))])];
      kids.push(el('div', { className: 'tools', role: 'group', ariaLabel: 'Brush' }, ...BRUSHES.map(([w, text]) =>
        button(text, () => { this.brush = w; this.drawPanel(); }, { className: w === this.brush ? 'active' : '', title: w == null ? `A ${click} adds one plant` : w ? `A drag paints a drift ${w} ft wide` : 'A drag plants one row' }))));
      kids.push(button('Choose a plant…', () => this.choosePlant(), { className: 'main' }), el('div', { className: 'palette' }, ...ids.map((id) => {
        const b = button('', () => this.setSpecies(id), { className: id === this.species ? 'active' : '', title: id });
        b.append(this.dot(id), this.index[id].name, el('span', { className: 'muted', textContent: ` ${counts.get(id)?.length || ''}` }));
        return b;
      })));
      const d = this.dataOf(this.species);
      if (d) kids.push(el('p', { className: 'muted', textContent: `${d.scientific_name}: ${d.height_in.value.min}–${d.height_in.value.max} in tall, about ${this.spacing(this.species)} in apart, sun: ${d.sun.value.join(' or ')}.` }));
    }
    const picked = g.plants.filter((x) => this.chosen.has(x.seed)), p = picked[0], same = p && picked.every((x) => x.plant === p.plant);
    if (picked.length > 1) {
      const kinds = [...Map.groupBy(picked, (x) => x.plant)].sort((a, c) => c[1].length - a[1].length);
      kids.push(el('h3', { textContent: `${picked.length} plants selected` }),
        el('div', { className: 'mix' }, ...kinds.map(([id, list]) => el('span', {}, this.dot(id), `${this.index[id].name} (${list.length})`))),
        ...(same ? [button('About this plant', () => this.pick({ id: p.plant }))] : []),
        button('Select none', () => { this.clear(); this.refresh(); }), button(`Delete these ${picked.length}`, () => this.removeChosen()));
    } else if (p) kids.push(el('h3', { textContent: this.index[p.plant].name }), button('About this plant', () => this.pick({ id: p.plant })), button('Add more of these', () => this.setSpecies(p.plant)), button('Delete this plant', () => this.removeChosen()));
    if (same) {
      const drift = driftOf(g, p.seed, this.spacing), all = counts.get(p.plant);
      if (drift.length > picked.length) kids.push(button(`Select its drift (${drift.length})`, () => this.choose(drift)));
      if (all.length > Math.max(picked.length, drift.length)) kids.push(button(`Select all ${all.length} of its kind`, () => this.choose(all.map((x) => x.seed))));
    }
    const pointTools = (b) => (b.points?.[this.point] ? [el('h3', { textContent: 'This point' }), button(b.points[this.point][2] ? 'Make it a corner' : 'Make it round', () => this.setBed(fitBed(b, b.points.with(this.point, [b.points[this.point][0], b.points[this.point][1], b.points[this.point][2] ? 0 : 1])))),
      button('Remove the point', () => this.setBed(fitBed(b, b.points.toSpliced(this.point, 1)), 'An area needs at least three points.'))] : []);
    if (thing) {
      kids.push(...(area ? pointTools(area) : []), this.title = el('h3', { textContent: `${nameOf(thing)}, ${sizeText(thing)}` }));
      if (area) kids.push(kindRow(thing.kind, (kind) => this.setBed({ ...area, kind }), ['concrete', 'asphalt', 'gravel', 'pavers', 'brick', 'deck']), shapes(area.points ? null : 'rectangle', (k) => this.setBed(reshape(area, k))));
      kids.push(...thingPanel(thing, { button, remove: () => this.removeThing(), near: this.near, look: () => { this.look(!this.near); this.refresh(); }, set: (t) => { if (area) this.setBed(t); else this.setThing(t); }, joined: isJoined(thing, this.others(thing)) }));
      const under = groupOf(thing.kind) === 'building' ? g.plants.filter((p) => coverAt([thing], p.x_ft, p.z_ft) === 0) : [];
      if (under.length) kids.push(button(`Delete the ${under.length === 1 ? 'plant' : `${under.length} plants`} in its place`, () => { g.plants = g.plants.filter((p) => !under.includes(p)); this.commit(); }));
    }
    const b = g.beds[this.bed];
    if (b) {
      const mine = g.plants.filter((x) => inBed(b, x.x_ft, x.z_ft));
      const mix = this.mix();
      const name = el('input', { value: b.name, ariaLabel: 'Bed name' });
      name.onchange = () => { b.name = name.value.trim() || b.name; this.commit(); };
      const cover = (v, text) => button(text, () => { if (v) b.cover = v; else delete b.cover; this.commit(); this.hint.textContent = v ? 'Mulch keeps seeds from coming up. Plants spread only by their roots.' : 'Seeds of your plants come up on bare soil.'; }, { className: b.cover === v ? 'active' : '' });
      const ground = (text, k, names) => {
        const s = el('select', {}, new Option('Not chosen', ''), ...Object.entries(names).map(([v, t]) => new Option(t, v)));
        s.value = b[k] ?? '';
        s.onchange = () => { if (s.value) b[k] = s.value; else delete b[k]; this.commit(); };
        return el('label', {}, text, s);
      };
      const poor = [...new Set(mine.map((x) => x.plant))].filter((id) => this.dataOf(id) && unsuited(this.dataOf(id), b).length);
      const open = this.hasHandles(), edges = b.points?.every((x) => x[2]) ? 'round' : b.points?.some((x) => x[2]) ? 'both' : 'straight';
      if (open) kids.push(...pointTools(b));
      kids.push(this.title = el('h3', { textContent: `Bed, ${sizeOf(b)}, ${mine.length} plants` }), ...(open ? [shapes(b.points ? null : 'rectangle', (k) => this.setBed(reshape(b, k)))] : []), name,
        el('div', { className: 'tools shapes', role: 'group', ariaLabel: 'Surface' }, cover(undefined, 'Bare soil'), cover('mulch', 'Mulch')),
        el('div', { className: 'size' }, ground('Soil type', 'soil', SOILS), ground('Moisture', 'moisture', MOISTURES)), ...(poor.length ? [el('p', { className: 'poor', textContent: `Not suited to this soil: ${poor.map((id) => this.index[id].name).join(', ')}.` })] : []),
        button('Suggest plants…', () => this.suggest(), { className: 'main', title: 'Plants that fit this bed and bloom when its other plants do not' }),
        button('Choose a mix…', () => this.chooseMix(), { className: 'main' }),
        el('div', { className: 'mix' }, ...[...mix].map((id) => el('span', {}, this.dot(id), this.index[id].name))));
      // The exact size, for a bed that somebody measured. The middle of the bed stays where it is.
      const feet = (text, k) => {
        const lo = `${k}0_ft`, hi = `${k}1_ft`, box = el('input', { type: 'number', min: 1, max: 100, step: 0.5, inputMode: 'decimal', value: r1(b[hi] - b[lo]) });
        box.onchange = () => {
          const v = Number(box.value), mid = (b[lo] + b[hi]) / 2;
          if (v >= 1 && v <= 100) this.setBed(resize(b, { ...b, [lo]: r2(mid - v / 2), [hi]: r2(mid + v / 2) })); else box.value = r1(b[hi] - b[lo]);
        };
        return el('label', {}, `${text}, ft`, box);
      };
      const fillButton = button(mix.size ? `Fill the empty space with ${mix.size === 1 ? 'it' : `these ${mix.size}`}` : 'Fill the empty space', () => this.fill(), { disabled: !mix.size });
      kids.push(fillButton,
        button('Select its plants', () => this.choose(mine.map((x) => x.seed)), { disabled: !mine.length }),
        button('Remove its plants', () => { g.plants = g.plants.filter((x) => !mine.includes(x)); this.commit(); }, { disabled: !mine.length }),
        ...(mine.length ? [button(open ? 'Hide the handles' : 'Change the shape', () => { this.shaping = !open; this.point = null; this.refresh(); this.panel.scrollTop = 0; }, { className: open ? 'active' : '' })] : []),
        ...(open ? [el('h3', { textContent: 'Size and direction' }), el('div', { className: 'size' }, feet('Width', 'x'), feet('Depth', 'z')),
        button('Turn 90°', () => this.turn(90)), button('Turn 15°', () => this.turn(15)),
        ...(edges === 'round' ? [] : [button('Round all corners', () => this.setBed(fitBed(b, pointsOf(b).map(([x, z]) => [x, z, 1]))))]),
        ...(edges === 'straight' || !b.points ? [] : [button('Straight edges', () => this.setBed(fitBed(b, b.points.map(([x, z]) => [x, z]))))])] : []),
        button('Delete the bed', () => { g.beds.splice(this.bed, 1); this.selectBed(null); this.commit(); }, { title: 'The plants stay' }));
    }
    if (!b && !p && !thing && (g.beds.length || g.plants.length || this.things().length) && this.tool === 'select') kids.push(button('Clear the garden', () => { g.beds = []; g.plants = []; delete g.things; this.clear(); this.tool = 'bed'; this.commit(); this.hint.textContent = 'The garden is empty. Draw a bed, or press Undo to get everything back.'; }, { title: 'Removes all beds, plants and other things' }));
    const top = el('div', { className: 'top' }, el('div', { className: 'bar' }, el('h3', { textContent: `Edit: ${g.name}` }),
      button('Undo', () => this.undo()), button('Redo', () => this.redo()), button('Done', () => this.finish(), { className: 'main' })), kids.shift());
    this.panel.replaceChildren(top, ...kids);
  }
}
