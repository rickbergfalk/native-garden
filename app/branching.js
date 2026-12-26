// A stem that branches twice, for bushy plants with a head at the end of each branch: rudbeckia-triloba.js,
// bidens-polylepis.js and boltonia-asteroides.js. This file makes the lines and the wood. The species module draws
// the leaves and the heads through two callbacks. Units are inches; +Y is up.
//
// Growth shows more of fixed lines: a stem, a branch or a twig does not stretch, so nothing slides. Each part has its
// own random sequence, so a plant keeps its shape at every stage.

import { makeRng, rad, lerp } from './parts.js';
import { GOLDEN, TAU, V, clamp01, ease, ramp, tube, yawDir } from './daisy.js';

// A direction at `deg` from straight up, toward the yaw a.
const rising = (a, deg) => { const s = Math.sin(rad(deg)); return V(Math.cos(a) * s, Math.cos(rad(deg)), Math.sin(a) * s); };

// Look values (P): nodes, leaf_zone [from, to] (shares of the stem), pairs (true: leaves and branches in pairs),
// branches (count per stem), branch_zone, branch_length [low, high] (shares of the height), branch_angle_deg
// [[at its base], [at its tip]], branch_lag, twigs, twig_zone, twig_length_in, twig_angle_deg, twig_lag, latest,
// branch_leaves, stem_width_in, stem_sway, main_share (the length of the main stem).
// Optional, to spread the heads over the whole plant: branch_length can have 3 values [low, middle, high], for a round
// outline. low_spread_deg: the lowest branches lean out this much more, so their heads stay low. branch_uneven (0..1):
// branches of different lengths, angles and places, for a plant that shows its bare frame in winter.
//
// o: { P, stems (a builder), seed, id, base, height, yaw, leanDeg, grown (0..1), x (the flower clock), color(u), size
//   (0..1, fewer branches on a small plant), leaf(id, at, yaw, u, own, level), tip(id, at, direction, outward, x, level, grown) }
// u: 0 at the ground, 1 at the top. own: how far the leaf has grown. level: 0 the stem, 1 a branch, 2 a twig.
export function branchedStem(o) {
  const { P, stems, seed, id, base, height, yaw, leanDeg, grown: g, x, color, size = 1 } = o;
  const rng = makeRng(seed * 431 + id * 17), len = height * P.main_share, a = rad(leanDeg), out = yawDir(yaw), side = V(-out.z, 0, out.x), s1 = rng.uniform(-1, 1) * P.stem_sway * len, wave = rng.uniform(0, TAU), turn = rng.uniform(0, TAU), w = P.stem_width_in / 2;
  const main = (q) => base.clone().addScaledVector(out, Math.sin(a) * len * (0.45 * q + 0.55 * q * q)).addScaledVector(side, s1 * (Math.sin(wave + q * 4.2) - Math.sin(wave))).setY(base.y + Math.cos(a) * len * q);
  const line = (at, gr, rows, r0, r1, u0, u1, sides) => { const pts = []; for (let j = 0; j < rows; j++) pts.push(at((gr * j) / (rows - 1))); tube(stems, pts, pts.map((_, j) => lerp(r0, r1, (gr * j) / (rows - 1))), pts.map((_, j) => color(lerp(u0, u1, j / (rows - 1)))), sides); };
  line(main, g, P.stem_rows, w * lerp(0.55, 1, g), w * 0.45, 0, 0.8, 4);

  // The yaw of node j. In pairs, each pair stands across the one below.
  const nodeYaw = (j, s) => (P.pairs ? turn + j * (Math.PI / 2 + 0.15) + s * Math.PI : turn + j * GOLDEN), each = P.pairs ? 2 : 1;
  for (let j = 0; j < P.nodes; j++) for (let s = 0; s < each; s++) {
    const lr = makeRng(seed * 733 + id * 97 + j * 2 + s), f = lerp(...P.leaf_zone, (j + (P.pairs ? 0.5 : lr.uniform(0.2, 0.8))) / P.nodes), own = ramp(0, 0.16, g - f + (g >= 1 ? 0.16 : 0.05));
    if (own > 0) o.leaf(id * 4096 + j * 2 + s, main(Math.min(f, g)), nodeYaw(j, s) + lr.uniform(-0.35, 0.35), f, own, 0);
  }

  // One branch or twig: a curve that turns up. u: how high its tip is, for color and leaf size.
  function shoot(bid, level, p0, yawB, L, a0, a1, gr, lag, u, veer = 0) {
    if (gr <= 0.05) return;
    const br = makeRng(seed * 977 + bid * 29), twist = br.uniform(-0.5, 0.5) + veer, p1 = p0.clone().addScaledVector(rising(yawB, a0), L / 2), p2 = p1.clone().addScaledVector(rising(yawB + twist, a1), L / 2);
    const at = (q) => V(0, 0, 0).addScaledVector(p0, (1 - q) * (1 - q)).addScaledVector(p1, 2 * q * (1 - q)).addScaledVector(p2, q * q), r = w * (level === 1 ? 0.55 : 0.36);
    line(at, gr, level === 1 ? P.branch_rows : P.twig_rows, r, r * 0.7, level === 1 ? 0.6 : 0.8, 1, 3);
    const nl = level === 1 ? P.branch_leaves : P.twig_leaves;
    for (let j = 0; j < nl; j++) {
      const lr = makeRng(seed * 811 + bid * 53 + j), f = (j + lr.uniform(0.2, 0.7)) / nl, own = ramp(0, 0.25, gr - f + (gr >= 1 ? 0.25 : 0));
      if (own > 0) o.leaf(bid * 8 + j + 1e6, at(f * 0.85), yawB + (P.pairs ? Math.PI / 2 + (j % 2) * Math.PI : (j % 2 ? 1 : -1) * 1.1) + lr.uniform(-0.5, 0.5), u, own, level);
    }
    const dir = at(gr).sub(at(gr - 0.05)).normalize();
    o.tip(bid, at(gr), dir, yawDir(yawB + twist), x - lag, level, gr);
    if (level > 1) return;
    const nt = Math.round(lerp(...P.twigs, br.next()) * lerp(0.6, 1, size));
    for (let q = 0; q < nt; q++) {
      const tr = makeRng(seed * 1201 + bid * 31 + q), f = lerp(...P.twig_zone, (q + tr.uniform(0.1, 0.9)) / nt), late = Math.min(P.latest, lag + tr.uniform(...P.twig_lag)), yawT = yawB + (q % 2 ? 1 : -1) * tr.uniform(0.6, 1.5), Lt = tr.uniform(...P.twig_length_in) * lerp(1.15, 0.8, f);
      shoot(bid * 16 + q + 1, 2, at(f), yawT, Lt, tr.uniform(...P.twig_angle_deg), tr.uniform(...P.twig_angle_deg) * 0.45, ease(ramp(f * 0.6, f * 0.6 + 0.4, gr)) * lerp(0.45, 1, ramp(-0.5, 0, x - late)), late, u);
    }
  }
  if (g > 0.8) o.tip(id * 16, main(g), main(g).sub(main(g - 0.04)).normalize(), out, x, 0, g);
  const nb = Math.round(P.branches * size);
  for (let i = 0; i < nb; i++) {
    const br = makeRng(seed * 557 + id * 71 + i), v = P.pairs ? (Math.floor(i / 2) + 0.5) / Math.ceil(nb / 2) : (i + br.uniform(0, 0.8)) / nb, f = lerp(...P.branch_zone, clamp01(v));
    const BL = P.branch_length, wild = P.branch_uneven ?? 0, wr = makeRng(seed * 389 + id * 43 + i), low = (P.low_spread_deg ?? 0) * (1 - v), [w1, w2, w3, w4, w5] = [0, 0, 0, 0, 0].map(() => wild * wr.uniform(-1, 1)), at = f + w1 * 0.05;
    const L = height * (BL.length > 2 ? (v < 0.5 ? lerp(BL[0], BL[1], ease(v * 2)) : lerp(BL[1], BL[2], (v * 2 - 1) ** 2)) : lerp(...BL, v)) * br.uniform(0.78, 1.15) * (1 + w2 * 0.38), lag = lerp(...P.branch_lag, 0.55 * br.next() + 0.45 * (1 - v)), [A0, A1] = P.branch_angle_deg;
    shoot((id + 1) * 64 + i, 1, main(at), P.pairs ? nodeYaw(Math.floor(i / 2), i % 2) + br.uniform(-0.35, 0.35) : turn + 1 + i * GOLDEN, L, br.uniform(...A0) + low * 0.5 + w3 * 14, br.uniform(...A1) + low + w4 * 24, ease(ramp(f * 0.7, f * 0.7 + 0.35, g)), lag, f, w5);
  }
}

// How far one leaf is in fall. Leaves turn and then dry one after the other. gone: it has dropped.
export function leafStage(lr, st, S, { old, decay, wear }) {
  const when = lr.next(), keep = lr.next(), curl = lr.uniform(0.5, 1.2), turn = old ? 1 : ramp(when * 0.4, when * 0.4 + 0.3, st.fall), brown = old ? 1 : ramp(0.4 + when * 0.3, 0.7 + when * 0.3, st.fall);
  return { turn, brown, curl, when, gone: brown > 0.95 && keep > S.dead_leaf_keep * (1 - 0.7 * wear) * (1 - decay) };
}
