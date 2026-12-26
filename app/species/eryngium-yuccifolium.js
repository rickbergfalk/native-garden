// Eryngium yuccifolium (rattlesnake master): a rosette of long, stiff, blue-gray leaves like a yucca, with small spines. Stout,
// pale stems rise far above it, almost bare. Each one opens at the top into a stiff candelabra of round, prickly, green-white
// balls. The balls turn brown in fall and stand on the dead stems all winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A ball is a round body of 30 triangles, 3 crossed cards with thin rays that make its prickly edge from every side, and a
// shallow star of pointed bracts below it.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { leafStage } from '../branching.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, ease, flowerClock, leaf, leafMaterial, mix, ramp, rgb, scaled, step05, tube, yawDir } from '../daisy.js';
import { corollaMaterial, tone } from '../corolla.js';

const RAYS = 0, BODY = 1, BRACTS = 2;
const PAINT = [
  (g, w, h) => { // Thin rays around the middle: the bracts and the long styles.
    const rng = makeRng(91);
    for (let i = 0; i < 46; i++) {
      const a = ((i + rng.uniform(-0.3, 0.3)) * TAU) / 46, r = w * rng.uniform(0.4, 0.49), c = Math.cos(a), s = Math.sin(a), q = 2.7;
      g.fillStyle = tone(rng.uniform(0.86, 1), 0.5); g.beginPath(); g.moveTo(w / 2 - s * q, h / 2 + c * q); g.lineTo(w / 2 + c * r, h / 2 + s * r); g.lineTo(w / 2 + s * q, h / 2 - c * q); g.fill();
    }
    g.fillStyle = tone(0.8); g.beginPath(); g.arc(w / 2, h / 2, w * 0.27, 0, TAU); g.fill();
  },
  (g, w, h) => { // The packed flowers: rows of pale dots on a darker ground.
    // The surface is 2.4 times as wide as it is high, so a round cup is painted tall. Each cup has a dark mouth and 3 pale points.
    const rng = makeRng(17), COLS = 10, ROWS = 6;
    g.fillStyle = tone(0.5); g.fillRect(0, 0, w, h);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const x = ((i + (j % 2) / 2) * w) / COLS, y = ((j + 0.5) * h) / ROWS, v = rng.uniform(0.82, 1), leans = [-1, 0, 1].map((k) => k * 4.6 + rng.uniform(-1.5, 1.5));
      for (const o of [0, w]) {
        g.fillStyle = tone(v * 0.92, 0.1); g.beginPath(); g.ellipse(x + o, y, 5.4, 10.5, 0, 0, TAU); g.fill();
        g.fillStyle = tone(0.6); g.beginPath(); g.ellipse(x + o, y + 2, 2.3, 5, 0, 0, TAU); g.fill();
        for (const q of leans) { g.fillStyle = tone(1, 0.6); g.beginPath(); g.moveTo(x + o + q * 0.5 - 1.5, y + 3); g.lineTo(x + o + q * 1.35, y + 15); g.lineTo(x + o + q * 0.5 + 1.5, y + 3); g.fill(); }
      }
    }
  },
  (g, w, h) => { // A star of narrow, pointed bracts.
    const rng = makeRng(23);
    for (let i = 0; i < 9; i++) {
      const a = ((i + rng.uniform(-0.2, 0.2)) * TAU) / 9, r = w * rng.uniform(0.42, 0.49), c = Math.cos(a), s = Math.sin(a), q = w * 0.045;
      g.fillStyle = tone(rng.uniform(0.8, 1)); g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + c * r * 0.5 - s * q, h / 2 + s * r * 0.5 + c * q); g.lineTo(w / 2 + c * r, h / 2 + s * r); g.lineTo(w / 2 + c * r * 0.5 + s * q, h / 2 + s * r * 0.5 - c * q); g.fill();
    }
  },
];

// Materials that every plant of this species shares, at every stage.
export const sharedLooks = (P) => ({ leafMat: leafMaterial(P), ballMat: corollaMaterial(P, PAINT) });
// A sword: widest near its foot, then a long, even taper to a sharp point.
const SWORD = (s) => (s < 0.18 ? lerp(0.72, 1, s / 0.18) : Math.pow(Math.max(0, 1 - Math.pow((s - 0.18) / 0.82, 1.5)), 0.85) + 0.01);

