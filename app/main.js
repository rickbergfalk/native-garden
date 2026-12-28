// The yard page: loads a garden and its place, puts them in the scene, and runs the panel and the clock.
// The parts are in yard/: site (ground and house), planting (random fill), field (the plants and
// their rebuilds), sunlight (hours of direct sun), cameras, editor, details (one garden),
// gardens (all gardens) and strip (the year of color). On a phone, dock is the bar at the bottom.
import * as THREE from 'three';
import { loadJson as getJson } from './load.js';
import { loadSpecies } from './species.js';
import { dayOfYear } from './season.js';
import { sunPosition, solarToDate, sunVector } from './sun.js';
import { outlineOf } from './shape.js';
import { buildSite, mat, FT } from './yard/site.js';
import { fillYard } from './yard/planting.js';
import { growth } from './growth.js';
import { PlantField } from './yard/field.js';
import { Things, picture } from './yard/things.js';
import { boxOf, highOf, clear, thingAt } from './things.js';
import { SunMap, classColor } from './yard/sunlight.js';
import { Cameras } from './yard/cameras.js';
import { Editor } from './yard/editor.js';
import { Grid } from './yard/grid.js';
import { Gardens } from './yard/gardens.js';
import { Picker } from './yard/picker.js';
import { Details } from './yard/details.js';
import { ColorStrip } from './yard/strip.js';
import { Dock, bestDay } from './yard/dock.js';
import { welcome, isFirstVisit, notice, isNoticeDue } from './yard/welcome.js';
import { yearOfColor } from './bloom.js';
import { isPhone, touch, Click } from './phone.js';
import { loadState, saveState, sunAt } from './states.js';
import { shareGarden, sharedIn, unpack } from './share.js';
import { loadView, saveView, CHOICES } from './view.js';
import { parseGarden, toScene, fromScene, inBed, History, Store } from './garden.js';

const q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const [index, footprints] = await Promise.all(['species/index.json', 'footprints.json'].map(getJson)); // the species that have models, and their sizes (see footprint.js)
const known = Object.keys(index);
const store = new Store(localStorage);
const siteInfo = await getJson('site.json'); // the examples and places that this copy of the app has
const start = siteInfo.examples[0][0]; // opens when the address names nothing

// The plain address opens the garden that the user had open last.
const shared = sharedIn(location.hash); // a garden that the link itself holds (see share.js)
addEventListener('hashchange', () => location.reload());
if (shared === null && !['saved', 'garden', 'yard', 'render'].some((k) => q.get(k)) && store.last()) {
  q.set('saved', store.last());
  window.history.replaceState(null, '', `?${q}`);
}

// What to show: a garden saved in this browser (saved=ID), a garden file (garden=NAME), or a yard
// file whose beds fill at random (yard=NAME).
const savedId = shared === null ? q.get('saved') : null;
const asked = ['saved', 'garden', 'yard'].some((k) => q.get(k)) ? q : new URLSearchParams(start);
let G = null, loadError = '';
try {
  if (shared !== null) G = parseGarden(await unpack(shared), known);
  else if (savedId) {
    if (!store.get(savedId)) throw new Error(`This browser has no saved garden "${savedId}".`);
    G = parseGarden(store.get(savedId), known);
    store.opened(savedId);
  } else if (asked.get('garden')) G = parseGarden(await getJson(`gardens/${asked.get('garden')}.json`), known);
} catch (e) { loadError = e.message; }
// A garden from the owner's house yard also opens on a copy of the app without that yard: on open land.
const yardId = G ? (siteInfo.places.includes(G.place) ? G.place : 'open-land') : asked.get('yard') || (siteInfo.places.includes('home') ? 'home-mixed' : 'open-land');
const Y = await getJson(`yards/${yardId}.json`);
const editable = !!(G && savedId);
// The state of the garden. A garden that names none has the one that this browser remembers.
const home = loadState(localStorage, q);
if (G?.state && !q.get('state')) home.state = G.state;
// On open land the sun is that of the state.
const landSun = Y.location;
const placeSun = () => { if (!Y.house) Y.location = home.state ? sunAt(home.state) : landSun; };
placeSun();

const species = {};
const ensure = async (id) => { const sp = await loadSpecies(id); if (field) field.addSpecies(id, sp); else species[id] = sp; };
let field = null;
await Promise.all([...new Set(G ? G.plants.map((p) => p.plant) : Y.beds.flatMap((b) => b.plants || [Y.planting.plant]))].map(ensure));
// A random yard as a garden, too, so that a copy of it can be edited.
const scenePlants = G ? G.plants.map(toScene) : fillYard(Y, (id) => species[id].plant);
G ??= { format: 1, name: Y.title || 'Demo yard', place: Y.house ? 'home' : 'open-land', beds: Y.beds.map(({ plants, ...b }) => b), plants: scenePlants.map(fromScene) };
const render = q.get('render') === '1';
if (render) document.body.classList.add('render');
const W = render ? Number(q.get('w') || 1400) : innerWidth, H = render ? Number(q.get('h') || 900) : innerHeight;

