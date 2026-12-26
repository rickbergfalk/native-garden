// Anaphalis margaritacea (pearly everlasting): a clump of upright, woolly, pale stems, leafy to the top, with narrow gray-green
// leaves that arch out. From July each stem ends in a flat, open cluster of small round heads: papery white, with a yellow
// center that turns brown. The heads stay white when they dry, and stand on tan stems through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A head is 6 triangles: two crossed cards with the picture of a round
// head from the side, and one card on top with the picture from above. So it has a round outline from every side.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, mix, ramp, clamp01, TAU, GOLDEN, SOLID } from '../carpet.js';

// The pictures: a leaf, and a head from above and from the side, for each stage (closed, open, old).
const CELL = (i) => [i * 0.125 + 0.004, i * 0.125 + 0.121], LEAF = CELL(0), ABOVE = [1, 2, 3].map(CELL), SIDE = [4, 5, 6].map(CELL), TW = 1536, TH = 192;

function plantTexture(seed) {
  const rng = makeRng(seed * 13 + 5);
  const blade = (g, w, h) => {
    const m = w / 2, shape = (k) => { g.beginPath(); g.moveTo(m - w * 0.16 * k, 0); g.bezierCurveTo(m - w * 0.5 * k, h * 0.2, m - w * 0.46 * k, h * 0.6, m, h * (0.93 + 0.06 * k)); g.bezierCurveTo(m + w * 0.46 * k, h * 0.6, m + w * 0.5 * k, h * 0.2, m + w * 0.16 * k, 0); g.fill(); };
    g.fillStyle = 'rgb(255,255,255)'; shape(1); // the white wool of the underside shows at the rolled edge
    g.fillStyle = 'rgb(196,200,194)'; shape(0.86);
    g.strokeStyle = 'rgb(222,225,218)'; g.lineWidth = w * 0.05; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.92); g.stroke();
  };
  // A head from above: rings of pointed, papery bracts. mid: the radius of the center. close: how far the bracts cover it.
  const head = (rings, mid, colors, tips) => (g, w) => {
    const m = w / 2;
    rings.forEach(([r, n, v], k) => { for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) / 2) / n) * TAU + rng.uniform(-0.06, 0.06), R = r * m * rng.uniform(0.93, 1), wide = (Math.PI * r * m * 1.25) / n;
      g.save(); g.translate(m, m); g.rotate(a);
      g.beginPath(); g.moveTo(0, -wide * 0.6); g.quadraticCurveTo(R * 0.75, -wide * tips, R, 0); g.quadraticCurveTo(R * 0.75, wide * tips, 0, wide * 0.6); g.closePath();
      g.fillStyle = `rgb(${v},${v},${v - 3})`; g.fill(); g.strokeStyle = 'rgba(120,122,116,0.38)'; g.lineWidth = 2.5; g.stroke(); g.restore();
    } });
    if (mid) for (let i = 0; i < 70; i++) { const a = rng.uniform(0, TAU), r = mid * m * Math.sqrt(i / 70); g.fillStyle = colors[i % colors.length]; g.beginPath(); g.arc(m + Math.cos(a) * r, m + Math.sin(a) * r, m * 0.055, 0, TAU); g.fill(); }
  };
  // A head from the side: a round cup of overlapping bracts whose tips part at the top, around the center.
  // The top quarter of the picture stays clear, because the card with the view from above lies there.
  const side = (open, colors) => (g, w) => {
    const m = w / 2, wide = m * (0.8 + 0.1 * open), cy = m * 0.78, tall = m * 0.72;
    if (colors) for (let i = 0; i < 40; i++) { g.fillStyle = colors[i % colors.length]; g.beginPath(); g.arc(m + rng.uniform(-0.3, 0.3) * m, cy + tall + m * rng.uniform(-0.1, 0.12), m * 0.06, 0, TAU); g.fill(); }
    g.save(); g.beginPath();
    for (let i = 0; i <= 60; i++) { const a = (i / 60) * TAU, up = Math.sin(a), k = up > 0.35 ? 1 + 0.08 * Math.abs(Math.sin(i * 0.9)) : 1; g[i ? 'lineTo' : 'moveTo'](m + Math.cos(a) * wide * k, cy + up * tall * k); }
    g.clip();
    const s = g.createRadialGradient(m, cy + tall * 0.35, m * 0.1, m, cy, m * 0.95); s.addColorStop(0, 'rgb(255,255,255)'); s.addColorStop(0.6, 'rgb(244,245,240)'); s.addColorStop(1, 'rgb(172,176,164)');
    g.fillStyle = s; g.fillRect(0, 0, w, w); g.strokeStyle = 'rgba(110,114,104,0.4)'; g.lineWidth = 3;
    for (let k = 0; k < 4; k++) for (let i = -2; i <= 2; i++) { // the tips of the bracts
      const x = m + ((i + (k % 2) / 2) / 2.4) * wide, y = cy - tall * 0.7 + k * tall * 0.42;
      g.beginPath(); g.moveTo(x - wide * 0.2, y); g.quadraticCurveTo(x - wide * 0.16, y + tall * 0.36, x, y + tall * 0.46); g.quadraticCurveTo(x + wide * 0.16, y + tall * 0.36, x + wide * 0.2, y); g.stroke();
    }
    g.restore();
  };
  const YELLOW = ['rgb(255,206,40)', 'rgb(240,170,24)', 'rgb(255,226,96)'], BROWN = ['rgb(176,128,72)', 'rgb(140,96,54)', 'rgb(214,176,120)'];
  return atlas(TW, TH, [[...LEAF, blade, 215],
    [...ABOVE[0], head([[0.96, 9, 240], [0.74, 7, 250], [0.46, 5, 255]], 0, [], 0.95), 245],
    [...ABOVE[1], head([[1, 13, 246], [0.84, 11, 255], [0.62, 9, 255]], 0.33, YELLOW, 0.75), 245],
    [...ABOVE[2], head([[1, 13, 240], [0.86, 11, 252], [0.64, 9, 255]], 0.3, BROWN, 0.6), 235],
    [...SIDE[0], side(0, null), 245], [...SIDE[1], side(0.6, YELLOW), 245], [...SIDE[2], side(1, BROWN), 245]]);
}