const PROFILE = [[0.64, -0.77], [1, -0.06], [0.72, 0.69]]; // The rings of the body: radius, height.
const uIn = (col, t) => col / 4 + 0.012 + t * 0.226;
function ball(b, p, d, r, reach, c, cRay, turn, cBract, bractReach) {
  const e1 = V(0, 0, 0).crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), e2 = V(0, 0, 0).crossVectors(d, e1), first = b.count(), N = 6, last = PROFILE.length;
  const put = (x, y, z, cc, u, v, k = 1) => { const nx = e1.x * x + e2.x * z + d.x * y, ny = e1.y * x + e2.y * z + d.y * y, nz = e1.z * x + e2.z * z + d.z * y; b.vert(p.x + nx * k, p.y + ny * k, p.z + nz * k, nx, ny + 0.35 * Math.hypot(nx, ny, nz), nz, cc, u, v); };
  PROFILE.forEach(([q, y], j) => { for (let i = 0; i <= N; i++) { const a = turn + (TAU * i) / N; put(Math.cos(a) * q * r, y * r, Math.sin(a) * q * r, scaled(c, [0.72, 0.95, 1.08][j]), uIn(BODY, i / N), 0.02 + j * 0.36); } });
  b.rows(first, last, N + 1);
  const top = b.count(); put(0, r, 0, scaled(c, 1.08), uIn(BODY, 0.5), 0.98);
  for (let i = 0; i < N; i++) b.tri(first + (last - 1) * (N + 1) + i, first + (last - 1) * (N + 1) + i + 1, top);
  for (let i = 0; i < 3; i++) { // Two upright cards that cross, and a level one.
    const a = turn + i * (Math.PI / 2), x = Math.cos(a), z = Math.sin(a), f = b.count();
    for (const v of [-1, 1]) for (const u of [-1, 1]) (i < 2 ? put(x * u * reach, v * reach, z * u * reach, cRay, uIn(RAYS, (u + 1) / 2), 0.012 + (v + 1) / 2 * 0.976) : put(u * reach, 0.1 * r, v * reach, cRay, uIn(RAYS, (u + 1) / 2), 0.012 + (v + 1) / 2 * 0.976));
    b.rows(f, 2, 2);
  }
  // The bracts: one square card below the ball, with its corners turned up a little.
  const m = b.count();
  put(0, -0.8 * r, 0, scaled(cBract, 0.75), uIn(BRACTS, 0.5), 0.5);
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(i * bractReach, -0.62 * r, j * bractReach, cBract, uIn(BRACTS, (i + 1) / 2), 0.012 + (j + 1) / 2 * 0.976);
  for (let i = 0; i < 4; i++) b.tri(m, m + 1 + i, m + 1 + ((i + 1) % 4));
}

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, { min: sLo, max: sHi } = plant.spread_in.value, prng = makeRng(seed * 37 + 3);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), R = bell(prng, sLo, sHi) / 2, turned = prng.uniform(0, TAU), blue = prng.next(), windward = yawDir(prng.uniform(0, TAU)).multiplyScalar(P.windward);
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), blue), clock = flowerClock(st), leaves = builder(3000), stems = builder(4000), balls = builder(9000), marks = [];

  // One year's plant. old: the dead plant of December or of spring.
  function year(bloomYear, maturity, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, decay, wear }, browned = old ? 1 : ramp(0.3, 1, st.fall), grownUp = bloomYear ? lerp(0.8, 1, Math.min(1, (bloomYear - 1) / 3)) : lerp(S.young_leaf_size, 0.8, maturity);
    const blade = (lr, at, yaw, len0, share, rise0, own, rows) => {
      const bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.3, 0.3), swing = lr.uniform(-0.18, 0.18), t = lr.uniform(0.86, 1.12), { turn, brown, curl, when, gone } = leafStage(lr, st, S, how);
      if (own < 0.05 || gone) return;
      const len = len0 * lerp(0.25, 1, own), c = scaled(mix(mix(mix(greenC, rgb(P.young_leaf_color), 0.6 * (1 - own)), mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), when), turn * 0.8), mix(rgb(S.dead_leaf_color), rgb(S.old_leaf_color), wear), brown), t);
      leaf(leaves, P, rows, SWORD, at, yaw, len, Math.min(P.leaf_width_in, len * 0.16) * share * lerp(1, 0.6, brown), lerp(lerp(80, rise0, own), rise0 * (0.35 - 0.3 * wear), brown), lerp(bend * own, 40 + 40 * curl, brown), roll * (1 + 2 * brown), swing * (1 + 3 * brown), scaled(c, 0.82), scaled(c, 1.06));
    };
    // The rosettes: a few crowns side by side. The outer leaves lie low, and the inner ones stand up.
    const n = Math.round(lerp(S.seedling_leaves, P.rosette_leaves, bloomYear ? lerp(0.6, 1, Math.min(1, (bloomYear - 1) / 4)) : 0.35 * maturity)), crowns = bloomYear ? stemCount(1, P.crowns, bloomYear, 5) : 1;
    const crownAt = (i) => { const k = i % P.crowns, a = turned + k * GOLDEN; return yawDir(a).multiplyScalar(k ? R * P.crown_share * Math.sqrt(k / P.crowns) : 0); };
    for (let i = 0; i < n; i++) {
      const lr = makeRng(seed * 401 + i), rank = lr.next(), late = lr.uniform(0, 0.35), at = crownAt(i % crowns); at.y = 0.1;
      if (decay > 0.2 + 0.6 * lr.next()) continue;
      const rise = lerp(...P.leaf_rise_deg, rank), len = R * P.leaf_reach * lerp(1, 0.94, rank) * lr.uniform(0.82, 1.1) * grownUp;
      blade(lr, at, turned + i * GOLDEN, len, lr.uniform(0.85, 1.1), rise, old ? 1 : ramp(late, late + 0.65, st.leafGrow), P.leaf_rows);
    }

    for (let i = 0, most = stemCount(S.first_bloom_stems, P.stems, bloomYear, P.stem_years); i < most; i++) {
      const rng = makeRng(seed * 101 + i), yaw = turned + 0.7 + i * GOLDEN + rng.uniform(-0.4, 0.4), h = H * (i ? rng.uniform(...P.stem_height_share) : 1) * (bloomYear === 1 ? S.first_bloom_height : 1), lean = (i ? rng.uniform(...P.stem_lean) : 0.03) * h, sway = rng.uniform(-1, 1) * P.stem_sway * h, falls = rng.next(), lag = i ? rng.uniform(...P.stem_lag) : 0, shade = rng.uniform(0.93, 1.07);
      if (decay > 0.15 + 0.6 * falls) continue; // The old stems break off one by one.
      const x = old ? 9 : clock - lag, g = old ? 1 : ease(ramp(-1, -0.1, x));
      if (g < 0.04) continue;
      const out = yawDir(yaw), side = V(-out.z, 0, out.x), tilt = rad(wear * falls * S.old_stem_lean_deg + decay * 14 * falls), base = crownAt(i);
      const line = (q) => { const o = lean * (0.4 * q + 0.6 * q * q), y = h * P.main_share * q; return base.clone().addScaledVector(out, o * Math.cos(tilt) + y * Math.sin(tilt)).addScaledVector(side, Math.sin(q * 3.4) * sway).addScaledVector(windward, h * q * q).setY(Math.max(0.05, y * Math.cos(tilt) - o * Math.sin(tilt))); };
      const color = (u) => scaled(mix(mix(mix(rgb(P.stem_color_base), rgb(P.stem_color_top), u), rgb(S.dead_stem_color), browned), rgb(S.old_stem_color), wear), shade), w = P.stem_width_in / 2, pts = [], rr = [], cc = [];
      for (let j = 0; j <= 6; j++) { const u = j / 6; pts.push(line(u * g)); rr.push(w * lerp(1, 0.55, u)); cc.push(color(u)); }
      tube(stems, pts, rr, cc, 5);
      // Leaves that clasp the stem, much smaller toward the top.
      for (let j = 0; j < P.stem_leaves; j++) {
        const lr = makeRng(seed * 307 + i * 53 + j), u = (j + lr.uniform(0.2, 0.7)) / P.stem_leaves, f = lerp(0.08, 0.9, u);
        blade(lr, line(Math.min(f, g)), yaw + j * 2.5 + lr.uniform(-0.3, 0.3), lerp(...P.stem_leaf_in, Math.sqrt(u)) * lr.uniform(0.85, 1.15), lerp(0.9, 0.7, u), lr.uniform(...P.stem_leaf_rise_deg), old ? 1 : ramp(f - 0.03, f + 0.25, g * 1.25), 3);
      }

      const head = (id, from, d, len, size, y) => {
        const r = makeRng(seed * 499 + i * 331 + id), swell = old ? 1 : ease(ramp(-0.55, 0.12, y)), t = r.uniform(0.94, 1.06), turn = r.uniform(0, TAU);
        if (swell < 0.08) return;
        const end = from.clone().addScaledVector(d, len * lerp(0.3, 1, swell)), cs = color(1);
        tube(stems, [from, end], [w * 0.42, w * 0.34], [cs, cs], 3);
        if (r.next() < wear * S.ball_loss + decay * 0.6) return; // Some balls break up in winter.
        const open = ramp(-0.12, 0.12, y), spent = old ? 1 : Math.max(browned, ramp(...P.spent, y)), dry = old ? 1 : Math.max(browned, ramp(...P.dries, y)), B = P.ball_in * 0.5 * size * r.uniform(0.9, 1.1) * lerp(0.35, 1, swell) * lerp(1, 0.94, dry);
        const c = scaled(mix(mix(mix(mix(rgb(P.bud_color), rgb(P.ball_color), open), rgb(P.spent_ball_color), spent), rgb(S.dry_ball_color), dry), rgb(S.old_ball_color), wear), t), ray = scaled(mix(mix(mix(rgb(P.bud_color), rgb(P.ray_color), open), rgb(P.spent_ball_color), spent), mix(rgb(S.dry_ray_color), rgb(S.old_ball_color), wear), dry), t);
        const p = end.clone().addScaledVector(d, B * 0.85);
        ball(balls, p, d, B, B * lerp(lerp(1.15, P.ray_reach, open), S.dry_ray_reach, dry), c, ray, turn, scaled(mix(mix(rgb(P.bract_color), rgb(S.dry_ray_color), dry), rgb(S.old_ball_color), wear), t), B * P.bract_reach * lerp(0.6, 1, swell));
        marks.push({ p, score: p.z + p.x * 0.4 + p.y * 0.3 });
      };
      // The candelabra: the middle ball opens first, on a short stalk. The others stand around it on longer ones.
      const group = (id, at, axis, count, reach, y, size) => {
        const r = makeRng(seed * 733 + i * 97 + id), e1 = V(0, 0, 0).crossVectors(axis, V(1, 0, 0)).normalize(), e2 = V(0, 0, 0).crossVectors(axis, e1), a0 = r.uniform(0, TAU);
        head(id * 16, at, axis, reach * 0.55, size, y);
        for (let j = 1; j < count; j++) {
          const a = a0 + ((j + r.uniform(-0.15, 0.15)) * TAU) / (count - 1), open = r.uniform(...P.fork_spread), d = axis.clone().addScaledVector(e1, Math.cos(a) * open).addScaledVector(e2, Math.sin(a) * open).addScaledVector(UP, 0.2).normalize();
          head(id * 16 + j, at, d, reach * r.uniform(0.75, 1.15), size * r.uniform(0.82, 0.98), y - r.uniform(...P.side_lag));
        }
      };
      if (g < 0.3) continue;
      const tip = line(g), axis = tip.clone().sub(line(Math.max(0, g - 0.05))).normalize(), few = bloomYear === 1 ? 0.7 : 1;
      group(0, tip, axis, Math.round(rng.uniform(...P.top_balls) * few), P.fork_in * lerp(0.7, 1, h / hi), x, 1);
      // Long branches from the upper leaf axils, each with its own small group.
      const nb = Math.round(rng.uniform(...P.branches) * few), a1 = rng.uniform(0, TAU);
      for (let k = 0; k < nb; k++) {
        const r = makeRng(seed * 557 + i * 71 + k), f = 1 - P.branch_step * (0.5 + k + r.uniform(-0.25, 0.25)), y = x - 0.1 - k * P.branch_lag, up = old ? 1 : ease(ramp(-0.7, 0, y));
        if (up < 0.1 || f > g) continue;
        const o = yawDir(a1 + k * 2.5 + r.uniform(-0.3, 0.3)), s = r.uniform(...P.branch_spread), d = V(o.x * s, 1, o.z * s).normalize(), from = line(f), L = Math.min(h * P.branch_step * (0.8 + 0.72 * k), P.branch_in[1]) * r.uniform(0.85, 1.1) * up, mid = from.clone().addScaledVector(d, L * 0.5).addScaledVector(o, L * 0.05), end = from.clone().addScaledVector(d, L * 0.98).addScaledVector(UP, L * 0.03), cs = color(0.95);
        tube(stems, [from, mid, end], [w * 0.55, w * 0.5, w * 0.42], [cs, cs, cs], 3);
        group(k + 1, end, end.clone().sub(mid).addScaledVector(UP, 1).normalize(), Math.round(r.uniform(...P.branch_balls)), P.fork_in * 0.72, y, 0.92);
      }
    }
  }
  if (st.leafGrow > 0) year(st.bloomYear, step05(st.maturity), !!st.dead);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) year(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), balls.mesh(looks.ballMat)]) if (mesh) root.add(mesh);
  // The first head is the ball nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.score - a.score).map((m) => m.p) };
}