const LIGHT = { sky: '#e6eef5', ground: '#a89c7c', sky_intensity: 1.9, sun: '#fff2dc', sun_intensity: 2.6 };
// The solar hour of the light (12 is noon), and the lowest sun in degrees. The owner wanted one light with no dark hours.
// Mid-morning: on open land it looks the same as mid-afternoon, and it lights the beds of the example house better.
const LIGHT_HOUR = 10, LOW_SUN = 12;

const state = {
  date: q.get('date') || '2026-06-21',
  time: Number(q.get('time') || LIGHT_HOUR),
  sunmap: q.get('sunmap') === '1',
  age: Number(q.get('age') || Y.planting.age_years || 3),
  ...loadView(localStorage, q), // lives
};

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: render });
// More than 2 pixels per point shows no difference here, and costs a phone much time.
let sharpness = render ? 1 : Math.min(devicePixelRatio, 2);
renderer.setPixelRatio(sharpness);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const sky = new THREE.Color('#dfe9f0');
scene.background = sky.clone();
// The horizon fades into the sky. Views from above are far away and need no haze, so the haze starts behind them.
const haze = scene.fog = new THREE.Fog(sky.clone(), 1, 2);
const hemi = new THREE.HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.sky_intensity);
scene.add(hemi);
const sun = new THREE.DirectionalLight(LIGHT.sun, LIGHT.sun_intensity);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(isPhone() && !render ? 2048 : 4096);
sun.shadow.radius = 3;
sun.shadow.intensity = 0.75;
sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { near: 10, far: 6000 });
// The shadow picture covers a house lot, or on open land only the garden, so that its shadows are sharp.
function fitShadows() {
  const far = Y.house ? 60 : Math.min(90, 12 + Math.max(10, ...[...G.beds, ...(G.things ?? []).map(boxOf)].flatMap((b) => [b.x0_ft, b.x1_ft, b.z0_ft, b.z1_ft]).concat(G.plants.flatMap((p) => [p.x_ft, p.z_ft])).map(Math.abs))), r = far * FT;
  if (sun.shadow.camera.right === r) return;
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r });
  sun.shadow.camera.updateProjectionMatrix();
  shadowsOld = true;
}
let shadowsOld = true; // the sun or a shadow caster changed since the last shadow drawing
fitShadows();
scene.add(sun, sun.target);

let strip = null, seasonPlaying = false;
const place = buildSite(scene, Y);
const { site } = place;
place.setNorth(G.north_deg ?? 0);
const BED_TOP = 3; // Inches of soil above the lawn.
const bedAt = (x, z) => G.beds.find((b) => inBed(b, x / FT, z / FT));
let bedMeshes = [], bedsShown = '';
function showBeds() {
  if (bedsShown === JSON.stringify(G.beds)) return false;
  bedsShown = JSON.stringify(G.beds);
  for (const m of bedMeshes) { site.remove(m); m.geometry.dispose(); m.material.dispose(); }
  bedMeshes = G.beds.map((b) => {
    // A slab with the shape of the bed. A Shape stands upright, so its y is -z, and the turn lays it down.
    const slab = new THREE.ExtrudeGeometry(new THREE.Shape(outlineOf(b).map(([x, z]) => new THREE.Vector2(x * FT, -z * FT))), { depth: BED_TOP, bevelEnabled: false }).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(slab, mat('#ffffff', { map: picture(b.cover ?? b.soil ?? 'soil') }));
    m.receiveShadow = true;
    return m;
  });
  if (bedMeshes.length) site.add(...bedMeshes);
  return true;
}
showBeds();
const things = new Things(site);
things.show(G.things ?? []);
// The editor always shows the garden as planted.
const grows = () => state.lives === 'grows' && !document.body.classList.contains('editing');
field = new PlantField(site, { species, sizes: footprints, dieOff: grows(), seed: Y.planting.seed, soilAt: (x, z) => (bedAt(x, z) ? BED_TOP : 0) });
const spots = new Map(); // seed -> the plant in the field
const young = new Map(); // the same, for the plants that came up by themselves

