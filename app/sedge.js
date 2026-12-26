// Shared model for clumps of fine leaves with thin stems and small brown seed heads: Carex brevior,
// Carex vulpinoidea and Juncus torreyi. The look file chooses the head (`head.kind`):
//   'spikelets'  a short row of plump, pointed eggs    'foxtail'  one long, bristly, lumpy spike
//   'balls'      a loose cluster of spiky balls on short branches
// The leaves are a fountain from one base (`blade_count`, `tress_count`), or, for a rush, round leaves on each stem
// (`stem_leaves`) and stems without heads (`barren_count`), spread over a colony (`colony`).
// A plant is one mesh with one shared material. The painted strips, the material and the builder come from
// carex-pensylvanica.js. The heads change from green to brown with `st.head`, and then stay through the winter.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from './parts.js';
import { stemCount } from './season.js';
import { painter, fineMaterial, builder } from './species/carex-pensylvanica.js';

const TAU = Math.PI * 2, GOLDEN = Math.PI * (3 - Math.sqrt(5));
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const rgb = (hex) => new THREE.Color(hex).toArray();
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- Texture ---- two tresses, then one head, at u < 0.9. Parts with u = SOLID_U skip the picture.
const SOLID_U = 0.95, TRESSES = [[0, 0.3], [0.3, 0.6]], HEAD = [0.605, 0.895];

function picture(P, seed) {
  const W = 512, H = 256, p = painter(W, H), rng = makeRng(seed * 13 + 5);
  if (P.tress_count) for (const [u0, u1] of TRESSES) {
    const n = P.tress_leaves, mid = ((u0 + u1) / 2) * W, half = ((u1 - u0) / 2) * W - 6;
    for (let i = 0; i < n; i++) {
      const at = ((i + rng.uniform(0.2, 0.8)) / n) * 2 - 1, end = rng.uniform(0.72, 1), gray = Math.round(rng.uniform(165, 255));
      const wave = rng.uniform(-0.12, 0.12), r = P.tress_leaf_share * half * rng.uniform(0.8, 1.2);
      const x = (s) => mid + half * (at * lerp(0.7, 0.95, s) + wave * Math.sin(s * 5)), w = (s) => r * Math.pow(Math.max(0, 1 - s / end), 0.45);
      for (let k = 0; k < 16; k++) { const a = (k / 16) * end, b = ((k + 1) / 16) * end; p.line(x(a), a * H, x(b), b * H, w(a), w(b), gray); }
    }
  }
  // The head: pointed scales, painted from the back to the front. x, y: -1..1 and 0..1 in the card.
  const mid = ((HEAD[0] + HEAD[1]) / 2) * W, half = ((HEAD[1] - HEAD[0]) / 2) * W - 3, T = P.head;
  const scale = (x0, y0, x1, y1, r, gray) => p.line(mid + x0 * half, 4 + y0 * (H - 8), mid + x1 * half, 4 + y1 * (H - 8), r, 0.6, Math.round(gray), true);
  if (T.kind === 'balls') {
    for (let i = 0; i < T.scales; i++) {
      // Long ones first, at the rim. Then shorter ones, which point at the viewer.
      const q = i / T.scales, a = rng.uniform(0, TAU), L = lerp(0.97, 0.3, q) * rng.uniform(0.82, 1), r0 = L * 0.3;
      scale(Math.cos(a) * r0, 0.5 + Math.sin(a) * r0 / 2, Math.cos(a) * L, 0.5 + Math.sin(a) * L / 2, T.scale_px, rng.uniform(105, 255) * lerp(0.8, 1, q));
    }
  } else {
    // Rows of scales that point up and out, from the base to the tip. An outline for the width at each height.
    const lumps = T.kind === 'foxtail' ? T.lumps : 1, rows = T.rows;
    for (let j = 0; j < rows; j++) {
      const v = j / rows, b = (v * lumps) % 1, body = Math.pow(Math.sin(Math.PI * clamp01(lerp(0.12, 0.92, lumps > 1 ? b : v))), 0.6);
      const w = lumps > 1 ? lerp(0.34, 1, body) * (1 - 0.45 * ramp(0.75, 1, v)) : body;
      for (let i = 0; i < T.row_scales; i++) {
        const e = ((i + rng.uniform(0.1, 0.9)) / T.row_scales) * 2 - 1, y = v * 0.86 + rng.uniform(0, 0.05);
        scale(e * w * 0.5, y, e * w * rng.uniform(0.7, 1), Math.min(0.99, y + T.scale_rise * lerp(1.3, 0.7, Math.abs(e))), T.scale_px, rng.uniform(80, 255) * lerp(1, 0.7, Math.abs(e)));
      }
    }
    // Hair-thin bracts.
    for (let i = 0; i < (T.bristles || 0); i++) {
      const e = rng.next() < 0.5 ? -1 : 1, y = rng.uniform(0.02, 0.75);
      scale(e * 0.3, y, e * rng.uniform(0.85, 1), Math.min(0.98, y + rng.uniform(0.03, 0.14)), 1.3, 235);
    }
  }
  return p.texture();
}

