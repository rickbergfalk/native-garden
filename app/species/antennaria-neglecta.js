// Antennaria neglecta (field pussytoes): a low, silvery mat. Runners join many small rosettes of spoon-shaped, gray-green
// leaves with a pale, woolly edge. In spring, short woolly stalks carry tight clusters of white, fuzzy heads (the "cat's paws"),
// which turn into cream fluff. The stalks are soon gone. The mat turns bronze at its old leaves in fall, and gray in winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The mat is the plant. It is one mesh (see ../carpet.js). Each rosette and each leaf has its own height and slope, so mats
// that overlap cross each other in lines and never lie in one plane.
// Real plants are male or female. This is the female look: its heads are the fuzzy ones, and they make the fluff.

import * as THREE from 'three';
import { makeRng, bell, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, mix, ramp, clamp01, TAU, GOLDEN, SOLID } from '../carpet.js';

const LEAF = [0, 0.3], BRUSH = [0.3, 0.6], FLUFF = [0.6, 0.9];

function matTexture(seed) {
  const rng = makeRng(seed * 13 + 5);
  const spoon = (g, w, h) => {
    const m = w / 2, r = w * 0.4;
    const shape = (k) => { g.beginPath(); g.moveTo(m - r * 0.2 * k, 0); g.bezierCurveTo(m - r * 0.35 * k, h * 0.35, m - r * 1.15 * k, h * 0.5, m - r * k, h * 0.76); g.bezierCurveTo(m - r * 0.8 * k, h * 0.93, m - r * 0.3 * k, h * 0.95, m, h * 0.985);
      g.bezierCurveTo(m + r * 0.3 * k, h * 0.95, m + r * 0.8 * k, h * 0.93, m + r * k, h * 0.76); g.bezierCurveTo(m + r * 1.15 * k, h * 0.5, m + r * 0.35 * k, h * 0.35, m + r * 0.2 * k, 0); g.closePath(); };
    shape(1); g.fillStyle = 'rgb(255,255,255)'; g.fill(); // the woolly edge
    g.save(); g.translate(0, -h * 0.004); shape(0.84); g.fillStyle = 'rgb(188,190,186)'; g.fill(); g.restore();
    g.strokeStyle = 'rgb(222,224,220)'; g.lineWidth = w * 0.035; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.9); g.stroke();
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${rng.uniform(0.1, 0.4)})`; g.fillRect(rng.uniform(0, w), rng.uniform(0, h), 1.5, rng.uniform(3, 9)); }
    g.globalCompositeOperation = 'source-over';
  };
  // Threads that leave a narrow base and spread. spread: how far; wild: how much they cross.
  const threads = (n, spread, wild, body) => (g, w, h) => {
    g.lineCap = 'round';
    if (body) { g.fillStyle = 'rgb(236,236,232)'; g.beginPath(); g.moveTo(w * 0.36, 0); g.quadraticCurveTo(w * 0.16, h * 0.5, w * 0.26, h * 0.76); g.lineTo(w * 0.74, h * 0.76); g.quadraticCurveTo(w * 0.84, h * 0.5, w * 0.64, 0); g.fill(); }
    for (let i = 0; i < n; i++) {
      const o = rng.uniform(-1, 1), x0 = w / 2 + o * w * 0.16, x1 = w / 2 + (o * spread + rng.uniform(-wild, wild)) * w * 0.46, y1 = h * rng.uniform(0.72, 0.97) * (1 - 0.14 * o * o), v = Math.round(rng.uniform(222, 255));
      g.strokeStyle = `rgba(${v},${v},${v - 4},${body ? 1 : 0.8})`; g.lineWidth = body ? 4 : 2.6;
      g.beginPath(); g.moveTo(x0, h * 0.04); g.quadraticCurveTo(x0 + (x1 - x0) * 0.2, y1 * 0.6, x1, y1); g.stroke();
    }
  };
  return atlas(512, 256, [[...LEAF, spoon, 215], [...BRUSH, threads(70, 0.85, 0.12, true), 240], [...FLUFF, threads(95, 1, 0.35, false), 245]]);
}

export function sharedLooks(P, seed = 1) {
  return { mat: fineMaterial(matTexture(seed), P.glow, 'pussytoes') };
}

// The look in bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, maturity: 1, lastMaturity: 1, bloomYear: 6 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P, seed);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1]));
  const reach = bell(own, lerp(W.min, W.max, P.spread_range[0]), lerp(W.min, W.max, P.spread_range[1])) / 2, turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3);
  const long = own.uniform(0.86, 1.1), longYaw = own.uniform(0, Math.PI); // the mat is not a circle
  if (!st.dead && st.leafGrow <= 0 && !st.lastMaturity) return { root, heads };

  // The mat goes from last year's size to this year's while the leaves grow. winter: 1 for the closed, gray mat.
  const age = lerp(st.lastMaturity, st.maturity, st.leafGrow), winter = st.dead ? 1 : Math.max(1 - st.leafGrow, ramp(0.6, 1, st.fall)) * (st.lastMaturity || st.fall ? 1 : 0);
  const spring = st.dead || st.fall ? 0 : ramp(0, 0.4, st.leafGrow) * (1 - ramp(0.7, 1, st.leafGrow)), bronze = st.dead ? 1 : Math.max(st.fall, 1 - st.leafGrow);
  const n = P.rosettes * lerp(S.young_share, 1, age) * (st.lastMaturity ? 1 : st.leafGrow);

  const spots = [];
  for (let i = 0; i < Math.ceil(n); i++) {
    const rng = makeRng(seed * 401 + i), grow = clamp01(n - i), share = Math.sqrt((i + 0.4) / P.rosettes), a0 = turn + i * GOLDEN + rng.uniform(-0.35, 0.35), r = (reach - P.leaf_length_in[1] * 0.55) * share * rng.uniform(0.9, 1.06);
    const k = lerp(long, 1 / long, Math.sin(a0 - longYaw) ** 2), x = Math.cos(a0) * r * k, z = Math.sin(a0) * r * k, up = rng.uniform(...P.rosette_height_in), size = rng.uniform(0.78, 1.15) * lerp(0.35, 1, grow) * lerp(1, S.winter_size, winter);
    const spin = rng.uniform(0, TAU), lx = rng.uniform(-0.22, 0.22), hue = clamp01(rng.next() + hue0), tone = rng.uniform(1 - P.tone, 1 + P.tone);
    spots.push([x, up, z]);
    for (let j = 0; j < P.rosette_leaves; j++) {
      const q = j / (P.rosette_leaves - 1), yaw = spin + j * GOLDEN + rng.uniform(-0.25, 0.25), len = lerp(P.leaf_length_in[1], P.leaf_length_in[0], q) * size * rng.uniform(0.88, 1.1);
      const rise = lerp(P.leaf_rise[0], P.leaf_rise[1], q) + rng.uniform(-0.12, 0.12) + lx * Math.cos(yaw) + winter * 0.12 + spring * 0.25, old = rng.next() * lerp(1, 0.45, q);
      // The old outer leaves turn bronze. The young inner ones stay gray-green, and are the palest.
      let c = mix(mix(C.leaf_color, C.leaf_color_2, hue), C.young_leaf_color, Math.max(0.6 * q, spring * 0.7));
      c = mix(c, C.fall_leaf_color, bronze * (1 - 0.45 * winter) * ramp(0.12, 0.5, old));
      c = mix(c, C.winter_leaf_color, winter * 0.72);
      leaf(b, x, up, z, { yaw, len, width: P.leaf_width_in * size * rng.uniform(0.9, 1.1) * lerp(1, 0.86, winter), rise, bend: P.leaf_bend * rng.uniform(0.6, 1.3), roll: rng.uniform(-0.25, 0.25), floor: rng.uniform(0.1, 0.4), cell: LEAF },
        (s) => mix(mix(c, C.shade_color, 0.55), c, ramp(0, 0.5, s)), tone);
    }
  }

  // ---- Flower stalks ----
  // The clock of a stalk: 1 bud, 2 to 3 white heads, 3 to 4 fluff, then it withers.
  function stalk(i) {
    const rng = makeRng(seed * 101 + i), spot = spots[Math.floor(rng.next() * Math.min(spots.length, P.rosettes * 0.85))];
    const shift = rng.uniform(-0.3, 0.3), phase = st.head + shift * ramp(1, 2, st.head), gone = ramp(S.stalk_gone[0], S.stalk_gone[1], phase + rng.uniform(-0.15, 0.15));
    const share = rng.uniform(0.62, 1), yaw = rng.uniform(0, TAU), lean = rng.uniform(0.04, 0.32) + gone * 0.9, bow = rng.uniform(-0.1, 0.3), k = rng.uniform(0.9, 1.12), count = Math.round(rng.uniform(...P.heads_per_stalk));
    const fluff = ramp(2.9, 3.6, phase), open = ramp(1.5, 2.1, phase), wither = ramp(3.7, 4.3, phase);
    if (gone >= 1 || !spot || st.stemGrow <= 0.05) return;
    const tall = height * share * st.stemGrow * lerp(1, P.fruit_stretch, fluff) * (1 - 0.75 * gone), pts = [];
    let x = spot[0], y = spot[1], z = spot[2], a = 0;
    for (let j = 0; j <= 3; j++) {
      if (j) { a = lean + bow * (j / 3); x += Math.cos(yaw) * Math.sin(a) * tall / 3; y += Math.cos(a) * tall / 3; z += Math.sin(yaw) * Math.sin(a) * tall / 3; }
      pts.push([x, y, z]);
    }
    const green = mix(C.stalk_color, C.dry_stalk_color, wither), top = mix(C.stalk_top_color, C.dry_stalk_color, wither);
    stem(b, pts, P.stalk_width_in, (s) => mix(green, top, s), k);
    for (let j = 1; j <= 2; j++) leaf(b, ...pts[j], { yaw: yaw + j * 2.4 + i, len: 0.8 * lerp(0.5, 1, st.stemGrow), width: 0.2, rise: 1.15, rows: 1, cell: [SOLID, SOLID] }, () => green, k * 1.05);
    // The cluster: one head in the middle, and the others around it, leaning out.
    const size = lerp(0.55, 1, open) * lerp(0.7, 1, st.stemGrow) * (1 - 0.4 * gone), brush = mix(mix(C.bud_color, C.flower_color, open), C.fluff_color, fluff), cup = mix(mix(C.bract_color, C.bract_open_color, open), C.dry_stalk_color, wither * 0.6);
    const L = P.head_length_in * size, R = P.head_width_in * size, cluster = lerp(0.6, 1, open);
    for (let h = 0; h < count; h++) {
      const t = h ? yaw + (h / (count - 1)) * TAU + rng.uniform(-0.3, 0.3) : 0, o = h ? 1 : 0, tip = o * rng.uniform(0.35, 0.62) * lerp(0.8, 1.35, fluff), sn = Math.sin(tip), d = [Math.cos(t) * sn, Math.cos(tip), Math.sin(t) * sn];
      const p = [x + Math.cos(t) * o * R * 0.72 * cluster, y - o * L * rng.uniform(0.05, 0.4), z + Math.sin(t) * o * R * 0.72 * cluster], keep = rng.next() > wither;
      egg(b, p, d, L * 0.72, R * 0.4, 3, 0.45, mix(cup, C.shade_color, 0.2), mix(cup, brush, 0.8), k);
      if (!keep || open + st.stemGrow < 0.7) continue;
      const cell = fluff > 0.35 ? FLUFF : BRUSH, bl = L * lerp(1, P.fluff_size, fluff), bw = R * lerp(1, P.fluff_size * 1.15, fluff) / 2;
      for (const q of [0, 1]) { // two crossed cards; their normals lean up, so white stays white
        const e = t + (q * Math.PI) / 2, ax = Math.cos(e) * d[1], az = Math.sin(e) * d[1], ay = -(Math.cos(e) * d[0] + Math.sin(e) * d[2]), f = b.count();
        for (const v of [0, 1]) for (const w of [-1, 1]) b.vert(p[0] + d[0] * bl * v + ax * bw * w, p[1] + d[1] * bl * v + ay * bw * w, p[2] + d[2] * bl * v + az * bw * w, ax * w * 0.3 + d[0] * 0.4, 0.9, az * w * 0.3 + d[2] * 0.4, v ? brush : mix(brush, cup, 0.35), k, w < 0 ? cell[0] : cell[1], v);
        b.join(f, 2, 2);
      }
    }
    heads.push(new THREE.Vector3(x, y + L * 0.4, z));
  }
  if (st.blooms && !st.dead && st.head < 5) for (let i = 0, c = stemCount(S.first_bloom_stems, P.stalks, st.bloomYear); i < c; i++) stalk(i);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  if (!heads.length) heads.push(new THREE.Vector3(0, 0.8, 0));
  return { root, heads };
}
