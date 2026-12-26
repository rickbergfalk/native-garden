// Astragalus crassicarpus (ground plum): reddish stems that lie flat around one crown, with blue-green leaves of many small leaflets.
// In spring, short clusters of purple pea flowers stand just above the leaves. Then round, fleshy pods as large as small plums lie
// on the ground around the plant. They turn red on the sunny side, and later dry to tan, wrinkled balls that stay into winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A leaf is one painted feather, like the leaf cards of astragalus-canadensis.js. A flower
// is a small body with a banner. A plum is 48 triangles, and its color depends on how much each side faces the sun.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, unit, stemLine, pointOn, mix, ramp, clamp01, TAU, GOLDEN, SOLID } from '../carpet.js';

// The feather's cell has the shape of the leaf (see leaf_width_share). In a wider cell, the graphics card blurs it along its length too.
const FEATHER = [0, 0.18], BANNER = [0.52, 0.72];

function texture(P) {
  const feather = (g, w, h) => {
    const m = w / 2, n = P.leaflet_pairs;
    g.strokeStyle = 'rgb(226,214,196)'; g.lineWidth = w * 0.022; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.92); g.stroke();
    const one = (x, y, a, L, B, v) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, L / 2, B / 2, L / 2, 0, 0, TAU); g.fillStyle = `rgb(${v},${v},${v})`; g.fill(); g.strokeStyle = 'rgb(246,246,246)'; g.lineWidth = B * 0.12; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, L * 0.9); g.stroke(); g.restore(); };
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n, y = h * lerp(0.1, 0.88, s), L = w * 0.46 * Math.sin(Math.PI * lerp(0.26, 0.86, s)), B = (h * 0.78 / n) * 0.56; // thin, with wide gaps: from far away, narrow gaps close and the leaf looks like one blade
      for (const o of [-1, 1]) one(m, y, -o * lerp(1.2, 0.8, s), L, B, o < 0 ? 204 : 222);
    }
    one(m, h * 0.88, 0, h * 0.11, (h * 0.78 / n) * 0.8, 226);
  };
  const banner = (g, w, h) => {
    const m = w / 2;
    g.beginPath(); g.moveTo(m - w * 0.16, 0); g.bezierCurveTo(m - w * 0.3, h * 0.4, m - w * 0.62, h * 0.75, m - w * 0.2, h * 0.95); g.quadraticCurveTo(m, h * 0.88, m + w * 0.2, h * 0.95); g.bezierCurveTo(m + w * 0.62, h * 0.75, m + w * 0.3, h * 0.4, m + w * 0.16, 0); g.closePath(); g.fillStyle = 'rgb(240,240,240)'; g.fill();
    g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,1)'; g.beginPath(); g.ellipse(m, h * 0.5, w * 0.14, h * 0.24, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(170,140,180,0.7)'; g.lineWidth = w * 0.02; for (const o of [-0.3, -0.15, 0, 0.15, 0.3]) { g.beginPath(); g.moveTo(m + o * w * 0.2, h * 0.2); g.lineTo(m + o * w, h * 0.85); g.stroke(); } g.restore();
  };
  return atlas(512, 256, [[...FEATHER, feather, 214], [...BANNER, banner, 236]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(P), P.glow, 'groundplum') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };
