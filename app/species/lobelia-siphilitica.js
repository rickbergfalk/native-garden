// Lobelia siphilitica (great blue lobelia): a few stiff, unbranched, leafy stems over low rosettes. In late summer each
// stem ends in a long, dense spike of bright blue, two-lipped flowers, each one above a leafy bract. The flowers open
// from the bottom to the top, so green buds always stand above them. Then the spike turns to a ragged column of tan
// capsules, which stands through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A flower is 14 triangles: a tube with 4 sides, a lower lip with 3 painted lobes that hangs, and a small upper lip that
// stands. See ../corolla.js for its material.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { leafStage } from '../branching.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, clamp01, ease, flowerClock, leaf, leafMaterial, mix, ramp, rgb, scaled, step05, tube, yawDir } from '../daisy.js';
import { PLAIN, corollaMaterial, corollaTube, petal, tone } from '../corolla.js';

const TUBE = 0, LOWER = 1, UPPER = 2;
const lobe = (g, x0, y0, x1, y1, w) => { // A pointed lobe from (x0, y0) to its tip at (x1, y1).
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = (-dy / l) * w, ny = (dx / l) * w;
  g.beginPath(); g.moveTo(x0 - nx * 0.7, y0 - ny * 0.7); g.quadraticCurveTo(x0 + dx * 0.55 - nx * 1.5, y0 + dy * 0.55 - ny * 1.5, x1, y1); g.quadraticCurveTo(x0 + dx * 0.55 + nx * 1.5, y0 + dy * 0.55 + ny * 1.5, x0 + nx * 0.7, y0 + ny * 0.7); g.fill();
};
const PAINT = [
  (g, w, h) => { g.fillStyle = tone(0.86); g.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { g.fillStyle = tone(1, 0.3); g.fillRect(5 + i * 16, 0, 5, h); } }, // Pale stripes along the tube.
  (g, w, h) => { // The lower lip: 3 lobes that point down, and 2 white patches at the throat (y = 0).
    g.fillStyle = tone(0.9); g.fillRect(w * 0.22, 0, w * 0.56, h * 0.3);
    g.fillStyle = tone(0.86); for (const s of [-1, 1]) lobe(g, w * (0.5 + s * 0.17), h * 0.15, w * (0.5 + s * 0.42), h * 0.86, w * 0.15);
    g.fillStyle = tone(1); lobe(g, w * 0.5, h * 0.12, w * 0.5, h * 0.99, w * 0.17);
    g.strokeStyle = tone(0.62); g.lineWidth = 3; for (const s of [-1, 0, 1]) { g.beginPath(); g.moveTo(w * (0.5 + s * 0.17), h * 0.3); g.lineTo(w * (0.5 + s * 0.36), h * 0.7); g.stroke(); } // A dark line along each lobe.
    g.fillStyle = tone(1, 0.95); for (const s of [-1, 1]) { g.beginPath(); g.ellipse(w * (0.5 + s * 0.09), h * 0.17, w * 0.06, h * 0.13, 0, 0, TAU); g.fill(); }
  },
  (g, w, h) => { g.fillStyle = tone(0.92); g.fillRect(w * 0.25, 0, w * 0.5, h * 0.25); for (const s of [-1, 1]) lobe(g, w * (0.5 + s * 0.13), h * 0.1, w * (0.5 + s * 0.3), h * 0.98, w * 0.13); },
];

// Materials that every plant of this species shares, at every stage.
export const sharedLooks = (P) => ({ leafMat: leafMaterial(P), flowerMat: corollaMaterial(P, PAINT) });

