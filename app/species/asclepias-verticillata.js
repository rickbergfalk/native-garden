// Asclepias verticillata (whorled milkweed): slim, upright stems with close whorls of thread-like leaves, so a patch looks fine and
// feathery. In summer, small white umbels with green buds sit in the whorls near the top. Then slim pods stand straight up. In
// fall the patch turns clear yellow, and the pods turn red-brown and open on white silk. Thin tan stems with open pods stay in winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A whorl is a few cards, and each card is a painted spray of threads. A real leaf is too
// thin to draw as its own strip. The umbels and the pods are in ../milkweed.js.
//
// asclepias-fascicularis.js uses this code too. It sets these optional look values: leaf_blade (true: a card is one folded leaf and not
// a spray of threads), leaf_droop, axil_leaves (the share of whorls with a tuft of small leaves), petal and petal_color.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { builder, fineMaterial, colorsOf, leaf, stem, stemLine, pointOn, eachShoot, mix, ramp, clamp01, TAU, GOLDEN } from '../carpet.js';
import { milkweedAtlas, umbels } from '../milkweed.js';

const SPRAY = [0, 0.24];

function texture(P, seed) {
  // One narrow leaf with a pale middle vein. The part folds along that vein.
  const blade = (g, w, h) => {
    const m = w / 2, half = (x, v) => { g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(m, 0); g.bezierCurveTo(m + x * w * 0.3, h * 0.06, m + x * w * 0.62, h * 0.3, m, h * 0.985); g.closePath(); g.fill(); };
    half(-1, 186); half(1, 222); g.fillStyle = 'rgb(255,255,255)'; g.beginPath(); g.moveTo(m - w * 0.035, 0); g.lineTo(m, h * 0.93); g.lineTo(m + w * 0.035, 0); g.fill();
  };
  const spray = (g, w, h) => {
    g.lineCap = 'round';
    for (const [o, top, v] of [[-0.95, 0.7, 196], [-0.52, 0.9, 214], [-0.06, 0.985, 238], [0.4, 0.88, 206], [0.9, 0.74, 222]]) {
      const x0 = w / 2 + o * w * 0.05, x1 = w / 2 + o * w * 0.45; g.fillStyle = `rgb(${v},${v},${v})`;
      const lw = w * 0.042, mx = w / 2 + o * w * 0.32, my = h * top * 0.55;
      g.beginPath(); g.moveTo(x0 - lw * 0.6, 0); g.quadraticCurveTo(mx - lw, my, x1, h * top); g.quadraticCurveTo(mx + lw, my, x0 + lw * 0.6, 0); g.closePath(); g.fill();
    }
  };
  return milkweedAtlas(seed, [...SPRAY, P.leaf_blade ? blade : spray, 215], P.petal, P.petal_color);
}

