// Helianthus petiolaris (prairie sunflower): an annual. One stem, open and branched from near the ground, with
// blue-green, triangular to lance-shaped leaves that hang on long stalks. Each branch ends in a long bare stalk
// with a small sunflower that faces out: many pointed yellow rays around a large, dark, flat center. Flowers, buds and
// black seed heads show together. The dead plant stands dark and bare through winter, and a new one grows beside it.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
// The leaves, the heads and the materials come from ../daisy.js.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, clamp01, daisyLooks, ease, flowerClock, head, headLook, leaf, mix, ramp, rgb, scaled, tube, yawDir } from '../daisy.js';

export const sharedLooks = (P) => daisyLooks(P);

// Leaf outlines with their long stalks. WIDE: a triangle. NARROW: a lance.
const WIDE = (s) => (s < 0.3 ? 0.07 : s < 0.42 ? lerp(0.07, 1, ease((s - 0.3) / 0.12)) : Math.pow(Math.max(0, 1 - (s - 0.42) / 0.58), 0.85) + 0.02);
const NARROW = (s) => (s < 0.24 ? 0.12 : s < 0.45 ? lerp(0.12, 1, ease((s - 0.24) / 0.21)) : Math.pow(Math.max(0, 1 - (s - 0.45) / 0.55), 0.8) + 0.02);

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage. It is an annual (see
// `annual` in season.js), so each year's plant is new and has its full size. The dead plant of December and last year's
// plant of January are the same drawing.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value;
  const prng = makeRng(seed * 17 + 9);
  // Most plants are in the middle of the range: it goes from starved plants to rich garden soil.
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), R = H * prng.uniform(...P.reach_share), warm = prng.next(), lush = prng.next(), turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU), lean = prng.uniform(...P.lean) * H;
  const ray = mix(rgb(P.ray_color), rgb(P.ray_color_2), warm), gold = { ray, base: mix(ray, rgb(P.ray_base_color), 0.6), tip: mix(ray, rgb(P.ray_tip_color), 0.5) };
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color);
  const leaves = builder(3000), stems = builder(3000), bloom = builder(5000), heads = [], lx = Math.cos(windward), lz = Math.sin(windward);

  // One year's plant. old: last year's, which goes in spring.
  function annual(old) {
    const dead = old || !!st.dead, fall = dead ? 1 : st.fall, wear = dead ? st.winter : 0, gone = old ? st.oldDecay : 0, clock = dead ? 9 : flowerClock(st);
    const g = dead ? 1 : Math.max(S.seedling_height * lerp(0.3, 1, st.leafGrow), lerp(S.seedling_height, 1, ease(st.stemGrow)) * (st.stemGrow > 0 ? 1 : 0));
    if (!dead && st.leafGrow <= 0) return;
    const tip = gone * 0.8 + wear * 0.12, cf = Math.cos(tip), sf = Math.sin(tip);
    // Leans the whole dead plant over, toward the wind side.
    const settle = (v) => { const a = v.x * lx + v.z * lz, k = a * cf + v.y * sf - a; v.y = Math.max(0.05, v.y * cf - a * sf * 0.5); v.x += lx * k; v.z += lz * k; return v; };
    const stemC = (u) => mix(mix(mix(rgb(P.stem_color_base), rgb(P.stem_color_top), u), rgb(S.dead_stem_color), ramp(0.3, 1, fall)), rgb(S.old_stem_color), wear * 0.8);

    // One head on its own bare stalk, from `from` toward d. x: the clock less this head's lag.
    function headAt(id, from, d, out, len, x, scale) {
      const hr = makeRng(seed * 601 + id), size = hr.uniform(...P.head_size) * scale, face = hr.uniform(...P.head_face), nod = hr.uniform(...P.head_nod), jx = hr.uniform(-0.45, 0.45), jz = hr.uniform(-0.45, 0.45), kept = hr.next(), life = P.flower_life * hr.uniform(0.8, 1.2), bow = hr.uniform(0.05, 0.3), bud = ramp(-0.6, -0.08, x);
      if (bud <= 0 || kept < wear * S.winter_head_loss + gone) return;
      const L = len * lerp(0.12, 1, ease(dead ? 1 : ramp(-0.6, 0.02, x))), pts = [], n = 4;
      // The stalk bends out near its end, so the flower faces the side.
      for (let j = 0; j < n; j++) { const s = j / (n - 1); pts.push(settle(from.clone().addScaledVector(d, L * s).addScaledVector(out, L * bow * s * s))); }
      tube(stems, pts, pts.map((_, j) => P.stem_width_in * lerp(0.3, 0.24, j / (n - 1))), pts.map((_, j) => stemC(0.7 + 0.1 * j)), 3);
      const end = pts[n - 1], look = headLook(P, x, life, { old: dead, wear, fall }), A = out.clone().multiplyScalar(face).addScaledVector(UP, nod - 0.35 * look.dry);
      A.x += jx; A.z += jz; A.normalize();
      look.size = size * lerp(0.35, 1, bud);
      head(bloom, P, S, hr, end, A, look, gold);
      heads.push({ p: end.clone().addScaledVector(A, P.head_width_in * 0.05), score: end.z * 0.9 + end.x * 0.5 + look.open * (1 - look.wither) * 30 + A.z * 14 });
    }

    // One axis: the main stem, or a branch. path(q) is its full-grown line, gr how much of it has grown, lag: when it blooms.
    function axis(id, path, gr, len, radius, out, lag, isMain) {
      const rows = isMain ? 6 : 5, pts = [], radii = [], cols = [];
      for (let j = 0; j < rows; j++) { const s = j / (rows - 1); pts.push(settle(path(gr * s))); radii.push(radius * lerp(0.5, 1, gr) * lerp(1, 0.45, s)); cols.push(stemC(s * gr)); }
      tube(stems, pts, radii, cols, isMain ? 4 : 3);
      const n = Math.max(4, Math.round(len / P.node_spacing_in)), side0 = makeRng(seed * 41 + id).uniform(0, TAU);
      for (let i = 0; i < n; i++) {
        const rng = makeRng(seed * 211 + id * 53 + i), f = lerp(isMain ? 0.05 : 0.14, 0.97, (i + rng.uniform(0, 0.5)) / n), pick = rng.next(), keep = rng.next(), when = rng.next(), shade = rng.uniform(0.82, 1.14), age = gr - f + (gr >= 1 ? 0.14 : 0.05);
        if (age <= 0) continue;
        // Leaves spiral up the stem. They get smaller and narrower toward the top.
        const own = ramp(0, 0.2, age), yaw = side0 + i * GOLDEN + rng.uniform(-0.4, 0.4), u = isMain ? f * 0.8 : 0.35 + 0.65 * f, narrow = pick < lerp(0.15, 0.95, u);
        const turn = dead ? 1 : ramp(when * 0.4 + 0.25 * f, when * 0.4 + 0.25 * f + 0.25, fall), brown = dead ? 1 : ramp(0.25 + when * 0.35, 0.55 + when * 0.35, fall);
        if (brown > 0.95 && keep > S.dead_leaf_keep * (1 - 0.8 * wear) * (1 - gone)) continue;
        const len0 = lerp(...P.leaf_length_in, rng.next()) * lerp(...P.leaf_size, u), L = len0 * lerp(0.25, 1, own) * lerp(1, 0.6, brown), W = L * (narrow ? P.narrow_leaf_width : P.leaf_width_share) * rng.uniform(0.85, 1.15) * lerp(1, 0.5, brown);
        const c = scaled(mix(mix(mix(greenC, youngC, 0.35 * u + 0.5 * (1 - own)), rgb(S.fall_leaf_color), turn * 0.7), rgb(S.dead_leaf_color), brown), shade);
        leaf(leaves, P, P.leaf_segments, narrow ? NARROW : WIDE, settle(path(Math.min(f, gr))), yaw, L, W, lerp(rng.uniform(...P.leaf_rise_deg), -50, brown), lerp(rng.uniform(...P.leaf_bend_deg), 20, brown), rng.uniform(-0.6, 0.6) * (1 + brown), rng.uniform(-0.3, 0.3), scaled(c, 0.86), scaled(c, 1.1));
      }
      if (st.stemGrow <= 0 && !dead) return;
      const at = (f) => { const p = path(f), d = path(Math.min(1, f + 0.04)).sub(path(f - 0.04)).normalize(); return [p, d]; };
      const [end, d] = at(0.98), er = makeRng(seed * 509 + id);
      if (gr > 0.55) headAt(id * 8, gr < 1 ? path(gr) : end, d, out, er.uniform(...P.stalk_length_in) * (H / 30), clock - lag, isMain ? 1.08 : 1);
      // Side heads, each from a node lower on the axis, on its own stalk.
      const ns = Math.round(er.uniform(...P.side_heads));
      for (let q = 0; q < ns; q++) {
        const f = lerp(P.side_head_zone[1], P.side_head_zone[0], (q + er.next()) / ns), yawS = side0 + q * GOLDEN + er.uniform(-0.5, 0.5), later = er.uniform(...P.side_head_lag), size = er.uniform(0.75, 1), L = er.uniform(...P.stalk_length_in) * (H / 30) * 0.9;
        if (gr < f + 0.1) continue;
        const [p, dq] = at(f), o = yawDir(yawS);
        headAt(id * 8 + q + 1, p, dq.multiplyScalar(0.75).addScaledVector(o, 0.55).addScaledVector(UP, 0.3).normalize(), o, L, clock - Math.min(P.latest, lag + later), size);
      }
    }

    const wob = makeRng(seed * 23 + 3), s1 = wob.uniform(-1, 1) * P.stem_sway * H, s2 = wob.uniform(-1, 1) * P.stem_sway * H, mainH = H * P.main_share;
    const main = (q) => V(lx * lean * q * q - lz * Math.sin(Math.PI * q) * s1, mainH * q, lz * lean * q * q + lx * Math.sin(Math.PI * 1.5 * q) * s2);
    axis(0, main, g, mainH, P.stem_width_in / 2, yawDir(wob.uniform(0, TAU)), 0, true);
    const nB = Math.round(lerp(...P.branches, clamp01(ramp(18, 40, H) * 0.7 + 0.3 * wob.next())));
    for (let i = 0; i < nB; i++) {
      const br = makeRng(seed * 131 + i), f0 = lerp(...P.branch_zone, (i + br.uniform(0, 0.8)) / nB), gr = clamp01((g - f0 * 0.7 - S.seedling_height * 0.5) / (1 - f0 * 0.7 - S.seedling_height * 0.5)), yaw = turned + i * GOLDEN + br.uniform(-0.5, 0.5);
      // Low branches reach far out and turn up; high ones are shorter and steeper.
      const reach = R * lerp(1, 0.5, ramp(...P.branch_zone, f0)) * br.uniform(0.6, 1), top = mainH * br.uniform(...P.branch_top), base = main(f0), rises = Math.max(2, top - base.y), curve = br.uniform(...P.branch_curve), sway = br.uniform(-1, 1) * 0.15 * reach, lag = br.uniform(...P.branch_lag);
      if (gr < 0.06) continue;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), path = (q) => { const o = reach * ((1 + curve) * q - curve * q * q), s = Math.sin(Math.PI * q) * sway; return V(base.x + cy * o - sy * s, base.y + rises * (q * (1 - curve * 0.6) + curve * 0.6 * q * q), base.z + sy * o + cy * s); };
      axis(i + 1, path, gr, Math.hypot(reach, rises), P.stem_width_in * 0.34, V(cy, 0, sy), lag, false);
    }
  }
  if (st.leafGrow > 0) annual(false);
  if (((st.dead && !st.leafGrow) || st.oldLeaves || st.oldStems) && st.lastMaturity > 0) annual(true);

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
