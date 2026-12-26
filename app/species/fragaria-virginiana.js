// Fragaria virginiana (wild strawberry): a low carpet of three-part, toothed leaves on thin stalks. Red runners lie on the
// ground and carry daughter plants. White flowers with yellow centers open in spring, and small red fruits follow in early
// summer. The leaves turn red and maroon in fall. Some of them stay through winter, low and dull.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js): a mother plant in the middle, and daughters at the ends of its runners. Each leaf
// has its own height and slope, so the leaves of two plants cross and never lie in one plane.

import * as THREE from 'three';
import { makeRng, bell, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, mix, ramp, clamp01, TAU, GOLDEN } from '../carpet.js';

const LEAFLET = [0, 0.3], FLOWER = [0.3, 0.66], FRUIT = [0.68, 0.9];

function strawberryTexture(P, seed) {
  const rng = makeRng(seed * 13 + 5);
  const leaflet = (g, w, h) => {
    const m = w / 2, T = P.leaflet_teeth, half = (s) => w * 0.44 * Math.pow(Math.sin(Math.PI * Math.pow(s, 1.25)), 0.7);
    g.beginPath(); g.moveTo(m, 0);
    for (const o of [-1, 1]) {
      const at = (s, k) => [m + o * half(s) * k, h * s * 0.97], list = [];
      list.push(at(0.12, 1), at(0.3, 0.98));
      for (let i = 0; i < T; i++) { const s = 0.34 + (0.62 * i) / T; list.push(at(s + 0.055, 1.08), at(s + 0.06, 0.9)); }
      if (o > 0) list.reverse(); else list.push([m, h * 0.985]);
      for (const p of list) g.lineTo(...p);
    }
    g.closePath(); g.fillStyle = 'rgb(200,200,200)'; g.fill();
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 6; i++) for (const o of [-1, 1]) { // veins that run to the teeth, with a darker fold beside each one
      const y = h * (0.1 + i * 0.12);
      for (const [d, c, l] of [[5, 'rgba(140,140,140,0.35)', 5], [0, 'rgba(238,238,238,0.75)', 2.2]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(m, y + d); g.lineTo(m + o * w * 0.45, y + d + h * 0.24); g.stroke(); }
    }
    g.strokeStyle = 'rgb(248,248,248)'; g.lineWidth = 5; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.93); g.stroke();
    g.globalCompositeOperation = 'source-over';
  };
  // Five round petals and a yellow center, painted in the lower square of its cell (v from 0 to w / h).
  const flower = (g, w) => {
    const m = w / 2;
    for (let i = 0; i < 5; i++) {
      g.save(); g.translate(m, m); g.rotate((i / 5) * TAU);
      const s = g.createRadialGradient(0, 0, 0, 0, 0, m); s.addColorStop(0.15, 'rgb(226,232,214)'); s.addColorStop(0.5, 'rgb(255,255,255)');
      g.fillStyle = s; g.beginPath(); g.ellipse(0, m * 0.57, m * 0.335, m * 0.39, 0, 0, TAU); g.fill();
      g.restore();
    }
    g.fillStyle = 'rgb(214,196,60)'; g.beginPath(); g.arc(m, m, m * 0.2, 0, TAU); g.fill();
    for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU, r = m * rng.uniform(0.2, 0.36); g.fillStyle = i % 2 ? 'rgb(255,200,20)' : 'rgb(240,170,10)'; g.beginPath(); g.arc(m + Math.cos(a) * r, m + Math.sin(a) * r, m * 0.05, 0, TAU); g.fill(); }
  };
  const fruit = (g, w, h) => {
    g.fillStyle = 'rgb(232,232,232)'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) { g.fillStyle = y % 2 ? 'rgb(255,235,180)' : 'rgb(170,150,120)'; g.beginPath(); g.ellipse((x + (y % 2) / 2) * (w / 6) + 6, (y + 0.5) * (h / 9), 3, 6, 0, 0, TAU); g.fill(); }
  };
  return atlas(768, 320, [[...LEAFLET, leaflet, 205], [...FLOWER, flower, 250], [...FRUIT, fruit, 225]]);
}