export function sharedLooks(P, seed = 1) {
  return { mat: fineMaterial(texture(P, seed), P.glow, 'whorledmilkweed') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P, seed);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), windYaw = own.uniform(0, TAU);

  // The stems come up from rhizomes, each on its own spot, so the patch has no crown.
  function shoot(i, old, flowering, age, bloomYear) {
    const rng = makeRng(seed * 101 + i), a = turn + i * GOLDEN + rng.uniform(-0.5, 0.5), out = Math.sqrt((i + 0.4) / P.stems), dead = old || !!st.dead, worn = st.winter, free = rng.uniform(0, TAU);
    const share = rng.uniform(...P.stem_height_share), late = rng.uniform(0, 0.35), stand = rng.next(), sag = rng.uniform(0.2, 1), hue = clamp01(rng.next() + hue0), slow = rng.next(), tone = rng.uniform(1 - P.tone, 1 + P.tone), bow = rad(rng.uniform(...P.stem_bow_deg)), lean0 = rad(lerp(...P.stem_lean_deg, out) + rng.uniform(-3, 3)), lag = rng.uniform(0, S.stem_lag);
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const up = dead ? 1 : ramp(late, 1, st.leafGrow), rise = dead ? 1 : st.stemGrow, lean = lean0 + rad(S.old_stem_lean_deg) * sag * sag * worn, r = (reach - P.leaf_length_in[1] * 0.8) * P.base_share * out * lerp(0.5, 1, age);
    const tall = Math.min(height * share, (reach - P.leaf_length_in[1] * 0.75 - r) / Math.max(0.06, Math.sin(lean0 + bow * 0.4))) * (flowering ? lerp(S.spring_height * up, 1, rise) * (bloomYear === 1 ? S.first_bloom_height : 1) : S.seedling_height * up * lerp(0.7, 1, age));
    if (tall < 0.6) return;
    const dry = dead ? 1 : ramp(0.2 * slow, 0.8 + 0.2 * slow, st.fall), yaw = a + Math.sin(windYaw - a) * 0.4, pts = stemLine(Math.cos(a) * r, Math.sin(a) * r, yaw, lean, bow, tall, 5);
    const straw = mix(mix(C.dead_stem_color, C.dead_stem_color_2, slow), C.weathered_color, 0.5 * worn), stemC = mix(mix(C.stem_color, C.stem_color_2, 0.6 * dry), straw, ramp(0.6, 1, dry)), green = mix(C.leaf_color, C.leaf_color_2, hue);
    stem(b, pts, P.stem_width_in, (s) => mix(C.shade_color, stemC, 0.4 + 0.6 * s), tone);

    // Whorls: long level leaves in the middle, and short upright ones at the tip, like a bottle brush.
    const nodes = flowering ? P.whorls : S.seedling_whorls;
    for (let k = 0; k < nodes; k++) {
      const s = lerp(0.1, 1, k / (nodes - 1)), p = pointOn(pts, s), size = lerp(0.7, 1, ramp(0, 0.35, s)) * lerp(1, 0.62, ramp(0.6, 1, s)), own2 = dead ? 1 : ramp(s * 0.35, s * 0.35 + 0.5, flowering ? Math.max(up * 0.85, rise) : up);
      for (let q = 0; q < P.whorl_cards; q++) {
        const lr = makeRng(seed * 211 + i * 131 + k * 4 + q), keep = lr.next(), len = lr.uniform(...P.leaf_length_in) * size * lerp(0.4, 1, own2) * lerp(0.7, 1, age) * lerp(1, 0.8, ramp(0.6, 1, dry)), ly = free + k * 1.1 + (q / P.whorl_cards) * TAU + lr.uniform(-0.3, 0.3), rise0 = lerp(0.3, 1.0, s ** 2) + lr.uniform(-0.15, 0.2), roll = lr.uniform(-0.9, 0.9), lt = lr.uniform(0.86, 1.14);
        if (own2 < 0.05 || keep > lerp(1, S.dead_leaf_keep * (1 - 0.9 * worn), ramp(0.75, 1, dry))) continue;
        const gold = ramp(0.35 * keep, 0.35 * keep + 0.35, dry - 0.2 * s + 0.1), c = mix(mix(mix(green, C.young_leaf_color, 0.55 * ramp(0.55, 1, s) + 0.35 * (1 - own2)), mix(C.fall_leaf_color, C.fall_leaf_color_2, keep), gold), straw, ramp(0.8, 1, dry));
        leaf(b, ...p, { yaw: ly, len, width: len * P.spray_share, rise: rise0 - 0.7 * ramp(0.7, 1, dry), bend: (P.leaf_droop ?? -0.25) + 0.7 * ramp(0.7, 1, dry), roll, ...(P.leaf_blade ? { fold: 0.7, across: 3, rows: 2 } : { rows: 1 }), floor: 0.15 + 0.5 * keep, tilt: 0.2, cell: SPRAY }, () => c, tone * lt * lerp(0.66, 1, ramp(0, 0.6, s)));
      }
      if (P.axil_leaves && dry < 0.8 && k < nodes - 1) { // Small young leaves in the angle between a leaf and the stem.
        const ar = makeRng(seed * 613 + i * 41 + k);
        if (ar.next() < P.axil_leaves) for (const o of [0, 1]) leaf(b, ...p, { yaw: free + k * 1.1 + 0.6 + o * 2.8 + ar.uniform(-0.4, 0.4), len: P.leaf_length_in[0] * ar.uniform(0.35, 0.6) * own2 * size, width: P.leaf_length_in[0] * 0.13, rise: ar.uniform(0.7, 1.2), rows: 1, cell: SPRAY }, () => mix(mix(green, C.young_leaf_color, 0.6), C.fall_leaf_color, ramp(0.1, 0.5, dry)), tone);
      }
    }
    if (!flowering || (!dead && rise < 0.6)) return;

    umbels({ b, P, S, C, st, seed, i, pts, free, rise, lag, count: Math.max(1, Math.round(P.umbels * rng.uniform(0.7, 1.2))), stemC, tone, heads, dead });
  }
  eachShoot(st, S, P.stems, shoot);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.5 - p.z - p.y * 0.5);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.5, 0));
  return { root, heads };
}