export function sharedLooks(P, seed = 1) {
  return { mat: fineMaterial(plantTexture(seed), P.glow, 'everlasting') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P, seed);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), windYaw = own.uniform(0, TAU);

  // One head at p that faces along n (a unit vector). R: its radius. k: its stage (0 closed, 1 open, 2 old).
  function pearl(p, n, R, k, top, cup, tone) {
    const e = Math.abs(n[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], unit = (v) => { const l = 1 / Math.hypot(...v); return v.map((x) => x * l); };
    const a = unit([n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]]), f = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    // A square card in the plane of x and y (unit vectors), moved by `up` along n.
    const card = (x, y, up, [u0, u1], c0, c1, size = 1) => {
      const first = b.count(), v1 = ((u1 - u0) * TW) / TH;
      for (const i of [-1, 1]) for (const j of [-1, 1]) b.vert(...[0, 1, 2].map((q) => p[q] + ((x[q] * j + y[q] * i) * size + n[q] * up) * R), n[0] * 0.4 + x[0] * j * 0.3, 0.9, n[2] * 0.4 + x[2] * j * 0.3, i < 0 ? c0 : c1, tone, j < 0 ? u0 : u1, i < 0 ? 0 : v1);
      b.join(first, 2, 2);
    };
    card(a, n, 0, SIDE[k], cup, top); card(f, n, 0, SIDE[k], cup, top); card(a, f, 0.3, ABOVE[k], top, top, 0.9);
  }

  // ---- One stem ---- old: from last year. flowering: false for a leafy shoot of a plant that is too young to bloom.
  function shoot(i, old, flowering, age, bloomYear) {
    const rng = makeRng(seed * 101 + i), a = turn + i * GOLDEN + rng.uniform(-0.45, 0.45), out = Math.sqrt((i + 0.4) / P.stems), dead = old || !!st.dead, free = rng.uniform(0, TAU), worn = st.winter;
    const share = rng.uniform(...P.stem_height_share) * (1 - P.edge_drop * out * out), late = rng.uniform(0, 0.3), stand = rng.next(), sag = rng.uniform(0.3, 1), hue = clamp01(rng.next() + hue0), shift = rng.uniform(-0.3, 0.3), tone = rng.uniform(1 - P.tone, 1 + P.tone), bow = rad(rng.uniform(...P.stem_bow_deg)), lean0 = rad(lerp(...P.stem_lean_deg, out * 0.7 + rng.next() * 0.3)), big = rng.uniform(0.75, 1.12);
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const up = dead ? 1 : ramp(late, 1, st.leafGrow), rise = dead ? 1 : st.stemGrow, tall = height * share * (flowering ? lerp(S.spring_height * up, 1, rise) * (bloomYear === 1 ? S.first_bloom_height : 1) : S.seedling_height * up * lerp(0.7, 1, age));
    if (tall < 0.4) return;
    const dry = dead ? 1 : st.fall, yaw = Math.atan2(Math.sin(a) * out + Math.sin(windYaw) * 0.25 + Math.sin(free) * 0.25, Math.cos(a) * out + Math.cos(windYaw) * 0.25 + Math.cos(free) * 0.25), lean = lean0 + rad(S.old_stem_lean_deg) * sag * (0.2 * dry + worn);
    const N = 5, r = (reach - P.rim_in) * out * lerp(0.4, 1, age), pts = [[Math.cos(a) * r, 0.05, Math.sin(a) * r]];
    for (let j = 1; j <= N; j++) { const e = lean + bow * (j / N), p = pts[j - 1]; pts.push([p[0] + Math.cos(yaw) * Math.sin(e) * tall / N, p[1] + Math.cos(e) * tall / N, p[2] + Math.sin(yaw) * Math.sin(e) * tall / N]); }
    const point = (s) => { const t = clamp01(s) * N, j = Math.min(N - 1, Math.floor(t)); return [0, 1, 2].map((k) => lerp(pts[j][k], pts[j + 1][k], t - j)); };
    const tan = mix(mix(C.dead_stem_color, C.dead_stem_color_2, hue), C.weathered_color, 0.5 * worn), stemC = mix(C.stem_color, tan, ramp(0.2, 1, dry));
    // A stem with flowers stops where the cluster branches, so its tip does not stand bare between the groups.
    const topS = flowering && (dead || rise >= 0.6) ? 1 - P.cluster_depth_in / Math.max(tall, 6) : 1;
    stem(b, topS < 1 ? [0, 0.25, 0.5, 0.75, 1].map((s) => point(s * topS)) : pts, P.stem_width_in, (s) => mix(mix(C.shade_color, stemC, 0.55), stemC, ramp(0, 0.35, s)), tone);

    // Leaves all along the stem. The lowest ones dry first. A short spring shoot is a tight, pale rosette.
    const spread = flowering ? rise : 0.3 * age;
    for (let k = 0; k < P.stem_leaves; k++) {
      const lr = makeRng(seed * 211 + i * 47 + k), s = lerp(0.05, 0.94, (k + 0.5) / P.stem_leaves), ly = free + k * GOLDEN + lr.uniform(-0.35, 0.35), keep = lr.next(), lt = lr.uniform(0.88, 1.12), slim = lerp(1, 0.72, ramp(0.6, 1, s));
      if (spread < 0.25 && k % 2) continue;
      const wither = clamp01(Math.max(ramp(0, 0.9, dry + (0.5 - s) * 0.7 * ramp(0, 0.3, dry)), dead ? 1 : ramp(2.6, 3.8, st.head) * ramp(0.3, 0.08, s)));
      if (keep > lerp(1, lerp(S.dead_leaf_keep, S.late_leaf_keep, worn), ramp(0.7, 1, wither))) continue;
      const len = lerp(...P.leaf_length_in, Math.abs(s - 0.4) * 1.6) * lr.uniform(0.82, 1.12) * slim * lerp(0.3, 1, up) * lerp(0.62, 1, spread) * lerp(0.7, 1, age), fresh = mix(mix(C.leaf_color, C.leaf_color_2, hue), C.young_leaf_color, 1 - ramp(0, 0.6, spread));
      const c = mix(mix(fresh, C.fall_leaf_color, ramp(0, 0.5, wither)), mix(C.dead_leaf_color, C.weathered_color, 0.5 * worn), ramp(0.45, 1, wither));
      leaf(b, ...point(s), { yaw: ly, len, width: P.leaf_width_in * lerp(1.45, 1, spread) * slim * lr.uniform(0.85, 1.15) * lerp(1, 0.6, wither), rise: lerp(lr.uniform(0.55, 1.05), lr.uniform(-0.5, 0.5), wither), bend: P.leaf_bend * lr.uniform(0.6, 1.4) * lerp(1, 1.5, wither), roll: lr.uniform(-0.5, 0.5), rows: 3, floor: 0.15 + 0.6 * keep, tilt: 0.6, cell: LEAF },
        (q) => mix(mix(c, C.shade_color, 0.5 * (1 - s)), c, ramp(0, 0.45, q)), tone * lt);
    }
    if (!flowering || (!dead && rise < 0.6)) return;

    // ---- The cluster ---- 3 to 5 crowded groups of heads on short branches, at almost one height, with gaps between them.
    const n = Math.round(P.heads_per_stem * big * (bloomYear === 1 ? 0.75 : 1)), size1 = ramp(0.6, 1, rise), wide = (P.cluster_width_in / 2) * Math.sqrt(big) * lerp(0.45, 1, size1) * lerp(1, 0.92, worn), end = pts[N], groups = 3 + Math.round(2 * rng.next()), fork = point(topS), oval = rng.uniform(0.8, 1.2), oy = rng.uniform(0, TAU);
    for (let k = 0; k < n; k++) {
      const hr = makeRng(seed * 307 + i * 61 + k), m = k % groups, q = Math.sqrt((Math.floor(k / groups) + 0.35) / (n / groups)), t = free + m * 2 + k * 2.1 + hr.uniform(-0.25, 0.25), stay = hr.next(), kt = hr.uniform(0.94, 1.05), R0 = (P.head_width_in / 2) * hr.uniform(0.85, 1.12);
      if (dead && stay > lerp(1, S.old_head_keep, worn)) continue;
      const phase = dead ? 5 : st.head < 1 ? 0.6 : st.head + (shift - (q - 0.5) * 0.5 + hr.uniform(-0.15, 0.15)) * ramp(1, 2, st.head) * ramp(5, 4, st.head), open = ramp(1.5, 2.2, phase), old = ramp(2.6, 3.2, phase);
      // The middle of its group, and then its place in the group.
      const gt = free + (m / (groups - 1)) * TAU + 0.5 * Math.sin(m * 5 + free), gr = (m ? wide * 0.68 : 0) * (1 + (oval - 1) * Math.cos(2 * (gt - oy))), gw = wide * 0.48, gy = 0.5 * Math.sin(m * 3 + free);
      const mid = [end[0] + Math.cos(gt) * gr, end[1] + gy, end[2] + Math.sin(gt) * gr], p = [mid[0] + Math.cos(t) * q * gw, mid[1] + (0.3 - q * q * 0.55 + hr.uniform(-0.1, 0.1)) * lerp(0.6, 1, size1), mid[2] + Math.sin(t) * q * gw], tip = q * hr.uniform(0.4, 0.9), d = [Math.cos(t) * Math.sin(tip), Math.cos(tip), Math.sin(t) * Math.sin(tip)];
      const R = R0 * lerp(0.45, 1, open * 0.6 + size1 * 0.4) * lerp(1, 1.08, old), aged = Math.max(ramp(3.4, 5, phase) * 0.55, dead ? lerp(0.6, 1, worn) : ramp(0, 1, st.fall) * 0.6);
      if (k < groups) stem(b, [fork, [mid[0], mid[1] - 0.5, mid[2]]], P.stem_width_in * 0.7, () => mix(C.stem_color, tan, 0.8 * dry), tone * 0.95);
      stem(b, [[mid[0], mid[1] - 0.6, mid[2]], p], P.stem_width_in * 0.45, () => mix(C.stem_color, tan, 0.8 * dry), tone * 0.95, 1);
      const white = mix(mix(C.bud_color, C.flower_color, ramp(1, 1.9, phase)), C.dry_flower_color, aged);
      pearl(p, d, R, phase < 2 ? 0 : old > 0.5 ? 2 : 1, white, mix(white, C.cup_color, 0.35), kt);
    }
    heads.push(new THREE.Vector3(...end));
  }

  const lateWinter = st.dead && st.leafGrow < 1, young = (m) => Math.max(1, Math.round(S.seedling_shoots * m));
  if (!lateWinter && (st.dead || st.leafGrow > 0)) for (let i = 0, n = st.blooms ? stemCount(S.first_bloom_stems, P.stems, st.bloomYear) : young(st.maturity); i < n; i++) shoot(i, false, st.blooms, st.maturity, st.bloomYear);
  // Last year's growth: stems of a plant that bloomed, or the dry shoots of one that did not.
  if (st.oldStems) for (let i = 0, n = stemCount(S.first_bloom_stems, P.stems, st.oldBloomYear); i < n; i++) shoot(i, true, true, st.lastMaturity, st.oldBloomYear);
  else if ((lateWinter || st.oldLeaves) && !st.oldBloomYear) for (let i = 0, n = young(st.lastMaturity); i < n; i++) shoot(i, true, false, st.lastMaturity, 0);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z - p.z);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.25, 0));
  return { root, heads };
}
