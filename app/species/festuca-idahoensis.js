// Festuca idahoensis (Idaho fescue): a dense, round tuft of very fine, straight, blue-green blades, with some straw ones between them. In late
// spring many thin, straight stems stand in a narrow V, two or three times as high as the tuft. Each ends in a narrow head. Stems and heads are
// tan by midsummer and stand into winter. The tuft turns to straw from the outside, with green blades inside.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A "tress" is a strip with several painted, hair-thin blades.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { diedBack, stemCount } from '../season.js';
import { flowerClock } from '../daisy.js';
import { builder, painter, fineMaterial, colorsOf, stem, unit, mix, ramp, clamp01, TAU, GOLDEN, SOLID } from '../carpet.js';

const TRESSES = [[0, 0.33], [0.33, 0.66]], HEAD = [0.68, 0.88];

function texture(P, seed) {
  const W = 512, H = 256, p = painter(W, H), rng = makeRng(seed * 13 + 5);
  for (const [u0, u1] of TRESSES) {
    const n = P.tress_leaves, mid = ((u0 + u1) / 2) * W, half = ((u1 - u0) / 2) * W - 6;
    for (let i = 0; i < n; i++) { // Straight blades that part a little.
      const at = ((i + rng.uniform(0.2, 0.8)) / n) * 2 - 1, end = rng.uniform(0.7, 1), gray = Math.round(rng.uniform(165, 255)), wave = rng.uniform(-0.06, 0.06), r = P.tress_leaf_share * half * rng.uniform(0.8, 1.2);
      const x = (s) => mid + half * 0.9 * (at * lerp(0.55, 1, s) + wave * Math.sin(s * 4)), w = (s) => r * Math.pow(Math.max(0, 1 - s / end), 0.4);
      for (let j = 0; j < 12; j++) { const a = (j / 12) * end, c = ((j + 1) / 12) * end; p.line(x(a), a * H, x(c), c * H, w(a), w(c), gray); }
    }
  }
  // The head: spikelets close to the axis, most of them near the middle.
  const m = ((HEAD[0] + HEAD[1]) / 2) * W, half = ((HEAD[1] - HEAD[0]) / 2) * W - 4;
  p.line(m, 0, m, H * 0.96, 2.2, 1.2, 190);
  for (let i = 0; i < 26; i++) { const q = i / 26, s = i % 2 ? 1 : -1, y = H * (0.03 + 0.83 * q), out = half * lerp(0.85, 0.35, q) * rng.uniform(0.6, 1), gray = Math.round(rng.uniform(185, 255)); p.line(m + s * 2, y, m + s * out * 0.7, y + 17, 3, 5, gray, true); p.line(m + s * out * 0.7, y + 17, m + s * out, y + 34, 4, 0.7, gray, true); }
  return p.texture();
}

