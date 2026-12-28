// Eschscholzia californica (California poppy): a low mound of fine, blue-green leaves, cut like a fern. From March to May bare stalks
// carry satin-orange cups with four petals above it, so many that the plant is a sheet of orange. Then long, thin pods stand on red stalks,
// and the plant dries to straw in summer. In late fall a new blue-green rosette grows in the middle of the dry leaves.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A leaf is a strip with a painted, cut leaf on a long stalk. A flower is a cup of two rings with four
// painted petals. Each stalk has one flower with its own short time in the bloom, and then its pod.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, unit, stemLine, mix, ramp, clamp01, TAU, GOLDEN } from '../carpet.js';

const FERN = [0, 0.4], CUP = [0.42, 0.89];

function texture() {
  const rng = makeRng(23);
  // A leaf that is cut in three again and again, on a bare stalk. Its parts are narrow, with blunt tips.
  const fern = (g, w, h) => {
    g.lineCap = 'round';
    const part = (x, y, a, len, wide, depth) => {
      const x1 = x + Math.sin(a) * len, y1 = y + Math.cos(a) * len, v = Math.round(rng.uniform(190, 250));
      g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = wide; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke();
      if (depth) for (const o of [-1, 0, 1]) part(lerp(x, x1, o ? 0.72 : 1), lerp(y, y1, o ? 0.72 : 1), a + o * rng.uniform(0.5, 0.75), len * (o ? 0.62 : 0.6) * rng.uniform(0.9, 1.1), wide * 0.88, depth - 1);
    };
    const m = w / 2;
    g.strokeStyle = 'rgb(224,224,224)'; g.lineWidth = w * 0.035; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.62); g.stroke();
    for (const [at, a, len] of [[0.36, 0.95, 0.15], [0.36, -0.95, 0.15], [0.5, 0.7, 0.145], [0.5, -0.7, 0.145], [0.6, 0, 0.16]]) part(m, h * at, a, h * len, w * 0.042, 2);
  };
  const cup = (g, w, h) => {
    g.save(); g.translate(w / 2, h / 2); g.scale(w, h);
    for (const i of [0, 2, 1, 3]) {
      g.save(); g.rotate((i / 4) * TAU);
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(0.1, -0.2, 0.22, -0.4, 0.36, -0.33); g.bezierCurveTo(0.45, -0.24, 0.49, -0.1, 0.475, 0); g.bezierCurveTo(0.49, 0.1, 0.45, 0.24, 0.36, 0.33); g.bezierCurveTo(0.22, 0.4, 0.1, 0.2, 0, 0); g.closePath();
      const c = g.createRadialGradient(0, 0, 0.04, 0, 0, 0.49); c.addColorStop(0, 'rgb(255,120,18)'); c.addColorStop(0.4, 'rgb(255,160,36)'); c.addColorStop(1, 'rgb(255,206,84)');
      g.fillStyle = c; g.fill(); g.strokeStyle = 'rgba(214,92,8,0.6)'; g.lineWidth = 0.008; g.stroke();
      g.save(); g.clip(); g.strokeStyle = 'rgba(226,108,10,0.16)'; g.lineWidth = 0.006; for (let k = -6; k <= 6; k++) { g.beginPath(); g.moveTo(0.05, k * 0.004); g.quadraticCurveTo(0.25, k * 0.03, 0.47, k * 0.05); g.stroke(); } g.restore();
      g.restore();
    }
    g.fillStyle = 'rgb(255,176,30)'; for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? 0.09 : 0.06; g.save(); g.rotate(a); g.fillRect(0, -0.007, r, 0.014); g.restore(); }
    g.restore();
  };
  return atlas(1024, 480, [[...FERN, fern, 220], [...CUP, cup, 220]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(), P.glow, 'poppy') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

// The cup: a small base, a ring at half height, and a wavy rim. open: 0 (a tube) to 1 (a wide bowl).
function bowl(b, p, d, w, open, turn, c0, c1, tone) {
  const e = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], a = unit([d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]);
  const f = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]], um = (CUP[0] + CUP[1]) / 2, uh = (CUP[1] - CUP[0]) / 2, first = b.count(), n = 8;
  b.vert(...p, d[0] * 0.5, d[1] * 0.5 + 0.7, d[2] * 0.5, c0, tone, um, 0.5);
  for (const [r, up, q] of [[lerp(0.16, 0.3, open), lerp(0.24, 0.13, open), 0.5], [lerp(0.2, 0.52, open), lerp(0.62, 0.34, open), 0.98]]) for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU, rim = q > 0.6 ? (i % 2 ? 0.93 : 1.04) : 1, x = Math.cos(t + turn) * r * w * rim, y = Math.sin(t + turn) * r * w * rim;
    b.vert(...[0, 1, 2].map((k) => p[k] + d[k] * up * w * (q > 0.6 && i % 2 ? 1.08 : 1) + a[k] * x + f[k] * y), ...[0, 1, 2].map((k) => d[k] * 0.5 - (a[k] * x + f[k] * y) / w * 0.5 + (k === 1 ? 0.7 : 0)), q > 0.6 ? c1 : mix(c0, c1, 0.5), tone, um + Math.cos(t) * uh * q, 0.5 + Math.sin(t) * 0.5 * q);
  }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, r1 = first + 1, r2 = r1 + n; b.tri(first, r1 + i, r1 + j); b.tri(r1 + i, r2 + i, r2 + j); b.tri(r1 + i, r2 + j, r1 + j); }
}

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, lerp(W.min, W.max, P.spread_range[0]), W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), gold = own.next() ** 3, tint = mix(C.flower_color, C.flower_color_2, gold);
  const late = !!st.dead && !(st.leafGrow > 0), last = late ? st.lastMaturity : st.maturity;
  // How far the new rosette is before the calendar's spring. It comes with the winter rains. A plant in its first spring has none.
  const early = S.winter_growth * (st.dead ? ramp(S.green_from, 1, st.winter) : st.lastMaturity ? 1 : 0);

  // One year's leaves and stalks. old: last year's, dry and flat. fresh: the new rosette in the dry leaves.
  function year(old, age, bloomYear, fresh = false) {
    const dead = !fresh && (old || !!st.dead), gone = dead ? Math.max(old ? st.oldDecay : 0, S.winter_loss * st.winter) : 0, leaves = Math.round(P.leaves * lerp(S.young_share, 1, age)), size = lerp(0.6, 1, age);

    // ---- The leaves ---- a round mound: the outer ones lie low, the inner ones stand up.
    for (let i = 0; i < leaves; i++) {
      const rng = makeRng(seed * 401 + i), out = Math.sqrt((i + 0.4) / P.leaves), a = turn + i * GOLDEN + rng.uniform(-0.3, 0.3), wait = rng.uniform(0, 0.3), keep = rng.next(), hue = clamp01(rng.next() + hue0), tone = rng.uniform(1 - P.tone, 1 + P.tone), up = dead ? 1 : ramp(wait, 1, fresh ? early : Math.max(early, st.leafGrow)), roll = rng.uniform(-0.5, 0.5), mid = rng.next();
      if (up < 0.03 || keep < gone) continue;
      const tired = dead ? 1 : fresh ? 0 : ramp(keep * 0.5, keep * 0.5 + 0.5, st.fall), flat = tired * 0.8, r = P.base_radius_in * out * size, rise0 = lerp(1.35, 0.5, out ** 1.3) + rng.uniform(-0.12, 0.12), rise = lerp(rise0, 0.12, flat), bend = lerp(0.55, 0.1, flat);
      const len = Math.min(height * P.leaf_height_share / Math.max(0.35, Math.sin(rise0)), (reach - r) / Math.max(0.3, Math.cos(rise0 - 0.15))) * rng.uniform(0.75, 1.02) * lerp(0.12, 1, up) * size * (dead ? 0.85 : 1);
      const green = mix(mix(C.leaf_color, C.leaf_color_2, hue), C.young_leaf_color, 0.5 * (1 - up)), c = mix(mix(green, C.red_leaf_color, 0.55 * ramp(0, 0.45, tired) * mid), mix(C.dead_leaf_color, C.dead_leaf_color_2, mid), ramp(0.35, 1, tired));
      leaf(b, Math.cos(a) * r, 0.1, Math.sin(a) * r, { yaw: a, len, width: Math.min(len * P.leaf_width_share, P.leaf_width_in) * (1 - 0.35 * tired), rise, bend, roll: roll * (1 - flat), rows: 3, floor: 0.15 + 0.7 * keep, tilt: 0.3, cell: FERN }, (s) => mix(mix(C.shade_color, c, dead ? 0.8 : 0.4), c, ramp(0, 0.6, s)), tone);
    }
    if (fresh || !bloomYear) return;

    // ---- The stalks ---- each with one flower. More of them come as the bloom goes on.
    const stems = stemCount(S.first_bloom_stems, P.stems, bloomYear, 2);
    for (let i = 0; i < stems; i++) {
      const rng = makeRng(seed * 101 + i), q = (i + 0.5) / stems, out = Math.sqrt(rng.next()), a = turn + i * GOLDEN + rng.uniform(-0.4, 0.4), start = lerp(S.first_open, S.last_open, clamp01(q + rng.uniform(-0.06, 0.06))), life = S.flower_life * rng.uniform(0.8, 1.25), keep = rng.next(), tone = rng.uniform(1 - P.tone, 1 + P.tone), wob = rng.uniform(-1, 1), kt = rng.uniform(0.93, 1.06), big = rng.uniform(0.82, 1.12), hue = rng.next(), face = rng.uniform(0, TAU);
      const t = dead ? 9 : st.head < 1 ? -9 : st.head - start, grow = dead ? 1 : ramp(-0.75, 0.02, t) * ramp(0, 0.4, Math.max(st.stemGrow, 0.01));
      if (grow <= 0.02 || keep < gone) continue;
      const lean = P.stem_lean * Math.atan2(out * (reach - 1.6), height * 0.9), len = height * lerp(rng.uniform(0.78, 1.03), rng.uniform(0.55, 1), out) * lerp(0.35, 1, grow) * (bloomYear === 1 ? 0.92 : 1), dry = dead ? 1 : Math.max(ramp(0.1, 0.8, st.fall), 0), sag = dead ? 0.2 * keep + 0.35 * st.winter : 0, r = P.base_radius_in * 0.7 * out;
      const pts = stemLine(Math.cos(a) * r, Math.sin(a) * r, a, Math.min(1.3, lean * 1.1 + sag), -0.35 * lean + 0.12 * wob, len, 4), top = pts[4], seedy = ramp(life + 0.05, life + 0.5, t), sc = mix(mix(C.stem_color, C.red_stem_color, Math.max(0.65 * seedy, dry)), C.dead_stem_color, ramp(0.5, 1, dry));
      stem(b, pts, P.stem_width_in, (s) => mix(C.shade_color, sc, 0.5 + 0.5 * s), tone);
      const ax = unit([top[0] - pts[3][0], top[1] - pts[3][1] + 0.01, top[2] - pts[3][2]]);
      if (t < 0) { egg(b, top, ax, P.bud_in * lerp(0.4, 1, ramp(-0.7, -0.05, t)), P.bud_in * 0.2, 4, 0.3, C.bud_color, mix(C.bud_color, C.bud_tip_color, ramp(-0.3, 0, t)), kt); continue; }
      if (t < life) { // It opens, stays, and then the petals fall at once.
        const open = lerp(0.2, 1, ramp(0, 0.05, t)) * lerp(1, 0.8, hue), d = unit([ax[0] * 0.7 + Math.cos(face) * 0.3, 0.9, ax[2] * 0.7 + Math.sin(face) * 0.3]);
        bowl(b, top, d, P.flower_width_in * big, open, face, mix(tint, C.flower_eye_color, 0.35), mix(tint, C.flower_color_2, 0.3 * hue), kt);
        heads.push(new THREE.Vector3(...top));
        continue;
      }
      // ---- The pod ---- thin and long. In summer many burst and leave only the red rim.
      if (keep < S.burst_share * (dead ? 1 : ramp(4.4, 5, st.head))) continue;
      const pl = P.pod_length_in * big * lerp(0.25, 1, dead ? 1 : seedy), pc = mix(C.pod_color, C.dry_pod_color, dry), d2 = unit([ax[0] + 0.15 * Math.cos(face), ax[1], ax[2] + 0.15 * Math.sin(face)]);
      egg(b, top, d2, pl, P.pod_width_in / 2, 4, 0.35, mix(pc, C.red_stem_color, 0.5), pc, kt);
    }
  }
  if (st.dead && early > 0) year(false, last, 0, true);
  if (st.leafGrow > 0) year(false, st.maturity, st.bloomYear);
  if ((late && st.lastMaturity) || st.oldLeaves) year(true, st.lastMaturity, st.oldBloomYear);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.4 - p.z - p.y * 0.4);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.5, 0));
  return { root, heads };
}
