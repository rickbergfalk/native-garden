// Shared parts of the small milkweeds (asclepias-verticillata.js, asclepias-fascicularis.js, asclepias-ovalifolia.js): the painted flower, silk and pod
// half, the umbels, and the upright pods that open on silk. A plant is one mesh (see carpet.js).
// The large milkweeds (asclepias-syriaca.js, asclepias-tuberosa.js, asclepias-incarnata.js) have their own code.

import * as THREE from 'three';
import { makeRng, lerp } from './parts.js';
import { atlas, leaf, stem, egg, disc, DISC, unit, pointOn, mix, ramp, TAU, GOLDEN } from './carpet.js';

const BLOSSOM = [0.25, 0.5], SILK = [0.51, 0.74], HUSK = [0.75, 0.89];

// The texture of a plant. foliage: the cell of its leaf, [u0, u1, draw, fill], left of u = 0.25.
// petal: [distance from the middle, half length, half width] of a painted petal. petalColor: its color, with white hoods above it.
export function milkweedAtlas(seed, foliage, petal = [0.29, 0.19, 0.105], petalColor = 'rgb(236,243,222)') {
  const rng = makeRng(seed * 17 + 3);
  const blossom = (g, w, h) => {
    const [at, long, wide] = petal;
    g.save(); g.translate(w / 2, h / 2); g.scale(w * DISC, h * DISC);
    for (let i = 0; i < 5; i++) { g.save(); g.rotate((i / 5) * TAU); g.beginPath(); g.ellipse(at, 0, long, wide, 0, 0, TAU); g.fillStyle = petalColor; g.fill(); g.restore(); }
    for (let i = 0; i < 5; i++) { g.save(); g.rotate(((i + 0.5) / 5) * TAU); g.beginPath(); g.ellipse(0.17, 0, 0.115, 0.095, 0, 0, TAU); g.fillStyle = 'rgb(255,255,255)'; g.fill(); g.strokeStyle = 'rgb(206,212,190)'; g.lineWidth = 0.014; g.stroke(); g.restore(); }
    g.beginPath(); g.arc(0, 0, 0.075, 0, TAU); g.fillStyle = 'rgb(206,216,170)'; g.fill();
    g.restore();
  };
  const silk = (g, w, h) => {
    g.lineCap = 'round';
    for (let i = 0; i < 130; i++) {
      const o = rng.uniform(-1, 1), x1 = w / 2 + (o + rng.uniform(-0.4, 0.4)) * w * 0.4, y1 = h * rng.uniform(0.6, 0.96) * (1 - 0.18 * o * o), v = Math.round(rng.uniform(228, 255));
      g.strokeStyle = `rgba(${v},${v},${v},0.85)`; g.lineWidth = 2.4; g.beginPath(); g.moveTo(w / 2 + o * w * 0.12, h * 0.04); g.quadraticCurveTo(w / 2 + o * w * 0.42, h * 0.35, x1, y1); g.stroke();
    }
  };
  const husk = (g, w, h) => {
    const m = w / 2;
    g.beginPath(); g.moveTo(m, 0); g.bezierCurveTo(m - w * 0.7, h * 0.22, m - w * 0.42, h * 0.62, m, h * 0.985); g.bezierCurveTo(m + w * 0.42, h * 0.62, m + w * 0.7, h * 0.22, m, 0); g.fillStyle = 'rgb(232,232,232)'; g.fill();
    g.save(); g.clip(); g.strokeStyle = 'rgb(196,196,196)'; g.lineWidth = w * 0.03; for (const o of [-0.26, -0.09, 0.09, 0.26]) { g.beginPath(); g.moveTo(m, 0); g.quadraticCurveTo(m + o * w * 1.6, h * 0.4, m, h); g.stroke(); } g.restore();
  };
  return atlas(1024, 256, [foliage, [...BLOSSOM, blossom, 236], [...SILK, silk, 246], [...HUSK, husk, 226]]);
}

