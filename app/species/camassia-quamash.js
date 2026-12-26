// Camassia quamash (common camas): a bulb. Grass-like leaves come up in early spring. In April and May upright, bare stems carry
// spikes of violet-blue stars with six narrow parts and yellow anthers. They open from the bottom up, with dark blue-gray buds above
// and withered flowers below. Many plants together make a blue sheet. The pods ripen by early summer, the leaves dry up,
// and the bulb rests until the next spring: only dry stems with open pods stand for a while.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). The calendar has no summer rest, so the look file puts the end of the growing season
// (fall_start_day, dormant_day) in June and July. `winter` then runs from July to March.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, disc, DISC, unit, stemLine, pointOn, mix, ramp, clamp01, TAU, GOLDEN, SOLID } from '../carpet.js';

const BLADE = [0, 0.18], STAR = [0.2, 0.86];

function texture() {
  const blade = (g, w, h) => {
    const m = w / 2;
    g.beginPath(); g.moveTo(m - w * 0.3, 0); g.quadraticCurveTo(m - w * 0.52, h * 0.45, m - w * 0.36, h * 0.8); g.lineTo(m, h * 0.99); g.lineTo(m + w * 0.36, h * 0.8); g.quadraticCurveTo(m + w * 0.52, h * 0.45, m + w * 0.3, 0); g.closePath(); g.fillStyle = 'rgb(212,212,212)'; g.fill();
    g.save(); g.clip(); for (const [o, v] of [[-0.28, 192], [-0.14, 226], [0, 160], [0.14, 226], [0.28, 192]]) { g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = w * 0.06; g.beginPath(); g.moveTo(m + o * w, 0); g.lineTo(m + o * w * 0.5, h * 0.96); g.stroke(); } g.restore();
  };
  // Five parts turn up and to the sides, and the sixth points straight down (+y is down on a flower that faces the viewer).
  const star = (g, w, h) => {
    g.save(); g.translate(w / 2, h / 2); g.scale(w * DISC, h * DISC);
    [90, 162, 212, 270, 328, 18].forEach((deg, i) => {
      g.save(); g.rotate(rad(deg));
      g.beginPath(); g.moveTo(0.02, -0.035); g.bezierCurveTo(0.16, -0.085, 0.3, -0.115, 0.42, -0.05); g.lineTo(0.495, 0); g.lineTo(0.42, 0.05); g.bezierCurveTo(0.3, 0.115, 0.16, 0.085, 0.02, 0.035); g.closePath();
      g.fillStyle = i % 2 ? 'rgb(150,140,255)' : 'rgb(176,164,255)'; g.fill();
      g.strokeStyle = 'rgba(66,46,170,0.75)'; g.lineWidth = 0.013; for (const o of [-0.02, 0.02]) { g.beginPath(); g.moveTo(0.06, o * 0.6); g.lineTo(0.42, o * 1.3); g.stroke(); }
      g.restore();
    });
    g.beginPath(); g.arc(0, 0, 0.055, 0, TAU); g.fillStyle = 'rgb(176,206,96)'; g.fill();
    g.restore();
  };
  return atlas(512, 256, [[...BLADE, blade, 210], [...STAR, star, 200]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(), P.glow, 'camas') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldLeaves: false, oldDecay: 0, winter: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), deep = own.next(), tint = mix(C.flower_color, C.flower_color_2, deep);

  // One year's growth. rest: how far the plant has died down, 0 to 1. gone: how far the summer, fall and winter have worn the dry parts.
  function year(age, bloomYear, grow, rise, rest, gone) {
    const stems = stemCount(S.first_bloom_stems, P.stems, bloomYear), n = Math.round(P.leaves * lerp(S.young_share, 1, age) * lerp(0.55, 1, clamp01(bloomYear / 4)));

    // ---- The leaves ---- a fountain from the ground. They turn yellow from the tips, fall flat, and are gone by fall.
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), q = (i + 0.5) / P.leaves, a = turn + i * GOLDEN + rng.uniform(-0.5, 0.5), late = rng.uniform(0, 0.3), up = ramp(late, 1, grow), keep = rng.next(), hue = clamp01(rng.next() + hue0), tone = rng.uniform(1 - P.tone, 1 + P.tone), tired = ramp(keep * 0.35, keep * 0.35 + 0.5, rest);
      const len = rng.uniform(...P.leaf_length_in) * lerp(0.12, 1, up) * lerp(0.55, 1, age) * lerp(1, 0.5, tired), rise = rad(lerp(lerp(86, lerp(...P.leaf_rise_deg, q) + rng.uniform(-8, 8), up), rng.uniform(4, 14), ramp(0.3, 1, tired))), r = P.base_radius_in * Math.sqrt(q);
      if (up < 0.03 || keep < gone * S.leaf_rot) continue;
      const c = mix(mix(mix(mix(C.leaf_color, C.leaf_color_2, hue), C.young_leaf_color, 0.6 * (1 - up)), C.fall_leaf_color, ramp(0, 0.6, tired)), C.dead_leaf_color, ramp(0.55, 1, tired)), tip = mix(c, C.fall_leaf_color, 0.6 * ramp(0, 0.35, tired) * (1 - tired));
      leaf(b, Math.cos(a) * r, 0.1, Math.sin(a) * r, { yaw: a, len, width: P.leaf_width_in * rng.uniform(0.8, 1.15) * lerp(0.6, 1, up) * lerp(1, 0.5, tired), rise, bend: rad(lerp(...P.leaf_bend_deg, rng.next())) * up * (1 - 0.8 * tired), roll: rng.uniform(-0.4, 0.4), fold: 0.45, across: 3, rows: 4, floor: 0.12 + 0.3 * keep, cell: BLADE }, (s) => mix(mix(C.shade_color, c, 0.4 + 0.6 * ramp(0, 0.4, s)), tip, ramp(0.5, 1, s)), tone);
    }

    // ---- The flower stems ----
    for (let i = 0; i < stems; i++) {
      const rng = makeRng(seed * 101 + i), late = rng.uniform(0, 0.25), g = ramp(late, 1, rise), stand = rng.next(), tall = height * (i ? rng.uniform(...P.stem_height_share) : 1) * (bloomYear === 1 ? 0.8 : 1) * lerp(0.1, 1, g), a = turn + i * GOLDEN + rng.uniform(-0.4, 0.4), out = Math.sqrt((i + 0.3) / P.stems), lag = i ? rng.uniform(...P.stem_lag) : 0, falls = rng.next(), tone = rng.uniform(1 - P.tone, 1 + P.tone);
      if (g < 0.05 || stand < (gone - S.stalks_from) / (S.stalks_until - S.stalks_from)) continue;
      const clock = rest >= 1 ? 9 : st.head - lag, dry = Math.max(rest, ramp(3.9, 4.8, clock)), r = P.base_radius_in * out;
      const pts = stemLine(Math.cos(a) * r, Math.sin(a) * r, a, rad(lerp(...P.stem_lean_deg, out)) + rad(S.dry_lean_deg) * falls * gone * 1.6, rng.uniform(-0.06, 0.08), tall, 5);
      const sc = mix(mix(C.stem_color, C.stem_color_2, clamp01(rng.next() + hue0)), mix(C.dead_stem_color, C.weathered_color, gone), dry), pour = rng.uniform(0, TAU);
      stem(b, pts, P.stem_width_in, (s) => mix(mix(C.shade_color, sc, 0.5 + 0.5 * ramp(0, 0.3, s)), C.bud_color, 0.4 * ramp(0.7, 1, s) * (1 - dry)), tone);

      const count = Math.round(lerp(...P.flowers_per_stem, rng.next()) * (bloomYear === 1 ? 0.7 : 1));
      for (let k = 0; k < count; k++) {
        const fr = makeRng(seed * 307 + i * 53 + k), q = k / (count - 1), start = lerp(S.first_open, S.last_open, q ** 0.9) + fr.uniform(-0.03, 0.03), t = clock > 5 ? 9 : st.head < 1 ? -9 : clock - start, life = S.flower_life * fr.uniform(0.85, 1.15), over = ramp(life, life + 0.12, t), open = ramp(-0.05, 0.05, t), fy = pour + k * GOLDEN + fr.uniform(-0.3, 0.3), big = fr.uniform(0.88, 1.1), keep = fr.next(), kt = fr.uniform(0.93, 1.08), size = lerp(1, 0.72, q);
        // The spike: loose below, crowded with buds at the top. It gets longer as the flowers open.
        const zone = P.flower_zone * lerp(0.45, 1, ramp(1, 2.6, clock)), s = 1 - zone * (1 - q) ** 1.15, p = pointOn(pts, s), o = [Math.cos(fy), 0, Math.sin(fy)];
        const bud = t < 0, L = P.flower_stalk_in * lerp(0.35, 1, Math.max(open, ramp(-0.4, 0, t))), hold = lerp(0.9, 0.3, open), at = [p[0] + o[0] * L * Math.cos(hold), p[1] + L * Math.sin(hold), p[2] + o[2] * L * Math.cos(hold)];
        if (g < 0.5 && k % 2) continue;
        if (bud && open <= 0) {
          const m = ramp(-1.3, 0, t), d = unit([o[0] * 0.5, 1, o[2] * 0.5]);
          egg(b, p, d, P.bud_in * lerp(0.4, 1.15, m) * lerp(0.6, 1, g) * size, P.bud_in * 0.17 * lerp(0.7, 1, m), 4, 0.45, mix(C.calyx_color, C.bud_color, m), mix(C.bud_color, C.bud_tip_color, m), kt);
        } else if (over < 1) {
          const d = unit([o[0], 0.32, o[2]]), w = P.flower_width_in * big * lerp(1, 0.82, q) * lerp(0.45, 1, open) * lerp(1, 0.4, over), c = mix(tint, C.old_flower_color, over);
          stem(b, [p, at], 0.07, () => sc, tone, 1);
          disc(b, at, d, w, { cell: STAR, sides: 6, cup: lerp(0.45, 0.1, open) + 0.5 * over, light: 0.7 }, c, c, kt);
          // Three stamens that stand out, each with a yellow anther.
          if (over < 0.4) for (let z = 0; z < 3; z++) {
            const ta = (z / 3) * TAU + fr.uniform(0, 1), e = [-o[2], 0, o[0]], f = [Math.cos(ta) * w * 0.17, Math.sin(ta) * w * 0.17], tip = [at[0] + d[0] * w * 0.26 + e[0] * f[0], at[1] + d[1] * w * 0.26 + f[1], at[2] + d[2] * w * 0.26 + e[2] * f[0]];
            stem(b, [at, tip], 0.05, () => tint, 1.1, 1);
            egg(b, [tip[0], tip[1] - P.anther_in * 0.5, tip[2]], [0, 1, 0], P.anther_in, P.anther_in * 0.3, 3, 0.5, C.anther_color, C.anther_color, kt);
          }
          if (over < 0.3) heads.push(new THREE.Vector3(...at));
        } else if (keep < P.pod_share && !(rest >= 1 && keep < 0.5 * P.pod_share * gone)) {
          // The pod: a small barrel that swells beside the stem. When it is dry it opens in three parts. The withered flower hangs on it for a while.
          const m = ramp(life + 0.1, life + 1.1, t), split = ramp(0.6, 1, dry), z = P.pod_in * big * lerp(0.4, 1, m), d = unit([o[0] * 0.5, 1, o[2] * 0.5]), pc = mix(mix(C.pod_color, C.dry_pod_color, dry), C.weathered_color, 0.6 * gone), q0 = [p[0] + o[0] * L * 0.7, p[1] + L * 0.35, p[2] + o[2] * L * 0.7];
          stem(b, [p, q0], 0.07, () => sc, tone, 1);
          if (split < 0.5) egg(b, q0, d, z, z * 0.36, 5, 0.5, pc, mix(pc, C.dry_pod_color, 0.4), kt);
          else for (let v = 0; v < 3; v++) { const va = fy + (v / 3) * TAU; leaf(b, ...q0, { yaw: va, len: z * 1.05, width: z * 0.75, rise: lerp(1.35, 1, split), bend: 0.5, fold: 0.7, across: 3, rows: 2, floor: 0.1, cell: [SOLID, SOLID] }, (x) => mix(mix(pc, C.shade_color, 0.35), pc, x), kt); }
          if (m < 0.5 && dry < 0.6) egg(b, [q0[0], q0[1] + z * 0.6, q0[2]], unit([o[0], -0.2, o[2]]), P.flower_width_in * 0.3 * (1 - m), 0.07, 3, 0.4, C.old_flower_color, C.withered_color, kt);
        } else if (t < life + 0.8) egg(b, at, unit([o[0], -0.5, o[2]]), P.flower_width_in * 0.3, 0.08, 3, 0.4, C.old_flower_color, C.withered_color, kt);
      }
    }
  }
  if (st.leafGrow > 0) year(st.maturity, st.bloomYear, st.leafGrow, st.stemGrow, st.dead ? 1 : st.fall, st.dead ? st.winter : 0);
  else if (st.dead && st.lastMaturity) year(st.lastMaturity, st.oldBloomYear, 1, 1, 1, st.winter);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.4 - p.z - p.y * 0.4);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.6, 0));
  return { root, heads };
}
