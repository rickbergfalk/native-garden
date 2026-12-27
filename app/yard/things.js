// The things that are not plants, in the scene: ground, fences, buildings and general trees (see ../things.js).
// Each thing is one group in its own frame. It also has simple hidden shapes that block the sun for the hours of sun.
import * as THREE from 'three';
import { FT, mat } from './site.js';
import { makeRng } from '../rng.js';
import { outlineOf } from '../shape.js';
import { COLORS, doorOf, groupOf, leavesOn } from '../things.js';

const colorOf = (field, key) => COLORS[field][key][1];
const shade = (mesh) => { mesh.castShadow = mesh.receiveShadow = true; return mesh; };

// Small pictures that repeat. The geometry's texture coordinates are inches, and each picture is w × h inches.
const pictures = new Map();
export function picture(name) {
  if (pictures.has(name)) return pictures.get(name);
  const [w, h, draw] = PICTURES[name], c = document.createElement('canvas'), g = c.getContext('2d'), rng = makeRng(7).next;
  c.width = c.height = 256;
  g.scale(256 / w, 256 / h);
  draw(g, rng, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / w, 1 / h);
  t.anisotropy = 8;
  pictures.set(name, t);
  return t;
}
const fill = (g, color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
const gray = (v) => `rgb(${v},${v},${v})`;
const speckle = (g, rng, w, h, n, size, colors) => { for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(rng() * colors.length)]; g.beginPath(); g.arc(rng() * w, rng() * h, size * (0.5 + rng()), 0, 7); g.fill(); } };
// Rows of blocks, each second row shifted by half a block. It repeats without a seam.
function rows(g, rng, w, h, long, high, gap, joint, colors) {
  fill(g, joint, 0, 0, w, h);
  for (let r = 0; r * high < h - 0.01; r++) for (let i = 0; i * long < w - 0.01; i++) {
    const x = i * long + (r % 2 ? long / 2 : 0), color = colors[Math.floor(rng() * colors.length)];
    for (const at of x + long > w ? [x, x - w] : [x]) fill(g, color, at + gap / 2, r * high + gap / 2, long - gap, high - gap);
  }
}
const PICTURES = {
  // The two kinds of bed.
  soil: [40, 40, (g, rng, w, h) => { fill(g, '#6e5a43', 0, 0, w, h); speckle(g, rng, w, h, 900, 0.35, ['#66523c', '#77634b', '#6a563f', '#5f4c38']); }],
  sand: [40, 40, (g, rng, w, h) => { fill(g, '#b59a6c', 0, 0, w, h); speckle(g, rng, w, h, 1100, 0.25, ['#ab9063', '#bfa577', '#c7ae82', '#a38a5e']); }],
  loam: [40, 40, (g, rng, w, h) => { fill(g, '#54422f', 0, 0, w, h); speckle(g, rng, w, h, 900, 0.4, ['#4a3929', '#5e4a36', '#66523c', '#433324']); }],
  clay: [40, 40, (g, rng, w, h) => { fill(g, '#8a5f43', 0, 0, w, h); speckle(g, rng, w, h, 500, 0.8, ['#80573d', '#94684a', '#8f6446']); }],
  rocky: [40, 40, (g, rng, w, h) => { fill(g, '#6e5d49', 0, 0, w, h); speckle(g, rng, w, h, 700, 0.35, ['#625240', '#7a6853']); speckle(g, rng, w, h, 90, 0.9, ['#9a958b', '#87827a', '#aca69b', '#777168']); }],
  mulch: [36, 36, (g, rng, w, h) => {
    fill(g, '#40342a', 0, 0, w, h);
    for (let i = 0; i < 620; i++) { // chips of bark, drawn again on the other side where they cross an edge
      const x = rng() * w, y = rng() * h, a = rng() * 3.14, long = 1 + rng() * 2.6, wide = 0.35 + rng() * 0.7, color = ['#5f4e3e', '#6e5b48', '#524436', '#7d6952', '#4a3d31', '#66533f'][Math.floor(rng() * 6)];
      for (const dx of [0, -w, w]) for (const dy of [0, -h, h]) { g.save(); g.translate(x + dx, y + dy); g.rotate(a); fill(g, color, -long / 2, -wide / 2, long, wide); g.restore(); }
    }
  }],
  concrete: [60, 60, (g, rng, w, h) => { fill(g, '#c4c1b8', 0, 0, w, h); speckle(g, rng, w, h, 500, 0.4, ['#bab7ae', '#cdcac2']); fill(g, '#9f9c94', 0, 0, w, 0.5); fill(g, '#9f9c94', 0, 0, 0.5, h); }],
  asphalt: [36, 36, (g, rng, w, h) => { fill(g, '#4b4b4d', 0, 0, w, h); speckle(g, rng, w, h, 1500, 0.22, ['#5a5a5c', '#424244', '#66655f']); }],
  gravel: [30, 30, (g, rng, w, h) => { fill(g, '#8f8778', 0, 0, w, h); speckle(g, rng, w, h, 1600, 0.5, ['#b3aa99', '#a19888', '#c6beaf', '#7d7567', '#948d83']); }],
  pavers: [48, 48, (g, rng, w, h) => rows(g, rng, w, h, 12, 8, 0.35, '#7f786c', ['#b5a893', '#a99c88', '#beb29f', '#a39a8c'])],
  brick: [32, 32, (g, rng, w, h) => rows(g, rng, w, h, 8, 4, 0.3, '#8e8378', ['#97543f', '#a35d46', '#8b4b39', '#a8674f'])],
  deck: [96, 24, (g, rng, w, h) => { for (let y = 0; y < h; y += 6) { fill(g, ['#a87d55', '#b18760', '#a17750', '#ab825b'][y / 6], 0, y, w, 6); fill(g, '#5f4630', 0, y, w, 0.35); for (let i = 0; i < 12; i++) fill(g, '#8f6a4666', rng() * w, y + 0.6 + rng() * 5, 10 + rng() * 20, 0.12); } }],
  // The walls take their color from the paint, so these are gray.
  wallboards: [64, 24, (g, rng, w, h) => { fill(g, gray(255), 0, 0, w, h); for (let y = 0; y < h; y += 6) { fill(g, gray(190), 0, y, w, 0.7); fill(g, gray(238), 0, y + 0.7, w, 1.4); } }],
  wallbatten: [32, 32, (g, rng, w, h) => { fill(g, gray(250), 0, 0, w, h); for (let x = 0; x < w; x += 16) { fill(g, gray(180), x, 0, 0.6, h); fill(g, gray(255), x + 0.6, 0, 2, h); fill(g, gray(195), x + 2.6, 0, 0.6, h); } }],
  wallbrick: [32, 32, (g, rng, w, h) => rows(g, rng, w, h, 8, 2.6667, 0.4, gray(205), [gray(240), gray(225), gray(250), gray(214)])],
  wallplain: [48, 48, (g, rng, w, h) => { fill(g, gray(250), 0, 0, w, h); speckle(g, rng, w, h, 600, 0.4, [gray(243), gray(255)]); }],
  roof: [36, 24, (g, rng, w, h) => { rows(g, rng, w, h, 12, 6, 0.25, gray(215), [gray(236), gray(222), gray(250), gray(230)]); for (let y = 0; y < h; y += 6) fill(g, gray(140), 0, y, w, 1); }],
};