// Put the garden's current beds and plants in the scene: add, remove and move what changed.
function showGarden() {
  if (things.show(G.things ?? [])) shadowsOld = true;
  const bedsChanged = showBeds(), left = new Set(spots.keys());
  for (const p of G.plants) {
    const n = toScene(p), s = spots.get(p.seed);
    left.delete(p.seed);
    if (s && s.plant === p.plant) { if (bedsChanged || s.x !== n.x || s.z !== n.z) field.move(s, n.x, n.z); }
    else { if (s) field.remove(s); spots.set(p.seed, field.add(n)); }
  }
  for (const seed of left) { field.remove(spots.get(seed)); spots.delete(seed); }
  fitShadows();
}
// The seedlings and root shoots up to this year (see growth.js). They are not part of the garden file: they follow from it.
// They leave the field one year after their last year, when their old stems are gone.
let plan = null; // { key, years, list }
// The surface of a bed ('soil' or 'mulch') at a point. False outside the beds, and under paving, a building, a fence or a tree trunk.
const isOpen = (x, z) => { const b = bedAt(x, z); return !!b && [true, false].every((thin) => thingAt(G.things ?? [], x / FT, z / FT, 0.5, thin) < 0) && (b.cover ?? 'soil'); };
function showNewPlants() {
  if (grows()) {
    const first = [...spots.values()], key = JSON.stringify([G.beds, G.things, first.map((s) => [s.plant, s.seed, s.x, s.z])]);
    if (plan?.key !== key || plan.years < state.age) {
      const years = state.age + 10;
      plan = { key, years, ...growth(first, years, { isOpen, groundAt: bedAt, dataOf: (id) => species[id].plant, sizeOf: (id) => footprints[id], calOf: (id, seed) => field.calendar(id, seed) }) };
    }
  }
  field.setFates(grows(), grows() ? plan.fates : null);
  const lastOf = (seed) => plan.fates.get(seed).last; // the old stems of a dead plant stand for one more winter
  const want = new Map((grows() ? plan.plants : []).filter((p) => p.born <= state.age).map((p) => [p.seed, p]));
  for (const [seed, s] of young) {
    const p = want.get(seed);
    if (p && p.plant === s.plant && p.x === s.x && p.z === s.z && state.age <= lastOf(seed) + 1) want.delete(seed);
    else { field.remove(s); young.delete(seed); }
  }
  for (const [seed, p] of want) if (state.age <= lastOf(seed) + 1) young.set(seed, field.add(p));
}
const living = () => [...field.spots].filter((s) => field.lives(s, state.age));
let rows = []; // what blooms when, in this year
function showStrip() {
  rows = yearOfColor(living(), state.age);
  strip?.show(rows);
  dock.show(rows, index);
}
const sunMap = new SunMap(site, Y, place, (day) => things.blockers(day));

// What the cameras look at. At a house: the bed farthest out the front. On open land, and for the
// plan: the whole garden.
// all: with the things that are not plants. A garden with nothing else always counts them.
function wholeGarden(all = false) {
  const at = [...(all || !(G.beds.length || G.plants.length) ? (G.things ?? []).map(boxOf) : []), ...G.beds, ...G.plants.map((p) => ({ x0_ft: p.x_ft - 1, x1_ft: p.x_ft + 1, z0_ft: p.z_ft - 1, z1_ft: p.z_ft + 1 }))];
  if (!at.length) return Y.house ? { x0_ft: 1, x1_ft: 19, z0_ft: 25, z1_ft: 30 } : { x0_ft: -8, x1_ft: 8, z0_ft: -5, z1_ft: 5 };
  return { x0_ft: Math.min(...at.map((b) => b.x0_ft)), x1_ft: Math.max(...at.map((b) => b.x1_ft)), z0_ft: Math.min(...at.map((b) => b.z0_ft)), z1_ft: Math.max(...at.map((b) => b.z1_ft)) };
}
const focus = (kind) => (Y.house && G.beds.length && kind !== 'plan' && kind !== 'all' ? G.beds.reduce((a, b) => (b.z0_ft + b.z1_ft > a.z0_ft + a.z1_ft ? b : a)) : wholeGarden(kind === 'all'));
function freeArea() {
  const box = (id) => (render ? { width: 0, height: 0 } : $(id).getBoundingClientRect());
  const w = render ? W : innerWidth, h = render ? H : innerHeight, wide = !isPhone();
  if (!wide && !render) {
    // The editor covers the lower part of a phone, or the right part when the phone lies on its side.
    // The editor covers the lower part of a phone, or the right part when the phone lies on its side.
    const e = box('left'), side = e.width < w * 0.7, open = $('editor').style.display === 'block';
    return { w, h, left: 0, right: open && side ? e.width : 0, top: open ? 100 : 40, bottom: open ? (side ? 0 : h * 0.44) : box('dock').height };
  }
  return { w, h, left: $('editor').style.display === 'block' ? box('left').width + 10 : 0, right: box('panel').width, top: 40, bottom: Math.min(h * 0.4, box('strip').height + 10) };
}
// Points of the garden: the edges of the beds, and each plant from the ground to its top.
const marks = () => [...(G.things ?? []).flatMap((t) => { const b = boxOf(t); return [[b.x0_ft, b.z0_ft], [b.x1_ft, b.z0_ft], [b.x0_ft, b.z1_ft], [b.x1_ft, b.z1_ft]].flatMap(([x_ft, z_ft]) => [0, highOf(t) * 6].map((y_in) => ({ x_ft, z_ft, y_in }))); }),
  ...G.beds.flatMap((b) => outlineOf(b).map(([x_ft, z_ft]) => ({ x_ft, z_ft, y_in: 0 }))),
  ...G.plants.flatMap((p) => { const high = species[p.plant]?.plant.height_in?.value?.max ?? 0; return [0, 0.45, 0.9].map((k) => ({ x_ft: p.x_ft, z_ft: p.z_ft, y_in: k * high })); })];
const cameras = new Cameras(site, Y, renderer.domElement, W / H, focus, freeArea, marks, (a, b) => clear(G.things ?? [], a, b, 5.5));

