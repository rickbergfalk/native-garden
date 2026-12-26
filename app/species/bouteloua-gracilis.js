// Bouteloua gracilis (blue grama): a low tuft of very fine, curling, blue-green blades. In summer, thin stems rise above it,
// and each one holds 1 to 3 small combs out sideways, like flags or eyebrows: purple in bloom, then straw. The combs curl into
// hooks and rings as they dry, and stay through winter over the golden, curled tuft.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). Most blades are "tresses": strips with several painted, hair-thin blades. A comb is
// two bent cards that share one edge (the stalk of the comb), so it shows from the side and from above.
// bouteloua-hirsuta.js uses this code too. Its look file sets comb_bristles (true: the comb is painted with stiff bristles),
// comb_hair_in (the width of a pale fringe on the back of a comb), comb_point_in (the bare point past its end), comb_bend (how much
// it curls: 1 for blue grama) and comb_most (the most combs on a stem). spread_in in the look file is an estimate for a plant
// whose data has no spread.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { builder, painter, fineMaterial, colorsOf, stem, mix, ramp, clamp01, TAU, GOLDEN, SOLID } from '../carpet.js';

const TRESSES = [[0, 0.3], [0.3, 0.6]], COMB = [0.62, 0.88];

function bladeTexture(P, seed) {
  const W = 512, H = 256, p = painter(W, H), rng = makeRng(seed * 13 + 5);
  for (const [u0, u1] of TRESSES) {
    const n = P.tress_leaves, mid = ((u0 + u1) / 2) * W, half = ((u1 - u0) / 2) * W - 7;
    for (let i = 0; i < n; i++) {
      const at = ((i + rng.uniform(0.2, 0.8)) / n) * 2 - 1, end = rng.uniform(0.66, 1), gray = Math.round(rng.uniform(160, 255)), wave = rng.uniform(-0.2, 0.2), k = rng.uniform(3, 6), r = P.tress_leaf_share * half * rng.uniform(0.8, 1.2);
      const x = (s) => mid + half * 0.82 * (at * lerp(0.7, 1, s) + wave * Math.sin(s * k)), w = (s) => r * Math.pow(Math.max(0, 1 - s / end), 0.45);
      for (let j = 0; j < 16; j++) { const a = (j / 16) * end, c = ((j + 1) / 16) * end; p.line(x(a), a * H, x(c), c * H, w(a), w(c), gray); }
    }
  }
  // The comb: slanted spikelets, close together, from its stalk (u at COMB[0]) out to thin points.
  const x0 = COMB[0] * W, wide = (COMB[1] - COMB[0]) * W - 6;
  if (P.comb_bristles) {
    // Dark, crowded florets near the stalk, and thin bristles that cross and stand out past them.
    for (let i = 0; i < 46; i++) { const y = 3 + (i / 46) * (H - 26), end = Math.min(1, 0.7 + i * 0.06, 0.6 + (46 - i) * 0.05); p.line(x0, y, x0 + wide * rng.uniform(0.4, 0.56) * end, y + 13, 4.6, 3.2, i % 2 ? 255 : 170, true); }
    for (let i = 0; i < 44; i++) { const y = 4 + (i / 44) * (H - 40), end = Math.min(1, 0.7 + i * 0.05, 0.62 + (44 - i) * 0.05), a = rng.uniform(6, 34); p.line(x0 + wide * 0.3, y + 6, x0 + wide * rng.uniform(0.68, 1) * end, y + a, 2.3, 0.9, rng.uniform(190, 255), true); }
  } else for (let i = 0; i < 34; i++) {
    const y = 6 + (i / 34) * (H - 44), len = wide * rng.uniform(0.78, 1) * Math.min(1, 0.6 + i * 0.1, 0.62 + (34 - i) * 0.08), gray = i % 2 ? 255 : 178;
    p.line(x0, y, x0 + len * 0.62, y + 17, 4.2, 3.8, gray, true); p.line(x0 + len * 0.62, y + 17, x0 + len, y + 30, 3.6, 0.8, gray, true);
  }
  return p.texture();
}

