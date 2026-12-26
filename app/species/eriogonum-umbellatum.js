// Eriogonum umbellatum (sulphur buckwheat): a low, wide mat of small, spoon-shaped, gray-green leaves. In early summer many bare stalks
// hold umbels of small, round, sulfur-yellow balls. The balls stay and turn orange, then rust-red, for weeks. In winter dark brown balls
// stand on thin red-brown stalks, and many of the leaves are burgundy.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The mat and the stalks come from ../mat.js. This file paints the leaf and draws the umbel.

import * as THREE from 'three';
import { makeRng, lerp } from '../parts.js';
import { atlas, fineMaterial, egg, leaf, unit, mix, ramp, TAU, GOLDEN, SOLID } from '../carpet.js';
import { BLOOM, buildMat } from '../mat.js';

const LEAF = [0, 0.3], BALL = [0.32, 0.88];

function texture() {
  const rng = makeRng(71);
  const spoon = (g, w, h) => { // A stalk, then an oval blade with a pale edge and a pale middle vein.
    const m = w / 2, blade = (k) => { g.beginPath(); g.moveTo(m - w * 0.05, 0); g.lineTo(m - w * 0.05, h * 0.2); g.bezierCurveTo(m - w * 0.62 * k, h * 0.46, m - w * 0.6 * k, h * 0.99 * k, m, h * (0.02 + 0.97 * k)); g.bezierCurveTo(m + w * 0.6 * k, h * 0.99 * k, m + w * 0.62 * k, h * 0.46, m + w * 0.05, h * 0.2); g.lineTo(m + w * 0.05, 0); g.closePath(); };
    g.fillStyle = 'rgb(255,255,250)'; blade(1); g.fill(); g.fillStyle = 'rgb(212,214,210)'; blade(0.9); g.fill();
    g.strokeStyle = 'rgb(244,246,240)'; g.lineWidth = w * 0.035; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.88); g.stroke();
  };
  const ball = (g, w, h) => { // Many small, blunt flowers side by side.
    g.fillStyle = 'rgb(190,190,190)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 230; i++) { const x = rng.uniform(0, w), y = rng.uniform(0, h), v = Math.round(rng.uniform(215, 255)), r = w * 0.032; g.fillStyle = 'rgba(140,140,140,0.5)'; g.beginPath(); g.ellipse(x, y - h * 0.012, r * 1.25, h * 0.05, 0, 0, TAU); g.fill(); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(x, y, r, h * 0.042, 0, 0, TAU); g.fill(); }
  };
  return atlas(512, 256, [[...LEAF, spoon, 225], [...BALL, ball, 210]]);
}

export const sharedLooks = (P) => ({ mat: fineMaterial(texture(), P.glow, 'buckwheat') });

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  const S = P.season;
  looks = looks || sharedLooks(P);
  return buildMat(P, plant, seed, looks.mat, st, LEAF, ({ b, C, p, d, x, bud, old, wear, rng, tone, hue, heads }) => {
    const n = Math.round(rng.uniform(...P.balls)), size = rng.uniform(0.86, 1.12), turn = rng.uniform(0, TAU), late = rng.uniform(-0.2, 0.2);
    if (bud <= 0) return;
    const open = old ? 1 : ramp(-0.35, 0.15, x), age = x + late, e = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], a1 = unit([d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]), a2 = [d[1] * a1[2] - d[2] * a1[1], d[2] * a1[0] - d[0] * a1[2], d[0] * a1[1] - d[1] * a1[0]];
    // Yellow, then orange, then rust, then brown.
    let c = mix(C.bud_color, mix(C.flower_color, C.flower_color_2, hue), ramp(-0.3, 0.1, x));
    c = mix(mix(c, C.old_flower_color, ramp(...S.orange_at, age)), mix(C.rust_color, C.rust_color_2, hue), ramp(...S.rust_at, age));
    c = mix(mix(c, C.dry_flower_color, old ? 1 : ramp(...S.brown_at, age)), C.weathered_color, 0.3 * wear);
    const stalkC = mix(C.stem_color, C.dead_stem_color, old ? 1 : ramp(...S.stalk_dry, x)), r = P.ball_width_in * 0.5 * size * lerp(0.35, 1, bud) * lerp(1, S.dry_ball_size, old ? 1 : ramp(1.2, 2.4, age));
    // A ring of small leaves under the umbel.
    const lc = mix(mix(C.leaf_color, C.leaf_tip_color, 0.5), C.dead_stem_color, old ? 1 : ramp(...S.stalk_dry, x));
    for (let k = 0; k < P.bract_leaves; k++) leaf(b, p[0], p[1] - 0.05, p[2], { yaw: turn + (k / P.bract_leaves) * TAU, len: P.bract_length_in * bud * (old ? 0.7 : 1), width: P.bract_length_in * 0.42 * bud, rise: old ? 0.1 : 0.35, bend: 0.6, rows: 1, floor: 0.1, cell: LEAF }, () => lc, tone);
    for (let k = 0; k < n; k++) {
      const q = k ? Math.sqrt(k / n) : 0, t = turn + k * GOLDEN, sp = P.umbel_spread * q * lerp(0.5, 1, open), v = unit([0, 1, 2].map((j) => d[j] + (a1[j] * Math.cos(t) + a2[j] * Math.sin(t)) * sp)), L = P.ray_length_in * size * lerp(0.15, 1, open) * rng.uniform(0.85, 1.15), kt = tone * rng.uniform(0.88, 1.12), stay = rng.next();
      if (old && stay < wear * S.winter_ball_loss) continue;
      const end = p.map((s, j) => s + v[j] * L);
      if (k && open > 0.3) { const f = b.count(), w = P.stem_width_in * 0.4, sx = -Math.sin(t) * w, sz = Math.cos(t) * w; for (const o of [-1, 1]) b.vert(p[0] + sx * o, p[1], p[2] + sz * o, 0, 1, 0, stalkC, tone, SOLID, 0); b.vert(...end, 0, 1, 0, stalkC, tone, SOLID, 1); b.tri(f, f + 1, f + 2); }
      egg(b, end.map((s, j) => s - v[j] * r * 0.5), v, r * 1.75, r, P.ball_sides, 0.52, mix(c, stalkC, 0.45), c, kt, BALL);
    }
    heads.push(new THREE.Vector3(p[0] + d[0] * P.ray_length_in, p[1] + d[1] * P.ray_length_in, p[2] + d[2] * P.ray_length_in));
  });
}