const SUN = unit([0.35, 0.8, 0.45]);

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, lerp(W.min, W.max, P.spread_range[0]), W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), rosy = own.next(), petal = mix(C.flower_color, C.flower_color_2, rosy);

  // A round plum with a short beak. color(sunny): sunny from 0 (the shaded side) to 1.
  function plum(p, r, spin, squash, color, tone) {
    const first = b.count(), N = 8, put = (x, y, z, u) => { const n = unit([x, y, z]), sunny = clamp01(0.5 + 0.7 * (n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2])); b.vert(p[0] + x * r, p[1] + y * r * squash, p[2] + z * r, n[0], n[1] + 0.15, n[2], color(sunny), tone, SOLID, u); };
    put(0, 1.08, 0, 1);
    for (const [y, q, o] of [[0.62, 0.78, 0], [-0.08, 1, 0.5], [-0.72, 0.7, 0]]) for (let i = 0; i < N; i++) { const t = spin + ((i + o) / N) * TAU; put(Math.cos(t) * q, y, Math.sin(t) * q, 0.5); }
    put(0, -1, 0, 0);
    const at = (r2, i) => first + 1 + r2 * N + ((i + N) % N), end = first + 1 + 3 * N;
    for (let i = 0; i < N; i++) { // The middle ring is turned by half a step, so the outline stays round.
      b.tri(first, at(0, i + 1), at(0, i)); b.tri(at(0, i), at(0, i + 1), at(1, i)); b.tri(at(0, i + 1), at(1, i + 1), at(1, i));
      b.tri(at(1, i), at(1, i + 1), at(2, i + 1)); b.tri(at(1, i), at(2, i + 1), at(2, i)); b.tri(at(2, i), at(2, i + 1), end);
    }
  }

  // One year's plant. old: last year's, dry and flat, which goes while the new shoots come up.
  function year(old, age, bloomYear) {
    const dead = old || !!st.dead, decay = old ? st.oldDecay : 0, worn = st.winter || 0, size = lerp(S.young_size, 1, age), n = Math.round(lerp(S.young_stems, P.stems, age)), bearing = stemCount(S.first_bloom_stems, P.stems, bloomYear);
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 101 + i), a = turn + i * GOLDEN + rng.uniform(-0.3, 0.3), ring = (i * 0.618 + 0.2) % 1, late = rng.uniform(0, 0.3), up = dead ? 1 : ramp(late, 1, st.leafGrow), keep = rng.next(), hue = clamp01(rng.next() + hue0), tone = rng.uniform(1 - P.tone, 1 + P.tone), slow = rng.next(), swing = rng.uniform(-0.4, 0.4);
      if (up < 0.03) continue;
      // Some stems rise in the middle, and the others lie flat and turn up at the end.
      const lean = rad(lerp(...P.stem_lean_deg, Math.sqrt(ring))), far = (reach - P.leaf_length_in[1] * 0.85) * rng.uniform(0.88, 1), long = Math.min(far / Math.sin(Math.max(0.35, lean)), height * 1.1 / Math.max(0.12, Math.cos(lean))) * size * lerp(0.2, 1, up), dry = dead ? 1 : ramp(0.3 * slow, 0.7 + 0.3 * slow, st.fall), flat = ramp(0.7, 1, dry);
      const pts = stemLine(Math.cos(a) * 0.4, Math.sin(a) * 0.4, a + swing * 0.3, lerp(lean, 1.5, flat), lerp(-P.stem_turn_up * ring, 0, flat), long, 4);
      const straw = mix(C.dead_stem_color, C.weathered_color, worn), stemC = mix(mix(C.stem_color, C.stem_color_2, slow), straw, dry), green = mix(C.leaf_color, C.leaf_color_2, hue);
      if (keep >= decay) stem(b, pts, P.stem_width_in, (s) => mix(stemC, C.leaf_color_2, 0.35 * s * (1 - dry)), tone);

      for (let k = 0; k < P.leaves_per_stem; k++) {
        const lr = makeRng(seed * 211 + i * 61 + k), s = lerp(0.12, 1, k / (P.leaves_per_stem - 1)), p = pointOn(pts, s), lk = lr.next(), own2 = dead ? 1 : ramp(s * 0.4, s * 0.4 + 0.5, up), len = lr.uniform(...P.leaf_length_in) * lerp(0.75, 1, Math.sin(Math.PI * lerp(0.2, 0.75, s))) * lerp(0.3, 1, own2) * lerp(1, 0.8, ring) * size, ly = a + (k === P.leaves_per_stem - 1 ? 0 : (k % 2 ? 1 : -1) * lr.uniform(0.6, 1.35)), rise0 = lr.uniform(...P.leaf_rise) + 0.25 * (1 - ring), lt = lr.uniform(0.88, 1.12), bend = lr.uniform(0.2, 0.7), roll = lr.uniform(-0.3, 0.3);
        if (own2 < 0.05 || lk < decay || lk > lerp(1, S.dead_leaf_keep * (1 - 0.7 * worn), flat)) continue;
        const c1 = mix(mix(green, C.young_leaf_color, 0.6 * (1 - own2) + 0.35 * ramp(0.7, 1, s)), C.fall_leaf_color, ramp(lk * 0.4, lk * 0.4 + 0.45, dry)), c = mix(c1, straw, ramp(0.7, 1, dry));
        leaf(b, ...p, { yaw: ly, len: len * lerp(1, 0.8, flat), width: len * P.leaf_width_share * lerp(1, 0.6, flat), rise: lerp(rise0, 0.05, flat), bend: lerp(bend, 0.1, flat), roll, fold: 0.18 + 0.3 * flat, across: 3, rows: 2, floor: 0.2 + 0.7 * lk * (1 - flat), cell: FEATHER }, (q) => mix(mix(C.shade_color, c, 0.6), c, ramp(0, 0.4, q)), tone * lt * lerp(0.78, 1, s));
      }

      // ---- One cluster ---- on a short stalk near the end of the stem. The stalk goes down when its plums grow heavy.
      if (i >= bearing) continue;
      const cr = makeRng(seed * 307 + i), cs = cr.uniform(0.45, 0.85), p = pointOn(pts, dead ? 0.6 : cs), lag = cr.uniform(0, S.stem_lag), rise = dead ? 1 : ramp(0.35, 1, st.stemGrow) * ramp(0.3, 0.9, up), t = dead ? 9 : st.head < 1 ? -9 : st.head - lag, down = dead ? 1 : ramp(3.15, 3.7, t), swell = dead ? 1 : ramp(2.7, S.plum_full, t), cy = a + cr.uniform(-0.5, 0.5);
      if (rise <= 0) continue;
      const lift = P.cluster_lift_in * cr.uniform(0.8, 1.15) * rise, tip = [p[0] + Math.cos(cy) * lift * 0.3, p[1] + lift, p[2] + Math.sin(cy) * lift * 0.3];
      if (down < 1) {
        if (swell < 0.6) stem(b, [p, mix(p, tip, 0.5), mix(tip, [tip[0], p[1] + 0.6, tip[2]], down)], P.stem_width_in * 0.9, () => stemC, tone);
        for (let k = 0; k < P.flowers; k++) {
          const fr = makeRng(seed * 503 + i * 41 + k), s = k / (P.flowers - 1), fy = k * GOLDEN + cy, open = ramp(1.9 + 0.35 * s, 2.02 + 0.35 * s, t), over = ramp(2.75 + 0.25 * s, 3.05 + 0.25 * s, t), kt = fr.uniform(0.92, 1.08), el = lerp(0.25, 1.15, s) * lerp(1.1, 1, open);
          if (over >= 1) continue;
          const L = P.flower_length_in * lerp(0.35, 1, open) * lerp(1, 0.8, over) * rise, q = [tip[0], tip[1] - down * lift * 0.6 + (s - 0.5) * P.cluster_in * lerp(0.7, 1, open), tip[2]], d = [Math.cos(fy) * Math.cos(el), Math.sin(el), Math.sin(fy) * Math.cos(el)], c = mix(petal, C.old_flower_color, over);
          egg(b, q, d, L, L * lerp(0.22, 0.15, open), 3, 0.62, C.calyx_color, mix(C.calyx_color, c, lerp(0.4, 1, open)), kt);
          if (open > 0.3) leaf(b, q[0] + d[0] * L * 0.4, q[1] + d[1] * L * 0.4, q[2] + d[2] * L * 0.4, { yaw: fy, len: L * 0.8, width: L * 0.72, rise: el + 0.55 * open, bend: -0.5 * open, fold: -0.35, across: 3, rows: 1, cell: BANNER }, (s2) => mix(C.flower_base_color, c, ramp(0, 0.6, s2)), kt);
          if (k === P.flowers - 1) heads.push(new THREE.Vector3(...q));
        }
      }
      // The plums lie just outside or between the leaves, where they show.
      if (swell <= 0) continue;
      const count = 1 + Math.round(cr.next() * (P.plums - 1)), pr = (reach - P.plum_in * 1.4) * cr.uniform(0.62, 0.98) * size;
      for (let k = 0; k < count; k++) {
        const fr = makeRng(seed * 601 + i * 13 + k), stay = fr.next(), ripe = dead ? 1 : ramp(S.plum_dry[0], S.plum_dry[1], st.head + fr.uniform(-0.08, 0.08)), r = (P.plum_in / 2) * fr.uniform(0.85, 1.12) * lerp(0.25, 1, swell) * lerp(1, 0.86, ripe), blush = dead ? 1 : ramp(0.2, 0.9, swell + fr.uniform(-0.15, 0.15)), g = cy + k * 2.2;
        if (stay < 0.35 * ripe * ramp(0.2, 1, worn) + decay) continue;
        const far2 = k ? P.plum_in * 0.62 : 0, at = [Math.cos(cy) * pr + Math.cos(g) * far2, r * 0.92 + fr.uniform(0, 0.25) * (k ? 1 : 2) * (1 - ripe), Math.sin(cy) * pr + Math.sin(g) * far2], red = mix(C.plum_color, C.plum_color_2, fr.next()), tan = mix(mix(C.dry_plum_color, C.dry_plum_color_2, fr.next()), C.weathered_color, 0.6 * worn);
        if (!k && ripe < 0.9) stem(b, [p, [lerp(p[0], at[0], 0.6), at[1] + 0.6, lerp(p[2], at[2], 0.6)], at], P.stem_width_in * 0.8, () => stemC, tone);
        plum(at, r, fr.uniform(0, TAU), fr.uniform(0.86, 1), (sunny) => mix(mix(C.green_plum_color, red, clamp01(blush * (sunny * 1.7 - 0.2))), mix(mix(tan, C.shade_plum_color, 0.4), tan, sunny), ripe), fr.uniform(0.92, 1.08));
      }
    }
  }
  if (st.leafGrow > 0) year(false, st.maturity, st.bloomYear);
  if ((st.dead && !(st.leafGrow > 0) && st.lastMaturity) || st.oldLeaves) year(true, st.lastMaturity, st.oldBloomYear);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.5 - p.z - p.y * 0.5);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.4, 0));
  return { root, heads };
}
