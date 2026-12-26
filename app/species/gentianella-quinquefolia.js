// Gentianella quinquefolia (stiff gentian): a small, upright plant with one square, red stem and crossed pairs of pointed
// leaves without stalks. In September a tight group of narrow, closed, lilac-blue tubes stands at the top of the stem,
// at the end of each branch and in the upper leaf axils. In October the leaves turn bronze and purple, and then the
// whole plant dries almost black and stands through winter, while it fades to brown.
// It is an annual or a biennial. The first year is a low rosette. After that the garden keeps one flowering plant on
// the spot each year, as if it seeded itself there (an estimate). So its size does not grow with st.bloomYear.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The lines come from ../branching.js, and the material of the tubes from ../corolla.js.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { branchedStem, leafStage } from '../branching.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, clamp01, ease, flowerClock, leaf, leafMaterial, mix, ramp, rgb, scaled, tube, yawDir } from '../daisy.js';
import { corollaMaterial, corollaTube, tone } from '../corolla.js';

const TUBE = 0;
// One tube all the way round, 5 petals: soft veins, and 5 pointed lobes at the tip (v = 1), cut out by alpha.
const PAINT = [(g, w, h) => {
  const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, tone(1)); f.addColorStop(0.3, tone(1, 0.35)); f.addColorStop(0.6, tone(0.97, 0.08)); f.addColorStop(1, tone(0.86));
  for (let i = 0; i < 5; i++) {
    const x = ((i + 0.5) * w) / 5, half = w / 10;
    g.fillStyle = f; g.beginPath(); g.moveTo(x - half - 1, 0); g.lineTo(x - half - 1, h * 0.74); g.quadraticCurveTo(x - half * 0.7, h * 0.92, x, h); g.quadraticCurveTo(x + half * 0.7, h * 0.92, x + half + 1, h * 0.74); g.lineTo(x + half + 1, 0); g.fill();
    g.fillStyle = tone(1, 0.3); g.fillRect(x - 2, h * 0.45, 4, h * 0.45); // A pale line along the middle of each petal.
    g.fillStyle = tone(0.74); g.fillRect(x + half - 1.5, h * 0.4, 3, h * 0.36); // The fold between two petals.
  }
}];

// Materials that every plant of this species shares, at every stage.
export const sharedLooks = (P) => ({ leafMat: leafMaterial(P), flowerMat: corollaMaterial(P, PAINT) });

