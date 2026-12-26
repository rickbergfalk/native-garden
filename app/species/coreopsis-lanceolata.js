// Coreopsis lanceolata (lanceleaf coreopsis): a dense, low tuft of narrow, smooth leaves. In late spring many thin,
// bare stalks rise far above it, each with one flower: about 8 wide yellow rays with ragged tips around a yellow
// center. When the rays drop, the head closes into a green button, then dries near black on a brown stalk,
// while the tuft below stays green. The tuft lives through winter, flat and dull.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
// The leaves, the heads and the materials come from ../daisy.js.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { diedBack, stemCount } from '../season.js';
import { BLOOM, GOLDEN, TAU, UP, V, along, builder, clamp01, daisyLooks, ease, flowerClock, head, headLook, leaf, mix, ramp, rgb, scaled, step05, tube, yawDir } from '../daisy.js';

export const sharedLooks = (P) => daisyLooks(P);

// Leaf outlines, as a share of the full width along the length. LOW: a long stalk, widest above the middle, and a
// blunt point. STEM: no stalk.
const LOW = (s) => (s < 0.62 ? lerp(0.2, 1, ease(clamp01((s - 0.12) / 0.5))) : Math.pow(Math.max(0, 1 - (s - 0.62) / 0.38), 0.6) + 0.02);
const STEM = (s) => (s < 0.5 ? lerp(0.45, 1, ease(s / 0.5)) : Math.pow(Math.max(0, 1 - (s - 0.5) / 0.5), 0.75) + 0.02);

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in.value;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lerp(lo, hi, 0.25), hi), R = bell(prng, spread.min, spread.max) / 2, warm = prng.next(), lush = prng.next(), turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU);
  const ray = mix(rgb(P.ray_color), rgb(P.ray_color_2), warm), gold = { ray, base: mix(ray, rgb(P.ray_base_color), P.ray_base_share ?? 0.6), tip: mix(ray, rgb(P.ray_tip_color), 0.5) };
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), winterC = rgb(S.winter_leaf_color), turnC = rgb(S.fall_leaf_color), deadL = rgb(S.dead_leaf_color);
  const leaves = builder(4000), stems = builder(2000), bloom = builder(5000), heads = [];
  const clock = flowerClock(st), fat = P.head_width_in / 2;
  // Stem and leaf i keep their places from year to year, and new ones come up farther out.
  const place = (i, n, share, turn) => { const f = Math.sqrt((i + 0.5) / n); return { f, phi: turn + i * GOLDEN, r: R * share * f }; };

  // ---- The tuft ----
  // growth: 0..1 in spring. turn: 0..1 in fall. winter: the leaves of December, or last year's until they go (decay).
  function tuft(bloomYear, maturity, growth, turn, winter, decay = 0) {
    const n = bloomYear ? stemCount(S.first_bloom_leaves, P.low_leaves, bloomYear) : S.seedling_leaves, size = lerp(S.young_leaf_size, 1, ramp(0.3, 1, maturity));
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), { f, phi: a, r } = place(i, P.low_leaves, P.crown_share, turned), phi = a + rng.uniform(-0.8, 0.8), len0 = rng.uniform(...P.low_length_in) * lerp(1, 0.86, f), wide = P.low_width_share * rng.uniform(0.8, 1.2);
      const rise0 = lerp(...P.low_rise_deg, f) + rng.uniform(-13, 13), bend0 = rng.uniform(...P.leaf_bend_deg), roll = rng.uniform(-0.5, 0.5), swing = rng.uniform(-0.35, 0.35), shade = rng.uniform(0.8, 1.16), when = rng.next(), stays = rng.next() < S.winter_leaf_keep;
      if (winter && when < decay * 1.15 - 0.1) continue;
      const own = winter ? 1 : clamp01(ease(growth) * 1.4 - 0.4 * when);
      if (own <= 0.02) continue;
      const lie = winter ? 1 : ramp(0.3 + 0.3 * when, 1, turn), yellow = stays ? 0 : ramp(when * 0.4, when * 0.4 + 0.3, turn), brown = stays ? Math.max(0.25 * lie * when, diedBack(st)) : ramp(0.35 + when * 0.3, 0.7 + when * 0.3, turn);
      const live = mix(greenC, youngC, (1 - own) * 0.9 + 0.25 * when), c = scaled(mix(mix(mix(live, turnC, yellow * 0.8), winterC, stays ? lie * 0.8 : 0), deadL, brown), shade);
      const len = len0 * size * lerp(0.25, 1, own) * lerp(1, 0.82, lie);
      leaf(leaves, P, P.low_segments, LOW, V(Math.cos(a) * r, 0.1, Math.sin(a) * r), phi, len, len0 * size * wide * lerp(0.4, 1, own) * lerp(1, 0.85, lie), lerp(lerp(84, rise0, own), rise0 * 0.35, lie), lerp(bend0 * own, 30, lie), roll * (1 + brown), swing, scaled(c, 0.82), scaled(c, 1.12));
    }
  }

  // One head at the end of a stalk. x: the clock less this head's lag.
  function headAt(id, end, dir, outward, x, scale, old, decay, wear) {
    const hr = makeRng(seed * 601 + id), size = hr.uniform(...P.head_size) * scale, face = hr.uniform(...P.head_face), jx = hr.uniform(-0.25, 0.25), jz = hr.uniform(-0.25, 0.25), kept = hr.next(), life = P.flower_life * hr.uniform(0.85, 1.15), bud = ramp(-0.75, -0.1, x);
    if (bud <= 0 || kept < wear * S.winter_head_loss + decay * 0.8) return;
    const A = dir.clone().multiplyScalar(0.6).addScaledVector(UP, 0.3).addScaledVector(outward, face);
    A.x += jx; A.z += jz; A.normalize();
    const look = headLook(P, x, life, { old, wear });
    look.size = size * lerp(0.4, 1, bud);
    head(bloom, P, S, hr, end, A, look, gold);
    heads.push({ p: end.clone().addScaledVector(A, fat * 0.1), score: end.z * 0.9 + end.x * 0.5 + look.open * (1 - look.wither) * 30 + A.z * 8 });
  }

  // ---- Flower stalks ----
  // old: a dead stalk, in December (this year's) or from January on (last year's). Both use the same values, so
  // nothing jumps on New Year's night. wear: st.winter.
  function stalk(i, bloomYear, old, decay = 0) {
    const rng = makeRng(seed * 101 + i), wear = old ? st.winter : 0, { f: far, phi, r } = place(i, P.stems, P.crown_share * 0.8, turned + 1), yaw = phi + rng.uniform(-0.7, 0.7), lean0 = rng.uniform(...P.stem_lean_deg), bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), wave = rng.uniform(0, TAU), high = rng.uniform(P.stem_height_share, 1), falls = rng.next(), shade = rng.uniform(0.88, 1.12), flop = rng.next() < P.flop_share ? P.flop_deg : 0;
    if (falls < wear * S.winter_stem_loss + decay) return;
    const lag = i ? rng.uniform(...P.stem_lag) : 0, x = old ? 9 : clock - lag, g = old ? 1 : ease(ramp(-1, 0.1, x)), dry = old ? 1 : Math.max(ramp(...S.stalk_dry, x), st.fall);
    const full = plantH * high * (bloomYear === 1 ? S.first_bloom_height : 1), h = full * 0.96 * g;
    if (h < 0.8) return;
    const lean = rad(lean0 + far * P.edge_lean_deg + flop + (dry * 0.3 + wear) * falls * S.old_stem_lean_deg), out = yawDir(yaw), side = V(-out.z, 0, out.x), k = P.stem_segments, pts = [V(Math.cos(phi) * r, 0, Math.sin(phi) * r)], drift = rad(P.windward_deg);
    for (let j = 1; j <= k; j++) {
      // The stalk leaves the tuft at a slant and turns up.
      const s = (j - 0.5) / k, a = lean * (1.6 - 1.2 * s) + rad(P.stem_bend_deg) * bend * (s - 0.35), v = (sway * P.stem_sway_in * Math.cos(wave + s * 4)) / full;
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (v * h) / k).addScaledVector(yawDir(windward), (Math.sin(drift) * s * h) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), Math.max(falls * 0.5, wear)), cb = scaled(mix(rgb(P.stem_color_base), deadC, dry), shade), ct = scaled(mix(rgb(P.stem_color_top), deadC, dry), shade), w = (P.stem_width_in / 2) * lerp(0.6, 1, ramp(2, 8, h));
    tube(stems, pts, pts.map((_, j) => w * lerp(1.15, 0.8, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), 4);

    // Pairs of leaves, only on the lower part. They die with the stalk.
    for (let j = 0; j < P.stem_leaf_pairs; j++) for (const s of [0, Math.PI]) {
      const lr = makeRng(seed * 307 + i * 31 + j * 2 + (s ? 1 : 0)), u = (j + 0.5) / P.stem_leaf_pairs, len0 = lr.uniform(...P.stem_leaf_length_in) * lerp(1.1, 0.7, u), keep = lr.next(), own = old ? 1 : clamp01(g * 1.5 - 0.5 * u), curl = lr.uniform(0.5, 1.2);
      if (own < 0.04 || (dry > 0.9 && keep > S.dead_leaf_keep * (1 - wear))) continue;
      const c = scaled(mix(mix(greenC, youngC, 0.4 * u), deadL, dry), lr.uniform(0.82, 1.14));
      leaf(leaves, P, 3, STEM, along(pts, lerp(...P.stem_leaf_height, u))[0], yaw + j * 1.57 + s + lr.uniform(-0.4, 0.4), len0 * lerp(0.2, 1, own) * lerp(1, 0.7, dry), len0 * P.stem_leaf_width_share * lerp(1, 0.6, dry), lerp(lr.uniform(28, 62), -20 - 40 * curl, dry), lerp(lr.uniform(20, 60), 30, dry), lr.uniform(-0.4, 0.4), lr.uniform(-0.3, 0.3), scaled(c, 0.86), scaled(c, 1.1));
    }
    const [end, dir] = along(pts, 1);
    headAt(i * 4, end, dir, out, x, 1, old, decay, wear);

    // Some stalks fork at the top leaf pair: the second stalk is as bare as the first and flowers later.
    const br = makeRng(seed * 701 + i);
    if (bloomYear > 1 && br.next() < P.fork_share) {
      const f = br.uniform(...P.fork_height), y = x - br.uniform(...P.fork_lag), grow = old ? 1 : ease(ramp(-0.7, 0.05, y)), yawB = yaw + (br.next() < 0.5 ? 1 : -1) * br.uniform(0.7, 1.8), ang = rad(br.uniform(...P.fork_angle_deg)), goal = full * br.uniform(...P.fork_top_share);
      if (grow > 0.03) {
        const [from, d] = along(pts, f), o = yawDir(yawB), L = Math.max(3, goal - full * f) * lerp(0.06, 1, grow), bp = [from];
        for (let j = 1; j <= 3; j++) { const a = ang * lerp(1.5, 0.3, (j - 0.5) / 3); bp.push(bp[j - 1].clone().addScaledVector(d, (Math.cos(a) * L) / 3).addScaledVector(o, (Math.sin(a) * L) / 3)); }
        tube(stems, bp, bp.map(() => w * 0.8), bp.map((_, j) => mix(mix(cb, ct, f), ct, j / 3)), 3);
        const [tip, tipDir] = along(bp, 1);
        headAt(i * 4 + 1, tip, tipDir, o, y, 0.92, old, decay, wear);
      }
    }
  }

  // The plant keeps green leaves in winter, so season.js gives no oldStems: `dead` and `oldLeaves` show the dead stalks.
  const count = (year) => stemCount(S.first_bloom_stems, P.stems, year);
  if (st.leafGrow > 0) {
    tuft(st.bloomYear, step05(st.maturity), st.leafGrow, st.dead ? 1 : st.fall, !!st.dead);
    if (st.blooms) for (let i = 0; i < count(st.bloomYear); i++) stalk(i, st.bloomYear, !!st.dead);
  }
  if ((st.dead && !st.leafGrow) || st.oldLeaves) {
    tuft(st.oldBloomYear, step05(st.lastMaturity), 1, 1, true, st.oldDecay);
    for (let i = 0; i < count(st.oldBloomYear); i++) stalk(i, st.oldBloomYear, true, st.oldDecay);
  }

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
