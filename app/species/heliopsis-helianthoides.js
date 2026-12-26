// Heliopsis helianthoides var. scabra (ox-eye, false sunflower): a tall, wide, bushy clump, closed with leaves down
// to the ground. The leaves are broad, toothed and in pairs, and each pair stands across the pair below. The upper nodes
// send out pairs of branches, each with one golden flower that faces up on a bare stalk. The center is an orange-yellow
// cone that turns brown. The dry rays stay on the heads for a while. Brown stems with dark heads stand through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
// The leaves, the heads and the materials come from ../daisy.js.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { BLOOM, GOLDEN, TAU, UP, V, along, builder, clamp01, daisyLooks, ease, flowerClock, head, headLook, leaf, mix, ramp, rgb, scaled, step05, tube, yawDir } from '../daisy.js';

export const sharedLooks = (P) => daisyLooks(P);

// Leaf outline: a short stalk, widest at a third of the length, and a long point.
const BLADE = (s) => (s < 0.14 ? 0.1 : s < 0.36 ? lerp(0.1, 1, ease((s - 0.14) / 0.22)) : Math.pow(Math.max(0, 1 - (s - 0.36) / 0.64), 0.8) + 0.02);

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in.value;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), R = bell(prng, spread.min, spread.max) / 2, warm = prng.next(), lush = prng.next(), turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU);
  const ray = mix(rgb(P.ray_color), rgb(P.ray_color_2), warm), gold = { ray, base: mix(ray, rgb(P.ray_base_color), 0.6), tip: mix(ray, rgb(P.ray_tip_color), 0.5) };
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), fallC = [rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2)], deadL = rgb(S.dead_leaf_color);
  const leaves = builder(5000), stems = builder(3000), bloom = builder(9000), heads = [];
  const clock = flowerClock(st);

  // One leaf. u: 0 for the lowest, 1 for the top ones. own: how far it has grown.
  function leafAt(lr, at, yaw, u, own0, scale, old, decay, wear) {
    const len0 = lr.uniform(...P.leaf_length_in) * lerp(...P.leaf_size, u) * scale, wide = P.leaf_width_share * lr.uniform(0.88, 1.12), rise0 = lerp(...P.leaf_rise_deg, u) + lr.uniform(-14, 14), bend0 = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.4, 0.4), swing = lr.uniform(-0.3, 0.3), shade = lr.uniform(0.8, 1.14), when = lr.next(), keep = lr.next(), curl = lr.uniform(0.5, 1.2);
    const own = old ? 1 : own0, turn = old ? 1 : ramp(when * 0.4, when * 0.4 + 0.3, st.fall), brown = old ? 1 : ramp(0.4 + when * 0.3, 0.7 + when * 0.3, st.fall);
    if (own < 0.04 || (brown > 0.95 && keep > S.dead_leaf_keep * (1 - 0.7 * wear) * (1 - decay))) return;
    const c = scaled(mix(mix(mix(greenC, youngC, 0.25 * u + 0.7 * (1 - own)), fallC[when < 0.65 ? 0 : 1], turn * 0.9), deadL, brown), shade), len = len0 * lerp(0.2, 1, own) * lerp(1, 0.65, brown);
    leaf(leaves, P, P.leaf_segments, BLADE, at, yaw, len, len0 * wide * lerp(0.3, 1, own) * lerp(1, 0.5, brown), lerp(lerp(78, rise0, own), -25 - 40 * curl, brown), lerp(bend0 * own, 80 * curl - 100, brown), roll * (1 + 2 * brown), swing + curl * brown, scaled(c, 0.84), scaled(c, 1.1));
  }

  // One head at the end of a stem or a branch. x: the clock less this head's lag.
  function headAt(id, end, dir, outward, x, scale, old, decay, wear) {
    const hr = makeRng(seed * 601 + id), size = hr.uniform(...P.head_size) * scale, face = hr.uniform(...P.head_face), jx = hr.uniform(-0.22, 0.22), jz = hr.uniform(-0.22, 0.22), kept = hr.next(), life = P.flower_life * hr.uniform(0.85, 1.15), bud = ramp(-0.7, -0.1, x);
    if (bud <= 0 || kept < wear * S.winter_head_loss + decay * 0.8) return;
    const A = dir.clone().multiplyScalar(0.4).addScaledVector(UP, 0.6).addScaledVector(outward, face);
    A.x += jx; A.z += jz; A.normalize();
    const look = headLook(P, x, life, { old, wear: Math.min(1, wear * 1.5), fall: st.fall });
    look.size = size * lerp(0.35, 1, bud);
    head(bloom, P, S, hr, end, A, look, gold);
    heads.push({ p: end.clone().addScaledVector(A, P.head_width_in * 0.05), score: end.z * 0.9 + end.x * 0.5 + look.open * (1 - look.wither) * 30 + A.z * 8 });
  }

  // ---- Stems ----
  // bloomYear 0: a leafy shoot in a year without flowers. old: a dead stem, in December (this year's) or from January
  // on (last year's). Both use the same values, so nothing jumps on New Year's night. wear: st.winter.
  function stem(i, bloomYear, maturity, old, decay = 0) {
    const rng = makeRng(seed * 101 + i), wear = old ? st.winter : 0, f = Math.sqrt((i + 0.5) / P.stems), phi = turned + i * GOLDEN, r = R * P.crown_share * f, yaw = phi + rng.uniform(-0.6, 0.6), lean0 = rng.uniform(...P.stem_lean_deg), bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), wave = rng.uniform(0, TAU), high = rng.uniform(P.stem_height_share, 1), falls = rng.next(), shade = rng.uniform(0.88, 1.12), hue = rng.next();
    if (decay > 0.1 + 0.6 * falls) return; // The old stems break off one by one.
    const lag = i ? rng.uniform(...P.stem_lag) : 0, x = old && bloomYear ? 9 : clock - lag, dry = old ? 1 : st.fall;
    // The shoots are leafy and waist-high before the buds show, so the first part of their growth follows the leaves.
    const early = ease(st.leafGrow) * (bloomYear ? S.spring_height : S.seedling_height * lerp(0.6, 1, maturity)), g = old ? (bloomYear ? 1 : S.seedling_height * lerp(0.6, 1, maturity)) : bloomYear ? Math.max(early, lerp(S.spring_height, 1, ease(ramp(-1, 0, x))) * ramp(0, 0.6, st.leafGrow)) : early;
    // Stems at the edge are shorter, so the clump is a mound.
    const full = plantH * high * (1 - P.edge_drop * f * f) * (bloomYear === 1 ? S.first_bloom_height : 1), h = full * 0.97 * g;
    if (h < 0.8) return;
    const lean = rad(lean0 + f * P.edge_lean_deg + (dry * 0.3 + wear * 0.7) * falls * falls * S.old_stem_lean_deg), out = yawDir(yaw), side = V(-out.z, 0, out.x), k = P.stem_segments, pts = [V(Math.cos(phi) * r, 0, Math.sin(phi) * r)], drift = rad(P.windward_deg);
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * (1.5 - s) + rad(P.stem_bend_deg) * bend * (s - 0.35), v = (sway * P.stem_sway_in * Math.cos(wave + s * 4)) / full;
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (v * h) / k).addScaledVector(yawDir(windward), (Math.sin(drift) * s * h) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), Math.max(falls * 0.6, wear)), live = mix(rgb(P.stem_color_base), rgb(P.stem_red_color), hue * 0.7), cb = scaled(mix(live, deadC, dry), shade), ct = scaled(mix(rgb(P.stem_color_top), deadC, dry), shade), w = (P.stem_width_in / 2) * lerp(0.6, 1, ramp(4, 20, h));
    tube(stems, pts, pts.map((_, j) => w * lerp(1.2, 0.65, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), 4);

    // Leaves in pairs, each pair across the one below. A short shoot has all its pairs close together.
    const np = bloomYear ? P.leaf_pairs : S.seedling_pairs, turn0 = rng.uniform(0, TAU), size = bloomYear ? 1 : lerp(S.young_leaf_size, 1, maturity);
    const pairYaw = (j) => turn0 + j * (Math.PI / 2 + 0.12);
    // Uneven steps between the pairs, so that the leaves of the clump make no layers. More pairs stand near the ground.
    const pairAt = (j) => lerp(...P.leaf_height, clamp01((j + 0.5 + makeRng(seed * 89 + i * 13 + j).uniform(-0.45, 0.45)) / np) ** P.leaf_low);
    for (let j = 0; j < np; j++) for (const s of [0, 1]) {
      const lr = makeRng(seed * 307 + i * 61 + j * 2 + s), u = (j + 0.5) / np;
      leafAt(lr, along(pts, pairAt(j))[0], pairYaw(j) + s * Math.PI + lr.uniform(-0.3, 0.3), u, clamp01(0.45 * Math.min(1, st.leafGrow * 1.5) + g * 0.9 - 0.35 * u), size, old, decay, wear);
    }
    if (!bloomYear) return;
    const [end, dir] = along(pts, 1);
    headAt(i * 16, end, dir, out, x, 1.05, old, decay, wear);

    // Branches: pairs from the upper nodes. Each turns up, has a pair of small leaves, and then a bare stalk with a head.
    const nb = bloomYear === 1 ? 4 : Math.round(rng.uniform(...P.branches));
    for (let q = 0; q < nb; q++) {
      const br = makeRng(seed * 701 + i * 17 + q), node = Math.max(1, P.leaf_pairs - 1 - Math.round((q >> 1) * P.branch_step)), at = pairAt(node), yawB = pairYaw(node) + (q % 2) * Math.PI + br.uniform(-0.3, 0.3), y = x - Math.min(P.latest, lerp(...P.branch_lag, br.next()) + 0.05 * (q >> 1)), goal = full * lerp(...P.branch_top_share, br.next()) * (1 - P.branch_drop * (q >> 1)), ang = rad(br.uniform(...P.branch_angle_deg));
      const grow = old ? 1 : ease(ramp(-0.75, 0.05, y));
      if (grow <= 0.02) continue;
      const [from, d] = along(pts, at), L = Math.max(5, goal - full * at) * lerp(0.05, 1, grow), o = yawDir(yawB), bp = [from], kb = P.branch_segments;
      for (let j = 1; j <= kb; j++) { const a = ang * lerp(1.5, 0.35, (j - 0.5) / kb); bp.push(bp[j - 1].clone().addScaledVector(d, (Math.cos(a) * L) / kb).addScaledVector(o, (Math.sin(a) * L) / kb)); }
      tube(stems, bp, bp.map(() => w * 0.55), bp.map((_, j) => mix(mix(cb, ct, at), ct, j / kb)), 3);
      for (const s of q < 4 ? [0, 1] : [q % 2]) leafAt(makeRng(seed * 811 + i * 37 + q * 2 + s), along(bp, 0.35)[0], yawB + Math.PI / 2 + s * Math.PI, 0.9, grow, P.branch_leaf_size, old, decay, wear);
      const [tip, tipDir] = along(bp, 1);
      headAt(i * 16 + q + 1, tip, tipDir, o, y, br.uniform(...P.branch_head_size), old, decay, wear);
    }
  }

  const clump = (year, maturity, old, decay) => { const n = year ? stemCount(S.first_bloom_stems, P.stems, year) : S.seedling_shoots; for (let i = 0; i < n; i++) stem(i, year, maturity, old, decay); };
  if (st.leafGrow > 0) clump(st.bloomYear, step05(st.maturity), !!st.dead, 0);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) clump(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
