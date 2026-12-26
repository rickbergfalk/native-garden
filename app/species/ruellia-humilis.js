// Ruellia humilis (wild petunia): a low, bushy plant with hairy stems and blunt, gray-green leaves in crossed pairs. All summer,
// lavender trumpets with five round lobes sit close to the stems, among the leaves. Each one lasts a day, so new flowers, shriveled
// old ones and green tufts with capsules show together. In fall it turns yellow-green and tan, and thin brown stems stay.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A flower is 16 triangles: a painted face with a sunken middle, on a thin tube.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, stemLine, pointOn, eachShoot, mix, ramp, clamp01, TAU, GOLDEN, SOLID } from '../carpet.js';

const BLADE = [0, 0.3], FACE = [0.32, 0.82];

function texture() {
  const blade = (g, w, h) => {
    const m = w / 2, outline = () => { g.beginPath(); g.moveTo(m - w * 0.05, 0); g.bezierCurveTo(m - w * 0.62, h * 0.2, m - w * 0.52, h * 0.78, m, h * 0.985); g.bezierCurveTo(m + w * 0.52, h * 0.78, m + w * 0.62, h * 0.2, m + w * 0.05, 0); };
    outline(); g.fillStyle = 'rgb(200,200,200)'; g.fill();
    g.save(); outline(); g.clip();
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const y = h * (0.1 + i * 0.14); g.strokeStyle = 'rgb(168,168,168)'; g.lineWidth = w * 0.035; g.beginPath(); g.moveTo(m, y); g.quadraticCurveTo(m + s * w * 0.28, y + h * 0.05, m + s * w * 0.42, y + h * 0.17); g.stroke(); }
    g.strokeStyle = 'rgb(248,248,248)'; g.lineWidth = w * 0.07; outline(); g.stroke(); // The pale, hairy edge.
    g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.93); g.stroke();
    g.restore();
  };
  const face = (g, w, h) => {
    const cx = w / 2, cy = h / 2, R = 0.485, r = (t) => { const k = Math.abs(Math.sin(t * 2.5)); return R * (0.62 + 0.38 * Math.pow(k, 0.42)) * (1 + 0.02 * Math.sin(t * 17)); };
    g.beginPath(); for (let i = 0; i <= 180; i++) { const t = (i / 180) * TAU; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(t) * r(t) * w, cy + Math.sin(t) * r(t) * h); }
    g.fillStyle = 'rgb(246,246,246)'; g.fill();
    for (let i = 0; i < 5; i++) for (const d of [-0.2, 0, 0.2]) { // Lines into the throat, on each lobe.
      const t = ((i + 0.5) / 5) * TAU + d; g.strokeStyle = d ? 'rgba(170,150,190,0.6)' : 'rgba(140,112,170,0.8)'; g.lineWidth = w * 0.012;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(t) * w * (d ? 0.3 : 0.38), cy + Math.sin(t) * h * (d ? 0.3 : 0.38)); g.stroke();
    }
    g.beginPath(); g.ellipse(cx, cy, w * 0.075, h * 0.075, 0, 0, TAU); g.fillStyle = 'rgb(120,86,150)'; g.fill();
  };
  return atlas(512, 256, [[...BLADE, blade, 205], [...FACE, face, 240]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(), P.glow, 'wildpetunia') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };
