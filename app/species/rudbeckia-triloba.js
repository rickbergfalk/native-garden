// Rudbeckia triloba (brown-eyed Susan): a tall, bushy, much-branched plant with dark red stems. Many small golden
// daisies stand at all heights, each with few, short, broad rays around a near-black button. The low leaves are on
// long stalks, and some are cut into three lobes. Year 1 is a low rosette. Spiny dark balls stand through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
// The leaves, the heads and the materials come from ../daisy.js, and the branches from ../branching.js.

import * as THREE from 'three';
import { makeRng, bell, stemMaterial, lerp } from '../parts.js';
import { diedBack, stemCount } from '../season.js';
import { branchedStem, leafStage } from '../branching.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, clamp01, daisyLooks, ease, flowerClock, head, headLook, leaf, leafPoint, mix, ramp, rgb, scaled, step05 } from '../daisy.js';

export const sharedLooks = (P) => daisyLooks(P);

// Leaf outlines. OVAL: a long stalk and a broad blade (low leaves). BLADE: a short stalk and a long point. LOBE: a side lobe.
const OVAL = (s) => (s < 0.36 ? 0.12 : s < 0.62 ? lerp(0.12, 1, ease((s - 0.36) / 0.26)) : Math.pow(Math.max(0, 1 - (s - 0.62) / 0.38), 0.55) + 0.02);
const BLADE = (s) => (s < 0.1 ? 0.14 : s < 0.34 ? lerp(0.14, 1, ease((s - 0.1) / 0.24)) : Math.pow(Math.max(0, 1 - (s - 0.34) / 0.66), 0.85) + 0.02);
const LOBE = (s) => 0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, s * 0.95 + 0.05)) * (1 - 0.25 * s);

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, prng = makeRng(seed * 19 + 3);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), warm = prng.next(), lush = prng.next(), turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU);
  const ray = mix(rgb(P.ray_color), rgb(P.ray_color_2), warm), gold = { ray, base: mix(ray, rgb(P.ray_base_color), 0.6), tip: mix(ray, rgb(P.ray_tip_color), 0.5) };
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), clock = flowerClock(st);
  const leaves = builder(5000), stems = builder(4000), bloom = builder(14000), heads = [];

  // One year's plant: a rosette, and stems from its first bloom on. old: the dead plant of December or of spring.
  function year(bloomYear, maturity, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, decay, wear }, fresh = old ? 1 : st.leafGrow;
    // One leaf. lobed: it gets two side lobes.
    function leafAt(lr, at, yaw, u, own, len0, wide, rise, shape, k, lobed, green) {
      const bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.4, 0.4), swing = lr.uniform(-0.3, 0.3), shade = lr.uniform(0.82, 1.14), { turn, brown: dry, curl, when, gone } = leafStage(lr, st, S, how);
      // Part of the rosette stays green through winter, flat on the ground.
      const evergreen = green && when < S.winter_leaf_keep, brown = evergreen ? 0 : dry, flat = evergreen ? (old ? 1 : st.fall) : 0;
      if (own < 0.04 || (evergreen ? decay > 0.1 + when : gone)) return;
      const len = len0 * lerp(0.25, 1, own) * lerp(1, 0.65, brown) * lerp(1, 0.8, flat), W = len * wide * lerp(1, 0.55, brown), e = lerp(lerp(lerp(75, rise, own), -30 - 40 * curl, brown), 4, flat), bd = lerp(lerp(bend * own, 30, brown), 12, flat);
      const c = scaled(mix(mix(mix(greenC, youngC, 0.35 * u + 0.5 * (1 - own)), rgb(evergreen ? S.winter_leaf_color : when < 0.5 ? S.fall_leaf_color : S.fall_leaf_color_2), (evergreen ? flat : turn) * 0.85), rgb(S.dead_leaf_color), evergreen ? diedBack(st) : brown), shade), c0 = scaled(c, 0.84), c1 = scaled(c, 1.1);
      leaf(leaves, P, k, shape, at, yaw, len, W, e, bd, roll * (1 + 2 * brown), swing, c0, c1);
      if (lobed && brown < 0.9) { const p = leafPoint(at, yaw, len, e, bd, 0.42); for (const s of [-1, 1]) leaf(leaves, P, 2, LOBE, p, yaw + s * 0.75, len * 0.42, W * 0.5, e - bd * 0.2, bd * 0.6, roll, 0, c0, c1); }
    }
    const grown = bloomYear ? 1 : lerp(S.young_leaf_size, 1, maturity), nLow = Math.round(P.low_leaves * (bloomYear ? 1 : lerp(0.6, 1, maturity)));
    for (let i = 0; i < nLow; i++) {
      const lr = makeRng(seed * 307 + i * 7), yaw = turned + i * GOLDEN + lr.uniform(-0.3, 0.3), f = (i + 0.5) / nLow, r = P.crown_in * Math.sqrt(lr.next()) * grown;
      leafAt(lr, V(Math.cos(yaw) * r, 0.3, Math.sin(yaw) * r), yaw, 0, clamp01(fresh * 1.6 - f * 0.6), lr.uniform(...P.low_length_in) * grown, P.low_width_share * lr.uniform(0.85, 1.15), lerp(...P.low_rise_deg, f) + lr.uniform(-10, 10), OVAL, 4, lr.next() < P.low_lobed, true);
    }
    if (!bloomYear) return;

    const n = Math.min(P.stems, stemCount(S.first_bloom_stems, P.stems, bloomYear, 3)), size = bloomYear === 1 ? S.first_bloom_size : 1;
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 101 + i), phi = turned + i * GOLDEN * 1.02, r = i ? P.crown_in * rng.uniform(0.5, 1) : 0, falls = rng.next(), shade = rng.uniform(0.88, 1.12), lag = i ? rng.uniform(...P.stem_lag) : 0, high = i ? rng.uniform(P.stem_height_share, 1) : 1, lean = rng.uniform(...P.stem_lean_deg);
      if (decay > 0.1 + 0.6 * falls) continue; // The old stems break off one by one.
      const early = ease(st.leafGrow) * S.spring_height, g = old ? 1 : Math.max(early, lerp(S.spring_height, 1, ease(st.stemGrow)) * ramp(0, 0.6, st.leafGrow)), dry = old ? 1 : ramp(0.4, 1, st.fall);
      const base = scaled(mix(mix(rgb(P.stem_color_base), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear), shade), top = scaled(mix(mix(rgb(P.stem_color_top), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear), shade);
      branchedStem({ P, stems, seed, id: i, base: V(Math.cos(phi) * r, 0, Math.sin(phi) * r), height: H * high * lerp(S.first_bloom_height, 1, (size - S.first_bloom_size) / (1 - S.first_bloom_size)), yaw: i ? phi + rng.uniform(-0.6, 0.6) : windward, leanDeg: lean + (i ? P.edge_lean_deg : 0) + (dry * 0.3 + wear * 0.7) * falls * S.old_stem_lean_deg, grown: g, x: old ? 9 : clock - lag, size, color: (u) => mix(base, top, u),
        leaf(id, at, yaw, u, own, level) {
          const lr = makeRng(seed * 919 + id * 3), low = level === 0 && u < 0.4, len = level ? lr.uniform(...P.branch_leaf_in) : lr.uniform(...P.leaf_length_in) * lerp(...P.leaf_size, u);
          leafAt(lr, at, yaw, level ? 0.9 : u, own, len, (level ? 0.32 : P.leaf_width_share) * lr.uniform(0.85, 1.15), lr.uniform(...P.leaf_rise_deg), BLADE, level === 2 ? 2 : 3, low && lr.next() < P.stem_lobed, false);
        },
        tip(id, end, dir, outward, x, level) {
          const hr = makeRng(seed * 601 + id), scale = hr.uniform(...P.head_size) * [1.1, 1, 0.88][level], face = hr.uniform(...P.head_face), jx = hr.uniform(-0.3, 0.3), jz = hr.uniform(-0.3, 0.3), kept = hr.next(), life = P.flower_life * hr.uniform(0.8, 1.2), bud = ramp(-0.6, -0.08, x);
          if (bud <= 0 || kept < wear * S.winter_head_loss + decay * 0.8) return;
          const A = dir.clone().multiplyScalar(0.35).addScaledVector(UP, 0.7).addScaledVector(outward, face), look = headLook(P, x, life, { old, wear, fall: st.fall });
          A.x += jx; A.z += jz; A.normalize();
          look.size = scale * lerp(0.35, 1, bud);
          head(bloom, P, S, hr, end, A, look, gold);
          heads.push({ p: end.clone(), score: end.z * 0.9 + end.x * 0.5 + end.y * 0.2 + look.open * (1 - look.wither) * 30 + A.z * 10 });
        } });
    }
  }
  if (st.leafGrow > 0) year(st.bloomYear, step05(st.maturity), !!st.dead);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) year(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