// Many boxes of one material in one mesh: [w, h, d, x, y, z, turn around y].
function boxes(list, material) {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length), o = new THREE.Object3D();
  list.forEach(([w, h, d, x, y, z, turn = 0], i) => { o.position.set(x, y, z); o.rotation.y = turn; o.scale.set(w, h, d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  return shade(m);
}
// A hidden shape for the hours of sun. The raycaster also finds what is not visible.
function blocker(geometry, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.position.set(x, y, z);
  m.visible = false;
  return m;
}

const GROUND_HIGH = { deck: 6 }, PAVED = 1.2; // inches above the lawn
function ground(t, i) {
  const shape = new THREE.Shape(outlineOf(t).map(([x, z]) => new THREE.Vector2(x * FT, -z * FT))), g = new THREE.Group();
  // A later one lies on an earlier one.
  const m = shade(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: (GROUND_HIGH[t.kind] ?? PAVED) + Math.min(i, 10) * 0.12, bevelEnabled: false }).rotateX(-Math.PI / 2), mat('#ffffff', { map: picture(t.kind) })));
  m.castShadow = t.kind === 'deck';
  g.add(m);
  return { group: g, blocks: [] };
}

function fence(t) {
  const long = Math.hypot(t.to[0] - t.from[0], t.to[1] - t.from[1]) * FT, high = t.height_ft * FT, g = new THREE.Group(), list = [];
  g.position.set(((t.from[0] + t.to[0]) / 2) * FT, 0, ((t.from[1] + t.to[1]) / 2) * FT);
  g.rotation.y = -Math.atan2(t.to[1] - t.from[1], t.to[0] - t.from[0]);
  const posts = Math.max(1, Math.round(long / 96));
  for (let i = 0; i <= posts; i++) list.push([4, high + (t.style === 'boards' ? 2 : 4), 4, -long / 2 + (i / posts) * long, high / 2 + 1, 0]);
  if (t.style === 'rails') for (const k of t.height_ft < 3 ? [0.4, 0.85] : [0.28, 0.58, 0.88]) list.push([long, 5, 2.5, 0, k * high, 0]);
  else {
    const wide = t.style === 'boards' ? 5.8 : 3.2, step = t.style === 'boards' ? 6 : 6.4, n = Math.max(1, Math.round(long / step));
    for (let i = 0; i < n; i++) list.push([wide * (long / n / step), high - 2, 0.9, -long / 2 + ((i + 0.5) / n) * long, high / 2 + 1, 2.4]);
    for (const k of [0.18, 0.82]) list.push([long, 3.4, 1.6, 0, k * high, 1.1]);
  }
  g.add(boxes(list, mat(colorOf('color', t.color))));
  // Pickets and rails let most of the sun through, so for the hours of sun they do not count.
  return { group: g, blocks: t.style === 'boards' ? [blocker(new THREE.BoxGeometry(long, high, 1), 0, high / 2, 2.4)] : [] };
}

