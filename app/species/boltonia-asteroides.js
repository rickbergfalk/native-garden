// Boltonia asteroides (false aster): tall, slender stems with narrow, smooth, gray-green leaves that point up. The upper
// half of each stem opens into a wide, airy spray of thin branches. From late August hundreds of small white daisies with
// yellow centers make a loose cloud. Then round tan buttons stand on fine, pale, forked twigs through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
// The leaves come from ../daisy.js and the branches from ../branching.js. Each head is one card of 4 triangles with a
// painted picture, and its material comes from symphyotrichum-oblongifolium.js.
// symphyotrichum-laeve.js uses this code too. Its look file sets leaf_clasp (a broad leaf base), basal_leaves (a low rosette;
// basal_late: how much later it withers),
// and seed_ball: false (spiky buds, and fluff in place of buttons). symphyotrichum-sericeum.js uses it too, with few, large heads.
// symphyotrichum-oolentangiense.js uses it too. Its look file sets leaf_arrow: { stalk, width, to }: the rosette and the stem leaves
// below the height `to` (a share of the stem) are arrow-shaped, on a stalk that is this share of their length.
// spread_in in the look file is an estimate for a plant whose data has no spread.

import * as THREE from 'three';
import { makeRng, bell, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { branchedStem, leafStage } from '../branching.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, ease, flowerClock, leaf, leafMaterial, leafPoint, mix, ramp, rgb, scaled, step05, tube } from '../daisy.js';
import { BUD, DAISY, FLUFF as BALL, OLD, head as card, moundMaterial } from './symphyotrichum-oblongifolium.js';

export const sharedLooks = (P) => ({ leafMat: leafMaterial(P), headMat: moundMaterial(P) });

const LANCE = (s) => (s < 0.45 ? lerp(0.25, 1, ease(s / 0.45)) : Math.pow(Math.max(0, 1 - (s - 0.45) / 0.55), 0.8) + 0.03);

// A leaf that is broad at its base, where it hugs the stem.
const CLASP = (s) => (s < 0.35 ? lerp(0.62, 1, ease(s / 0.35)) : Math.pow(Math.max(0, 1 - (s - 0.35) / 0.65), 0.62) + 0.02);

// The blade of an arrow-shaped leaf: broad near its base. arrow() sets it on a thin stalk.
const ARROW = (s) => (s < 0.33 ? lerp(0.6, 1, s / 0.33) : Math.pow(Math.max(0, 1 - (s - 0.33) / 0.67), 0.7) + 0.02);
function arrow(b, P, at, yaw, len, width, rise, bend, roll, swing, c0, c1, share) {
  const long = len * share;
  leaf(b, P, 1, () => 1, at, yaw, long, P.leaf_arrow.stalk_width_in, rise, 0, 0, 0, c0, c0);
  leaf(b, P, 3, ARROW, leafPoint(at, yaw, long, rise, 0, 1), yaw, len - long, width, rise - 14, bend + 12, roll, swing, c0, c1);
}

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, outline = P.leaf_clasp ? CLASP : LANCE;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in?.value || P.spread_in, prng = makeRng(seed * 29 + 7);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), R = bell(prng, spread.min, spread.max) / 2, lilac = Math.max(0, prng.uniform(-1.5, 1)), lush = prng.next(), turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU);
  const white = mix(rgb(P.ray_color), rgb(P.ray_tint), lilac), greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), clock = flowerClock(st);
  const leaves = builder(4000), stems = builder(9000), cards = builder(6000), marks = [];

  function clump(bloomYear, maturity, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, decay, wear }, n = bloomYear ? stemCount(S.first_bloom_stems, P.stems, bloomYear) : S.seedling_shoots, size = bloomYear === 1 ? S.first_bloom_size : 1;
    for (let i = 0; i < n; i++) {
      // Each stem keeps its place on a spiral, so the clump grows outward.
      const rng = makeRng(seed * 101 + i), f = Math.sqrt((i + 0.3) / P.stems), phi = turned + i * GOLDEN, r = R * P.crown_share * f, falls = rng.next(), shade = rng.uniform(0.9, 1.1), lag = i ? rng.uniform(...P.stem_lag) : 0, high = rng.uniform(P.stem_height_share, 1) * (1 - P.edge_drop * f * f), lean = rng.uniform(...P.stem_lean_deg), yaw = phi + rng.uniform(-0.7, 0.7);
      if (decay > 0.1 + 0.6 * falls) continue; // The old stems break off one by one.
      const tall = bloomYear ? 1 : S.seedling_height * lerp(0.6, 1, maturity), early = ease(st.leafGrow) * S.spring_height, g = !bloomYear ? (old ? 1 : st.leafGrow) * tall : old ? 1 : Math.max(early, lerp(S.spring_height, 1, ease(st.stemGrow)) * ramp(0, 0.6, st.leafGrow)), dry = old ? 1 : ramp(0.4, 1, st.fall);
      // A low rosette. Its leaves wither while the stems bloom, and new ones do not come.
      for (let j = 0; j < (P.basal_leaves ?? 0); j++) {
        const lr = makeRng(seed * 613 + i * 37 + j), when = lr.next(), len = lr.uniform(...P.basal_leaf_in) * (bloomYear ? 1 : lerp(0.6, 1, maturity)), own = old ? 0 : ease(ramp(when * 0.3, when * 0.3 + 0.7, st.leafGrow)), brown = bloomYear ? ramp(when * 0.7 - 0.5 + (P.basal_late ?? 0), when * 0.7 - 0.1 + (P.basal_late ?? 0), clock) : ramp(0.4 + when * 0.3, 0.7 + when * 0.3, st.fall), t = lr.uniform(0.86, 1.12);
        if (own < 0.05 || brown > 0.95) continue;
        const c = scaled(mix(mix(youngC, greenC, own), rgb(S.dead_leaf_color), brown), t);
        const low = [V(Math.cos(phi) * r, 0.1, Math.sin(phi) * r), phi + j * GOLDEN + lr.uniform(-0.4, 0.4), len * lerp(0.3, 1, own), len * P.basal_leaf_width * lerp(1, 0.5, brown), lerp(70, lr.uniform(18, 52), own) - 25 * brown, lr.uniform(10, 40), lr.uniform(-0.4, 0.4), lr.uniform(-0.3, 0.3), scaled(c, 0.84), scaled(c, 1.08)];
        if (P.leaf_arrow) arrow(leaves, P, ...low, P.leaf_arrow.stalk);
        else leaf(leaves, P, 3, LANCE, ...low);
      }
      const base = scaled(mix(mix(rgb(P.stem_color_base), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear), shade), top = scaled(mix(mix(rgb(P.stem_color_top), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear), shade), color = (u) => mix(base, top, u);
      if (g < 0.02) continue;
      branchedStem({ P, stems, seed, id: i, base: V(Math.cos(phi) * r, 0, Math.sin(phi) * r), height: H * high * (bloomYear === 1 ? S.first_bloom_height : 1), yaw: i ? yaw : windward, leanDeg: lean + f * P.edge_lean_deg + (dry * 0.3 + wear * 0.7) * falls * S.old_stem_lean_deg, grown: g, x: old ? 9 : clock - lag, size, color,
        leaf(id, at, leafYaw, u, own, level) {
          const lr = makeRng(seed * 919 + id * 3), len0 = level ? lr.uniform(...P.branch_leaf_in) : lr.uniform(...P.leaf_length_in) * lerp(...P.leaf_size, u), rise = lr.uniform(...P.leaf_rise_deg), bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.4, 0.4), swing = lr.uniform(-0.3, 0.3), tone = lr.uniform(0.84, 1.14), { turn, brown, curl, when, gone } = leafStage(lr, st, S, how);
          if (gone) return;
          const len = len0 * lerp(0.3, 1, own) * lerp(1, 0.7, brown), c = scaled(mix(mix(mix(greenC, youngC, 0.2 * u + 0.6 * (1 - own)), rgb(when < 0.6 ? S.fall_leaf_color : S.fall_leaf_color_2), turn * 0.85), rgb(S.dead_leaf_color), brown), tone);
          if (P.leaf_arrow && !level && u < P.leaf_arrow.to) return arrow(leaves, P, at, leafYaw, len, len * P.leaf_arrow.width * lerp(1, 0.6, brown), lerp(lerp(80, rise, own), -20 - 40 * curl, brown), lerp(bend * own, 40 * curl, brown), roll * (1 + 2 * brown), swing + curl * brown, scaled(c, 0.86), scaled(c, 1.1), P.leaf_arrow.stalk * 0.75);
          leaf(leaves, P, level ? 2 : 3, outline, at, leafYaw, len, len * P.leaf_width_share * lerp(1, 0.6, brown), lerp(lerp(80, rise, own), -20 - 40 * curl, brown), lerp(bend * own, 40 * curl, brown), roll * (1 + 2 * brown), swing + curl * brown, scaled(c, 0.86), scaled(c, 1.1));
        },
        // Each branch and twig ends in a loose group of heads on short stalks.
        tip(id, end, dir, outward, x, level) {
          const gr = makeRng(seed * 601 + id), m = Math.round(gr.uniform(...P.group)), side = V(-outward.z, 0, outward.x);
          for (let j = 0; j < m; j++) {
            const hr = makeRng(seed * 499 + id * 11 + j), a = j * GOLDEN + hr.uniform(-0.4, 0.4), wide = j ? hr.uniform(0.5, 1) : 0.15, y = x - (j ? hr.uniform(...P.group_lag) : 0), k = hr.uniform(0.85, 1.14), jx = hr.uniform(-0.4, 0.4), jz = hr.uniform(-0.4, 0.4), lose = hr.next(), lose2 = (lose * 7.3) % 1, tone = hr.uniform(0.93, 1.05), life = P.flower_life * hr.uniform(0.85, 1.15), long = hr.uniform(...P.stalk_in), spin = hr.uniform(0, 1.6), bud = ramp(-0.7, -0.1, y);
            if (bud <= 0 || lose < wear * S.winter_head_loss + decay * 0.8) continue;
            const way = dir.clone().multiplyScalar(0.7).addScaledVector(UP, 0.4).addScaledVector(outward, Math.cos(a) * wide).addScaledVector(side, Math.sin(a) * wide).normalize(), at = end.clone().addScaledVector(way, long * lerp(0.4, 1, bud));
            if (P.stalk_point) { // A stalk of 3 triangles that ends in a point.
              const w = P.stalk_width_in * 0.6, first = stems.count();
              for (let s = 0; s < 3; s++) { const q = s * 2.094, nx = Math.cos(q), nz = Math.sin(q); stems.vert(end.x + nx * w, end.y, end.z + nz * w, nx, 0.2, nz, top, 0, 0); }
              stems.vert(at.x, at.y, at.z, way.x, way.y, way.z, top, 0, 0);
              for (let s = 0; s < 3; s++) stems.tri(first + ((s + 1) % 3), first + s, first + 3);
            } else tube(stems, [end, at], [P.stalk_width_in / 2, P.stalk_width_in / 2.4], [top, top], 3);
            const face = way.clone().addScaledVector(UP, P.face_up ?? 0.35).addScaledVector(outward, P.face_out ?? 0); face.x += jx; face.z += jz; face.normalize();
            const light = face.clone().multiplyScalar(0.55).addScaledVector(UP, 0.6).normalize(), open = ramp(-0.1, 0.05, y), aged = y > life * 0.62, fade = ramp(life, life + 0.12, y), dryH = old ? 1 : ramp(life + 0.35, life + 1.0, y);
            if (open > 0.05 && fade < 0.9) {
              const Rr = P.head_width_in * 0.5 * k * lerp(0.45, 1, open) * lerp(1, 0.65, fade), c = scaled(mix(white, rgb(S.faded_ray_color), fade), tone);
              // The rays rise in a new flower, lie flat, and then fold down. The middle stays on the end of the stalk.
              const raise = -Rr * lerp(0.8, 0.12, open) + Rr * 0.4 * fade;
              card(cards, at.clone().addScaledVector(face, 0.03 - raise), face, light, Rr * 1.12, raise, spin, aged ? OLD : DAISY, scaled(c, 0.93), c);
            } else { // A round bud, a yellow-green button without rays, or a dry seed head.
              const spent = fade >= 0.9, R1 = P.button_in * 0.5 * k * (spent ? lerp(1, S.seed_head_size, dryH) : lerp(0.5, 0.9, bud)), c = spent ? mix(rgb(P.button_color), mix(rgb(S.seed_head_color), rgb(S.old_head_color), wear), dryH) : rgb(P.bud_color);
              const fluffy = !P.seed_ball && spent && dryH > 0.35 && lose2 >= wear * S.fluff_loss, star = !P.seed_ball && !fluffy;
              card(cards, at, face, light, R1 * (fluffy ? S.fluff_size : 1.08), R1 * 0.8, spin, star ? BUD : BALL, scaled(spent ? (star && wear ? rgb(S.bare_head_color) : c) : mix(c, rgb(P.bud_tip_color), ramp(-0.5, -0.1, y)), tone), scaled(c, tone * 0.8));
            }
            if (level && !j) marks.push({ p: at, score: at.z * 0.9 + at.x * 0.5 + at.y * 0.3 + face.z * 10 + (open > 0.5 && fade < 0.1 ? 20 : 0) });
          }
        } });
    }
  }
  if (st.leafGrow > 0) clump(st.bloomYear, step05(st.maturity), !!st.dead);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) clump(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  marks.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), cards.mesh(looks.headMat)]) if (mesh) root.add(mesh);
  return { root, heads: marks.map((s) => s.p) };
}
