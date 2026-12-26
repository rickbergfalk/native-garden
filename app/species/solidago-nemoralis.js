// Solidago nemoralis (gray goldenrod): a low goldenrod. Thin, unbranched, often red stems stand over a tuft of gray-green
// leaves that are widest near the tip. The stem leaves get small toward the top. In fall each stem ends in a narrow plume of
// deep yellow, with its flowers on one side, that arches over and nods. Then the same plumes turn to tan fluff and stand
// through winter. The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
// The flowers come from ../plume.js, the leaves from ../daisy.js.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { BLOOM, GOLDEN, TAU, UP, V, along, builder, ease, flowerClock, leaf, leafMaterial, mix, ramp, rgb, scaled, step05, tube, yawDir } from '../daisy.js';
import { moundMaterial } from './symphyotrichum-oblongifolium.js';
import { plume } from '../plume.js';

export const sharedLooks = (P) => ({ leafMat: leafMaterial(P), mat: moundMaterial(P) });

// A long, tapered stalk, and widest past the middle.
const SPOON = (s) => (s < 0.62 ? lerp(0.16, 1, ease(s / 0.62)) : Math.pow(Math.max(0, 1 - (s - 0.62) / 0.38), 0.6) + 0.02);
const BLADE = (s) => (s < 0.5 ? lerp(0.35, 1, ease(s / 0.5)) : Math.pow(Math.max(0, 1 - (s - 0.5) / 0.5), 0.75) + 0.02);

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, wide = plant.spread_in.value, prng = makeRng(seed * 37 + 3);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), R = bell(prng, lerp(wide.min, wide.max, P.spread_low), wide.max) / 2, warm = prng.next(), lush = prng.next(), turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU);
  const gold = mix(rgb(P.ray_color), rgb(P.ray_color_2), warm), green = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), young = rgb(P.young_leaf_color), clock = flowerClock(st);
  const leaves = builder(5000), stems = builder(4000), cards = builder(8000), marks = [];

  function clump(bloomYear, maturity, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, wear, decay }, dry = old ? 1 : ramp(0.4, 1, st.fall), big = bloomYear ? 1 : lerp(0.55, 1, maturity);
    const color = (lr, own, turnAt) => { // The color of one leaf, and how brown it is.
      const when = lr.next(), t = lr.uniform(0.85, 1.12), hue = lr.next(), turn = old ? 1 : ramp(when * 0.4, when * 0.4 + 0.3, st.fall), brown = Math.max(old ? 1 : ramp(0.45 + when * 0.3, 0.75 + when * 0.25, st.fall), turnAt);
      return { brown, when, c: scaled(mix(mix(mix(young, green, own), rgb(hue < 0.5 ? S.fall_leaf_color : S.fall_leaf_color_2), turn * 0.8), mix(rgb(S.dead_leaf_color), rgb(S.old_leaf_color), wear), brown), t) };
    };
    // The tuft at the base.
    const nr = Math.round(P.basal_leaves * (bloomYear ? 1 : lerp(0.4, 0.8, maturity)));
    for (let j = 0; j < nr; j++) {
      const lr = makeRng(seed * 307 + j), f = Math.sqrt((j + 0.4) / P.basal_leaves), yaw = turned + j * GOLDEN + lr.uniform(-0.35, 0.35), late = lr.uniform(0, 0.35), own = old ? 1 : ease(ramp(late, late + 0.6, st.leafGrow)), len = lr.uniform(...P.basal_leaf_in) * big, rise = lr.uniform(...P.basal_rise_deg), roll = lr.uniform(-0.35, 0.35), keep = lr.next();
      const { c, brown } = color(lr, own, 0);
      if (own < 0.05 || (old && keep > S.dead_leaf_keep * (1 - decay))) continue;
      leaf(leaves, P, 4, SPOON, yawDir(yaw).multiplyScalar(R * P.crown_share * f).setY(0.1), yaw, len * lerp(0.3, 1, own) * lerp(1, 0.8, brown), len * P.basal_leaf_width * lerp(1, 0.6, brown), lerp(lerp(80, rise, own), 6, brown), lerp(30 * own, 12, brown), roll * (1 + 2 * brown), roll, scaled(c, 0.85), scaled(c, 1.08));
    }
    if (!bloomYear) return;
    const n = stemCount(S.first_bloom_stems, P.stems, bloomYear);
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 101 + i), f = Math.sqrt((i + 0.3) / P.stems), yaw = turned + 1 + i * GOLDEN, falls = rng.next(), tone = rng.uniform(0.9, 1.1), lag = rng.uniform(...P.stem_lag), tall = H * rng.uniform(...P.stem_height_vary) * (bloomYear === 1 ? S.first_bloom_height : 1), lean = rng.uniform(...P.stem_lean_deg) + f * P.edge_lean_deg + (dry * 0.3 + wear * 0.7) * falls * S.old_stem_lean_deg, nod = rng.uniform(...P.nod_deg), red = rng.next();
      if (decay > 0.1 + 0.6 * falls) continue;
      const g = old ? 1 : 1 - Math.pow(1 - st.stemGrow, 1.3);
      if (g < 0.04) continue;
      // The plumes nod outward, and most of them also to one side. The stem's length is fixed, and growth shows more of it.
      const o0 = yawDir(yaw + rng.uniform(-0.5, 0.5)), toward = o0.clone().multiplyScalar(0.35 + f).addScaledVector(yawDir(windward + rng.uniform(-0.5, 0.5)), 0.6).normalize(), K = 13, F = 1 - P.plume_share, pts = [yawDir(yaw).multiplyScalar(R * P.crown_share * f)];
      for (let j = 1; j <= K; j++) {
        const s = (j - 0.5) / K, bend = rad(nod) * Math.pow(ramp(F - 0.06, 1, s), 1.3), a = rad(lean) * (1 - 0.4 * s), d = V(0, Math.cos(a), 0).addScaledVector(o0, Math.sin(a));
        const v = d.multiplyScalar(Math.cos(bend)).addScaledVector(toward, Math.sin(bend)).normalize();
        pts.push(pts[j - 1].clone().addScaledVector(v, (tall * 1.08) / K));
      }
      const main = (q) => along(pts, q)[0], w = P.stem_width_in / 2;
      const cb = scaled(mix(mix(mix(rgb(P.stem_color), rgb(P.stem_red_color), 0.35 + 0.65 * red), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear), tone), ct = scaled(mix(mix(mix(rgb(P.stem_color), rgb(P.stem_red_color), 0.3 * red + 0.6 * ramp(0, 0.4, st.fall)), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear), tone);
      const rows = [0, 0.25, 0.5, 0.68, 0.78, 0.87, 0.94, 1].map((q) => q * g);
      tube(stems, rows.map(main), rows.map((q) => w * lerp(1.1, 0.34, q)), rows.map((q) => mix(cb, ct, q)), 4);

      // Stem leaves that point up, small at the top.
      for (let j = 0; j < P.stem_leaves; j++) {
        const lr = makeRng(seed * 211 + i * 53 + j), q = lerp(0.05, F + 0.04, (j + lr.uniform(0.2, 0.8)) / P.stem_leaves), own = ease(ramp(0, 0.2, g - q + (g >= 1 ? 0.2 : 0.05))), len = lr.uniform(...P.leaf_length_in) * lerp(1.15, 0.34, q / F), ly = yaw + j * GOLDEN + lr.uniform(-0.3, 0.3), rise = lr.uniform(...P.leaf_rise_deg), keep = lr.next(), curl = lr.uniform(0.4, 1.2), roll = lr.uniform(-0.3, 0.3);
        const low = q < 0.25 ? ramp(0.4 + keep * 0.6, 0.7 + keep * 0.6, clock) : 0, { c, brown } = color(lr, own, low);
        if (own < 0.05 || (brown > 0.9 && keep > S.dead_leaf_keep * (1 - 0.5 * wear) * (1 - decay))) continue;
        leaf(leaves, P, 3, BLADE, main(Math.min(q, g)), ly, len * lerp(0.35, 1, own) * lerp(1, 0.75, brown), len * P.leaf_width_share * lerp(1, 0.6, brown), lerp(lerp(82, rise, own), 10 - 60 * curl, brown), lerp(18 * own, 60 * curl, brown), roll * (1 + 2 * brown), roll, scaled(c, 0.86), scaled(c, 1.1));
      }

      // The plume: short branches on the upper side of the arch, longest below its middle, and the arch itself.
      const x = old ? 9 : clock - lag, size = bloomYear === 1 ? 0.9 : 1, scale = tall / 22;
      const top = plume(cards, P, S, { seed, id: i * 32 + 31, at: main, from: F + 0.03, count: P.top_cards, grown: g, x, size, petal: gold, how });
      if (top) marks.push(top);
      for (let k = 0; k < P.branches; k++) {
        const br = makeRng(seed * 557 + i * 71 + k), v = (k + br.uniform(0.2, 0.8)) / P.branches, q = lerp(F, 0.95, v), gr = ease(ramp(q * 0.85, q * 0.85 + 0.15, g));
        if (gr < 0.1) continue;
        const [p, t] = along(pts, q), up = UP.clone().addScaledVector(t, -t.y), back = toward.clone().multiplyScalar(-1);
        // Where the stem is still upright, the branches go to the outer side of the bend, so the plume stays one-sided.
        up.addScaledVector(back.addScaledVector(t, -back.dot(t)), Math.max(0, 0.75 * t.y)).normalize();
        const side = V(0, 0, 0).crossVectors(t, up), a = rad(P.branch_wrap_deg) * (k % 2 ? 1 : -1) * br.uniform(0.35, 1), o = up.multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
        const L = lerp(...P.branch_in, Math.sin(Math.PI * Math.pow(1 - v, 1.4))) * br.uniform(0.8, 1.2) * scale, p1 = p.clone().addScaledVector(o, L * 0.55).addScaledVector(t, L * 0.3), p2 = p1.clone().addScaledVector(o, L * 0.35).addScaledVector(t, L * 0.35).addScaledVector(UP, -L * 0.12);
        const at = (e) => V(0, 0, 0).addScaledVector(p, (1 - e) * (1 - e)).addScaledVector(p1, 2 * e * (1 - e)).addScaledVector(p2, e * e);
        tube(stems, [p, at(0.5 * gr), at(gr)], [w * 0.45, w * 0.4, w * 0.3], [ct, ct, ct], 3);
        const m = plume(cards, P, S, { seed, id: i * 32 + k, at, from: 0.1, count: P.branch_cards, grown: gr, x: x - br.uniform(...P.branch_lag), size, petal: gold, how });
        if (m) marks.push(m);
      }
    }
  }
  if (st.leafGrow > 0) clump(st.bloomYear, step05(st.maturity), !!st.dead);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) clump(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  marks.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), cards.mesh(looks.mat)]) if (mesh) root.add(mesh);
  return { root, heads: marks.map((s) => s.p) };
}
