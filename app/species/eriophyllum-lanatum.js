// Eriophyllum lanatum (Oregon sunshine): a low, spreading mound of woolly, silver-gray, lobed leaves. In late spring and early summer gold
// daisies with about 8 broad rays cover it, each alone on a bare, woolly stalk. Then small, round, brown heads stay on thin stalks. The
// mound stays gray-green through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The mound and the stalks come from ../mat.js. This file paints the leaf and the flower, and draws the head. A flower is one painted fan
// with a small dome in the middle.

import * as THREE from 'three';
import { makeRng, lerp } from '../parts.js';
import { atlas, fineMaterial, disc, DISC, unit, mix, ramp, TAU } from '../carpet.js';
import { BLOOM, bead, buildMat } from '../mat.js';

const LEAF = [0, 0.33], FACE = [0.36, 0.88];

function texture(P) {
  const leafCell = (g, w, h) => { // A narrow middle with 2 or 3 blunt lobes on each side.
    const m = w / 2, lobe = (x, y, dx, dy, r) => { const l = Math.hypot(dx, dy), nx = (-dy / l) * r, ny = (dx / l) * r; g.beginPath(); g.moveTo(x - nx * 0.7, y - ny * 0.7); g.quadraticCurveTo(x + dx * 0.6 - nx * 1.3, y + dy * 0.6 - ny * 1.3, x + dx, y + dy); g.quadraticCurveTo(x + dx * 0.6 + nx * 1.3, y + dy * 0.6 + ny * 1.3, x + nx * 0.7, y + ny * 0.7); g.closePath(); g.fill(); };
    g.fillStyle = 'rgb(222,222,222)';
    for (const s of [-1, 1]) for (const [y, dx, dy] of [[0.36, 0.34, 0.16], [0.52, 0.45, 0.2], [0.68, 0.36, 0.19]]) lobe(m, h * y, s * w * dx, h * dy, w * 0.1);
    lobe(m, 0, 0, h * 0.72, w * 0.07); g.fillStyle = 'rgb(236,236,236)'; lobe(m, h * 0.5, 0, h * 0.49, w * 0.12);
    g.strokeStyle = 'rgb(255,255,255)'; g.lineWidth = w * 0.03; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.9); g.stroke();
  };
  const face = (g, w, h) => {
    g.save(); g.translate(w / 2, h / 2); g.scale(w * DISC, h * DISC);
    for (let i = 0; i < P.rays; i++) { // Broad, blunt rays with two folds.
      g.save(); g.rotate((i / P.rays) * TAU); const k = Math.PI / P.rays;
      g.fillStyle = i % 2 ? 'rgb(255,250,235)' : 'rgb(236,232,216)'; g.beginPath(); g.moveTo(0.1, -0.02); g.bezierCurveTo(0.2, -k * 0.3, 0.4, -k * 0.44, 0.48, -k * 0.2); g.lineTo(0.5, 0); g.lineTo(0.48, k * 0.2); g.bezierCurveTo(0.4, k * 0.44, 0.2, k * 0.3, 0.1, 0.02); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(190,150,90,0.55)'; g.lineWidth = 0.008; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0.14, 0); g.lineTo(0.46, s * k * 0.13); g.stroke(); } g.restore();
    }
    g.fillStyle = 'rgb(250,214,150)'; g.beginPath(); g.arc(0, 0, 0.15, 0, TAU); g.fill(); g.restore();
  };
  return atlas(768, 384, [[...LEAF, leafCell, 226], [...FACE, face, 245]]);
}

export const sharedLooks = (P) => ({ mat: fineMaterial(texture(P), P.glow, 'oregonsun') });

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  const S = P.season;
  looks = looks || sharedLooks(P);
  return buildMat(P, plant, seed, looks.mat, st, LEAF, ({ b, C, p, d, x, bud, old, wear, rng, tone, hue, heads }) => {
    const size = rng.uniform(0.86, 1.12), turn = rng.uniform(0, TAU), life = P.flower_life * rng.uniform(0.8, 1.2), jx = rng.uniform(-0.35, 0.35), jz = rng.uniform(-0.15, 0.55), stay = rng.next();
    if (bud <= 0 || (old && stay < wear * S.winter_head_loss)) return;
    const wither = old ? 1 : ramp(life, life + 0.12, x), open = ramp(-0.08, 0.05, x) * (1 - wither), dry = old ? 1 : ramp(life + 0.15, life + 0.9, x), A = unit([d[0] + jx * open, d[1] + 0.4, d[2] + jz * open]), w = P.flower_width_in * size, r = P.bud_width_in * 0.5 * size * lerp(0.4, 1, bud) * lerp(1, 1.12, dry);
    const wool = mix(C.bud_color, mix(C.dry_head_color, C.weathered_color, 0.4 * wear), dry), top = mix(mix(wool, C.disk_color, Math.max(open, ramp(-0.15, 0, x) * (1 - dry))), C.dry_head_color, dry);
    bead(b, p.map((v, q) => v - A[q] * r * 0.8), A, r * lerp(1.9, 1.75, open), r * lerp(1, 0.8, open), P.dome_sides, mix(wool, C.stem_color, 0.3 * (1 - dry)), top, tone);
    if (open > 0.03) {
      const gold = mix(C.flower_color, C.flower_color_2, hue);
      disc(b, p.map((v, q) => v + A[q] * r * 0.15), A, w * lerp(0.45, 1, open), { cell: FACE, sides: P.face_sides, cup: lerp(0.5, 0.05, open) + 0.05 * jx, turn, light: 0.6 }, mix(gold, C.disk_color, 0.4), gold, tone);
      heads.push(new THREE.Vector3(...p));
    } else if (!heads.length) heads.push(new THREE.Vector3(...p));
  });
}