export function sharedLooks(P, seed = 1) {
  return { mat: fineMaterial(strawberryTexture(P, seed), P.glow, 'strawberry') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P, seed);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, lerp(W.min, W.max, P.spread_top)) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), redder = own.uniform(-0.15, 0.15);

  // The crowns: the mother is number 0, and a daughter sits at the end of each runner. size: how far a crown has grown.
  const years = lerp(st.lastMaturity, st.maturity, st.leafGrow);
  const crowns = [{ x: 0, z: 0, leaves: P.mother_leaves, from: 0 }];
  for (let i = 0; i < P.daughters; i++) {
    const rng = makeRng(seed * 211 + i), a = turn + i * GOLDEN + rng.uniform(-0.3, 0.3), r = (reach - P.rim_in) * lerp(0.62, 1, rng.next());
    crowns.push({ a, r, x: Math.cos(a) * r, z: Math.sin(a) * r, bow: rng.uniform(-0.35, 0.35), leaves: P.daughter_leaves, from: S.daughter_from + (0.95 - S.daughter_from) * (i / P.daughters) });
  }

  // One leaf: a thin stalk, and three leaflets at its end. `old`: a leaf of last year in spring.
  function strawLeaf(k, i, old, age) {
    const crown = crowns[k], rng = makeRng(seed * 401 + k * 53 + i), size0 = k ? ramp(crown.from, crown.from + 0.12, age) : lerp(S.young_size, 1, age);
    const q = (i + 0.5) / crown.leaves, yaw = turn + k + i * GOLDEN + rng.uniform(-0.4, 0.4), late = rng.uniform(0, 0.35), keep = rng.next(), hue = clamp01(rng.next() + hue0), red = rng.next(), early = rng.uniform(-0.2, 0.2), tone = rng.uniform(1 - P.tone, 1 + P.tone);
    const lean0 = lerp(P.stalk_lean[0], P.stalk_lean[1], Math.sqrt(q)) + rng.uniform(-0.12, 0.12), tall0 = height * rng.uniform(0.68, 1) * (k ? 0.82 : 1), tilt = rng.uniform(-0.2, 0.3), roll = rng.uniform(-0.3, 0.3), spin = rng.uniform(-0.5, 0.5), big = rng.uniform(0.8, 1.15) * (k ? 0.88 : 1);
    if (size0 <= 0) return;
    const stays = keep < S.winter_leaf_keep, winter = old || st.dead ? 1 : ramp(0.55, 1, st.fall);
    let g = 1;
    if (old || st.dead) { if (!stays) return; if (old) g = 1 - ramp(0.3, 1, st.oldDecay + late); }
    else { g = clamp01((st.leafGrow - late) / (1 - late)); if (!stays) g *= 1 - ramp(0.72, 0.98, st.fall + early * 0.4); }
    if (g <= 0.04) return;
    const size = size0 * g * lerp(1, S.winter_size, winter), lean = lerp(lean0, 1.35, winter * 0.65), tall = Math.max(tall0 * size, 0.4);
    // Young leaves are pale and folded. In fall, red starts at some leaves first. In winter the leaves are dull.
    let c = mix(mix(C.leaf_color, C.leaf_color_2, hue), C.young_leaf_color, old || st.dead ? 0 : 1 - ramp(0.35, 1, g));
    const f = old || st.dead ? 1 : st.fall, blaze = mix(mix(C.fall_leaf_color, C.fall_leaf_color_2, red), C.fall_leaf_color_3, ramp(0.8, 1, red));
    const turned = ramp(0.08, 0.6, f + early * 0.7 * ramp(0, 0.3, f)) * (red + redder > 1 - S.red_share ? 1 : 0.35);
    c = mix(mix(c, blaze, turned), mix(C.winter_leaf_color, C.winter_leaf_color_2, red), winter * 0.75);
    if (old) c = mix(c, C.dead_leaf_color, ramp(0, 0.6, st.oldDecay));
    const stalkC = mix(C.leaf_stalk_color, C.runner_color, 0.25 + 0.6 * f * red), dx = Math.cos(yaw), dz = Math.sin(yaw), r0 = (k ? 0.25 : 0.7) * rng.next();
    const at = (s) => { const a = lean * (0.55 + 0.45 * s); return [crown.x + dx * (r0 + Math.sin(a) * tall * s), 0.15 + Math.cos(a) * tall * s, crown.z + dz * (r0 + Math.sin(a) * tall * s)]; }, top = at(1);
    stem(b, [at(0), at(0.55), top], P.leaf_stalk_width_in * lerp(0.6, 1, size), () => stalkC, tone * 0.9, 1);
    const L = P.leaflet_length_in * big * size, fold = lerp(0.95, P.leaflet_fold, g) + winter * 0.25, out = yaw + spin;
    for (const o of [-1, 0, 1]) leaf(b, ...top, { yaw: out + o * P.leaflet_angle * lerp(0.5, 1, g), len: L * (o ? 0.94 : 1.04), width: L * P.leaflet_width_share, rise: 0.22 + tilt * (o ? 0.4 : 1) + o * roll * 0.8, bend: P.leaflet_bend, roll: o * 0.12 + roll * 0.5, fold, across: 3, rows: 2, floor: 0.1 + 0.4 * keep + 0.03 * o, tilt: 0.45, cell: LEAFLET },
      (s) => mix(mix(c, C.shade_color, 0.3), c, ramp(0, 0.4, s)), tone);
  }
  const each = (old, age) => crowns.forEach((c, k) => { for (let i = 0; i < c.leaves; i++) strawLeaf(k, i, old, age); });
  const lateWinter = st.dead && st.leafGrow < 1;
  if (st.dead || st.leafGrow > 0) each(false, lateWinter ? st.lastMaturity : st.maturity);
  if (st.oldLeaves) each(true, st.lastMaturity);

  // ---- Runners ---- They grow in summer, turn red, and stay on the ground until the next spring.
  const shown = st.lastMaturity || st.leafGrow >= 1 ? 1 : 0;
  crowns.forEach((c, k) => {
    const w = k ? ramp(c.from, c.from + 0.12, years) * shown : 0;
    if (w <= 0.05) return;
    const pts = [];
    for (let j = 0; j <= 5; j++) { const s = (j / 5) * w, a = c.a + c.bow * Math.sin(s * Math.PI) * 0.6; pts.push([Math.cos(a) * c.r * s, 0.2 + Math.sin(s * Math.PI) * P.runner_arch_in * (k % 2 ? 1 : 0.4), Math.sin(a) * c.r * s]); }
    stem(b, pts, P.runner_width_in, () => C.runner_color);
  });

  // ---- Flowers and fruits ---- The clock of one flower: 1 bud, 2 to 3 open, 3 to 3.6 a green knob, then a red fruit.
  function flower(i) {
    const rng = makeRng(seed * 101 + i), k = i % 3 === 2 ? 1 + Math.floor(rng.next() * P.daughters) : 0, crown = crowns[k];
    const shift = rng.uniform(-0.38, 0.38), phase = st.head + shift * ramp(1, 2, st.head) + (st.head < 2 ? 0.25 * ramp(0.7, 1, st.stemGrow) : 0), yaw = turn + i * GOLDEN + rng.uniform(-0.5, 0.5), lean0 = rng.uniform(0.25, 0.75), share = rng.uniform(...P.flower_height), sets = rng.next() < P.fruit_share, tone = rng.uniform(0.95, 1.05), face = rng.uniform(0.1, 0.5), spin = rng.uniform(0, TAU), size0 = rng.uniform(0.88, 1.1), eaten = rng.uniform(4.45, 4.95);
    if (st.stemGrow <= 0.1 || ramp(crown.from, crown.from + 0.12, years) < 0.9 && k) return;
    const ripe = ramp(3.7, 4.15, phase), swell = ramp(3.05, 3.9, phase), petals = 1 - ramp(2.85, 3.1, phase), gone = ramp(eaten, eaten + 0.12, phase);
    if (gone >= 1 || (phase > 3.2 && !sets)) return;
    const tall = height * share * st.stemGrow, lean = lerp(lean0, lean0 + 0.2, swell), dx = Math.cos(yaw), dz = Math.sin(yaw), at = (s) => { const a = lean * s; return [crown.x + dx * Math.sin(a) * tall * s, 0.15 + Math.cos(a) * tall * s, crown.z + dz * Math.sin(a) * tall * s]; }, top = at(1);
    stem(b, [at(0), at(0.5), top], P.flower_stalk_width_in, () => mix(C.leaf_stalk_color, C.runner_color, 0.3 * ripe), tone, 1);
    const open = ramp(1.2, 1.9, phase);
    if (petals > 0.02 && open > 0.05) {
      // The card: a ring of 8 points around a sunken middle.
      const R = (P.flower_width_in / 2) * size0 * lerp(0.4, 1, open) * lerp(0.45, 1, petals), cup = lerp(0.8, 0.22, open), m = (FLOWER[0] + FLOWER[1]) / 2, hw = (FLOWER[1] - FLOWER[0]) / 2, vh = hw * (768 / 320), n = [dx * Math.sin(face), Math.cos(face), dz * Math.sin(face)], f = b.count(), white = mix(C.flower_color, C.leaf_stalk_color, 0.3 * (1 - open));
      b.vert(top[0], top[1] + 0.1, top[2], n[0] * 0.5, 1, n[2] * 0.5, C.flower_color, tone, m, vh);
      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * TAU + spin, x = Math.cos(a) * R, z = Math.sin(a) * R, y = R * cup - (x * n[0] + z * n[2]) / n[1];
        b.vert(top[0] + x, top[1] + 0.1 + y, top[2] + z, n[0] * 0.5 + Math.cos(a) * 0.15, 1, n[2] * 0.5 + Math.sin(a) * 0.15, white, tone, m + Math.cos(a - spin) * hw * 0.98, vh + Math.sin(a - spin) * vh * 0.98);
      }
      for (let j = 0; j < 8; j++) b.tri(f, f + 1 + ((j + 1) % 8), f + 1 + j);
    } else {
      // A bud, a green knob or a fruit. The fruit hangs from its stalk, under a small green collar.
      const c = mix(mix(C.unripe_color, C.fruit_pale_color, ramp(0.1, 0.5, ripe)), C.fruit_color, ramp(0.35, 1, ripe)), L = lerp(0.24, P.fruit_length_in * size0, swell) * (1 - gone), down = lerp(1, -0.75, swell), s = Math.sqrt(1 - down * down), d = [dx * s, down, dz * s];
      egg(b, top, d, L, L * 0.44, 5, 0.42, c, c, tone, FRUIT);
      if (swell > 0.3) egg(b, [top[0] - d[0] * 0.06, top[1] - d[1] * 0.06, top[2] - d[2] * 0.06], d, L * 0.3, L * 0.42, 4, 0.75, C.calyx_color, C.calyx_color, tone);
    }
    heads.push(new THREE.Vector3(...top));
  }
  if (st.blooms && !st.dead && st.head < 5) for (let i = 0, n = stemCount(S.first_bloom_stems, P.flowers, st.bloomYear); i < n; i++) flower(i);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.7, 0));
  return { root, heads };
}