// Leaf outlines, as a share of the full width along the length: a stem leaf without a stalk, and a rosette leaf on a stalk.
const BLADE = (s) => (s < 0.45 ? lerp(0.35, 1, ease(s / 0.45)) : Math.pow(Math.max(0, 1 - Math.pow((s - 0.45) / 0.55, 1.4)), 0.9) + 0.02);
const STALKED = (s) => (s < 0.2 ? 0.2 : s < 0.6 ? lerp(0.2, 1, ease((s - 0.2) / 0.4)) : Math.pow(Math.max(0, 1 - Math.pow((s - 0.6) / 0.4, 1.8)), 0.8) + 0.02);

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, { min: sLo, max: sHi } = plant.spread_in.value, prng = makeRng(seed * 19 + 7);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), R = Math.max(1.5, bell(prng, sLo, sHi) / 2 - P.rim_in), turned = prng.uniform(0, TAU), windward = yawDir(prng.uniform(0, TAU)).multiplyScalar(P.windward), hue = prng.next(), lush = prng.next();
  const blue = mix(rgb(P.flower_colors[0]), rgb(P.flower_colors[1]), hue), violet = rgb(P.tube_color), greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), clock = flowerClock(st) + (st.dead ? 0 : P.flower_lead); // flower_lead: the first flowers open while the stem still grows.
  const leaves = builder(4000), stems = builder(1500), flowers = builder(6000), marks = [];

  // One year's plant. old: the dead plant of December or of spring.
  function year(bloomYear, maturity, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, decay, wear }, aged = old ? 1 : st.fall, browned = old ? 1 : ramp(0.35, 1, st.fall);

    function blade(lr, shape, at, yaw, len0, share, rise0, own, rows, pale = 0) {
      const bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.35, 0.35), swing = lr.uniform(-0.25, 0.25), shade = lr.uniform(0.84, 1.13), { turn, brown, curl, when, gone } = leafStage(lr, st, S, how);
      if (own < 0.05 || (gone && !pale)) return;
      const len = len0 * lerp(0.3, 1, own) * lerp(1, 0.7, brown), wide = len0 * share * lerp(0.4, 1, own) * lerp(1, 0.5, brown);
      const c = scaled(mix(mix(mix(greenC, rgb(P.young_leaf_color), 0.7 * (1 - own) + pale), mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), when), turn * 0.85), mix(rgb(S.dead_leaf_color), rgb(S.old_stem_color), wear * 0.6), brown), shade);
      const droop = pale ? 0.25 : 1; // The dead bracts stay up, around the capsules.
      leaf(leaves, P, rows, shape, at, yaw, len, wide, lerp(lerp(80, rise0, own), rise0 - (75 + 30 * curl) * droop, brown), lerp(bend * own, 25, brown), roll * (1 + 2 * brown), swing, scaled(c, 0.86), scaled(c, 1.08));
    }

    // The low rosettes. They cover the base, and they are the whole plant before its first bloom.
    const n = Math.round(lerp(S.seedling_leaves, P.rosette_leaves, maturity));
    for (let i = 0; i < n; i++) {
      const lr = makeRng(seed * 401 + i), crown = i % P.crowns, ca = turned + crown * GOLDEN, cr = R * P.crown_share * Math.sqrt(crown / P.crowns) * maturity, late = lr.uniform(0, 0.35);
      if (decay > 0.2 + 0.6 * lr.next()) continue;
      blade(lr, STALKED, V(Math.cos(ca) * cr, 0.1, Math.sin(ca) * cr), turned + i * GOLDEN + crown, lr.uniform(...P.rosette_leaf_in) * lerp(S.young_leaf_size, 1, maturity), P.leaf_width_share * 0.95, lr.uniform(...P.rosette_rise_deg), old ? 1 : ramp(late, late + 0.65, st.leafGrow), 3);
    }

    for (let i = 0, most = stemCount(S.first_bloom_stems, P.stems, bloomYear, P.stem_years); i < most; i++) {
      const rng = makeRng(seed * 101 + i), far = Math.sqrt(i / P.stems), yaw = turned + i * GOLDEN + rng.uniform(-0.4, 0.4), h = H * (i ? rng.uniform(...P.stem_height_share) : 1) * (bloomYear === 1 ? S.first_bloom_height : 1), lean = R * far * rng.uniform(...P.reach_share) + rng.uniform(-0.6, 0.6), sway = rng.uniform(-1, 1) * P.stem_sway * h, falls = rng.next(), lag = i ? rng.uniform(...P.stem_lag) : 0, shade = rng.uniform(0.92, 1.08);
      if (decay > 0.15 + 0.6 * falls) continue; // The old stems break off one by one.
      const x = old ? 9 : clock - lag, g = old ? 1 : ease(ramp(-1, -0.2, x)), zone = P.spike_share * rng.uniform(0.85, 1.1), front = old ? 1 : clamp01(x / P.open_span), above = P.bud_crowding, place = (u) => (u < front ? u : front + (u - front) * above), stretch = place(1); // The buds above the last open flower (front) stand close together in a knob. The spike lengthens while its flowers open.
      const top = (1 - zone) * g + zone * stretch * g;
      if (top < 0.04) continue;
      const out = yawDir(yaw), side = V(-out.z, 0, out.x), tilt = rad((browned * 0.3 + wear * 0.7) * falls * S.old_stem_lean_deg + (old ? decay * 7 * falls : 0)), base = out.clone().multiplyScalar(R * P.crown_share * far);
      const line = (q) => { const o = lean * (0.4 * q + 0.6 * q * q), y = h * q; return base.clone().addScaledVector(out, o * Math.cos(tilt) + y * Math.sin(tilt)).addScaledVector(side, Math.sin(q * 3.4) * sway).addScaledVector(windward, h * q * q).setY(Math.max(0.05, y * Math.cos(tilt) - o * Math.sin(tilt))); };
      const color = (u) => scaled(mix(mix(mix(rgb(P.stem_color_base), rgb(P.stem_color_top), u * 2), rgb(S.dead_stem_color), browned), rgb(S.old_stem_color), wear), shade), w = P.stem_width_in / 2, pts = [], rr = [], cc = [];
      for (let j = 0; j <= 7; j++) { const u = j / 7; pts.push(line(u * top)); rr.push(w * lerp(1, 0.45, u)); cc.push(color(u)); }
      tube(stems, pts, rr, cc, 4);

      // Alternate leaves up to the spike, the largest ones low on the stem.
      const foot = (1 - zone) * g;
      for (let j = 0; j < P.stem_leaves; j++) {
        const lr = makeRng(seed * 307 + i * 53 + j), u = (j + lr.uniform(0.2, 0.8)) / P.stem_leaves, f = lerp(0.05, 1 - zone, u), own = old ? 1 : ramp(f - 0.04, f + 0.2, foot * 1.25);
        blade(lr, BLADE, line(Math.min(f, foot)), yaw + j * GOLDEN + lr.uniform(-0.3, 0.3), lerp(...P.leaf_length_in, u) * lr.uniform(0.88, 1.12), P.leaf_width_share, lerp(...P.leaf_rise_deg, u), own, P.leaf_rows);
      }

      // The spike: a spiral of bracts, each with one flower. u: 0 at its foot, 1 at its tip.
      const count = Math.round(P.flowers * lerp(0.6, 1, h / hi) * (bloomYear === 1 ? 0.75 : 1)), swell = old ? 1 : ramp(-0.8, -0.1, x);
      if (swell <= 0) continue;
      for (let j = 0; j < count; j++) {
        const r = makeRng(seed * 503 + i * 271 + j), u = (j + 0.5) / count, a = yaw + j * GOLDEN + r.uniform(-0.25, 0.25), q = foot + (top - foot) * (place(u) / stretch), p = line(q), o = yawDir(a), y = x - u * P.open_span - r.uniform(0, 0.08), life = P.flower_life * r.uniform(0.88, 1.12), size = r.uniform(0.88, 1.1) * lerp(1, 0.85, u), t = r.uniform(0.92, 1.08), near = ramp(1, 0.75, u);
        blade(r, BLADE, p, a, lerp(...P.bract_in, u) * lerp(0.45, 1, swell), P.leaf_width_share * 1.05, lerp(42, 66, u), 1, 2, 0.12 + 0.25 * u);
        const open = ramp(-0.05, 0.06, y), shrivel = Math.max(old ? 1 : ramp(life, life + 0.16, y), browned), color0 = ramp(-0.16, -0.02, y), from = p.addScaledVector(o, w);
        if (shrivel < 1) { // The flower, first as a bud that turns blue. Then it hangs, dry and small, and falls.
          const up = lerp(1.15, P.flower_rise, open), d = V(o.x * Math.cos(up), Math.sin(up), o.z * Math.cos(up)), k = size * lerp(1, 0.6, shrivel), L = P.tube_in * k * lerp(0.4 + 0.3 * swell, 1, Math.max(open, color0 * 0.8)), W = P.tube_width_in / 2 * k * lerp(0.75, 1, open);
          const c = scaled(mix(mix(rgb(P.bud_color), blue, color0), rgb(S.faded_flower_color), shrivel), t), deep = scaled(mix(c, violet, 0.75 * open * (1 - shrivel)), 0.95), inner = mix(c, violet, 0.4 * open * (1 - shrivel)), calyx = scaled(mix(rgb(P.bud_color), rgb(S.dry_capsule_color), browned), t);
          if (open < 0.3) corollaTube(flowers, from, d, [[0, W * 0.8, scaled(calyx, 0.72)], [L * 0.45, W * lerp(P.bud_plump, 1.05, color0), mix(calyx, c, 0.6)], [L * lerp(1.25, 1.05, color0), 0, scaled(mix(c, rgb(P.bud_tip_color), 0.6 * (1 - color0) * (1 - browned)), 1.05)]], 4, color0 > 0.5 ? TUBE : PLAIN, a);
          else {
            corollaTube(flowers, from, d, [[0, W * 0.75, mix(calyx, deep, 0.4)], [L, W, deep]], 4, TUBE, a);
            const m = from.clone().addScaledVector(d, L), s = V(-o.z, 0, o.x), lip = P.lip_in * k * lerp(0.5, 1, open), dn = lerp(P.lip_drop, 1.3, shrivel), n1 = V(o.x, 0.75, o.z);
            petal(flowers, [m.clone().addScaledVector(o, -W * 0.3), m.clone().addScaledVector(o, lip * 0.42).addScaledVector(UP, -lip * 0.12), m.clone().addScaledVector(o, lip * 0.62).addScaledVector(UP, -lip * dn)], s, [0.5, 0.56, 0.5].map((v) => v * P.lip_width_in * k * lerp(1, 0.6, shrivel)), n1, [inner, c, scaled(c, 1.1)], LOWER);
            petal(flowers, [m.clone().addScaledVector(UP, -W * 0.3), m.clone().addScaledVector(o, -lip * 0.05).addScaledVector(UP, lip * 0.75)], s, [0.36, 0.36].map((v) => v * P.lip_width_in * k), n1, [inner, inner], UPPER);
            if (open > 0.9 && shrivel < 0.2 && near > 0.5) marks.push({ p: m, score: m.z + m.x * 0.6 + o.z * 4 });
          }
        } else if (r.next() > (old ? S.capsule_loss * wear + decay * 0.5 : 0)) { // The capsule, with the long tips of the calyx.
          const dry = old ? 1 : Math.max(browned, ramp(life + 0.5, life + 1.1, y)), k = P.capsule_in * size, d = V(o.x * 0.75, 0.66, o.z * 0.75).normalize(), c = scaled(mix(mix(rgb(P.capsule_color), rgb(S.dry_capsule_color), dry), rgb(S.old_capsule_color), wear), t);
          corollaTube(flowers, from, d, [[0, k * 0.28, scaled(c, 0.85)], [k * 0.55, k * 0.5, c], [k * 1.25, k * 0.22, scaled(c, 1.15)]], 4, PLAIN, a);
        }
      }
    }
  }
  if (st.leafGrow > 0) year(st.bloomYear, step05(st.maturity), !!st.dead);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) year(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), flowers.mesh(looks.flowerMat)]) if (mesh) root.add(mesh);
  // The first head is the best open flower at the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.score - a.score).map((m) => m.p) };
}