const EAVE = 14; // inches that the roof goes past the walls
const PITCH = { gable: 0.5, hip: 0.45, slant: 0.22, flat: 0 }; // rise over run
function porch(t) {
  const W = t.width_ft * FT, D = t.depth_ft * FT, H = t.height_ft * FT, SLOPE = 0.1, g = new THREE.Group(), blocks = [];
  g.position.set(t.x_ft * FT, 0, t.z_ft * FT);
  g.rotation.y = THREE.MathUtils.degToRad(-t.turn_deg);
  g.add(boxes([[W, 7, D, 0, 3.5, 0]], mat('#bcb8ae')));
  if (!t.covered) return { group: g, blocks };
  // The roof is lowest at the front, and goes a little past the posts there and at the sides. The back stays at the wall.
  const under = (z) => H + (D / 2 - z) * SLOPE, n = Math.max(2, Math.round(W / 96) + 1), posts = [];
  for (const z of [D / 2 - 5, 3 - D / 2]) for (let i = 0; i < n; i++) if (z > 0 || i === 0 || i === n - 1) posts.push([6, under(z) + 1, 6, -W / 2 + 5 + (i / (n - 1)) * (W - 10), (under(z) + 1) / 2, z]);
  g.add(boxes(posts, mat('#f2f0ea')));
  const roof = shade(new THREE.Mesh(new THREE.BoxGeometry(W + 16, 5, Math.hypot(1, SLOPE) * (D + 8)), mat(colorOf('roof_color', t.roof_color))));
  roof.position.set(0, under(4) + 2.5, 4);
  roof.rotation.x = Math.atan(SLOPE);
  g.add(roof);
  blocks.push(roof);
  return { group: g, blocks };
}