// The umbels of stem i, one at a node, on alternate sides, near the top. The lowest opens first. Then their pods.
// pts: the line of the stem. free: its yaw. rise: how far it has grown. lag: how much later it blooms. count: its umbels.
// Look values: umbel_from, umbel_stalk_in, umbel_in, umbel_flowers, flower_width_in, pod_share, pod_length_in, pod_width_in, silk_in.
// Optional: pedicels (true: each flower on its own stalk, for a loose umbel), bud_size (1: as large as those of the first two species), umbel_turn (the angle between two umbels).
export function umbels({ b, P, S, C, st, seed, i, pts, free, rise, lag, count, stemC, tone, heads, dead }) {
  const worn = st.winter;
  for (let k = 0; k < count; k++) {
    const ur = makeRng(seed * 307 + i * 37 + k), s = lerp(P.umbel_from, 1, count > 1 ? k / (count - 1) : 1), p = pointOn(pts, s), side = free + k * (P.umbel_turn ?? 2.4) + ur.uniform(-0.4, 0.4), tilt = lerp(0.5, 1.2, s ** 6), big = ur.uniform(0.85, 1.12), start = lerp(S.first_open, S.last_open, count > 1 ? k / (count - 1) : 0) + lag, fruits = ur.next(), swell = dead ? 1 : ramp(0.6, 1, rise);
    const d = [Math.cos(side) * Math.cos(tilt), Math.sin(tilt), Math.sin(side) * Math.cos(tilt)], reachU = P.umbel_stalk_in * big * lerp(0.4, 1, swell), hub = [0, 1, 2].map((q) => p[q] + d[q] * reachU), t = dead ? 9 : st.head < 1 ? -9 : st.head - start, R = (P.umbel_in / 2) * big, gone = ramp(S.flower_life + 0.1, S.flower_life + 0.3, t);
    if (gone < 1 && t > -4) {
      stem(b, [p, hub], P.stem_width_in * 0.7, () => stemC, tone, 1);
      if (!P.pedicels) egg(b, hub, d, R * 0.6 * swell, R * 0.34 * swell, 4, 0.7, C.bud_color, mix(C.bud_color, C.flower_color, 0.5 * ramp(0, 0.2, t)), 0.92);
      const n = P.umbel_flowers, e1 = unit(Math.abs(d[1]) > 0.95 ? [1, -d[0], 0] : [d[2], 0, -d[0]]), e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
      for (let j = 0; j < n; j++) {
        const fr = makeRng(seed * 503 + i * 211 + k * 17 + j), cy = lerp(1, -0.15, (j + 0.4) / n), sy = Math.sqrt(1 - cy * cy), g = j * GOLDEN + free, v = [0, 1, 2].map((q) => (e1[q] * Math.cos(g) + e2[q] * Math.sin(g)) * sy + d[q] * cy), kt = fr.uniform(0.94, 1.06), t2 = t - fr.uniform(0, 0.22), over = ramp(S.flower_life, S.flower_life + 0.12, t2 + fr.uniform(0, 0.12));
        if (over >= 1) continue;
        const at = [0, 1, 2].map((q) => hub[q] + v[q] * R * fr.uniform(0.86, 1.08) * lerp(0.45, 1, swell) * lerp(0.68, 1, ramp(-0.15, 0.1, t2))), face = unit([v[0], v[1] + 0.25, v[2]]);
        if (P.pedicels) stem(b, [hub, at], P.stem_width_in * 0.45, () => C.bud_color, kt, 1);
        if (t2 > 0) disc(b, at, face, P.flower_width_in * lerp(0.6, 1, ramp(0, 0.05, t2)) * (1 - 0.4 * over), { cell: BLOSSOM, cup: -0.12, turn: fr.uniform(0, TAU), light: 0.8 }, mix(C.flower_color, C.old_flower_color, over), mix(C.flower_color, C.old_flower_color, over), kt);
        else egg(b, [0, 1, 2].map((q) => at[q] - v[q] * R * 0.25), v, R * 0.38 * swell * (P.bud_size ?? 1), R * 0.17 * swell * (P.bud_size ?? 1), 3, 0.6, C.bud_color, C.bud_color_2, kt);
      }
      heads.push(new THREE.Vector3(...hub));
    }

    // ---- A pod ---- straight up from some of the nodes. It opens on one side, and the silk comes out.
    const grow = dead ? 1 : ramp(S.flower_life + 0.25, S.flower_life + 1.1, t);
    if (grow <= 0 || fruits > P.pod_share) continue;
    const pr = makeRng(seed * 401 + i * 23 + k), ripe = dead ? 1 : ramp(4.1, 4.4, st.head), burst = dead ? 1 : ramp(4.45 + 0.25 * pr.next(), 4.85, st.head), py = pr.uniform(0, TAU), pl = pr.uniform(...P.pod_length_in) * lerp(0.2, 1, grow), pd = unit([d[0] * 0.25 + Math.cos(py) * 0.12, 1, d[2] * 0.25 + Math.sin(py) * 0.12]), foot = [p[0] + d[0] * 0.35, p[1] + 0.25, p[2] + d[2] * 0.35], w = P.pod_width_in * lerp(0.4, 1, grow), hold = pr.next();
    const podC = mix(mix(C.pod_color, C.ripe_pod_color, ripe), mix(C.dead_stem_color, C.weathered_color, worn), 0.55 * burst), inner = mix(C.pod_inside_color, C.weathered_color, 0.4 * worn);
    stem(b, [p, foot], P.stem_width_in * 0.8, () => stemC, tone, 1);
    if (burst < 0.5) { egg(b, foot, pd, pl, w / 2, 5, 0.34, podC, mix(podC, C.shade_color, 0.12), tone); continue; }
    for (const o of [0, 1]) leaf(b, ...foot, { yaw: py + (o ? 2.5 : -0.2), len: pl, width: w * 1.5, rise: 1.42 - (o ? 0.12 : 0.05), bend: o ? 0.45 : 0.2, fold: 0.55, across: 3, rows: 2, tilt: 0.7, cell: HUSK }, () => (o ? podC : inner), tone);
    const fluff = hold > ramp(0.05, 0.75, worn) ? 1 : 0;
    if (fluff) for (const o of [0, 1, 2]) {
      const g = py + (o / 3) * Math.PI, ax = Math.cos(g), az = Math.sin(g), sl = P.silk_in * lerp(0.7, 1, burst), sw = sl * 0.42, y0 = foot[1] + pl * 0.3, lx = Math.cos(py + 1.1) * sl * 0.3, lz = Math.sin(py + 1.1) * sl * 0.3, f = b.count();
      for (const v of [0, 1]) for (const q of [-1, 1]) b.vert(foot[0] + ax * sw * q + lx * v, y0 + sl * v, foot[2] + az * sw * q + lz * v, ax * q * 0.3, 1, az * q * 0.3, C.silk_color, 1, q < 0 ? SILK[0] : SILK[1], v);
      b.join(f, 2, 2);
    }
  }
}