const unit = (v) => { const l = 1 / Math.hypot(...v); return v.map((x) => x * l); };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), bluer = own.uniform(-0.35, 0.35), windYaw = own.uniform(0, TAU), limp = own.uniform(0.85, 1.15);

  // A trumpet from p along d (a unit vector). w: the width of its face. open: 1 flat, 0 folded forward.
  function trumpet(p, d, L, w, open, c, c0, tone) {
    const e = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], a = unit([d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]), f = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    const at = (s, r, t, col, u, v, k) => { const x = Math.cos(t), y = Math.sin(t), n = [0, 1, 2].map((q) => a[q] * x + f[q] * y); b.vert(...[0, 1, 2].map((q) => p[q] + d[q] * L * s + n[q] * r), d[0] * 0.6 + n[0] * 0.2, d[1] * 0.6 + 0.6 + n[1] * 0.2, d[2] * 0.6 + n[2] * 0.2, col, tone * k, u, v); };
    let first = b.count();
    at(0, 0, 0, c0, SOLID, 0, 0.9);
    for (let i = 0; i < 6; i++) at(0.86, w * 0.15, (i / 6) * TAU, c, SOLID, 1, 0.92);
    for (let i = 0; i < 6; i++) b.tri(first, first + 1 + i, first + 1 + ((i + 1) % 6));
    first = b.count();
    const um = (FACE[0] + FACE[1]) / 2, uh = (FACE[1] - FACE[0]) / 2;
    at(0.74, 0, 0, c, um, 0.5, 0.95);
    for (let i = 0; i < 10; i++) { const t = (i / 10) * TAU, tip = i % 2; at(lerp(1.35, tip ? 0.98 : 1.03, open), (w / 2) * lerp(0.35, 1, open) * 1.03, t, c, um + Math.cos(t) * uh, 0.5 + Math.sin(t) * 0.5, tip ? 1.05 : 0.98); }
    for (let i = 0; i < 10; i++) b.tri(first, first + 1 + i, first + 1 + ((i + 1) % 10));
  }

  function shoot(i, old, flowering, age, bloomYear) {
    const rng = makeRng(seed * 101 + i), a = turn + i * GOLDEN + rng.uniform(-0.4, 0.4), out = Math.sqrt((i + 0.4) / P.stems), dead = old || !!st.dead, worn = st.winter, free = rng.uniform(0, TAU);
    const share = rng.uniform(...P.stem_height_share), late = rng.uniform(0, 0.25), stand = rng.next(), sag = rng.uniform(0.3, 1), hue = clamp01(rng.next() + hue0), red = rng.next(), tone = rng.uniform(1 - P.tone, 1 + P.tone), bow = rad(rng.uniform(...P.stem_bow_deg)), lean0 = rad(lerp(...P.stem_lean_deg, out) * limp + rng.uniform(-6, 6));
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const up = dead ? 1 : ramp(late, 1, st.leafGrow), rise = dead ? 1 : st.stemGrow, lean = lean0 * lerp(0.7, 1, rise) + rad(S.old_stem_lean_deg) * sag * worn;
    const full = Math.min((height * share) / Math.max(0.5, Math.cos(lean0)), (reach * 0.92 - P.base_radius_in * out) / Math.max(0.15, Math.sin(lean0 + bow * 0.4))), tall = full * (flowering ? lerp(S.spring_height * up, 1, rise) * (bloomYear === 1 ? S.first_bloom_height : 1) : S.seedling_height * up * lerp(0.7, 1, age));
    if (tall < 0.5) return;
    const dry = dead ? 1 : ramp(0.15 + 0.3 * red, 0.95, st.fall), yaw = Math.atan2(Math.sin(a) * out + Math.sin(windYaw) * 0.12, Math.cos(a) * out + Math.cos(windYaw) * 0.12), r = P.base_radius_in * out * lerp(0.4, 1, age), pts = stemLine(Math.cos(a) * r, Math.sin(a) * r, yaw, lean, bow, tall, 4);
    const straw = mix(mix(C.dead_stem_color, C.dead_stem_color_2, red), C.weathered_color, 0.5 * worn), stemC = mix(mix(C.stem_color, C.stem_color_2, red * ramp(2.4, 3.4, st.head)), straw, dry), green = mix(C.leaf_color, C.leaf_color_2, hue);
    stem(b, pts, P.stem_width_in, (s) => mix(C.shade_color, stemC, 0.45 + 0.55 * s), tone);

    // Pairs of leaves, each pair across the one below. A tuft of two small ones sits in most pairs, so the plant looks bushy.
    const nodes = flowering ? P.nodes : S.seedling_nodes;
    for (let k = 0; k < nodes; k++) {
      const s = lerp(0.08, 1, (k + 0.5) / nodes), p = pointOn(pts, s), size = Math.sin(Math.PI * lerp(0.28, 0.82, s)), pair = free + (k % 2) * (Math.PI / 2);
      for (let q = 0; q < 4; q++) {
        const lr = makeRng(seed * 211 + i * 97 + k * 4 + q), small = q > 1, keep = lr.next(), own2 = dead ? 1 : ramp(s * 0.4, s * 0.4 + 0.5, flowering ? Math.max(up * 0.75, rise) : up), len = rng.uniform(...P.leaf_length_in) * size * (small ? 0.55 : 1) * lerp(0.35, 1, own2) * lerp(0.7, 1, age) * lerp(1, 0.75, dry), ly = pair + q * Math.PI + (small ? 0.75 : 0) + lr.uniform(-0.3, 0.3), lt = lr.uniform(0.86, 1.14), rise0 = lerp(0.35, 0.85, s) + (small ? 0.35 : 0) + lr.uniform(-0.2, 0.2), roll = lr.uniform(-0.35, 0.35), bend = lr.uniform(0.4, 0.9);
        if (own2 < 0.05 || (small && lr.next() > P.tuft_share) || keep > lerp(1, S.dead_leaf_keep * (1 - 0.8 * worn), ramp(0.6, 1, dry))) continue;
        const c1 = mix(mix(green, C.young_leaf_color, 0.55 * ramp(0.6, 1, s) + 0.4 * (1 - own2)), mix(C.fall_leaf_color, C.fall_leaf_color_2, keep), ramp(keep * 0.35, 0.65, dry)), c = mix(c1, straw, ramp(0.6, 1, dry));
        leaf(b, ...p, { yaw: ly, len, width: len * P.leaf_width_share * lerp(1, 0.55, dry), rise: lerp(rise0, -0.5, ramp(0.4, 1, dry)), bend: bend * lerp(1, 1.7, dry), roll, fold: 0.2, across: small ? 2 : 3, rows: 2, floor: 0.15 + 0.6 * keep, cell: BLADE }, () => c, tone * lt * lerp(0.72, 1, ramp(0, 0.6, s)));
      }
    }
    if (!flowering || (!dead && rise < 0.5)) return;

    // ---- The flowers ---- in the upper pairs. Each has its own day.
    const n = Math.round(P.flowers_per_stem * (bloomYear === 1 ? 0.7 : 1));
    for (let k = 0; k < n; k++) {
      const fr = makeRng(seed * 307 + i * 29 + k), s = lerp(P.flower_from, 0.97, clamp01((k + fr.next()) / n)), side = free + k * 2.4 + fr.uniform(-0.4, 0.4), start = lerp(S.first_open, S.last_open, (k * 0.618 + fr.uniform(-0.1, 0.1) + i * 0.13 + 1) % 1), stay = fr.next(), wide = fr.uniform(0.88, 1.12), kt = fr.uniform(0.95, 1.07), deep = clamp01(fr.next() + bluer), tilt = fr.uniform(0.5, 1.05);
      const t = dead ? 9 : st.head < 1 ? -9 : st.head - start, over = ramp(S.flower_life, S.flower_life + 0.05, t), wilt = ramp(S.flower_life + 0.08, S.flower_life + 0.2, t), p = pointOn(pts, s);
      if (t < -0.6 || (dead && stay > lerp(0.9, S.old_pod_keep, worn))) continue;
      const lift = P.flower_lift_in * wide, d = unit([Math.cos(side) * Math.cos(tilt), Math.sin(tilt), Math.sin(side) * Math.cos(tilt)]), q = [p[0] + d[0] * lift * 0.3, p[1] + d[1] * lift * 0.3, p[2] + d[2] * lift * 0.3], L = P.flower_length_in * wide, w = P.flower_width_in * wide, tint = mix(C.flower_color, C.flower_color_2, deep);
      const calyx = mix(C.calyx_color, mix(C.pod_color, C.weathered_color, 0.4 * worn), Math.max(ramp(0.4, 0.9, t) * 0.8, dry));
      egg(b, p, d, L * 0.42, L * 0.11, 3, 0.55, calyx, calyx, kt); // The calyx, with the capsule in it later.
      if (t < 0) { const m = ramp(-0.14, 0, t); if (m > 0) egg(b, q, d, L * lerp(0.35, 1, m), L * lerp(0.05, 0.1, m), 3, 0.7, C.calyx_color, mix(C.calyx_color, tint, m), kt); continue; }
      if (over < 1) { trumpet(q, d, L, w, ramp(0, 0.02, t) * (1 - 0.8 * over), mix(tint, C.old_flower_color, over), mix(C.throat_color, C.old_flower_color, over), kt); heads.push(new THREE.Vector3(q[0] + d[0] * L, q[1] + d[1] * L, q[2] + d[2] * L)); }
      else if (wilt < 1) egg(b, q, unit([d[0], -0.1, d[2]]), L * 0.75, L * 0.13, 3, 0.75, C.throat_color, mix(C.old_flower_color, C.wilted_color, wilt), kt);
    }
  }
  eachShoot(st, S, P.stems, shoot);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.5 - p.z - p.y * 0.5);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.4, 0));
  return { root, heads };
}