// The outline of a leaf: broad and almost heart-shaped at its foot, with a long, sharp point.
const HEART = (s) => (s < 0.28 ? lerp(0.62, 1, ease(s / 0.28)) : Math.pow(Math.max(0, 1 - (s - 0.28) / 0.72), 0.95) + 0.01);
const SPOON = (s) => (s < 0.6 ? lerp(0.3, 1, ease(s / 0.6)) : Math.pow(Math.max(0, 1 - Math.pow((s - 0.6) / 0.4, 1.6)), 0.8) + 0.02);

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, prng = makeRng(seed * 29 + 3);
  const lift = bell(prng, ...P.height_range), H = lerp(lo, hi, lift), turned = prng.uniform(0, TAU), hue = prng.next(), lush = prng.next(), yaw = prng.uniform(0, TAU), lean = prng.uniform(...P.stem_lean_deg), falls = prng.next();
  const lilac = mix(rgb(P.flower_colors[0]), rgb(P.flower_colors[1]), hue), greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush);
  const leaves = builder(3000), stems = builder(2000), flowers = builder(6000), marks = [];

  // One year's plant. flowering: false for the rosette of the first year. old: the dead plant of December or of spring.
  function year(flowering, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, decay, wear }, browned = old ? 1 : ramp(0.45, 1, st.fall), x = old ? 9 : flowerClock(st);

    function blade(id, shape, at, phi, len0, share, rise0, own) {
      const lr = makeRng(seed * 907 + id), bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.25, 0.25), swing = lr.uniform(-0.15, 0.15), shade = lr.uniform(0.86, 1.12), size = lr.uniform(0.88, 1.12), { turn, brown, curl, when, gone } = leafStage(lr, st, S, how);
      if (own < 0.05 || gone) return;
      const len = len0 * size * lerp(0.35, 1, own) * lerp(1, 0.7, brown), wide = len0 * size * share * lerp(0.45, 1, own) * lerp(1, 0.55, brown);
      const c = scaled(mix(mix(mix(greenC, rgb(P.young_leaf_color), 0.7 * (1 - own)), mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), when), turn * 0.9), mix(rgb(S.dead_leaf_color), rgb(S.old_leaf_color), wear), brown), shade);
      leaf(leaves, P, P.leaf_rows, shape, at, phi, len, wide, lerp(lerp(80, rise0, own), -30 - 45 * curl, brown), lerp(bend * own, 30, brown), roll * (1 + 2 * brown), swing, scaled(c, 0.88), scaled(mix(c, rgb(P.leaf_tip_color), 0.3 * (1 - brown)), 1.05));
    }

    // The low leaves: a small rosette, which the stem outgrows.
    const n = flowering ? P.rosette_leaves : S.seedling_leaves;
    if (decay < 0.5) for (let i = 0; i < n; i++) {
      const late = (i / n) * 0.4;
      blade(i, SPOON, V(0, 0.1, 0), turned + (i % 2) * Math.PI + Math.floor(i / 2) * (Math.PI / 2 + 0.2), P.rosette_leaf_in * (flowering ? 1 : S.young_leaf_size), 0.42, lerp(12, 42, i / n), old ? 1 : ramp(late, late + 0.6, st.leafGrow));
    }
    if (!flowering) return;
    const g = old ? 1 : ease(clamp01(st.stemGrow)) * 0.96 + 0.04 * ramp(0.5, 1, st.stemGrow);
    if (g < 0.03 || decay > 0.35 + 0.5 * falls) return;
    const color = (u) => scaled(mix(mix(mix(rgb(P.stem_color_base), rgb(P.stem_color_top), u), rgb(S.dead_stem_color), browned), rgb(S.old_stem_color), wear), 1);

    branchedStem({
      P, stems, seed, id: 0, base: V(0, 0, 0), height: H, yaw, leanDeg: lean + (browned * 0.2 + wear * 0.8) * falls * S.old_stem_lean_deg + decay * 12, grown: g, x, color, size: lerp(P.small_plant, 1, clamp01((lift - P.height_range[0]) / (P.height_range[1] - P.height_range[0]))),
      leaf(id, at, phi, u, own, level) {
        blade(id + 100, HEART, at, phi, lerp(...P.leaf_length_in, u) * [1, 0.62, 0.45][level], P.leaf_width_share, lerp(...P.leaf_rise_deg, u), own);
        // A small group of flowers in the axil of the leaf, on the stem and on some branches.
        const r = makeRng(seed * 1319 + id * 7), share = level ? P.axil_share_branch : ramp(P.axil_from, P.axil_from + 0.2, u);
        if (own > 0.5 && r.next() < share) group(id + 7e6, at.clone().addScaledVector(yawDir(phi), 0.16), yawDir(phi).multiplyScalar(0.7).add(UP).normalize(), x - 0.08 - r.next() * 0.16, P.axil_cluster, 0);
      },
      tip(id, at, dir, outward, y, level) { group(id, at, dir, y, P.cluster[level], level > 1 ? 0.8 : 1); },
    });

    // A group of flowers at the end of the stem, a branch or a twig, or in a leaf axil. bracts: the size of the 2 leaves under it.
    function group(id, at, dir, y, numbers, bracts) {
      const swell = old ? 1 : ramp(-0.55, -0.02, y);
      if (swell <= 0) return;
      // A pair of small leaves under the group.
      if (bracts) for (const e of [0, 1]) blade(id * 2 + e + 3e6, HEART, at, id * 1.7 + e * Math.PI, P.bract_in * bracts, P.leaf_width_share, 34, swell);
      const r = makeRng(seed * 1709 + id * 13), count = Math.round(r.uniform(...numbers)), turn = r.uniform(0, TAU);
      for (let i = 0; i < count; i++) {
        const f = makeRng(seed * 2111 + id * 61 + i), ring = i ? 1 : 0, a = turn + (i * TAU) / Math.max(1, count - 1) + f.uniform(-0.3, 0.3), z = y - (ring ? 0.1 : 0) - f.uniform(0, P.flower_lag), size = f.uniform(0.85, 1.12), t = f.uniform(0.9, 1.1), stalk = (ring ? f.uniform(0.35, 0.7) : 0.55) * P.pedicel_in;
        const show = old ? 1 : ramp(-0.22, 0, z), fade = Math.max(browned, old ? 1 : ramp(P.flower_life, P.flower_life + 0.45, z)), o = yawDir(a), d = V(dir.x * 0.4, 1, dir.z * 0.4).addScaledVector(o, ring * P.cluster_flare).normalize();
        const from = at.clone().addScaledVector(o, ring * stalk * 0.55 * swell).addScaledVector(UP, stalk * 0.6 * swell - ring * 0.12), k = size * lerp(0.35, 1, swell), L = P.flower_in * k * lerp(0.5, 1, show) * lerp(1, 0.9, fade), W = (P.flower_width_in / 2) * k * lerp(0.7, 1, show) * lerp(1, 0.72, fade);
        const deadC = mix(rgb(S.dry_flower_color), rgb(S.old_flower_color), wear), c = scaled(mix(mix(rgb(P.calyx_color), lilac, show), deadC, fade), t), calyx = scaled(mix(rgb(P.calyx_color), rgb(S.dead_leaf_color), browned), t), tipC = mix(c, scaled(rgb(S.old_flower_tip_color), t), fade * wear);
        if (ring) tube(stems, [at, from], [0.035, 0.03], [color(1), color(1)], 3);
        // A closed tube: a green foot (the calyx), a belly, and 5 pointed lobes that lean together.
        corollaTube(flowers, from, d, [[0, W * 0.5, calyx], [L * 0.56, W, c], [L, W * lerp(P.flower_mouth, 0.6, fade), scaled(tipC, 1.05)]], P.flower_sides, TUBE, a);
        if (show > 0.9 && fade < 0.2) marks.push({ p: from.clone().addScaledVector(d, L * 0.6), score: from.z + from.y * 0.35 });
      }
    }
  }
  const now = st.leafGrow > 0;
  if (now) year(st.blooms, !!st.dead);
  if ((st.dead && !now) || st.oldStems || st.oldLeaves) year(st.oldBloomYear > 0, true, st.oldDecay);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), flowers.mesh(looks.flowerMat)]) if (mesh) root.add(mesh);
  // The first head is the flower nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.score - a.score).map((m) => m.p) };
}
