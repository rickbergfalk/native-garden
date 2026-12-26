// Phlox pilosa (prairie phlox): thin, upright, hairy stems with narrow leaves in pairs. In late spring each stem ends in a loose,
// domed cluster of pink to lavender flowers: five broad lobes, flat, on a thin tube, with a darker eye. Then star-like, hairy
// calyxes stay on the stems: green at first, and pale tan from midsummer. The leaves stay green until late fall.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A flower is 7 triangles: a painted disc with a sunken middle, on a strip for the tube.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, disc, DISC, unit, stemLine, pointOn, eachShoot, mix, ramp, clamp01, TAU, GOLDEN } from '../carpet.js';

const BLADE = [0, 0.14], FACE = [0.16, 0.5], STAR = [0.52, 0.86];

function texture() {
  const blade = (g, w, h) => {
    const m = w / 2;
    g.beginPath(); g.moveTo(m - w * 0.2, 0); g.bezierCurveTo(m - w * 0.6, h * 0.12, m - w * 0.45, h * 0.6, m, h * 0.985); g.bezierCurveTo(m + w * 0.45, h * 0.6, m + w * 0.6, h * 0.12, m + w * 0.2, 0); g.closePath();
    g.fillStyle = 'rgb(206,206,206)'; g.fill();
    g.save(); g.clip(); g.strokeStyle = 'rgb(246,246,246)'; g.lineWidth = w * 0.09; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.94); g.stroke(); g.restore();
  };
  const face = (g, w, h) => {
    g.save(); g.translate(w / 2, h / 2); g.scale(w * DISC, h * DISC);
    for (let i = 0; i < 5; i++) { // Broad lobes that overlap a little, each with its own soft edge.
      g.save(); g.rotate((i / 5) * TAU);
      g.beginPath(); g.moveTo(0.02, -0.02); g.bezierCurveTo(0.18, -0.05, 0.24, -0.22, 0.38, -0.2); g.bezierCurveTo(0.51, -0.17, 0.51, 0.17, 0.38, 0.2); g.bezierCurveTo(0.24, 0.22, 0.18, 0.05, 0.02, 0.02); g.closePath();
      g.fillStyle = i % 2 ? 'rgb(238,238,238)' : 'rgb(250,250,250)'; g.fill(); g.strokeStyle = 'rgb(206,200,210)'; g.lineWidth = 0.014; g.stroke();
      g.strokeStyle = 'rgb(168,96,160)'; g.lineWidth = 0.03; g.lineCap = 'round'; g.beginPath(); g.moveTo(0.05, 0); g.lineTo(0.15, 0); g.stroke();
      g.restore();
    }
    g.beginPath(); g.arc(0, 0, 0.055, 0, TAU); g.fillStyle = 'rgb(140,60,120)'; g.fill();
    g.restore();
  };
  const star = (g, w, h) => {
    g.save(); g.translate(w / 2, h / 2); g.scale(w * DISC, h * DISC);
    for (let i = 0; i < 5; i++) { g.save(); g.rotate((i / 5) * TAU); g.beginPath(); g.moveTo(0, -0.085); g.quadraticCurveTo(0.2, -0.06, 0.49, 0); g.quadraticCurveTo(0.2, 0.06, 0, 0.085); g.closePath(); g.fillStyle = i % 2 ? 'rgb(226,226,226)' : 'rgb(248,248,248)'; g.fill(); g.restore(); }
    g.beginPath(); g.arc(0, 0, 0.09, 0, TAU); g.fillStyle = 'rgb(176,176,176)'; g.fill();
    g.restore();
  };
  return atlas(512, 256, [[...BLADE, blade, 210], [...FACE, face, 236], [...STAR, star, 230]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(), P.glow, 'prairiephlox') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), lilac = own.next(), windYaw = own.uniform(0, TAU);
  const pink = mix(C.flower_color, C.flower_color_2, lilac); // One plant has one color, and plants differ.

  function shoot(i, old, flowering, age, bloomYear) {
    const rng = makeRng(seed * 101 + i), a = turn + i * GOLDEN + rng.uniform(-0.4, 0.4), out = Math.sqrt((i + 0.4) / P.stems), dead = old || !!st.dead, worn = st.winter, free = rng.uniform(0, TAU);
    const share = rng.uniform(...P.stem_height_share), late = rng.uniform(0, 0.25), stand = rng.next(), sag = rng.uniform(0.2, 1), hue = clamp01(rng.next() + hue0), slow = rng.next(), tone = rng.uniform(1 - P.tone, 1 + P.tone), bow = rad(rng.uniform(...P.stem_bow_deg)), lean0 = rad(lerp(...P.stem_lean_deg, out) + rng.uniform(-5, 5)), lag = rng.uniform(0, S.stem_lag), big = rng.uniform(0.85, 1.12);
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const up = dead ? 1 : ramp(late, 1, st.leafGrow), rise = dead ? 1 : st.stemGrow, lean = lean0 + rad(S.old_stem_lean_deg) * sag * worn;
    const full = Math.min((height * share - P.cluster_in * 0.3) / Math.max(0.5, Math.cos(lean0)), (reach - P.cluster_in * 0.6 - P.base_radius_in * out) / Math.max(0.12, Math.sin(lean0 + bow * 0.4))), tall = full * (flowering ? lerp(S.spring_height * up, 1, rise) * (bloomYear === 1 ? S.first_bloom_height : 1) : S.seedling_height * up * lerp(0.7, 1, age));
    if (tall < 0.4) return;
    const dry = dead ? 1 : ramp(0.2 + 0.35 * slow, 1, st.fall), yaw = Math.atan2(Math.sin(a) * out + Math.sin(windYaw) * 0.12, Math.cos(a) * out + Math.cos(windYaw) * 0.12), r = P.base_radius_in * out * lerp(0.4, 1, age), pts = stemLine(Math.cos(a) * r, Math.sin(a) * r, yaw, lean, bow, tall, 4);
    const straw = mix(C.dead_stem_color, C.weathered_color, 0.6 * worn), stemC = mix(mix(C.stem_color, C.stem_color_2, slow), straw, dry), green = mix(C.leaf_color, C.leaf_color_2, hue);
    stem(b, pts, P.stem_width_in, (s) => mix(C.shade_color, stemC, 0.4 + 0.6 * s), tone);

    // Pairs of narrow leaves, each pair across the one below. Leafy side shoots grow from the lower half after the bloom.
    const nodes = flowering ? P.nodes : S.seedling_nodes, side = dead ? 1 : ramp(2.9, 4.2, st.head);
    for (let k = 0; k < nodes; k++) {
      const s = lerp(0.06, flowering ? 0.93 : 1, k / (nodes - 1)), p = pointOn(pts, s), size = lerp(0.75, 1, Math.sin(Math.PI * lerp(0.2, 0.75, s))), pair = free + (k % 2) * (Math.PI / 2);
      for (let q = 0; q < 4; q++) {
        const lr = makeRng(seed * 211 + i * 97 + k * 4 + q), small = q > 1, keep = lr.next(), own2 = dead ? 1 : ramp(s * 0.4, s * 0.4 + 0.5, flowering ? Math.max(up * 0.8, rise) : up) * (small ? (s < 0.7 ? lerp(P.tuft_early, 1, side) : 0) : 1), len = rng.uniform(...P.leaf_length_in) * size * (small ? 0.72 : 1) * lerp(0.35, 1, own2) * lerp(0.75, 1, age) * lerp(1, 0.8, dry), ly = pair + q * Math.PI + (small ? 0.8 : 0) + lr.uniform(-0.25, 0.25), lt = lr.uniform(0.86, 1.14), rise0 = lerp(0.3, 0.75, s) + (small ? 0.3 : 0) + lr.uniform(-0.2, 0.2), bend = lr.uniform(0.2, 0.7), roll = lr.uniform(-0.3, 0.3);
        if (own2 < 0.05 || (small && s >= 0.7) || keep > lerp(1, S.dead_leaf_keep * (1 - 0.8 * worn), ramp(0.6, 1, dry))) continue;
        const c1 = mix(mix(green, C.young_leaf_color, 0.5 * ramp(0.5, 1, s) * (1 - 0.6 * side) + 0.4 * (1 - own2)), mix(C.fall_leaf_color, C.fall_leaf_color_2, keep), ramp(keep * 0.4, 0.7, dry)), c = mix(c1, straw, ramp(0.6, 1, dry));
        leaf(b, ...p, { yaw: ly, len, width: P.leaf_width_in * size * lerp(1, 0.6, dry), rise: lerp(rise0, -0.6, ramp(0.5, 1, dry)), bend: bend * lerp(1, 1.7, dry), roll, fold: 0.15, rows: 2, floor: 0.15 + 0.5 * keep, cell: BLADE }, () => c, tone * lt * lerp(0.7, 1, ramp(0, 0.6, s)));
      }
    }
    if (!flowering || (!dead && rise < 0.55)) return;

    // ---- The cluster ---- short branches from the stem tip, one flower on each, over a dome.
    const top = pts[pts.length - 1], below = pointOn(pts, 0.88), axis = unit([top[0] - below[0], top[1] - below[1] + 0.4, top[2] - below[2]]), R = (P.cluster_in / 2) * big, n = Math.round(P.flowers * big * big), swell = dead ? 1 : ramp(0.6, 1, rise);
    const e1 = unit([axis[1], -axis[0], 0.001]), e2 = [axis[1] * e1[2] - axis[2] * e1[1], axis[2] * e1[0] - axis[0] * e1[2], axis[0] * e1[1] - axis[1] * e1[0]];
    for (let k = 0; k < n; k++) {
      const fr = makeRng(seed * 307 + i * 31 + k), u = Math.sqrt((k + 0.4) / n), t0 = free + k * GOLDEN + fr.uniform(-0.25, 0.25), flat = P.dome_deg * u, sn = Math.sin(rad(flat)), cs = Math.cos(rad(flat)), high = fr.uniform(-0.12, 0.12), start = lerp(S.first_open, S.last_open, fr.next()) + lag, life = S.flower_life * fr.uniform(0.85, 1.15), stay = fr.next(), kt = fr.uniform(0.92, 1.08), spin = fr.uniform(0, TAU);
      const v = [0, 1, 2].map((q) => (e1[q] * Math.cos(t0) + e2[q] * Math.sin(t0)) * sn + axis[q] * cs), t = dead ? 9 : st.head < 1 ? -9 : st.head - start, open = ramp(0, 0.04, t), over = ramp(life, life + 0.12, t), ripe = dead ? 1 : Math.max(ramp(life + 0.35, life + 1, t), dry);
      if (dead && stay > lerp(0.95, S.old_star_keep, worn)) continue;
      const q0 = [0, 1, 2].map((q) => top[q] + v[q] * R * (0.42 + high * 0.5) * lerp(0.4, 1, swell) * lerp(0.6, 1, ramp(-0.4, 0.1, t))), len = R * 0.55 * lerp(0.35, 1, open), tip = [0, 1, 2].map((q) => q0[q] + v[q] * len + (q === 1 ? high * 0.5 : 0));
      const husk = mix(C.calyx_color, mix(C.star_color, C.weathered_color, 0.5 * worn), ripe);
      stem(b, [top, q0], P.pedicel_width_in, () => mix(stemC, husk, 0.5), tone, 1);
      const d = unit([v[0], v[1] + 0.35, v[2]]);
      if (over < 1 && t > 0) {
        stem(b, [q0, tip], P.pedicel_width_in * 1.3, (s) => mix(C.calyx_color, C.tube_color, ramp(0.2, 0.6, s)), kt, 1);
        disc(b, tip, d, P.flower_width_in * big * lerp(0.4, 1, open) * (1 - 0.5 * over), { cell: FACE, cup: lerp(0.5, 0.05, open) + 0.4 * over, turn: spin }, mix(pink, C.old_flower_color, over), mix(pink, C.old_flower_color, over), kt);
      } else if (t <= 0) egg(b, q0, v, R * lerp(0.35, 0.8, ramp(-0.5, 0, t)) * swell, P.bud_width_in / 2, 3, 0.6, C.calyx_color, mix(C.calyx_color, pink, 0.9 * ramp(-0.5, 0, t)), kt);
      else disc(b, q0, d, P.star_width_in * lerp(0.8, 1, ripe), { cell: STAR, cup: lerp(0.5, 0.18, ripe), turn: spin }, mix(husk, C.shade_color, 0.2), husk, kt);
    }
    heads.push(new THREE.Vector3(top[0] + axis[0] * R * 0.6, top[1] + axis[1] * R * 0.6, top[2] + axis[2] * R * 0.6));
  }
  eachShoot(st, S, P.stems, shoot);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.5 - p.z - p.y * 0.5);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.4, 0));
  return { root, heads };
}
