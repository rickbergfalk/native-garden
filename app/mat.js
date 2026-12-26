// Shared parts for low, evergreen plants with bare flower stalks: a mound of small leaves in rosettes, and many stalks above it
// (eriogonum-umbellatum.js, eriophyllum-lanatum.js). A plant is one mesh (see carpet.js).
//
// The mound has one set of leaves. They turn to their winter color in fall and back in spring, and the mound gets wider while the new
// leaves come up. So there is no second, dead layer, and nothing jumps on New Year's night.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from './parts.js';
import { diedBack, stemCount } from './season.js';
import { flowerClock } from './daisy.js';
import { builder, colorsOf, leaf, stem, stemLine, unit, mix, ramp, clamp01, TAU, GOLDEN, SOLID } from './carpet.js';

export const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5, winterForm: 'evergreen' };

// cell: the [u0, u1] of the painted leaf. head(args) draws the head of one stalk: see the end of stalk() for its values.
export function buildMat(P, plant, seed, mat, st, cell, head) {
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P), own = makeRng(seed * 97 + 1);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in;
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), R = bell(own, lerp(W.min, W.max, P.spread_range[0]), lerp(W.min, W.max, P.spread_range[1])) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), windYaw = own.uniform(0, TAU), clock = flowerClock(st), died = diedBack(st), lateWinter = !!st.dead && st.leafGrow < 1;
  const sizeOf = (m, year) => (m <= 0 ? 0 : lerp(S.young_size, 1, clamp01(0.45 * m + 0.55 * Math.min(1, year / 4))));
  const last = sizeOf(st.lastMaturity, st.oldBloomYear), wide = st.dead && !lateWinter ? sizeOf(st.maturity, st.bloomYear) : lerp(last, sizeOf(st.maturity, st.bloomYear), st.leafGrow);
  const cold = st.dead ? 1 : Math.max(st.fall, last > 0 ? 1 - st.leafGrow : 0), fresh = st.dead ? 0 : (1 - ramp(0.3, 1, st.leafGrow)) * ramp(0, 0.3, st.leafGrow);
  const dome = (f) => P.mound_share * height * lerp(0.5, 1, wide) * Math.sqrt(Math.max(0, 1 - (0.94 * f) ** 2));

  // ---- The mound of leaves ----
  const rosettes = Math.round(P.rosettes * wide * wide);
  for (let i = 0; i < rosettes; i++) {
    const rr = makeRng(seed * 401 + i), f = Math.sqrt((i + 0.4) / P.rosettes) / Math.max(0.2, wide), a0 = turn + i * GOLDEN + rr.uniform(-0.3, 0.3), r = R * wide * f * rr.uniform(0.92, 1.06), x = Math.cos(a0) * r, z = Math.sin(a0) * r, y = dome(f) * rr.uniform(0.78, 1.08), gone = rr.next(), hue = clamp01(rr.next() + hue0), red = rr.next(), shade = rr.uniform(1 - P.tone, 1 + P.tone), part = makeRng(seed * 211 + i);
    if (st.died && gone < st.oldDecay) continue;
    for (let k = 0; k < P.leaves_per_rosette; k++) {
      const up = k / P.leaves_per_rosette, yaw = a0 + k * GOLDEN + part.uniform(-0.3, 0.3), len = part.uniform(...P.leaf_length_in) * lerp(1, 0.7, up) * lerp(0.65, 1, wide) * lerp(1, S.winter_leaf_size, cold), rise = rad(lerp(...P.leaf_rise_deg, up)) + part.uniform(-0.2, 0.2) - 0.35 * f * Math.cos(yaw - a0), turnRed = part.next() * 0.6 + red * 0.4, drop = part.next(), t2 = part.uniform(0.86, 1.14), roll = part.uniform(-0.5, 0.5);
      if (drop < cold * S.winter_leaf_loss) continue;
      const live = mix(mix(mix(C.leaf_color, C.leaf_color_2, hue), C.leaf_tip_color, 0.7 * up), C.young_leaf_color, 0.7 * fresh);
      const winterC = turnRed < S.winter_red_share ? mix(C.winter_red_color, C.winter_red_color_2, part.next()) : mix(live, C.winter_leaf_color, 0.75), w = ramp(0.5 * turnRed, 0.5 + 0.5 * turnRed, cold);
      const c = mix(mix(live, winterC, w), C.dead_leaf_color, died), low = mix(C.shade_color, c, lerp(P.base_shade, 1, 0.5 * up));
      leaf(b, x, Math.max(0.12, y - 0.35 * len), z, { yaw, len, width: len * P.leaf_width_share * part.uniform(0.85, 1.15), rise, bend: P.leaf_bend * part.uniform(0.6, 1.4), roll, fold: P.leaf_fold, across: 2, rows: P.leaf_rows, cell }, (s) => mix(low, c, ramp(0, 0.6, s)), shade * t2);
    }
  }

  // ---- The flower stalks ---- old: a dead stalk, in December (this year's) or later (last year's).
  function stalk(i, year, old, decay) {
    const rng = makeRng(seed * 101 + i), f = Math.sqrt((i + 0.5) / P.stems), a = turn + 1 + i * GOLDEN + rng.uniform(-0.4, 0.4), stand = rng.next(), sag = rng.uniform(0.2, 1), high = rng.uniform(...P.stem_height_share), lag = i ? rng.uniform(...P.stem_lag) : 0, tone = rng.uniform(0.9, 1.1), bow = rng.uniform(...P.stem_bow), lean0 = rng.uniform(-0.12, 0.12), hue = rng.next(), wear = old ? st.winter : 0;
    if (old && stand > lerp(1, S.old_stem_keep, wear) * (1 - decay)) return;
    const x = old ? 9 : clock - lag, g = old ? 1 : ramp(-1, 0.1, x), grow = g * g * (3 - 2 * g), size = old && !st.dead || lateWinter ? last : wide, r = R * size * f * P.stem_base_share, base = dome(r / Math.max(1, R * size)) * 0.5;
    const tall = height * high * lerp(1, P.edge_height, f * f) * (year === 1 ? S.first_bloom_height : 1) * grow;
    if (tall < base + 0.6) return;
    const dry = old ? 1 : ramp(...S.stalk_dry, x), line = stemLine(Math.cos(a) * r, Math.sin(a) * r, Math.atan2(Math.sin(a) + 0.25 * Math.sin(windYaw), Math.cos(a) + 0.25 * Math.cos(windYaw)), rad(P.stem_lean_deg) * f + lean0 + 0.5 * sag * (0.5 * wear + decay), bow * f, tall, P.stem_segments ?? 3);
    const gray = mix(mix(C.dead_stem_color, C.dead_stem_color_2, hue), C.weathered_color, 0.5 * wear);
    stem(b, line, P.stem_width_in, (s) => mix(mix(C.shade_color, mix(C.stem_color, gray, dry), ramp(0, 0.4, s)), mix(C.stem_color, gray, dry), 0.4), tone);
    const n = line.length - 1, p = line[n], q = line[n - 1], d = unit([p[0] - q[0], p[1] - q[1], p[2] - q[2]]), hr = makeRng(seed * 601 + i);
    // x: the flower clock of this head. bud: 0 to 1 while the bud grows.
    head({ b, C, p, d, x, bud: ramp(-0.7, -0.05, x), old, wear, rng: hr, tone, hue, heads });
  }
  const run = (year, old, decay) => { for (let i = 0, n = stemCount(S.first_bloom_stems, P.stems, year); i < n; i++) stalk(i, year, old, decay); };
  if (st.blooms && !lateWinter && (st.dead || st.stemGrow > 0)) run(st.bloomYear, !!st.dead, 0);
  if (lateWinter || st.oldLeaves) run(st.oldBloomYear, true, st.oldDecay);

  const mesh = b.mesh(mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.4 - p.z - p.y * 0.4);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.4, 0));
  return { root, heads };
}