function building(t) {
  if (t.kind === 'porch') return porch(t);
  const W = t.width_ft * FT, D = t.depth_ft * FT, H = t.height_ft * FT, g = new THREE.Group(), blocks = [];
  g.position.set(t.x_ft * FT, 0, t.z_ft * FT);
  g.rotation.y = THREE.MathUtils.degToRad(-t.turn_deg);
  const wallMat = mat(colorOf('wall', t.wall), { map: picture(`wall${t.siding}`), shadowSide: THREE.DoubleSide }), roofMat = mat(colorOf('roof_color', t.roof_color), { map: picture('roof'), side: THREE.DoubleSide });
  const trim = mat('#f2f0ea'), glass = mat('#3d4a54', { roughness: 0.35 }), door = mat(t.kind === 'shed' ? '#efece4' : '#7d4a3a');

  // The walls and the roof stand in a frame with the ridge along x. A turned roof turns that frame by 90 degrees.
  // The ridge follows the long side of the building.
  const alongX = (W >= D) !== t.roof_turned, long = alongX ? W : D, across = alongX ? D : W, frame = new THREE.Group();
  if (!alongX) frame.rotation.y = Math.PI / 2;
  g.add(frame);
  const rise = PITCH[t.roof] * (t.roof === 'slant' ? across : across / 2);
  const wall = (points, turn, x, z) => { const m = shade(new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(points.map((p) => new THREE.Vector2(...p)))), wallMat)); m.rotation.y = turn; m.position.set(x, 0, z); frame.add(m); };
  const a = across / 2, l = long / 2, slant = t.roof === 'slant';
  // Seen from outside, the x of the wall at +l goes from the front to the back.
  const top = { gable: [[a, H], [0, H + rise], [-a, H]], slant: [[a, H + rise], [-a, H]] }[t.roof] ?? [[a, H], [-a, H]];
  wall([[-a, 0], [a, 0], ...top], Math.PI / 2, l, 0);
  wall([[-a, 0], [a, 0], ...top.map(([x, y]) => [-x, y]).reverse()], -Math.PI / 2, -l, 0);
  wall([[-l, 0], [l, 0], [l, H], [-l, H]], 0, 0, a);
  wall([[-l, 0], [l, 0], [l, H + (slant ? rise : 0)], [-l, H + (slant ? rise : 0)]], Math.PI, 0, -a);

  const slope = PITCH[t.roof], L = l + EAVE, A = a + EAVE, low = H - EAVE * slope, thick = 5;
  // One roof side: its corners from above, and the same corners a little higher for a thick edge.
  const side = (corners) => {
    const n = corners.length, at = [...corners, ...corners.map(([x, y, z]) => [x, y + thick, z])], faces = [];
    for (let i = 1; i < n - 1; i++) faces.push([n, n + i, n + i + 1], [0, i + 1, i]);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([i, j, n + j], [i, n + j, n + i]); }
    const flat = faces.flat().map((k) => at[k]), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(flat.flat(), 3));
    // The rows of shingles follow the eave: x or z along it, and the distance up the slope.
    const alongZ = corners[0][0] === corners[1][0], up = Math.hypot(1, slope);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(flat.flatMap(([x, , z]) => (alongZ ? [z, -Math.abs(x) * up] : [x, -z * Math.sign(corners[0][2]) * up])), 2));
    geo.computeVertexNormals();
    frame.add(shade(new THREE.Mesh(geo, roofMat)));
    const b = blocker(geo.clone());
    frame.add(b);
    blocks.push(b);
  };
  const peak = H + rise;
  if (t.roof === 'gable') { side([[-L, low, A], [L, low, A], [L, peak, 0], [-L, peak, 0]]); side([[L, low, -A], [-L, low, -A], [-L, peak, 0], [L, peak, 0]]); }
  else if (t.roof === 'hip') {
    const r = Math.max(0, L - A), hip = low + A * slope; // the ridge is shorter than the roof by the same slope at the ends
    side([[-L, low, A], [L, low, A], [r, hip, 0], [-r, hip, 0]]); side([[L, low, -A], [-L, low, -A], [-r, hip, 0], [r, hip, 0]]);
    side([[L, low, A], [L, low, -A], [r, hip, 0]]); side([[-L, low, -A], [-L, low, A], [-r, hip, 0]]);
  } else side([[-L, low, A], [L, low, A], [L, peak + EAVE * slope, -A], [-L, peak + EAVE * slope, -A]]);
  const body = blocker(new THREE.BoxGeometry(W, H, D), 0, H / 2, 0);
  g.add(body);
  blocks.push(body);

  // Doors and windows: thin boxes on the walls. The front is at +z.
  const panes = [], trims = [], doors = [], whites = [];
  const put = (list, face, x, y, w, h, out) => {
    const [turn, far] = { front: [0, D / 2], back: [Math.PI, D / 2], right: [Math.PI / 2, W / 2], left: [-Math.PI / 2, W / 2] }[face], s = Math.sin(turn), c = Math.cos(turn);
    list.push([w, h, 2, x * c + (far + out - 1) * s, y, -x * s + (far + out - 1) * c, turn]);
  };
  const isShed = t.kind === 'shed', taken = [];
  const own = t.kind === 'garage', high = Math.min(7.2 * FT, H - 8), gate = doorOf(t), garage = gate ? gate.width * FT : 0, garageX = gate ? gate.at * FT : 0;
  if (garage > 0) { put(whites, 'front', garageX, high / 2, garage, high, 0.8); for (let i = 1; i < 4; i++) put(trims, 'front', garageX, (i * high) / 4, garage, 0.8, 1.2); taken.push([garageX - garage / 2, garageX + garage / 2]); }
  // The front door is in the longer part of the wall beside the garage door.
  const free = !garage ? [-W / 2, W / 2] : garageX > 0 ? [-W / 2, garageX - garage / 2] : [garageX + garage / 2, W / 2], doorX = (free[0] + free[1]) / 2, doorW = Math.min(isShed ? 48 : 38, W * 0.5, free[1] - free[0] - 12), doorH = Math.min(82, H * 0.88);
  if (!own && doorW > 20) { put(trims, 'front', doorX, doorH / 2, doorW + 7, doorH + 4, 0.4); put(doors, 'front', doorX, doorH / 2, doorW, doorH, 0.9);
  taken.push([doorX - doorW / 2 - 6, doorX + doorW / 2 + 6]); }
  const floors = isShed || own ? 1 : Math.max(1, Math.round(t.height_ft / 9.5));
  const [ww, wh, every] = isShed ? [22, 26, 90] : [36, 52, 110];
  for (const [face, wide] of [['front', W], ['back', W], ['left', D], ['right', D]]) {
    const n = Math.floor((wide - 24) / every) || (wide > ww + 40 ? 1 : 0);
    for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * wide, y = (f + 0.56) * (H / floors) + 2;
      if ((own && face === 'front') || y + wh / 2 > H - 4 || (face === 'front' && !f && taken.some(([p, q]) => x + ww / 2 > p - 6 && x - ww / 2 < q + 6))) continue;
      put(trims, face, x, y, ww + 7, wh + 7, 0.4); put(panes, face, x, y, ww, wh, 0.8);
      put(trims, face, x, y, ww, 1.6, 1.1);
    }
  }
  for (const [list, m] of [[panes, glass], [trims, trim], [doors, door], [whites, mat('#e9e6dd')]]) if (list.length) g.add(boxes(list, m));
  return { group: g, blocks };
}