// The material that every plant of the species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { mat: fineMaterial(picture(P, seed), P.blade_glow, 'blade') };
}

const FULL = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 3, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winter: 0 };

// Builds one plant. state is from plantState() in season.js; omit it for a plant with green heads.
// Each leaf and each stem draws from its own random sequence, so a plant keeps its shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = FULL) {
  const S = P.season, st = state, T = P.head;
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group(), heads = [], b = builder();
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, plantRng = makeRng(seed * 97 + 1);
  const height = bell(plantRng, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), k0 = (height - H.min) / (H.max - H.min);
  const reach = lerp(bell(plantRng, W.min, W.max), lerp(W.min, W.max, k0), 0.6) / 2;
  const hue0 = plantRng.uniform(-0.3, 0.3), comb = plantRng.uniform(0, TAU), pace = plantRng.uniform(-0.12, 0.12), turn0 = plantRng.uniform(0, TAU);
  const cx = Math.cos(comb) * P.comb, cz = Math.sin(comb) * P.comb, C = {};
  for (const o of [P, S]) for (const k of Object.keys(o)) if (/_color(_2)?$/.test(k)) C[k] = rgb(o[k]);
  // After January 1 the dead plant is last year's growth, so it keeps last year's size and stems.
  const lateWinter = !!st.dead && st.leafGrow < 1, worn = st.winter;

  const leafColor = (hue, early, old) => {
    const green = mix(mix(C.blade_color, C.blade_color_2, hue), C.young_blade_color, 1 - ramp(0.4, 1, st.leafGrow));
    const gold = mix(C.fall_color, C.fall_color_2, hue), dry = mix(mix(C.dead_color, C.dead_color_2, hue), C.old_color, 0.6 * worn);
    const done = old || st.dead, F = done ? 1 : st.fall;
    return (s) => {
      // The color moves from the tip down: yellow, then tan. The base keeps some green for longest.
      const f = done ? 1 : clamp01(F * 1.5 - (1 - s) * 0.4 + early * F);
      let c = mix(mix(C.blade_base_color, done ? mix(C.blade_color, C.blade_color_2, hue) : green, ramp(0, 0.35, s)), C.blade_tip_color, 0.6 * ramp(0.6, 1, s));
      if (f > 0) c = mix(mix(c, gold, ramp(0, 0.5, f)), dry, ramp(0.6, 1, f) * ramp(0.5, 1, F));
      return c;
    };
  };

  // One leaf, or one tress of leaves, in the fountain. `old`: last year's.
  function blade(i, tress, old, age) {
    const rng = makeRng(seed * 401 + i + (tress ? 5000 : 0));
    const yaw = rng.uniform(0, TAU), out = Math.sqrt(rng.next()), heart = rng.next() < P.heart_share, keep = rng.next();
    let tilt0 = lerp(P.blade_tilt_deg[0], P.blade_tilt_deg[1], out) * (heart ? 0.3 : 1) + rng.uniform(-6, 6), bend0 = rng.uniform(...P.blade_bend_deg) * (heart ? 0.5 : 1);
    let len0 = rng.uniform(...P.blade_length) * (heart ? 0.75 : 1), delay = rng.uniform(0, P.blade_delay);
    const curl = rng.uniform(-0.5, 0.5), roll = rng.uniform(-0.7, 0.7), tone = 1 + rng.uniform(-P.blade_tone, P.blade_tone), hue = clamp01(rng.next() + hue0);
    const early = rng.uniform(-0.2, 0.2) + pace, floor = rng.uniform(0.08, 1.2), pick = rng.next() < 0.5 ? 0 : 1, wide = rng.uniform(0.8, 1.2), nj = rng.uniform(-0.45, 0.45), low = rng.next() < (P.skirt_share ?? 0), shade = P.base_shade + rng.uniform(-1, 1) * (P.base_vary ?? 0);
    // The skirt: short, low leaves that hide the base of the clump.
    if (low) { tilt0 = rng.uniform(48, 74); len0 *= 0.62; }
    // `down`: 0 the full fountain, 1 the flat winter mop.
    const done = old || st.dead, down = done ? lerp(S.fall_sink, 1, old ? 1 : worn) : S.fall_sink * ramp(0.5, 1, st.fall);
    let g = 1;
    if (old && keep < Math.pow(st.oldDecay, 0.8)) return;
    if (keep > lerp(1, S.old_blade_keep, done ? (old ? 1 : worn) : 0)) return;
    if (!done) { g = clamp01((st.leafGrow - delay) / (1 - delay)); if (g <= 0) return; }
    const size = lerp(S.young_size, 1, age) * lerp(0.12, 1, g), hy = height * P.mound_scale * len0 * size, hx = reach * P.reach_scale * len0 * size;
    const t0 = rad(lerp(tilt0 * lerp(0.6, 1, g), 80, 0.7 * down)), t1 = rad(lerp(bend0 * lerp(0.35, 1, g), 75, down));
    const colorAt = leafColor(hue, early, old), segs = P.blade_segments, first = b.count();
    const w0 = ((tress ? P.tress_width_in : P.blade_width_in) * wide * lerp(0.6, 1, age) * lerp(0.6, 1, g)) / 2;
    const r = P.base_radius_in * out * lerp(0.4, 1, age), [u0, u1] = tress ? TRESSES[pick] : [SOLID_U, SOLID_U];
    let x = Math.cos(yaw) * r, y = 0, z = Math.sin(yaw) * r;
    // The leaf turns fastest where it is level, at the share s0 of its length. The rows stand closer together there, so it shows no corner.
    const s0 = t1 > 0 ? Math.min(0.9, Math.max(0.1, Math.pow(Math.max(0, (Math.PI / 2 - t0) / t1), 1 / 1.2))) : 0.5;
    const row = (q) => (q < s0 ? s0 * (1 - Math.pow(1 - q / s0, 1.5)) : s0 + (1 - s0) * Math.pow((q - s0) / (1 - s0), 1.5));
    for (let j = 0, last = 0; j <= segs; j++) {
      const s = row(j / segs), ds = s - last, a = Math.min(t0 + t1 * Math.pow((s + last) / 2, 1.2), 2.8), ya = yaw + curl * s * (1 + down), ca = Math.cos(a), sa = Math.sin(a), cy = Math.cos(ya), sy = Math.sin(ya);
      if (j) { x += (cy * sa + cx * s) * hx * ds; z += (sy * sa + cz * s) * hx * ds; y = Math.max(y + ca * hy * ds, floor * (1 + down)); }
      last = s;
      const cr = Math.cos(roll), sr = Math.sin(roll), ax = -sy * cr + ca * cy * sr, ay = -sa * sr, az = cy * cr + ca * sy * sr;
      const w = w0 * (tress ? lerp(P.tress_base ?? 0.4, 1, ramp(0, 0.5, s)) : Math.max(0.1, Math.pow(1 - s, 0.6)));
      let nx = cy * 0.7 * s - sy * nj, ny = 1, nz = sy * 0.7 * s + cy * nj;
      const nl = 1 / Math.hypot(nx, ny, nz); nx *= nl; ny *= nl; nz *= nl;
      const c = colorAt(s), k = tone * lerp(shade, 1, ramp(0, 0.6, s));
      b.vert(x - ax * w, y - ay * w, z - az * w, nx, ny, nz, c, k, u0, s);
      b.vert(x + ax * w, y + ay * w, z + az * w, nx, ny, nz, c, k, u1, s);
    }
    b.join(first, segs + 1, 2);
  }
  function fountain(old) {
    const age = old || lateWinter ? st.lastMaturity : st.maturity, n = lerp(S.young_count, 1, age);
    for (let i = 0; i < Math.round((P.tress_count || 0) * n); i++) blade(i, true, old, age);
    for (let i = 0; i < Math.round((P.blade_count || 0) * n); i++) blade(i, false, old, age);
  }

  // A round, tapered rod along points [x, y, z], with 3 sides.
  function rod(pts, w0, w1, colorAt, tone) {
    const first = b.count(), n = pts.length;
    pts.forEach((p, j) => {
      const s = j / (n - 1), w = lerp(w0, w1, s) / 2, c = colorAt(s), k = tone * lerp(P.base_shade, 1, ramp(0, 4, p[1]));
      for (let e = 0; e < 3; e++) { const a = (e / 3) * TAU, ex = Math.cos(a), ez = Math.sin(a); b.vert(p[0] + ex * w, p[1], p[2] + ez * w, ex * 0.75, 0.66, ez * 0.75, c, k, SOLID_U, 0); }
    });
    b.join(first, n, 3, true);
  }
  // Points of a rod that starts at p with an angle from vertical, which goes from a0 to a1 along it.
  function path(p, yaw, a0, a1, len, n, push = 0) {
    const pts = [p], dir = [0, 1, 0];
    let [x, y, z] = p;
    for (let j = 1; j <= n; j++) {
      const a = lerp(a0, a1, Math.pow((j - 0.5) / n, 1.3)), s = j / n;
      dir[0] = Math.sin(a) * Math.cos(yaw) + cx * push * s; dir[1] = Math.cos(a); dir[2] = Math.sin(a) * Math.sin(yaw) + cz * push * s;
      const l = len / n / Math.hypot(...dir);
      x += dir[0] * l; y = Math.max(0.15, y + dir[1] * l); z += dir[2] * l; pts.push([x, y, z]);
    }
    const l = Math.hypot(...dir);
    return { pts, dir: dir.map((v) => v / l) };
  }
  // Crossed cards with the painted head, along `d` from point p. nod: how far the tip bends out and down.
  // wave: uneven width along the head, so that its outline is lumpy from far away too.
  function cards(p, d, L, w, c, tone, turn, n = 2, rows = 1, nod = 0, wave = 0) {
    // Two directions across d.
    const h = Math.hypot(d[0], d[2]), ux = h > 0.01 ? -d[2] / h : 1, uz = h > 0.01 ? d[0] / h : 0, vx = -d[1] * uz, vy = d[0] * uz - d[2] * ux, vz = d[1] * ux;
    for (let q = 0; q < n; q++) {
      const a = turn + (q * Math.PI) / n, ca = Math.cos(a), sa = Math.sin(a), ex = ux * ca + vx * sa, ey = vy * sa, ez = uz * ca + vz * sa, f = b.count();
      for (let j = 0; j <= rows; j++) {
        const s = j / rows, k = nod * L * s * s, W2 = w * (wave ? (j % 2 ? 1 : 1 - wave) * lerp(1.05, 0.7, s * s) : 1), hx = h > 0.01 ? d[0] / h : 0, hz = h > 0.01 ? d[2] / h : 0;
        const x = p[0] + d[0] * L * s + hx * k, y = p[1] + d[1] * L * s - 0.5 * k, z = p[2] + d[2] * L * s + hz * k;
        for (const e of [-1, 1]) b.vert(x + ex * W2 * e, y + ey * W2 * e, z + ez * W2 * e, ex * e * 0.45, 0.85, ez * e * 0.45, c, tone * lerp(0.86, 1.06, s), HEAD[e < 0 ? 0 : 1], s);
      }
      b.join(f, rows + 1, 2);
    }
  }

  // A solid body, so that a head never looks like a flat star. For an egg: 3 sides, 6 triangles. For a ball: 8 triangles.
  const headU = (t) => lerp(HEAD[0], HEAD[1], t);
  function egg(p, d, L, w, c, tone, turn) {
    const h = Math.hypot(d[0], d[2]), ux = h > 0.01 ? -d[2] / h : 1, uz = h > 0.01 ? d[0] / h : 0, vx = -d[1] * uz, vy = d[0] * uz - d[2] * ux, vz = d[1] * ux, f = b.count();
    const tip = (s, k) => b.vert(p[0] + d[0] * L * s, p[1] + d[1] * L * s, p[2] + d[2] * L * s, d[0] * 0.4, 0.85, d[2] * 0.4, c, tone * k, headU(0.5), s);
    tip(0.02, 0.8);
    for (let i = 0; i < 3; i++) { const a = turn + (i * TAU) / 3, ca = Math.cos(a), sa = Math.sin(a), ex = ux * ca + vx * sa, ey = vy * sa, ez = uz * ca + vz * sa; b.vert(p[0] + d[0] * L * 0.32 + ex * w, p[1] + d[1] * L * 0.32 + ey * w, p[2] + d[2] * L * 0.32 + ez * w, ex, ey + 0.6, ez, c, tone * 0.95, headU([0.02, 0.5, 0.98][i]), 0.42); }
    tip(0.92, 1.06);
    for (let i = 0; i < 3; i++) { const q = f + 1 + i, r = f + 1 + ((i + 1) % 3); b.tri(f, q, r); b.tri(q, f + 4, r); }
  }
  function core(v, R, c, tone, turn) {
    const f = b.count();
    for (const e of [-1, 1]) b.vert(v[0], v[1] + e * R, v[2], 0, 0.7 + 0.3 * e, 0, c, tone, headU(0.5), 0.5);
    for (let i = 0; i < 4; i++) { const a = turn + (i * TAU) / 4, x = Math.cos(a), z = Math.sin(a); b.vert(v[0] + x * R, v[1], v[2] + z * R, x, 0.6, z, c, tone, headU(0.5 + x * 0.33), 0.5 + z * 0.33); }
    for (let i = 0; i < 4; i++) { const q = f + 2 + i, r = f + 2 + ((i + 1) % 4); b.tri(f, q, r); b.tri(f + 1, r, q); }
  }

  // The color of the heads at a stage: green, yellow-green in flower, then the ripe brown, then weathered.
  const headColor = (phase, F, hue) => {
    let c = mix(C.head_bud_color, C.head_flower_color, ramp(1.2, 2, phase));
    c = mix(c, C.head_turn_color, ramp(S.head_turn[0], S.head_turn[1], phase));
    c = mix(c, mix(C.head_ripe_color, C.head_ripe_color_2, hue), ramp(S.head_ripe[0], S.head_ripe[1], phase));
    return mix(c, C.head_old_color, 0.85 * F);
  };

  const age = lateWinter ? st.lastMaturity : st.maturity;
  // One stem with its head. barren: a rush stem without one. `old`: last year's, after the new shoots come up.
  function stem(i, old, barren) {
    const rng = makeRng(seed * 101 + i + (barren ? 3000 : 0)), done = old || !!st.dead;
    let yaw = rng.uniform(0, TAU);
    const leanShare = rng.next(), share = rng.uniform(...(barren ? P.barren_height_share : P.stem_height_share)), tone = rng.uniform(0.86, 1.12), hue = clamp01(rng.next() + hue0);
    const shift = rng.uniform(-1, 1) * S.head_shift, stand = rng.next(), turn = rng.uniform(0, Math.PI), early = rng.uniform(-0.2, 0.2) + pace, sag = rng.uniform(0.4, 1), size = rng.uniform(...T.size), many = rng.next(), r0 = rng.next();
    if (done && stand > lerp(1, S.old_stem_keep, old ? 1 : worn) * (old ? 1 - st.oldDecay : 1)) return;
    const up = done ? 1 : barren ? clamp01((st.leafGrow - 0.3 * hue) / (1 - 0.3 * hue)) : st.stemGrow;
    if (up <= 0.02) return;
    let px, pz;
    if (P.colony) {
      // A fixed place on a spiral, so that the colony grows outward from its center.
      const at = barren ? i * 0.8 + 0.5 : i, r = reach * P.colony * Math.sqrt((at + 0.4) / P.stem_count), a = turn0 + at * GOLDEN + rng.uniform(-0.5, 0.5);
      px = Math.cos(a) * r + rng.uniform(-0.7, 0.7); pz = Math.sin(a) * r + rng.uniform(-0.7, 0.7);
      if (r0 < 0.6) yaw = a + rng.uniform(-0.9, 0.9);
    } else { const r = P.base_radius_in * 0.8 * Math.sqrt(r0) * lerp(0.4, 1, age); px = Math.cos(yaw) * r; pz = Math.sin(yaw) * r; }
    const phase0 = barren ? 0 : done ? 5 : st.head < 1 ? 0 : st.head, phase = phase0 < 1 ? 0 : clamp01((phase0 + shift * ramp(1, 2, phase0) * ramp(5, 4.2, phase0) - 1) / 4) * 4 + 1;
    const F = done ? 1 : st.fall, ripe = ramp(4, 5, phase), wear = old ? 1 : done ? worn : 0;
    const tall = height * share * lerp(S.young_size, 1, age) * Math.pow(up, 0.9);
    const flop = (S.ripe_lean_deg * ripe + S.old_stem_lean_deg * (0.3 * F + 0.7 * wear)) * sag;
    const a0 = rad(lerp(P.stem_lean_deg[0], P.stem_lean_deg[1], leanShare * leanShare) * 0.5 + flop * 0.5), a1 = rad(lerp(P.stem_lean_deg[0], P.stem_lean_deg[1], leanShare * leanShare) + rng.uniform(...P.stem_arch_deg) + flop);
    const line = path([px, 0, pz], yaw, a0, a1, tall, P.stem_segments, 0.6), top = line.pts[line.pts.length - 1], d = line.dir;
    const dry = mix(mix(C.stem_dead_color, C.stem_dead_color_2, hue), C.old_color, 0.5 * wear);
    const stemAt = (s) => mix(mix(mix(C.stem_base_color, C.stem_color, ramp(0, 0.4, s)), C.stem_fall_color, clamp01(F * 1.7 + early * F)), dry, ramp(0.45, 1, F));
    rod(line.pts, P.stem_width_in, P.stem_width_in * (barren ? 0.25 : 0.65), stemAt, tone);

    // Round leaves on the stem, and one that rises past the head.
    const green = leafColor(hue, early, old), leafUp = done ? 1 : Math.min(up, 1);
    for (let l = 0; l < (barren ? 0 : P.stem_leaves || 0); l++) {
      const last = l === P.stem_leaves - 1, at = last ? 1 : [0.12, 0.4, 0.62][l] + rng.uniform(-0.05, 0.05), j = Math.min(P.stem_segments - 1, Math.floor(at * P.stem_segments)), t = at * P.stem_segments - j;
      const p = line.pts[j].map((v, q) => lerp(v, line.pts[j + 1][q], t)), ya = last ? yaw + rng.uniform(-1, 1) : yaw + l * GOLDEN + rng.uniform(-0.6, 0.6), L = rng.uniform(...(last ? P.bract_length_in : P.stem_leaf_length_in)) * lerp(0.6, 1, age) * leafUp, ang = rng.uniform(...P.stem_leaf_deg), bend = rng.uniform(5, 28);
      if (wear > 0.5 && !last && rng.next() < 0.4) continue;
      const lp = path(p, ya, rad(ang), rad(ang + bend + 22 * wear), L, 3);
      rod(lp.pts, P.stem_leaf_width_in, P.stem_leaf_width_in * 0.15, (s) => green(0.35 + 0.65 * s), tone);
    }
    if (phase < 1) return;

    // The head. It swells from the bud, and loses fruits in late fall and winter.
    const swell = lerp(0.45, 1, ramp(1, 2.6, phase)), full = swell * size * lerp(1, S.head_wear, wear), c = headColor(phase, wear, hue), L = T.length_in * full, w = (T.width_in * full) / 2;
    if (T.kind === 'foxtail') {
      cards([top[0] - d[0] * L * 0.12, top[1] - d[1] * L * 0.12, top[2] - d[2] * L * 0.12], d, L, w, c, tone, turn, 2, 5, T.nod * sag * (0.4 + ripe), 0.45);
    } else {
      const n = Math.max(1, Math.round(lerp(T.count[0], T.count[1], many) * (st.bloomYear <= 1 && !done ? 0.7 : 1)));
      if (T.kind === 'spikelets') for (let k = 0; k < n; k++) {
        // Eggs along the last part of the stem, turned to one side and the other.
        if (rng.next() > lerp(1, S.head_keep, Math.max(wear, 0.6 * F))) { rng.next(); continue; }
        const q = k / Math.max(1, n - 1), a = turn + k * 2.6, e = k === n - 1 ? 0.12 : 0.62, back = (1 - q) * T.row_in * swell, u = rng.uniform(0.85, 1.12) * lerp(0.9, 1.05, q);
        const dd = [d[0] + Math.cos(a) * e, d[1], d[2] + Math.sin(a) * e], dl = Math.hypot(...dd);
        cards([top[0] - d[0] * back, top[1] - d[1] * back, top[2] - d[2] * back], dd.map((v) => v / dl), L * u, w * u, c, tone * rng.uniform(0.88, 1.1), a, 1);
        egg([top[0] - d[0] * back, top[1] - d[1] * back, top[2] - d[2] * back], dd.map((v) => v / dl), L * u, w * u * 0.7, c, tone, a);
      } else for (let k = 0; k < n; k++) {
        // Balls: some close to the stem's top, the others on short branches around and above it.
        const a = turn + k * GOLDEN, q = k / n, el = rng.uniform(0.15, 1.1), len = (k === 0 ? 0.25 : lerp(0.55, 1, rng.next()) * T.branch_in) * lerp(0.5, 1, swell), hi = k % 3 === 2 ? T.tier_in * swell : 0;
        const v = [top[0] + Math.cos(a) * Math.cos(el) * len, top[1] + Math.sin(el) * len + hi, top[2] + Math.sin(a) * Math.cos(el) * len], u = rng.uniform(0.8, 1.15), R = w * u;
        if (k) { // The branch: a strip of 2 triangles.
          const f = b.count(), r = P.stem_width_in * 0.24, sx = -Math.sin(a) * r, sz = Math.cos(a) * r, c1 = stemAt(1);
          for (const q2 of [[top[0], top[1] - 0.05, top[2]], v]) for (const e of [-1, 1]) b.vert(q2[0] + sx * e, q2[1] + r * e, q2[2] + sz * e, Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4, c1, tone, SOLID_U, 0);
          b.join(f, 2, 2);
        }
        const t2 = tone * rng.uniform(0.85, 1.12);
        // The points have their own color: red-brown on a green ball.
        const tipC = C.head_tip_color ? mix(c, C.head_tip_color, T.tips * ramp(1.3, 2.1, phase) * (1 - ramp(S.head_ripe[0], S.head_ripe[1], phase))) : c;
        core(v, R * 0.46, mix(c, tipC, 0.35), t2, a);
        cards([v[0], v[1] - R, v[2]], [0, 1, 0], 2 * R, R, tipC, t2, a);
        cards([v[0] - R * Math.cos(a), v[1], v[2] - R * Math.sin(a)], [Math.cos(a), 0, Math.sin(a)], 2 * R, R, tipC, t2, 0, 1);
      }
    }
    heads.push(new THREE.Vector3(...top));
  }

  function stems(old) {
    const by = old || lateWinter ? st.oldBloomYear : st.bloomYear, n = stemCount(S.first_bloom_stems, P.stem_count, by), a = old || lateWinter ? st.lastMaturity : st.maturity;
    if (old || st.dead || st.stemGrow > 0) for (let i = 0; i < n; i++) stem(i, old, false);
    if (P.barren_count) for (let i = 0, m = Math.max(P.barren_min ?? 2, Math.round(P.barren_count * a * a)); i < m; i++) stem(i, old, true);
  }
  if (st.dead || st.leafGrow > 0) { fountain(false); stems(false); }
  if (st.oldLeaves) { fountain(true); stems(true); }

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  return { root, heads };
}
