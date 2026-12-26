// Bidens polylepis (bearded beggarticks, tickseed sunflower): an annual. One dark red stem with branches in pairs makes
// a rounded, leafy bush. Each leaf is cut into 3 or 5 narrow, toothed leaflets, so the plant looks ferny. In September
// clear yellow flowers cover it: about 8 broad, pointed rays around a small, dotted center. Then small black heads stand
// on thin, dark, bare branches through winter, and a new plant grows on the same spot.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
// The leaves, the heads and the materials come from ../daisy.js, and the branches from ../branching.js.

import * as THREE from 'three';
import { makeRng, bell, stemMaterial, lerp } from '../parts.js';
import { branchedStem, leafStage } from '../branching.js';
import { BLOOM, TAU, UP, V, builder, daisyLooks, ease, flowerClock, head, headLook, leaf, leafPoint, mix, ramp, rgb, scaled } from '../daisy.js';

export const sharedLooks = (P) => daisyLooks(P);

// The end leaflet with the leaf's stalk, and a side leaflet.
const END = (s) => (s < 0.4 ? 0.14 : s < 0.6 ? lerp(0.14, 1, ease((s - 0.4) / 0.2)) : Math.pow(Math.max(0, 1 - (s - 0.6) / 0.4), 0.9) + 0.02);
const SIDE = (s) => (s < 0.4 ? lerp(0.2, 1, s / 0.4) : Math.max(0, 1 - (s - 0.4) / 0.6) + 0.03);

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// It is an annual (see `annual` in season.js), so each year's plant is new and has its full size. The dead plant of
// December and last year's plant of January are the same drawing.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, prng = makeRng(seed * 23 + 11);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), warm = prng.next(), lush = prng.next(), windward = prng.uniform(0, TAU), lean = prng.uniform(...P.stem_lean_deg), falls = prng.next();
  const ray = mix(rgb(P.ray_color), rgb(P.ray_color_2), warm), gold = { ray, base: mix(ray, rgb(P.ray_base_color), 0.6), tip: mix(ray, rgb(P.ray_tip_color), 0.5) };
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), leaves = builder(9000), stems = builder(4000), bloom = builder(14000), heads = [];

  // One year's plant. old: last year's, which goes in spring.
  function annual(old) {
    const dead = old || !!st.dead, wear = dead ? st.winter : 0, decay = old ? st.oldDecay : 0, how = { old: dead, wear, decay }, dry = dead ? 1 : ramp(0.35, 1, st.fall);
    const g = dead ? 1 : lerp(S.seedling_height * st.leafGrow, 1, ease(st.stemGrow)), clock = dead ? 9 : flowerClock(st);
    if (g <= 0.01 || decay > 0.92) return;
    const base = mix(mix(rgb(P.stem_color_base), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear * 0.8), top = mix(mix(rgb(P.stem_color_top), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear * 0.8);
    branchedStem({ P, stems, seed, id: 0, base: V(0, 0, 0), height: H, yaw: windward, leanDeg: lean + (wear * 12 + decay * 55) * (0.4 + 0.6 * falls), grown: g, x: clock, color: (u) => mix(base, top, u),
      leaf(id, at, yaw, u, own, level) {
        const lr = makeRng(seed * 919 + id * 3), len0 = level ? lr.uniform(...P.branch_leaf_in) : lr.uniform(...P.leaf_length_in) * lerp(...P.leaf_size, u), rise = lr.uniform(...P.leaf_rise_deg), bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.3, 0.3), shade = lr.uniform(0.82, 1.14), { turn, brown, curl, when, gone } = leafStage(lr, st, S, how);
        if (gone || (brown > 0.95 && !level && u < 0.2)) return; // The lowest dead leaves would lie in a knot on the ground.
        const len = len0 * lerp(0.25, 1, own) * lerp(1, 0.6, brown), W = len * P.leaflet_width * lerp(1, 0.6, brown), e = lerp(lerp(70, rise, own), -40 - 30 * curl, brown), bd = lerp(bend * own, 20, brown);
        const c = scaled(mix(mix(mix(greenC, youngC, 0.3 * u + 0.5 * (1 - own)), rgb(when < 0.6 ? S.fall_leaf_color : S.fall_leaf_color_2), turn * 0.85), rgb(S.dead_leaf_color), brown), shade), c0 = scaled(c, 0.84), c1 = scaled(c, 1.12);
        leaf(leaves, P, 3, END, at, yaw, len, W, e, bd, roll, 0, c0, c1);
        // Low leaves have two pairs of side leaflets, and the leaves on the branches one.
        if (level < 2) for (const [f, k, spreadA] of level ? [[0.38, 0.5, 0.6]] : [[0.42, 0.52, 0.55], [0.24, 0.5, 0.85]]) {
          const p = leafPoint(at, yaw, len, e, bd, f);
          for (const s of [-1, 1]) leaf(leaves, P, 2, SIDE, p, yaw + s * spreadA, len * k, W * 0.75, e - bd * f, bd * 0.8, roll + s * 0.2, 0, c0, c1);
        }
      },
      tip(id, end, dir, outward, x, level) {
        const hr = makeRng(seed * 601 + id), scale = hr.uniform(...P.head_size) * [1.08, 1, 0.9][level], face = hr.uniform(...P.head_face), jx = hr.uniform(-0.3, 0.3), jz = hr.uniform(-0.3, 0.3), kept = hr.next(), life = P.flower_life * hr.uniform(0.85, 1.2), bud = ramp(-0.7, -0.08, x);
        if (bud <= 0 || kept < wear * S.winter_head_loss + decay) return;
        const look = headLook(P, x, life, { old: dead, wear, fall: st.fall }), A = dir.clone().multiplyScalar(0.4).addScaledVector(UP, 0.6).addScaledVector(outward, face);
        A.x += jx; A.z += jz; A.normalize();
        look.size = scale * lerp(0.4, 1, bud);
        head(bloom, P, S, hr, end, A, look, gold);
        heads.push({ p: end.clone(), score: end.z * 0.9 + end.x * 0.5 + end.y * 0.2 + look.open * (1 - look.wither) * 30 + A.z * 10 });
      } });
  }
  if (st.leafGrow > 0) annual(false);
  if (((st.dead && !st.leafGrow) || st.oldLeaves || st.oldStems) && st.lastMaturity > 0) annual(true);

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