// A general tree: a trunk, some branches, and many small leaf pieces. Its leaf normals point away from the middle of
// the crown, so that the crown has a light side and a dark side.
const LEAVES = 7000, YOUNG = new THREE.Color('#a9c46c'), SUMMER = new THREE.Color('#5d8044'), FALL = new THREE.Color('#d08a34'), NEEDLES = new THREE.Color('#41603f');
function tree(t) {
  const h = t.height_ft * FT, w = t.width_ft * FT, rng = makeRng(Math.round(t.height_ft * 7 + t.width_ft)).next, g = new THREE.Group(), green = t.kind === 'evergreen';
  g.position.set(t.x_ft * FT, 0, t.z_ft * FT);
  g.rotation.y = (t.x_ft * 1.7 + t.z_ft) % 6.28; // two trees of one size do not look the same
  const bare = green ? h * 0.06 : Math.min(h * 0.24, 9 * FT), cy = (bare + h) / 2, rx = w / 2, ry = (h - bare) / 2, wood = mat(green ? '#6b4f3a' : '#75675a');
  const limb = (from, to, r0, r1) => {
    const d = new THREE.Vector3().subVectors(to, from), m = shade(new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 7), wood));
    m.position.copy(from).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(m);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), thick = Math.max(1.5, h * 0.016);
  limb(V(0, 0, 0), V(0, green ? h * 0.97 : h * 0.72, 0), thick, thick * 0.25);
  const clumps = [];
  if (!green) for (let i = 0; i < 34; i++) {
    // Clumps on the crown, a branch to each second one.
    const u = 1 - (2 * (i + 0.5)) / 34, a = i * 2.39996 + rng() * 0.4, s = Math.sqrt(1 - u * u), k = 0.52 + rng() * 0.3, p = V(Math.cos(a) * s * rx * k, cy + u * ry * k, Math.sin(a) * s * rx * k);
    clumps.push([p, 0.2 + rng() * 0.14]);
    if (i % 2) { const at = V(0, Math.min(h * 0.66, bare * 0.85 + (p.y - bare) * 0.45), 0); limb(at, p, thick * 0.34, thick * 0.08); for (let j = 0; j < 2; j++) limb(at.clone().lerp(p, 0.55), p.clone().add(V((rng() - 0.5) * rx * 0.5, (rng() - 0.2) * ry * 0.4, (rng() - 0.5) * rx * 0.5)), thick * 0.14, thick * 0.04); }
  }
  const at = [], normals = [], colors = [], index = [], middle = V(0, cy, 0), p = V(), n = V(), side = V(), up = V(), size = Math.max(3, Math.sqrt(w * h) * (green ? 0.022 : 0.019));
  for (let i = 0; i < LEAVES; i++) {
    if (green) {
      // Layers of branches on a cone. The tips hang a little.
      const y = 1 - Math.sqrt(rng()), layer = (y * 13) % 1, a = rng() * Math.PI * 2, r = rx * (1 - y) * (1.02 - layer * 0.42) * (0.75 + 0.25 * Math.sqrt(rng()));
      p.set(Math.cos(a) * r, bare + y * (h - bare) - r * 0.12, Math.sin(a) * r);
      n.set(Math.cos(a), 0.55, Math.sin(a)).normalize();
    } else {
      const [c, k] = clumps[i % clumps.length], a = rng() * Math.PI * 2, u = rng() * 2 - 1, s = Math.sqrt(1 - u * u), r = Math.cbrt(rng());
      p.set(c.x + Math.cos(a) * s * r * rx * k, c.y + u * r * ry * k, c.z + Math.sin(a) * s * r * rx * k);
      n.subVectors(p, middle).divide(V(rx, ry, rx)).normalize().add(V((rng() - 0.5) * 0.7, (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.7)).normalize();
    }
    side.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(n).normalize();
    up.crossVectors(n, side);
    const q = size * (0.7 + rng() * 0.7), c = 0.78 + rng() * 0.4, k = at.length / 3;
    for (const [x, y] of [[0, -1], [0.62, 0], [0, 1], [-0.62, 0]]) { at.push(p.x + (side.x * x + up.x * y) * q, p.y + (side.y * x + up.y * y) * q, p.z + (side.z * x + up.z * y) * q); normals.push(n.x, n.y, n.z); colors.push(c, c, c * 0.95); }
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  const leaves = shade(new THREE.Mesh(geo, mat(NEEDLES.clone(), { vertexColors: true, side: THREE.DoubleSide })));
  leaves.position.y = 0;
  g.add(leaves);
  // From above, in the editor, the crown is a clear disc, so that the plants under it show.
  const disc = new THREE.Mesh(new THREE.CircleGeometry(rx, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: green ? '#33512f' : '#4a7337', transparent: true, opacity: 0.32, depthWrite: false }));
  disc.position.y = 8;
  const stem = new THREE.Mesh(new THREE.CircleGeometry(Math.max(5, thick), 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#5a4636' }));
  stem.position.y = 9;
  const flat = new THREE.Group();
  flat.add(disc, stem);
  const crown = green ? blocker(new THREE.ConeGeometry(rx * 0.9, h - bare, 14), 0, cy, 0) : blocker(new THREE.IcosahedronGeometry(1, 2).scale(rx * 0.95, ry * 0.95, rx * 0.95), 0, cy, 0);
  g.add(crown);
  return { group: g, blocks: [crown], flat, leaves, green };
}

const BUILD = { ground, fence, building, tree };

export class Things {
  constructor(site) { Object.assign(this, { site, shown: [], day: 180, above: false }); }

  // Shows this list. A thing that did not change keeps its meshes. Returns whether something changed.
  show(list) {
    const old = new Map(this.shown.map((s) => [s.key, s])), next = [];
    list.forEach((t, i) => {
      const group = groupOf(t.kind), key = JSON.stringify([t, group === 'ground' ? i : 0, list.slice(0, i).filter((o) => JSON.stringify(o) === JSON.stringify(t)).length]);
      let s = old.get(key);
      if (s) old.delete(key); else {
        s = { key, ...BUILD[group](t, i) };
        this.site.add(s.group);
        if (s.flat) { s.flat.position.copy(s.group.position); this.site.add(s.flat); }
        for (const b of s.blocks) if (!b.parent) s.group.add(b);
      }
      next.push(s);
    });
    const changed = old.size > 0 || next.some((s) => !this.shown.includes(s));
    for (const s of old.values()) for (const root of [s.group, s.flat]) if (root) { this.site.remove(root); root.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); if (m.isInstancedMesh) m.dispose(); }); }
    this.shown = next;
    if (changed) { this.setDay(this.day); this.fromAbove(this.above, this.whole); }
    return changed;
  }

  // The leaves of the shade trees follow the season.
  setDay(day) {
    this.day = day;
    const { share, young, fall } = leavesOn(day);
    for (const s of this.shown) if (s.leaves && !s.green) {
      s.leaves.geometry.setDrawRange(0, Math.round(share * LEAVES) * 6);
      s.leaves.material.color.copy(SUMMER).lerp(YOUNG, young).lerp(FALL, fall);
    }
  }

  // on: trees are clear discs. whole: the place in the list of one tree that stays a tree.
  fromAbove(on, whole = -1) {
    Object.assign(this, { above: on, whole });
    this.shown.forEach((s, i) => { if (s.flat) { s.flat.visible = on && i !== whole; s.group.visible = !s.flat.visible; } });
  }

  // What blocks the sun on a day. A shade tree without its leaves lets the sun through.
  blockers(day) {
    const { share } = leavesOn(day);
    return this.shown.filter((s) => !s.leaves || s.green || share > 0.5).flatMap((s) => s.blocks);
  }
}