// Dates. The calendar year stays fixed (the sun needs a real date). The plants' year is "Year N".
const YEAR = Number(state.date.slice(0, 4));
const dateOfDay = (d) => new Date(Date.UTC(YEAR, 0, 1 + d)).toISOString().slice(0, 10);
const fmtDate = () => new Date(`${state.date}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
const updatePlants = () => { showNewPlants(); things.setDay(dayOfYear(state.date)); field.setTime(dayOfYear(state.date), state.age); strip?.setDay(field.day); };

// The light: the real sun of the date, always at the same solar hour, so its height and the shadows follow
// the season. It never goes under LOW_SUN, so a winter day in the far north is not dark.
function applySun() {
  const p = sunPosition(solarToDate(state.date, state.time, Y.location.lon), Y.location.lat, Y.location.lon);
  sun.position.copy(new THREE.Vector3(...sunVector({ ...p, elevation: Math.max(p.elevation, LOW_SUN) })).multiplyScalar(3000));
  shadowsOld = true;
}

function updateLabel() {
  dock.set({ day: Math.round(dayOfYear(state.date)), date: fmtDate(), year: state.age, playing: seasonPlaying });
  // The bar of a phone shows the date, so the label has room for the garden's name.
  if (isPhone() && !render) { $('label').textContent = G.name; return; }
  $('label').textContent = `${cameras.name} · Year ${state.age}, ${fmtDate()}${grows() ? ' · grows and spreads' : ''}`;
}
// The haze starts behind the garden, also when the view is far away.
function fitHaze() {
  const c = cameras.current, near = c.isPerspectiveCamera ? Math.max((Y.house ? 120 : 45) * FT, c.position.length()) : 1e6;
  Object.assign(haze, { near, far: near + (Y.house ? 105 : 180) * FT });
}
function setCamera(kind, az) {
  cameras.set(kind, az);
  // From above, a small compass shows north. It leads to the dial.
  $('compass').hidden = cameras.kind !== 'plan';
  $('compass').firstElementChild.style.transform = `rotate(${THREE.MathUtils.radToDeg(site.rotation.y)}deg)`;
  fitHaze();
  updateLabel();
}

const escapeHtml = (t) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
// The sun map, and per bed: the hours at each plant, and how they fit the plant's sun needs.
function refreshSunMap() {
  const C = Y.sun_classes;
  sunMap.overlay.visible = state.sunmap;
  $('legend').style.display = state.sunmap ? 'block' : 'none';
  $('legend').innerHTML = `Direct sun, ${fmtDate()}:` + ['full', 'part', 'shade'].map((k) =>
    `<span style="background:rgb(${classColor[k]})"></span>${{ full: `full (${C.full_h}+ h)`, part: `part (${C.part_h}–${C.full_h} h)`, shade: `shade (under ${C.part_h} h)` }[k]}`).join('');
  const plants = living(), hours = sunMap.compute(state.date, plants);
  if (!plants.length) { $('beds').innerHTML = ''; return; }
  const rows = [...G.beds, null].map((b) => {
    const mine = plants.map((s, i) => ({ s, h: hours[i] })).filter(({ s }) => bedAt(s.x, s.z) === (b ?? undefined));
    if (!mine.length) return '';
    const hrs = mine.map((m) => m.h), avg = hrs.reduce((a, h) => a + h, 0) / hrs.length;
    // The names of the plants that get less sun, or more, than their data file says.
    const order = ['shade', 'part', 'full'], misfit = [['too shady', (at, needs) => at < Math.min(...needs)], ['too sunny', (at, needs) => at > Math.max(...needs)]].map(([text, bad]) =>
      [text, [...new Set(mine.filter(({ s, h }) => bad(order.indexOf(sunMap.classOf(h)), s.sp.plant.sun.value.map((v) => order.indexOf(v)))).map(({ s }) => index[s.plant].name))].sort()]).filter(([, names]) => names.length);
    const facing = b && sunMap.facing(b);
    return `<tr><td>${b ? escapeHtml(b.name) : 'Outside the beds'}${facing ? `<br><span class="muted">faces ${facing}</span>` : ''}</td><td>${mine.length}</td>
      <td>${Math.min(...hrs).toFixed(1)}–${Math.max(...hrs).toFixed(1)} h<br><span class="muted">avg ${avg.toFixed(1)}, ${sunMap.classOf(avg)}</span></td>
      <td>${misfit.map(([text, names]) => `<b style="color:#a33">${text}:</b> ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`).join('<br>') || 'all fit'}</td></tr>`;
  });
  $('beds').innerHTML = `<h3>Beds on ${fmtDate()}</h3>
    <table><tr><th>Bed</th><th>Plants</th><th>Direct sun</th><th>Fit</th></tr>${rows.join('')}</table>`;
}

// Panel.
function showDate() {
  $('week').value = Math.floor(dayOfYear(state.date) / 7);
  $('dateText').textContent = fmtDate();
}
function addYearOption(n) {
  if (![...$('age').options].some((o) => Number(o.value) === n)) $('age').add(new Option(`Year ${n}`, n));
}
addYearOption(state.age);
showDate();
$('sunmap').checked = state.sunmap;
for (const [key, options] of Object.entries(CHOICES)) {
  $(key).replaceChildren(...options.map(([v, t]) => new Option(t, v)));
  $(key).value = state[key];
  $(key).onchange = () => { saveView(localStorage, key, $(key).value); state[key] = $(key).value; showLives(); };
}
$('age').value = state.age;
// After a change of the choice, and at the start and the end of the editor.
function showLives() {
  updatePlants();
  showStrip();
  updateLabel(); countLost(); refreshSunMap();
}
// What changed since the planting, in a few words.
function countLost() {
  const count = (list) => [...Map.groupBy(list, (s) => s.plant)].sort((a, b) => b[1].length - a[1].length).map(([id, l]) => `${index[id].name} (${l.length})`);
  const few = (list) => { const all = count(list); return all.slice(0, 4).join(', ') + (all.length > 4 ? ` and ${all.length - 4} more kinds` : ''); };
  const kids = [...young.values()].filter((s) => field.lives(s, state.age)), lost = [...spots.values()].filter((s) => !field.lives(s, state.age));
  $('lost').textContent = !grows() ? '' : [kids.length ? `New by Year ${state.age}: ${few(kids)}.` : `Nothing new by Year ${state.age}.`, ...[['Died', false], ['Crowded out', true], ['Died in unsuitable soil', 'soil']].map(([word, crowded]) => { const some = lost.filter((s) => (plan?.fates.get(s.seed).crowded ?? false) === crowded); return some.length ? `${word}: ${few(some)}.` : ''; }), 'This is an estimate.'].filter(Boolean).join(' ');
}
// Scrubbing moves the sun at once; the plants catch up over the next frames (see field.js).
// The sun map and the bed table update when the slider is let go.
function goToDay(day, done) {
  if (seasonPlaying) setPlay(false);
  state.date = dateOfDay(day);
  showDate(); updatePlants(); applySun(); updateLabel();
  if (done) refreshSunMap();
}
$('week').oninput = () => goToDay(Number($('week').value) * 7);
$('week').onchange = () => refreshSunMap();
$('age').onchange = () => { state.age = Number($('age').value); updatePlants(); updateLabel(); countLost(); showStrip(); refreshSunMap(); };
$('sunmap').onchange = () => { state.sunmap = $('sunmap').checked; refreshSunMap(); };

// Play the season: move the date one day at a time, and rebuild the plants for each day.
let dayCarry = 0, buildMs = 0;
// Plant rebuild time per frame: half of the time between frames, so a slow display does not slow the season.
let frameMs = 1000 / 60;
const buildBudget = () => THREE.MathUtils.clamp(frameMs / 2, 6, 16);
function setPlay(on) {
  seasonPlaying = on; dayCarry = 0;
  field.step = seasonPlaying ? 0.2 : 0.1;
  updatePlants();
  updateLabel();
  // The sun map and the bed table take time to compute, so they update when the season stops.
  if (!on) refreshSunMap();
}
// Season play has its own clean view. A pause stays in it; Close goes back to the garden on the day of the pause.
function openPlay() {
  showMenu(false);
  hideName();
  document.body.classList.add('playing');
  setPlay(true);
}
function closePlay() {
  setPlay(false);
  hideName();
  document.body.classList.remove('playing');
}
$('season').onclick = openPlay;
addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('playing') && !document.querySelector('dialog[open]')) closePlay(); });
function advanceDays(n) {
  let day = dayOfYear(state.date) + n;
  if (day >= 365) {
    day -= 365;
    state.age += 1;
    addYearOption(state.age);
    $('age').value = state.age;
    showNewPlants();
    // The colors of the year and the counts take time, so they come a moment later, not all in one frame.
    setTimeout(showStrip, 60); setTimeout(countLost, 120);
  }
  state.date = dateOfDay(day);
  showDate();
  updatePlants(); applySun(); updateLabel();
}

// The bar at the bottom (see dock.js).
const dock = new Dock($('dock'), {
  editText: editable ? 'Edit' : 'Edit a copy',
  does: {
    day: goToDay, play: () => (seasonPlaying ? setPlay(false) : openPlay()), close: closePlay,
    year: (n) => { addYearOption(n); $('age').value = n; $('age').onchange(); },
    view: () => { hideName(); showMenu(!document.body.classList.contains('menu')); },
    plants: () => $('guide').click(),
    edit: () => (editable ? setEdit(true) : copy()),
  },
});
// The views to choose from.
const LOOK = { garden: 'Stand at the garden', sidewalk: 'From the sidewalk', street: 'From the street', orbit: 'The whole garden', plan: 'From above' };
const newButton = (textContent, onclick) => Object.assign(document.createElement('button'), { textContent, onclick });
$('views').replaceChildren(...Object.entries(LOOK).filter(([k]) => cameras.views.includes(k)).map(([k, t]) => newButton(t, () => { showMenu(false); if (editor.near) { editor.look(false); editor.refresh(); } setCamera(k); })),
  Object.assign(newButton('Year of color', () => { showMenu(false); $('strip').querySelector('.fold')?.click(); }), { className: 'onphone' }));

updatePlants();
for (const p of scenePlants) spots.set(p.seed, field.add(p));
// With no date in the address, open on the day with the most flowers.
if (!q.get('date') && !render) {
  const day = bestDay(yearOfColor(living(), state.age));
  if (day != null) { state.date = dateOfDay(day); showDate(); }
}
updatePlants();
field.work(Infinity);
applySun();
strip = new ColorStrip($('strip'), index, (day) => goToDay(day, true));
showStrip();
strip.setDay(field.day);
countLost();

// Edit mode. Each finished step is saved in the browser and goes to the undo list.
const history = new History(G);
function changed(done) {
  showGarden();
  showNewPlants();
  countLost();
  if (!done) return;
  updatePlants(); // the neighbors of a moved plant stand in another way
  history.save(G);
  save();
  showStrip();
  if (!seasonPlaying) refreshSunMap();
}
let asksToKeep = false, saveFailed = false;
function save() {
  // Ask the browser to keep the gardens. Safari can still clear a page that nobody opens for a week (see docs/hosting-plan.md).
  if (!asksToKeep) { asksToKeep = true; navigator.storage?.persist?.().catch(() => {}); }
  try { store.put(savedId, G); lastSaved = JSON.stringify(store.get(savedId)); if (saveFailed) say(''); saveFailed = false; } catch (e) { saveFailed = true; say(`Not saved: ${e.message}`, true); }
}
function jump(g) {
  if (!g) return;
  show({ ...g, state: G.state, north_deg: G.north_deg }); // these are settings, so Undo leaves them
  save();
}
function show(g) {
  G = g;
  showGarden(); showNewPlants(); countLost(); editor.refresh(); refreshSunMap();
  showStrip();
}
// The same garden can be open in two tabs. A tab that comes back takes the newer version, so that it cannot save its old one over it.
let lastSaved = editable ? JSON.stringify(store.get(savedId)) : null;
async function takeNewer() {
  if (!editable || document.hidden || editor.drag) return;
  const saved = store.get(savedId), text = JSON.stringify(saved);
  if (!saved || text === lastSaved) return;
  try {
    const g = parseGarden(saved, known);
    await Promise.all([...new Set(g.plants.map((p) => p.plant))].map(ensure));
    lastSaved = text;
    place.setNorth(g.north_deg ?? 0);
    show(g);
    history.save(G);
    applySun();
    home.state = G.state ?? home.state;
    showGardenName(); editor.onMarks?.();
  } catch (e) { say(e.message, true); }
}
addEventListener('storage', takeNewer);
addEventListener('focus', takeNewer);
addEventListener('pageshow', takeNewer);
document.addEventListener('visibilitychange', takeNewer);
function setHome(change) {
  Object.assign(home, change);
  saveState(localStorage, home);
  if (!('state' in change)) return;
  if (editable) { G.state = home.state || undefined; save(); }
  placeSun(); applySun(); refreshSunMap();
}
// The garden turns under the view, so the view turns with it.
function setNorth(deg) {
  G.north_deg = deg || undefined;
  save();
  place.setNorth(deg);
  setCamera(cameras.kind);
  applySun(); refreshSunMap();
}
// The things that are not plants, all at once (from another garden).
function setThings(list) {
  if (list.length) G.things = list; else delete G.things;
  editor.clear();
  changed(true);
  editor.refresh();
}
const picker = new Picker({ index, home: () => home, onHome: setHome });
const pick = (options) => { if (seasonPlaying) setPlay(false); return picker.open(options); };
$('guide').onclick = () => pick();
function lookAtThing(t) {
  things.fromAbove(true, G.things?.indexOf(t) ?? -1); // another tree must not hide it
  if (!t) { setCamera('plan'); return; }
  const b = boxOf(t), fence = t.from && [t.to[0] - t.from[0], t.to[1] - t.from[1]];
  setCamera('orbit');
  cameras.lookAt({ x: (b.x0_ft + b.x1_ft) / 2, z: (b.z0_ft + b.z1_ft) / 2, long: fence ? Math.min(30, Math.hypot(...fence)) : t.width_ft, high: highOf(t), turn: fence ? THREE.MathUtils.radToDeg(Math.atan2(fence[1], fence[0])) : t.turn_deg ?? 0 });
}
const editor = new Editor({
  site, cameras, dom: renderer.domElement, panel: $('editor'), index, ensure, pick, changed,
  // The sun of the growing season, not of the date on show.
  bedSun: (b) => sunMap.bedSun(b, ['05-15', '07-01', '08-15'].map((d) => `${YEAR}-${d}`)),
  dataOf: (id) => species[id]?.plant, onLook: lookAtThing, garden: () => G, undo: () => jump(history.undo()), redo: () => jump(history.redo()), finish: () => setEdit(false),
});
const grid = new Grid(site, cameras, $('grid'));
let startedEmpty = false;
const openGarden = (query) => { location.assign(query ? `?${query}` : location.pathname); };
const gardens = new Gardens({
  store, index, siteInfo, savedId, load: getJson, now: savedId || shared !== null ? '' : asked.get('garden') ? `garden=${asked.get('garden')}` : `yard=${asked.get('yard')}`,
  does: { open: openGarden, fresh: () => details.fresh() },
});
const showGardens = (message) => { if (seasonPlaying) setPlay(false); showMenu(false); gardens.open(message); };
const addGarden = (g, more = '') => openGarden(`saved=${encodeURIComponent(store.add(g))}${more}`);
function copy() {
  try { addGarden({ ...G, name: store.newName(`My ${G.name.toLowerCase()}`) }, '&edit=1'); } catch (e) { say(`Not saved: ${e.message}`); }
}
// The garden's name leads to its details.
const details = new Details({
  garden: () => G, editable, store, siteInfo, index, state: () => home.state,
  does: {
    rename: (name) => { G.name = name; changed(true); editor.refresh(); showGardenName(); },
    state: (code) => setHome({ state: code }), north: setNorth, things: setThings, share: () => shareGarden(G, touch), copy, gardens: () => showGardens(),
    remove: () => { showGardens(); gardens.remove(savedId); }, create: (g) => addGarden(g, '&edit=1'),
  },
});
const showDetails = () => { if (seasonPlaying) setPlay(false); showMenu(false); details.open(); };
$('compass').onclick = showDetails;
$('label').onclick = () => { if (isPhone() && !editor.on) showDetails(); };
function showGardenName() {
  if (!render) document.title = `${G.name} · Native garden`; // a browser tab with the garden's name is easy to find
  $('garden').replaceChildren(Object.assign(document.createElement('h3'), { textContent: G.name }),
    newButton(editor.on ? 'Done' : editable ? 'Edit' : 'Edit a copy', () => (editable ? setEdit(!editor.on) : copy())), newButton('Garden details', showDetails), newButton('My gardens', () => showGardens()));
  updateLabel();
}
function setEdit(on) {
  showMenu(false);
  hideName();
  document.body.classList.toggle('editing', on);
  // A new garden starts at its empty bed, so that the next step shows.
  if (on) startedEmpty = !G.plants.length;
  if (startedEmpty && on) { if (G.beds.length) editor.bed = 0; else editor.tool = 'bed'; } // empty land starts with a bed to draw
  editor.setOn(on);
  showLives();
  things.fromAbove(on);
  grid.editing = on;
  showGardenName();
  if (on) { setCamera('plan'); return; }
  if (cameras.kind === 'plan' || cameras.kind === 'near') setCamera('garden');
  const day = startedEmpty ? bestDay(rows) : null;
  if (day != null) goToDay(day, true); // the first look at a new garden: its best day
}
showGardenName();
// A message in the bar at the top. always: also over the editor.
function say(text, always = false) {
  $('sharedText').textContent = text;
  $('keep').hidden = true;
  $('shared').hidden = !text;
  $('shared').classList.toggle('always', always);
  $('notNow').onclick = () => { $('shared').hidden = true; };
}
// On a phone, the panel covers the garden, so it opens from the bar and closes with a button or a tap on the garden.
function showMenu(on) { document.body.classList.toggle('menu', on); if (on) $('panel').scrollTop = 0; }
$('closeMenu').onclick = () => showMenu(false);
renderer.domElement.addEventListener('pointerdown', () => showMenu(false));

// A click on a plant shows its name. In the editor, a click selects the plant.
let named = null;
function hideName() { named = null; $('name').hidden = true; }
function showName(s) {
  named = s;
  $('name').hidden = false;
  const card = index[s.plant], dot = Object.assign(document.createElement('span'), { className: 'dot' }), text = document.createElement('span');
  dot.style.background = card.bloom;
  text.append(Object.assign(document.createElement('b'), { textContent: card.name }), Object.assign(document.createElement('small'), { textContent: s.sp.plant.scientific_name }));
  $('name').replaceChildren(dot, text, Object.assign(document.createElement('button'), { textContent: 'About', onclick: () => pick({ id: s.plant }) }));
}
let press = null;
renderer.domElement.addEventListener('pointerdown', (e) => { press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!press || editor.on || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8 || e.timeStamp - press.t > 600) return;
  press = null;
  const ray = new THREE.Raycaster(), near = e.pointerType === 'touch' ? 12 : 4;
  // Stems are thin, so look around the point too.
  for (const [dx, dy] of [[0, 0], [near, 0], [-near, 0], [0, near], [0, -near]]) {
    ray.setFromCamera(new THREE.Vector2(((e.clientX + dx) / innerWidth) * 2 - 1, 1 - ((e.clientY + dy) / innerHeight) * 2), cameras.current);
    const s = field.plantAt(ray);
    if (s) { showName(s); return; }
  }
  hideName();
});

setCamera(q.get('cam') || 'garden', (q.get('az') || 'SE').toUpperCase());
refreshSunMap();
if (editable && q.get('edit') === '1') setEdit(true);
if (render) {
  if (loadError) throw new Error(loadError);
  renderer.render(scene, cameras.current);
  const r = renderer.info.render;
  document.title = `rendered: ${field.spots.size} plants, ${r.calls} draw calls, ${r.triangles} triangles`;
} else {
  // Draw only while something changes: a still garden uses no battery. Each input keeps the page awake for a moment.
  let awakeUntil = performance.now() + 2000, resting = false;
  const wake = () => { awakeUntil = performance.now() + 1000; };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'input', 'change', 'click', 'resize']) addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', wake);
  renderer.domElement.addEventListener('webglcontextrestored', wake);
  editor.onMarks = wake; // these can change after a file loads, so after the input
  addEventListener('resize', () => {
    cameras.resize(innerWidth / innerHeight);
    renderer.setSize(innerWidth, innerHeight);
    updateLabel();
  });
  // A slow screen gets fewer pixels, and then fewer shadow updates. `slow` counts late frames in which no plant was built.
  let slow = 0, seen = 0, shadowEvery = isPhone() ? 160 : 80;
  function checkSpeed(ms) {
    if (ms > 250 || document.hidden || buildMs > 1) return; // a page in the background is not a slow screen
    seen++;
    if (ms > 45) slow++;
    if (seen < 40) return;
    if (slow > 20) {
      if (sharpness > 1) { sharpness = Math.max(1, sharpness * 0.75); renderer.setPixelRatio(sharpness); } else shadowEvery = 500;
    }
    seen = slow = 0;
  }
  window.yard = { editor, dock, wake, speed: () => ({ sharpness, shadowEvery, resting }), things, sunMap, picker, garden: () => G, renderer, scene, field, cameras, state, sun }; // for the console and for speed checks
  renderer.shadowMap.autoUpdate = false;
  let shadowMerges = -1, shadowsAt = 0;
  let last = performance.now(), frames = 0, since = last, ready = false;
  renderer.setAnimationLoop((now) => {
    if (picker.isOpen) { last = now; resting = true; return; } // The guide covers the yard, so the yard rests.
    if (now > awakeUntil && !seasonPlaying && !field.busy && !shadowsOld && field.merges === shadowMerges) {
      if (!resting) $('perf').textContent = 'resting';
      resting = true; last = now;
      return;
    }
    if (resting) { resting = false; frames = 0; since = last = now; } else checkSpeed(now - last);
    // Performance readout: frames per second, draw calls and triangles of the last frame.
    frames++;
    if (now - since > 500) {
      const r = renderer.info.render;
      $('perf').textContent = `${Math.round((frames * 1000) / (now - since))} fps · ${r.calls} draw calls · ${(r.triangles / 1e6).toFixed(2)} M triangles`
        + (seasonPlaying || field.pending.size ? ` · plant rebuilds ${Math.round(buildMs)} ms a frame, ${field.pending.size} waiting` : '');
      frames = 0; since = now;
    }
    if (seasonPlaying) {
      // A slow rebuild makes the next frame late, so that frame moves more days: the season keeps its speed.
      dayCarry += Math.min(2, (now - last) / 1000) * dock.speed;
      if (dayCarry >= 1) {
        const n = Math.floor(dayCarry);
        dayCarry -= n;
        advanceDays(n);
      }
    }
    // Rebuild the plants whose stage changed, a few each frame.
    frameMs += (Math.min(50, now - last) - frameMs) * 0.05;
    buildMs = field.work(buildBudget(), cameras.current);
    last = now;
    cameras.update();
    fitHaze();
    grid.update();
    // Shadows cost a second drawing of every plant, so redraw them only after a change, and while
    // things keep changing, at most every 80 ms.
    if (field.merges !== shadowMerges) { shadowMerges = field.merges; shadowsOld = true; }
    if (shadowsOld && now - shadowsAt > shadowEvery) { renderer.shadowMap.needsUpdate = true; shadowsOld = false; shadowsAt = now; }
    renderer.render(scene, cameras.current);
    if (!ready) { ready = true; begin(); if (isNoticeDue(localStorage) && !document.getElementById('welcome')) notice(localStorage); }
  });
}

// The first picture is there: take the "loading" screen away, and greet a new visitor.
function begin() {
  document.body.classList.add('ready');
  $('loading').remove();
  if (loadError && !savedId && shared === null) say(loadError);
  if (loadError && (savedId || shared !== null)) { gardens.open(`${loadError} Your gardens are here:`); return; }
  if (shared !== null) {
    $('shared').hidden = false;
    $('keep').onclick = () => { try { openGarden(`saved=${encodeURIComponent(store.add({ ...G, name: store.newName(G.name) }))}`); } catch (e) { $('sharedText').textContent = `Not saved: ${e.message}`; } };
    $('notNow').onclick = () => { $('shared').hidden = true; };
    return;
  }
  if (savedId && G.waiting) {
    const n = G.waiting.length;
    say(`${n} ${n === 1 ? 'plant' : 'plants'} in this garden cannot show now: this version of the app does not have ${n === 1 ? 'it' : 'them'}. The garden keeps ${n === 1 ? 'it' : 'them'}.`);
  }
  if (savedId || loadError || !isFirstVisit(localStorage)) return;
  welcome(localStorage, known.length, home.state, {
    state: (code) => setHome({ state: code }),
    season: () => { goToDay(91); openPlay(); },
    garden: () => details.fresh(),
    plants: () => pick(),
  });
}