// A small round body along the axis d (a unit vector) from p: two rings with points at both ends. Rounder than egg() of carpet.js, with
// 4 triangles for each of its `sides`. c0 is the color at p, c1 at the far end.
export function bead(b, p, d, len, r, sides, c0, c1, tone = 1) {
  const e = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], a = unit([d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]), f = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]], first = b.count();
  b.vert(...p, -d[0], -d[1] + 0.4, -d[2], c0, tone, SOLID, 0);
  for (const [s, k, c] of [[0.28, 0.9, c0], [0.72, 0.88, mix(c0, c1, 0.7)]]) for (let i = 0; i < sides; i++) {
    const t = (i / sides) * TAU, n = [0, 1, 2].map((q) => a[q] * Math.cos(t) + f[q] * Math.sin(t)), o = s * 2 - 1;
    b.vert(...[0, 1, 2].map((q) => p[q] + d[q] * len * s + n[q] * r * k), n[0] + d[0] * o, n[1] + d[1] * o + 0.3, n[2] + d[2] * o, c, tone, SOLID, s);
  }
  b.vert(...[0, 1, 2].map((q) => p[q] + d[q] * len), d[0], d[1] + 0.3, d[2], c1, tone, SOLID, 1);
  const end = first + 1 + 2 * sides;
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides, m = first + 1 + i, n = first + 1 + j; b.tri(first, n, m); b.tri(m, n, n + sides); b.tri(m, n + sides, m + sides); b.tri(m + sides, n + sides, end); }
}