export const sharedLooks = (P, seed = 1) => ({ mat: fineMaterial(texture(P, seed), P.glow, 'idahofescue') });

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5, winterForm: 'evergreen' };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P, seed);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P), H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2, blue = own.uniform(-0.3, 0.3), windYaw = own.uniform(0, TAU), turn = own.uniform(0, TAU), clock = flowerClock(st), died = diedBack(st), lateWinter = !!st.dead && st.leafGrow < 1;

  // ---- The tuft ---- old: last year's blades, which go while the new ones grow. cold: how far the blades have turned to straw.
  function blade(i, old, age) {
    const rng = makeRng(seed * 401 + i), yaw = rng.uniform(0, TAU), out = Math.sqrt(rng.next()), size = lerp(S.young_size, 1, age), tilt = rad(lerp(...P.blade_tilt_deg, out) + rng.uniform(-7, 7)), bend = rad(rng.uniform(...P.blade_bend_deg)) * lerp(0.6, 1.1, out), delay = rng.uniform(0, 0.4), keep = rng.next(), roll = rng.uniform(-0.7, 0.7), tone = 1 + rng.uniform(-P.tone, P.tone), hue = clamp01(rng.next() + blue), wide = rng.uniform(0.8, 1.2), pick = rng.next() < 0.5 ? 0 : 1, nj = rng.uniform(-0.5, 0.5), floor = rng.uniform(0.1, 0.8), dryAt = rng.next();
    if (old && keep < Math.pow(st.oldDecay, 0.8)) return;
    const g = old || st.dead ? 1 : clamp01((st.leafGrow - delay) / (1 - delay));
    if (g <= 0) return;
    // Straw blades: a few all year. In fall most of the others follow, the outer ones first. The rest stay green.
    const worn = old || st.dead ? st.winter : 0, cold = old || st.dead ? 1 : st.fall, inner = 1 - out, stays = dryAt < S.green_share * (0.4 + 1.6 * inner), always = dryAt > 1 - P.straw_share, q = Math.max(always ? ramp(0.5, 1, g) : stays ? 0 : ramp(0.55 * inner, 0.55 * inner + 0.45, cold), died);
    const len = rng.uniform(...P.blade_length_in) * size * lerp(0.92, 1.08, out) * (reach / P.reach_in) * lerp(0.15, 1, g) * lerp(1, 0.9, q * cold), segs = P.blade_segments, step = len / segs, first = b.count(), w0 = (P.tress_width_in * wide * lerp(0.55, 1, size) * lerp(0.6, 1, g)) / 2, r = P.base_radius_in * out * lerp(0.4, 1, age), [u0, u1] = TRESSES[pick];
    const t0 = tilt * lerp(0.6, 1, g) + 0.12 * worn * out, t1 = bend * lerp(0.4, 1, g) * (1 + 0.5 * q * cold), green = mix(mix(C.blade_color, C.blade_color_2, hue), C.young_blade_color, 0.75 * (1 - ramp(0.4, 1, g))), winterGreen = mix(green, C.winter_blade_color, 0.6 * cold), straw = mix(mix(C.dead_color, C.dead_color_2, hue), C.weathered_color, 0.6 * worn);
    let x = Math.cos(yaw) * r, y = 0, z = Math.sin(yaw) * r;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
    for (let j = 0; j <= segs; j++) {
      const s = j / segs, a = Math.min(t0 + t1 * s * s, 2), ca = Math.cos(a), sa = Math.sin(a);
      if (j) { x += cy * sa * step; z += sy * sa * step; y = Math.max(y + step * ca, floor); }
      const ax = -sy * cr + ca * cy * sr, ay = -sa * sr, az = cy * cr + ca * sy * sr, w = w0 * lerp(0.35, 1, ramp(0, 0.6, s)), nx = cy * 0.6 * s - sy * nj, nz = sy * 0.6 * s + cy * nj, nl = 1 / Math.hypot(nx, 1, nz), c = mix(mix(C.blade_base_color, winterGreen, ramp(0, 0.35, s)), straw, q), k = tone * lerp(P.base_shade, 1, ramp(0, 0.6, s));
      b.vert(x - ax * w, y - ay * w, z - az * w, nx * nl, nl, nz * nl, c, k, u0, s);
      b.vert(x + ax * w, y + ay * w, z + az * w, nx * nl, nl, nz * nl, c, k, u1, s);
    }
    b.join(first, segs + 1, 2);
  }
  const tuft = (old) => { const age = old || lateWinter ? st.lastMaturity : st.maturity; for (let i = 0, n = Math.round(P.tress_count * lerp(S.young_count, 1, age)); i < n; i++) blade(i, old, age); };

  // ---- The stems ---- old: dead stems, in December (this year's) or later (last year's).
  function culm(i, year, old, decay) {
    const rng = makeRng(seed * 101 + i), share = Math.sqrt((i + 0.5) / P.stems), a = turn + i * GOLDEN + rng.uniform(-0.5, 0.5), hs = rng.uniform(...P.stem_height_share), stand = rng.next(), sag = rng.uniform(0.2, 1), hue = rng.next(), tone = rng.uniform(0.9, 1.1), lag = i ? rng.uniform(0, 0.4) : 0, bow = rng.uniform(...P.stem_bow), face = rng.uniform(0, TAU), L0 = P.head_length_in * rng.uniform(0.8, 1.15), worn = old ? st.winter : 0;
    if (old && stand > lerp(1, S.old_stem_keep, worn) * (1 - decay)) return;
    const x = old ? 9 : clock - lag, grow = old ? 1 : Math.pow(ramp(-1, 0.05, x), 1.4), tall = height * hs * (year === 1 ? S.first_bloom_height : 1) * grow;
    if (tall < 2) return;
    const lean = rad(lerp(...P.stem_lean_deg, share)) + 0.35 * sag * (0.5 * worn + decay), r = P.base_radius_in * 0.7 * share, yaw = Math.atan2(Math.sin(a) + 0.3 * Math.sin(windYaw), Math.cos(a) + 0.3 * Math.cos(windYaw)), N = 4, pts = [[Math.cos(a) * r, 0, Math.sin(a) * r]];
    for (let j = 1; j <= N; j++) { const q = lean + bow * (j / N) ** 2, p = pts[j - 1]; pts.push([p[0] + (Math.cos(yaw) * Math.sin(q) * tall) / N, p[1] + (Math.cos(q) * tall) / N, p[2] + (Math.sin(yaw) * Math.sin(q) * tall) / N]); }
    const dry = old ? 1 : ramp(...S.stem_dry, x), straw = mix(mix(C.dead_stem_color, C.dead_stem_color_2, hue), C.weathered_color, 0.5 * worn), open = old ? 0.35 : ramp(-0.2, 0.2, x) * (1 - 0.65 * ramp(0.7, 1.2, x));
    stem(b, pts, P.stem_width_in, (s) => mix(mix(C.blade_base_color, C.stem_color, ramp(0, 0.4, s)), straw, dry), tone);
    // The head covers the end of the stem: two crossed cards, a little wider in bloom.
    const L = Math.min(L0, tall * 0.4), top = pts[N], d = unit([0, 1, 2].map((q) => top[q] - pts[N - 1][q])), p0 = [0, 1, 2].map((q) => top[q] - d[q] * L * 0.8), wd = P.head_width_in * lerp(0.55, 1, open), c = mix(mix(mix(C.bud_color, C.flower_color, ramp(-0.2, 0.2, x)), C.dry_head_color, dry), C.weathered_color, 0.5 * worn);
    if (grow < 0.3) return;
    for (let q = 0; q < 2; q++) {
      const f = b.count(), e = face + (q * Math.PI) / 2, ex = Math.cos(e) * wd * 0.5, ez = Math.sin(e) * wd * 0.5;
      for (let j = 0; j <= 2; j++) { const s = j / 2, nod = P.head_nod * L * s * s; for (const o of [-1, 1]) b.vert(p0[0] + d[0] * L * s + ex * o + Math.cos(yaw) * nod, p0[1] + d[1] * L * s - nod * 0.3, p0[2] + d[2] * L * s + ez * o + Math.sin(yaw) * nod, ex * o * 0.4, 0.9, ez * o * 0.4, c, tone, o < 0 ? HEAD[0] + 0.002 : HEAD[1] - 0.002, s); }
      b.join(f, 3, 2);
    }
    heads.push(new THREE.Vector3(...top));
  }
  const run = (year, old, decay) => { for (let i = 0, n = stemCount(S.first_bloom_stems, P.stems, year); i < n; i++) culm(i, year, old, decay); };

  if (st.dead || st.leafGrow > 0) tuft(false);
  if (st.oldLeaves) tuft(true);
  if (st.blooms && !lateWinter && (st.dead || st.stemGrow > 0)) run(st.bloomYear, !!st.dead, 0);
  if (lateWinter || st.oldLeaves) run(st.oldBloomYear, true, st.oldDecay);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z - p.z);
  if (!heads.length) heads.push(new THREE.Vector3(0, 5, 0));
  return { root, heads };
}