export function sharedLooks(P, seed = 1) {
  return { mat: fineMaterial(bladeTexture(P, seed), P.glow, 'bluegrama') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P, seed);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const hue0 = own.uniform(-0.25, 0.25), windYaw = own.uniform(0, TAU), warm = own.uniform(-0.15, 0.15), turn = own.uniform(0, TAU);
  const lateWinter = !!st.dead && st.leafGrow < 1, worn = st.winter;

  // ---- The tuft ----
  function blade(i, tress, old, age) {
    const rng = makeRng(seed * 401 + i + (tress ? 5000 : 0)), yaw = rng.uniform(0, TAU), out = Math.sqrt(rng.next()), size = lerp(S.young_size, 1, age);
    const tilt0 = rad(lerp(...P.blade_tilt_deg, out) + rng.uniform(-8, 8)), bend0 = rad(rng.uniform(...P.blade_bend_deg)), len0 = rng.uniform(...P.blade_length_in) * lerp(0.85, 1.1, out) * lerp(1, reach / 10.5, 0.7), delay = rng.uniform(0, 0.35), keep = rng.next();
    const curl0 = rng.uniform(-1, 1) * P.blade_curl, roll = rng.uniform(-0.8, 0.8), tone = 1 + rng.uniform(-P.tone, P.tone), hue = clamp01(rng.next() + hue0), early = rng.uniform(-0.2, 0.2), floor = rng.uniform(0.1, 0.9), pick = rng.next() < 0.5 ? 0 : 1, wide = rng.uniform(0.8, 1.2), red = rng.next(), nj = rng.uniform(-0.5, 0.5);
    const f = old || st.dead ? 1 : st.fall, dry = ramp(0.5, 1, f);
    let len = len0 * size, g = 1;
    if (old && keep < Math.pow(st.oldDecay, 0.8)) return;
    if (keep > lerp(1, lerp(S.dead_blade_keep, S.late_blade_keep, worn), dry)) return;
    if (!old && !st.dead) { g = clamp01((st.leafGrow - delay) / (1 - delay)); if (g <= 0) return; len *= lerp(0.12, 1, g); }
    len *= lerp(1, 0.86, dry);
    // Dry blades curl more, and sink a little.
    const t0 = lerp(tilt0 * lerp(0.6, 1, g), Math.max(tilt0, 0.7), dry * 0.4 + worn * 0.35), t1 = bend0 * lerp(0.35, 1, g) * lerp(1, S.dead_blade_curl, dry), curl = curl0 * lerp(1, 2, dry);
    const green = mix(mix(C.blade_color, C.blade_color_2, hue), C.young_blade_color, 0.8 * (1 - ramp(0.4, 1, g))), gold = mix(mix(C.fall_color, C.fall_color_2, hue), C.fall_red_color, red + warm > 1 - S.red_share ? 0.55 : 0), straw = mix(mix(C.dead_color, C.dead_color_2, hue), C.weathered_color, 0.6 * worn + (old ? 0.3 : 0));
    const segs = P.blade_segments, first = b.count(), w0 = ((tress ? P.tress_width_in : P.blade_width_in) * wide * lerp(0.6, 1, size) * lerp(0.6, 1, g)) / 2, step = len / segs, [u0, u1] = tress ? TRESSES[pick] : [SOLID, SOLID], r = P.base_radius_in * out * lerp(0.45, 1, age);
    let x = Math.cos(yaw) * r, y = 0, z = Math.sin(yaw) * r;
    for (let j = 0; j <= segs; j++) {
      const s = j / segs, a = Math.min(t0 + t1 * s * s, 2.9), ya = yaw + curl * s * s, ca = Math.cos(a), sa = Math.sin(a), cy = Math.cos(ya), sy = Math.sin(ya);
      if (j) { x += cy * sa * step; z += sy * sa * step; y = Math.max(y + step * ca, floor); }
      const cr = Math.cos(roll), sr = Math.sin(roll), ax = -sy * cr + ca * cy * sr, ay = -sa * sr, az = cy * cr + ca * sy * sr, w = w0 * (tress ? lerp(0.4, 1, ramp(0, 0.5, s)) : Math.max(0.1, Math.pow(1 - s, 0.6)));
      const nx = cy * 0.55 * s - sy * nj, nz = sy * 0.55 * s + cy * nj, nl = 1 / Math.hypot(nx, 1, nz), q = clamp01(f * 1.5 - (1 - s) * 0.4 + early * f);
      let c = mix(C.blade_base_color, green, ramp(0, 0.35, s));
      if (f > 0) c = mix(mix(c, gold, ramp(0, 0.55, q)), straw, ramp(0.6, 1, q) * (old || st.dead ? 1 : ramp(0.5, 1, f)));
      const k = tone * lerp(P.base_shade, 1, ramp(0, 0.55, s));
      b.vert(x - ax * w, y - ay * w, z - az * w, nx * nl, nl, nz * nl, c, k, u0, s);
      b.vert(x + ax * w, y + ay * w, z + az * w, nx * nl, nl, nz * nl, c, k, u1, s);
    }
    b.join(first, segs + 1, 2);
  }
  function tuft(old) {
    const age = old || lateWinter ? st.lastMaturity : st.maturity, n = lerp(S.young_count, 1, age);
    for (let i = 0; i < Math.round(P.tress_count * n); i++) blade(i, true, old, age);
    for (let i = 0; i < Math.round(P.blade_count * n); i++) blade(i, false, old, age);
  }

  // ---- One comb ---- from p toward the yaw `ya`. curl: how far it bends, in radians. up: 1 if the points are on its upper side.
  function comb(p, ya, rise, curl, up, L, width, c0, c1, tone, hairy = 0) {
    const cy = Math.cos(ya), sy = Math.sin(ya), segs = P.comb_segments, step = L / segs;
    for (const o of [-1, 1]) {
      let [x, y, z] = p;
      const f = b.count();
      for (let j = 0; j <= segs; j++) {
        // The points are on the outside of the bend: a comb with its points up bends down, and the other way round.
        const s = j / segs, a = rise - up * curl * s, ca = Math.cos(a), sa = Math.sin(a);
        if (j) { x += cy * ca * step; y += sa * step; z += sy * ca * step; }
        const qx = -cy * sa * up * 0.86, qy = ca * up * 0.86, qz = -sy * sa * up * 0.86, vx = qx - sy * o * 0.5, vz = qz + cy * o * 0.5, nx = -sy * o * 0.75, nz = cy * o * 0.75;
        b.vert(x, y, z, nx, 0.6, nz, c0, tone, COMB[0] + 0.004, s);
        b.vert(x + vx * width, y + qy * width, z + vz * width, nx, 0.7, nz, c1, tone, COMB[1], s);
      }
      b.join(f, segs + 1, 2);
    }
    if (!P.comb_point_in) return;
    // The end of the stalk, bare: two thin crossed strips. And the pale hairs on the back of the comb.
    let [x, y, z] = p;
    const back = [];
    for (let j = 0; j <= segs; j++) { const a = rise - (up * curl * j) / segs; if (j) { x += cy * Math.cos(a) * step; y += Math.sin(a) * step; z += sy * Math.cos(a) * step; } back.push([x, y, z, a]); }
    [x, y, z] = back[segs - 1]; // The painted comb gets thin before its end, so the point starts further back.
    const a = rise - up * curl, q = P.comb_point_in * (L / P.comb_length_in) + step, w = P.stem_width_in * 0.42, c = mix(c0, c1, 0.35);
    for (const [wx, wy, wz] of [[-sy * w, 0, cy * w], [-cy * Math.sin(a) * w, Math.cos(a) * w, -sy * Math.sin(a) * w]]) {
      const f = b.count();
      for (const o of [-1, 1]) b.vert(x + wx * o, y + wy * o, z + wz * o, 0, 1, 0, c, tone, SOLID, 0);
      b.vert(x + cy * Math.cos(a) * q, y + Math.sin(a) * q, z + sy * Math.cos(a) * q, 0, 1, 0, c, tone, SOLID, 1);
      b.tri(f, f + 1, f + 2);
    }
    const f = b.count(), hc = mix(C.comb_hair_color, c1, hairy);
    for (let j = 0; j <= segs; j++) {
      const [bx, by, bz, e] = back[j], h = P.comb_hair_in * (width / P.comb_width_in) * -up;
      b.vert(bx, by, bz, 0, 1, 0, hc, tone, lerp(...COMB, 0.48), j / segs);
      b.vert(bx - cy * Math.sin(e) * h, by + Math.cos(e) * h, bz - sy * Math.sin(e) * h, 0, 1, 0, hc, tone, COMB[1], j / segs);
    }
    b.join(f, segs + 1, 2);
  }

  // ---- The flower stems ----
  function culm(i, old, bloomYear) {
    const rng = makeRng(seed * 101 + i), share = Math.sqrt((i + 0.5) / P.stems), a = turn + i * GOLDEN + rng.uniform(-0.5, 0.5), dead = old || !!st.dead, spring = old ? st.oldDecay : 0;
    const hs = rng.uniform(...P.stem_height_share), pace = rng.uniform(0.8, 1.4), stand = rng.next(), sag = rng.uniform(0.3, 1), hue = rng.next(), tone = rng.uniform(0.9, 1.1), shift = rng.uniform(-1, 1) * S.stem_shift, free = rng.uniform(0, TAU), some = rng.next() < 0.22 ? 1 : rng.next() < 0.75 ? 2 : 3, combs = P.comb_most && some === 3 ? 3 + (i % 2) * (P.comb_most - 3) : some, bow0 = rng.uniform(0.05, 0.4), lean0 = rad(lerp(...P.stem_lean_deg, share * 0.6 + rng.next() * 0.4));
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - spring)) return;
    const grow = dead ? 1 : Math.pow(st.stemGrow, 1.5 * pace), wear = dead ? 1 : ramp(0.5, 1, st.fall), tall = height * hs * (bloomYear === 1 ? S.first_bloom_height : 1) * grow;
    if (tall < 1.2) return;
    const yaw = Math.atan2(Math.sin(a) * share + Math.sin(windYaw) * 0.5 + Math.sin(free) * 0.4, Math.cos(a) * share + Math.cos(windYaw) * 0.5 + Math.cos(free) * 0.4), lean = lean0 + rad(S.old_stem_lean_deg) * sag * (0.3 * wear + 1.4 * worn + spring), r = P.base_radius_in * 0.8 * share, N = 4, pts = [[Math.cos(a) * r, 0, Math.sin(a) * r]];
    for (let j = 1; j <= N; j++) { const q = lean + bow0 * (j / N) ** 2, p = pts[j - 1]; pts.push([p[0] + Math.cos(yaw) * Math.sin(q) * tall / N, p[1] + Math.cos(q) * tall / N, p[2] + Math.sin(yaw) * Math.sin(q) * tall / N]); }
    const straw = mix(mix(C.dead_stem_color, C.dead_color, hue), C.weathered_color, 0.5 * worn), f = dead ? 1 : clamp01(st.fall * 1.6), phase = dead ? 5 : st.head < 1 ? 0 : Math.max(1, Math.min(5, st.head + shift * ramp(1.5, 2.2, st.head) * ramp(5, 4, st.head)));
    const ripe = ramp(2.7, 3.9, phase), dry = ramp(4, 5, phase);
    stem(b, pts, P.stem_width_in, (s) => mix(mix(C.blade_base_color, C.stem_color, ramp(0, 0.4, s)), straw, Math.max(f, 0.6 * dry)), tone);
    if (phase < 1) return;
    // Each comb: closed along the stem at first, then out to the side. It curls while it dries.
    const open = phase < 2 ? 0.55 * ramp(0.7, 1, st.stemGrow) : lerp(0.55, 1, ramp(2, 2.2, phase)), size = phase < 2 ? lerp(0.35, 0.85, ramp(0.6, 1, st.stemGrow)) : lerp(0.85, 1, ramp(2, 2.2, phase));
    const stage = (k) => mix(mix(mix(mix(C[`bud_color${k}`], C[`flower_color${k}`], ramp(1.8, 2.15, phase)), C[`ripe_color${k}`], ripe), C[`dry_color${k}`], dry), C.weathered_color, 0.45 * worn);
    for (let k = 0; k < combs; k++) {
      const cr = makeRng(seed * 307 + i * 13 + k), up = cr.next() < P.comb_points_up ? 1 : -1, side = free + k * cr.uniform(1.6, 3.6), rise = lerp(1.3, cr.uniform(-0.15, 0.6), open), curl = cr.uniform(0.15, 0.55) * open + cr.uniform(0.5, 1.5) * ripe + cr.uniform(0.3, 1.7) * dry + 0.7 * worn, len = P.comb_length_in * cr.uniform(0.75, 1.1) * (k ? 0.9 : 1) * size, stay = cr.next(), shade = cr.uniform(0.88, 1.12);
      if (dead && stay > lerp(1, S.old_comb_keep, worn)) continue;
      const t = N - (k * P.comb_gap_in) / (tall / N), j = Math.max(0, Math.min(N - 1, Math.floor(t))), q = clamp01(t - j), p = [0, 1, 2].map((n) => lerp(pts[j][n], pts[j + 1][n], q));
      comb(p, side, rise, Math.min(curl * (P.comb_bend ?? 1), 4.6), up, len, P.comb_width_in * lerp(0.7, 1, open), stage(''), stage('_2'), tone * shade, 0.75 * dry);
      if (!k) heads.push(new THREE.Vector3(p[0] + Math.cos(side) * len * 0.5, p[1], p[2] + Math.sin(side) * len * 0.5));
    }
  }

  if (st.dead || st.leafGrow > 0) tuft(false);
  if (st.oldLeaves) tuft(true);
  if (st.blooms && !lateWinter && st.stemGrow > 0) for (let i = 0, n = stemCount(S.first_bloom_stems, P.stems, st.bloomYear); i < n; i++) culm(i, false, st.bloomYear);
  if (st.oldStems) for (let i = 0, n = stemCount(S.first_bloom_stems, P.stems, st.oldBloomYear); i < n; i++) culm(i, true, st.oldBloomYear);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z - p.z);
  return { root, heads };
}
