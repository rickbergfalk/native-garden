// Asclepias ovalifolia (oval-leaf milkweed): a few short, single stems from one rhizome, each with 5 or 6 pairs of oval, softly
// hairy, gray-green leaves with a pale midrib. In June a loose, white cluster stands on top, with one or two more just below it.
// Then slim, downy, pale green pods point straight up. In late summer they open on white silk, and the leaves turn yellow.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). The umbels and the pods are in ../milkweed.js.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { builder, fineMaterial, colorsOf, leaf, stem, stemLine, pointOn, eachShoot, mix, ramp, clamp01, TAU, GOLDEN } from '../carpet.js';
import { milkweedAtlas, umbels } from '../milkweed.js';

const OVAL = [0, 0.13];

// An oval leaf on a very short stalk, widest below the middle, with a pale midrib and pale side veins.
function oval(g, w, h) {
  const m = w / 2, line = (x0, y0, x1, y1, x2, y2, lw, v) => { g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x1, y1, x2, y2); g.stroke(); };
  g.fillStyle = 'rgb(214,214,214)'; g.fillRect(m - w * 0.05, 0, w * 0.1, h * 0.1);
  g.beginPath(); g.moveTo(m, h * 0.055); g.bezierCurveTo(m - w * 0.62, h * 0.1, m - w * 0.6, h * 0.62, m, h * 0.99); g.bezierCurveTo(m + w * 0.6, h * 0.62, m + w * 0.62, h * 0.1, m, h * 0.055); g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 6; i++) for (const o of [-1, 1]) { const y = h * (0.1 + i * 0.12); line(m, y, m + o * w * 0.28, y + h * 0.05, m + o * w * 0.48, y + h * 0.15, 2, 236); }
  g.restore();
  line(m, 0, m, h * 0.5, m, h * 0.95, w * 0.055, 255);
}

export function sharedLooks(P, seed = 1) {
  return { mat: fineMaterial(milkweedAtlas(seed, [...OVAL, oval, 214], P.petal), P.glow, 'ovalmilkweed') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P, seed);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), windYaw = own.uniform(0, TAU);

  // The stems come up from rhizomes, each on its own spot, so the group has no crown.
  function shoot(i, old, flowering, age, bloomYear) {
    const rng = makeRng(seed * 101 + i), a = turn + i * GOLDEN + rng.uniform(-0.6, 0.6), out = Math.sqrt((i + 0.4) / P.stems), dead = old || !!st.dead, worn = st.winter, free = rng.uniform(0, TAU);
    const share = rng.uniform(...P.stem_height_share), late = rng.uniform(0, 0.3), stand = rng.next(), sag = rng.uniform(0.2, 1), hue = clamp01(rng.next() + hue0), slow = rng.next(), tone = rng.uniform(1 - P.tone, 1 + P.tone), bow = rad(rng.uniform(...P.stem_bow_deg)), lean0 = rad(rng.uniform(...P.stem_lean_deg)), lag = rng.uniform(0, S.stem_lag);
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const up = dead ? 1 : ramp(late, 1, st.leafGrow), rise = dead ? 1 : st.stemGrow, lean = lean0 + rad(S.old_stem_lean_deg) * sag * sag * worn, r = Math.max(0, reach - P.leaf_length_in[1] * 0.8) * out * lerp(0.5, 1, age);
    const tall = height * share * (flowering ? lerp(S.spring_height * up, 1, rise) * (bloomYear === 1 ? S.first_bloom_height : 1) : S.seedling_height * up * lerp(0.7, 1, age));
    if (tall < 0.6) return;
    const dry = dead ? 1 : ramp(0.25 * slow, 0.8 + 0.2 * slow, st.fall), pts = stemLine(Math.cos(a) * r, Math.sin(a) * r, a + Math.sin(windYaw - a) * 0.6, lean, bow, tall, 5);
    const straw = mix(mix(C.dead_stem_color, C.dead_stem_color_2, slow), C.weathered_color, 0.5 * worn), stemC = mix(mix(C.stem_color, C.stem_color_2, hue), straw, ramp(0.5, 1, dry)), green = mix(C.leaf_color, C.leaf_color_2, hue);
    stem(b, pts, P.stem_width_in, (s) => mix(C.shade_color, stemC, 0.5 + 0.5 * s), tone);

    // Pairs of leaves, each across the pair below. The largest are in the middle, and the low ones dry first.
    const nodes = flowering ? P.leaf_pairs : S.seedling_pairs;
    for (let k = 0; k < nodes; k++) for (const q of [0, 1]) {
      const lr = makeRng(seed * 211 + i * 131 + k * 2 + q), f = k / (nodes - 1), s = lerp(P.leaf_from, 0.97, f), keep = lr.next(), size = lerp(0.62, 1, ramp(0, 0.4, f)) * lerp(1, 0.72, ramp(0.6, 1, f)), out2 = dead ? 1 : ramp(f * 0.4, f * 0.4 + 0.5, flowering ? Math.max(up * 0.85, rise) : up);
      const brown = dead ? 1 : ramp(0.3 + 0.35 * f + 0.2 * keep, 0.6 + 0.3 * f + 0.1 * keep, dry), lt = lr.uniform(0.88, 1.1), hang = lr.uniform(0.6, 1.4);
      if (out2 < 0.05 || (brown > 0.9 && keep > S.dead_leaf_keep * (1 - 0.95 * worn))) continue;
      const len = lr.uniform(...P.leaf_length_in) * size * lerp(0.35, 1, out2) * lerp(0.75, 1, age) * lerp(1, 0.8, brown), gold = ramp(0.25 * (1 - f) * keep, 0.25 + 0.3 * f + 0.2 * keep, dry), rise0 = lerp(0.35, 0.75, f) + lr.uniform(-0.2, 0.2);
      const c = mix(mix(mix(green, C.young_leaf_color, 0.35 * ramp(0.7, 1, f) + 0.45 * (1 - out2)), mix(C.fall_leaf_color, C.fall_leaf_color_2, keep), gold), mix(C.dead_leaf_color, C.weathered_color, 0.5 * worn), brown);
      leaf(b, ...pointOn(pts, s), { yaw: free + k * 1.65 + q * Math.PI + lr.uniform(-0.25, 0.25), len, width: len * P.leaf_width_share * lerp(1, 0.6, brown), rise: lerp(1.35, rise0, out2) - 1.1 * brown, bend: lerp(0.1, P.leaf_bend * hang, out2), roll: lr.uniform(-0.35, 0.35), fold: lerp(0.8, P.leaf_fold, out2), across: 3, rows: 3, floor: 0.15 + 0.4 * keep, tilt: 0.5, cell: OVAL }, (v) => mix(c, C.shade_color, 0.18 * (1 - v)), tone * lt * lerp(0.82, 1, f));
    }
    if (!flowering || (!dead && rise < 0.5)) return;
    umbels({ b, P, S, C, st, seed, i, pts, free, rise, lag, count: slow < 0.3 ? 1 : slow < 0.8 ? 2 : 3, stemC, tone, heads, dead });
  }
  eachShoot(st, S, P.stems, shoot);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.5 - p.z - p.y * 0.5);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.5, 0));
  return { root, heads };
}
