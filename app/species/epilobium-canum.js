// Epilobium canum (California fuchsia): a low, wide mound of thin, arching stems with small gray-green leaves. From August to October
// narrow scarlet trumpets with long stamens cover it, when most plants are dry. Then slim pods open on white fluff. In winter the gray-tan
// stems stand, with short, gray shoots at their feet.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A stem and each of its side twigs is a strip with a painted, leafy sprig. A trumpet is a tube with
// four sides, a flat painted face, and one card with the stamens.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { atlas, builder, fineMaterial, colorsOf, stem, egg, disc, DISC, SOLID, unit, stemLine, pointOn, eachShoot, mix, ramp, clamp01, TAU, GOLDEN } from '../carpet.js';

const SPRIG = [0, 0.2], DRY = [0.21, 0.34], FACE = [0.36, 0.58], STAMENS = [0.6, 0.72], FLUFF = [0.74, 0.89];

function texture() {
  const rng = makeRng(61);
  const blade = (g, x, y, dx, dy, w, v) => { const l = Math.hypot(dx, dy), nx = (-dy / l) * w, ny = (dx / l) * w; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * 0.4 + nx, y + dy * 0.4 + ny, x + dx, y + dy); g.quadraticCurveTo(x + dx * 0.4 - nx, y + dy * 0.4 - ny, x, y); g.fill(); };
  const sprig = (g, w, h) => {
    const m = w / 2; g.fillStyle = 'rgb(206,206,206)'; g.fillRect(m - 3, 0, 6, h * 0.95);
    for (let i = 0; i < 30; i++) for (const s of [-1, 1]) { const q = i / 30, k = lerp(1, 0.55, q); blade(g, m, h * (0.02 + q * 0.92), s * w * rng.uniform(0.32, 0.48) * k, h * rng.uniform(0.02, 0.07), h * 0.017 * k, Math.round(rng.uniform(176, 252))); if (i % 2) blade(g, m, h * (0.03 + q * 0.92), s * w * rng.uniform(0.12, 0.24), h * rng.uniform(0.04, 0.07), h * 0.012, Math.round(rng.uniform(200, 255))); }
    blade(g, m, h * 0.93, 0, h * 0.065, h * 0.018, 246);
  };
  const dry = (g, w, h) => {
    const m = w / 2; g.lineCap = 'round'; g.strokeStyle = 'rgb(220,220,220)'; g.lineWidth = 7; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.96); g.stroke();
    for (let i = 0; i < 17; i++) { const q = i / 17, s = i % 2 ? 1 : -1, y = h * (0.05 + q * 0.88); g.lineWidth = 3.4; g.beginPath(); g.moveTo(m, y); g.quadraticCurveTo(m + s * w * 0.2, y + h * 0.02, m + s * w * rng.uniform(0.25, 0.46), y + h * rng.uniform(0.03, 0.08)); g.stroke(); if (i % 3 === 0) blade(g, m, y, -s * w * rng.uniform(0.2, 0.4), -h * 0.03, h * 0.008, 236); }
  };
  const face = (g, w, h) => { // Four petals, each cut at the tip.
    g.save(); g.translate(w / 2, h / 2); g.scale(w * DISC, h * DISC);
    for (let i = 0; i < 4; i++) { g.save(); g.rotate((i / 4) * TAU); g.beginPath(); g.moveTo(0.02, 0); g.bezierCurveTo(0.12, -0.18, 0.32, -0.27, 0.49, -0.17); g.lineTo(0.36, 0); g.lineTo(0.49, 0.17); g.bezierCurveTo(0.32, 0.27, 0.12, 0.18, 0.02, 0); g.closePath(); g.fillStyle = 'rgb(255,250,244)'; g.fill(); g.strokeStyle = 'rgba(190,150,150,0.6)'; g.lineWidth = 0.014; g.stroke(); g.restore(); }
    g.beginPath(); g.arc(0, 0, 0.12, 0, TAU); g.fillStyle = 'rgb(190,120,120)'; g.fill(); g.restore();
  };
  const stamens = (g, w, h) => { g.lineCap = 'round'; const m = w / 2; for (const [o, top, v] of [[-0.8, 0.6, 236], [-0.45, 0.72, 250], [0.1, 0.98, 255], [0.45, 0.68, 244], [0.8, 0.57, 236]]) { g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = w * 0.07; g.beginPath(); g.moveTo(m + o * w * 0.12, 0); g.lineTo(m + o * w * 0.4, h * top); g.stroke(); g.beginPath(); g.ellipse(m + o * w * 0.4, h * top * 0.985, w * 0.07, h * 0.018, 0, 0, TAU); g.fillStyle = 'rgb(255,244,190)'; g.fill(); } };
  const fluff = (g, w, h) => { g.lineCap = 'round'; for (let i = 0; i < 90; i++) { const o = rng.uniform(-1, 1); g.strokeStyle = `rgba(255,255,255,${rng.uniform(0.6, 0.95)})`; g.lineWidth = 2.2; g.beginPath(); g.moveTo(w / 2, h * 0.1); g.quadraticCurveTo(w / 2 + o * w * 0.4, h * 0.35, w / 2 + o * w * 0.45, h * rng.uniform(0.45, 0.95)); g.stroke(); } };
  return atlas(1024, 640, [[...SPRIG, sprig, 218], [...DRY, dry, 218], [...FACE, face, 235], [...STAMENS, stamens, 245], [...FLUFF, fluff, 250]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(), P.glow, 'cafuchsia') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

// A trumpet from p along d: a slim tube that gets wider, a flat face at its end, and stamens that stick out. fresh: 0 (withered) to 1.
function trumpet(b, p, d, len, w, turn, c0, c1, cs, tone) {
  const e = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], a = unit([d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]), f = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]], first = b.count();
  for (const [s, r, c] of [[0, 0.09, c0], [0.8, 0.2, c1]]) for (let i = 0; i < 4; i++) { const t = turn + (i / 4) * TAU, n = [0, 1, 2].map((q) => a[q] * Math.cos(t) + f[q] * Math.sin(t)); b.vert(...[0, 1, 2].map((q) => p[q] + d[q] * len * s + n[q] * r * w), n[0], n[1] + 0.45, n[2], c, tone, SOLID, s); }
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; b.tri(first + i, first + 4 + i, first + 4 + j); b.tri(first + i, first + 4 + j, first + j); }
  const mouth = [0, 1, 2].map((q) => p[q] + d[q] * len * 0.78);
  disc(b, mouth, d, w, { cell: FACE, sides: 5, cup: 0.26, turn, light: 0.6 }, c1, c1, tone);
  const g = b.count(), out = len * 0.75, sw = w * 0.3;
  for (const v of [0, 1]) for (const o of [-1, 1]) b.vert(...[0, 1, 2].map((q) => mouth[q] + d[q] * out * v + a[q] * sw * o - (q === 1 ? out * 0.12 * v : 0)), a[0] * o * 0.3, 1, a[2] * o * 0.3, cs, tone, o < 0 ? STAMENS[0] : STAMENS[1], v);
  b.join(g, 2, 2);
}

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, lerp(W.min, W.max, P.spread_range[0]), lerp(W.min, W.max, P.spread_range[1])) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.35, 0.35), red = own.next(), tint = mix(C.flower_color, C.flower_color_2, red);

  // A strip along the points that carries a painted sprig. Two of them cross.
  function sprig(pts, w, cell, color, tone, turnS, planes = 2) {
    for (let q = 0; q < planes; q++) {
      const first = b.count(), a = turnS + (q * Math.PI) / 2, ex = Math.cos(a), ez = Math.sin(a);
      pts.forEach((p, j) => { const s = j / (pts.length - 1), c = color(s), k = (w / 2) * lerp(1, 0.7, s); for (const o of [-1, 1]) b.vert(p[0] + ex * k * o, p[1] + (q ? 0.25 * k * o : 0), p[2] + ez * k * o, ex * o * 0.4, 0.88, ez * o * 0.4, c, tone, o < 0 ? cell[0] + 0.002 : cell[1] - 0.002, s); });
      b.join(first, pts.length, 2);
    }
  }

  // ---- One stem ---- from a wide base, up and out. Side twigs fill the mound.
  function shoot(i, old, flowering, age, bloomYear) {
    const rng = makeRng(seed * 101 + i), out = Math.sqrt((i + 0.3) / P.stems), a = turn + i * GOLDEN + rng.uniform(-0.35, 0.35), dead = old || !!st.dead, worn = st.winter, late = rng.uniform(0, 0.3), stand = rng.next(), hue = clamp01(rng.next() + hue0), tone = rng.uniform(1 - P.tone, 1 + P.tone), pick = rng.next(), ts = rng.uniform(0, TAU), curve = rng.uniform(0.7, 1.3);
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const wide = lerp(0.52, 1, flowering ? Math.min(1, bloomYear / 4) : 0.3 * age), up = dead ? 1 : ramp(late, 1, st.leafGrow), rise = dead ? 1 : st.stemGrow, size = flowering ? lerp(S.spring_height * up, 1, rise) * (bloomYear === 1 ? S.first_bloom_height : 1) : S.seedling_height * up * lerp(0.6, 1, age);
    // The mound: the end of each stem is on a dome.
    const R = reach * wide, r0 = R * P.base_share * out, r1 = R * lerp(0.1, 0.93, out) * rng.uniform(0.9, 1.02), top = height * Math.sqrt(1 - (0.96 * out) ** 2) * rng.uniform(0.82, 1.04), dx = r1 - r0, len = Math.hypot(dx, top) * 1.06 * size;
    if (len < 0.5) return;
    const mid = Math.atan2(dx, top), bow = 0.5 * curve * out, pts = stemLine(Math.cos(a) * r0, Math.sin(a) * r0, a, Math.max(-0.2, mid - bow * 0.45), bow, len, 4);
    const dry = dead ? 1 : ramp(0.55 * pick, 0.55 + 0.45 * pick, st.fall), straw = mix(mix(C.dead_stem_color, C.dead_stem_color_2, pick), C.weathered_color, 0.6 * worn), green = mix(mix(C.leaf_color, C.leaf_color_2, hue), C.young_leaf_color, dead ? 0 : 0.6 * (1 - rise)), c = mix(mix(green, C.fall_leaf_color, 0.7 * ramp(0, 0.6, dry) * (0.4 + 0.6 * stand)), straw, ramp(0.6, 1, dry)), cell = dry > 0.8 ? DRY : SPRIG, shade = (s) => mix(mix(C.shade_color, c, dead ? 0.8 : 0.35), c, ramp(0, 0.65, s));
    sprig(pts, P.sprig_width_in * Math.min(1, 0.35 + len / 14), cell, shade, tone, ts);
    const twigs = len > 5 ? P.twigs : 0;
    const ends = [[pts, 1]];
    for (let k = 0; k < twigs; k++) {
      const tr = makeRng(seed * 211 + i * 17 + k), s = lerp(0.12, 0.8, (k + tr.next() * 0.7) / twigs), p = pointOn(pts, s), ty = a + (k % 2 ? 1 : -1) * tr.uniform(0.6, 1.5), tl = len * lerp(0.42, 0.26, s) * tr.uniform(0.8, 1.2), line = stemLine(0, 0, ty, 0.55 + 0.4 * out, 0.25, tl, 2).map((v) => [v[0] + p[0], v[1] + p[1] - 0.05, v[2] + p[2]]);
      sprig(line, P.sprig_width_in * 0.85 * Math.min(1, 0.35 + len / 14), cell, (q) => shade(s + 0.3 * q), tone * tr.uniform(0.9, 1.1), ts + k, 1);
      ends.push([line, 0.8]);
    }
    if (!flowering || (!dead && rise < 0.85)) return;

    // ---- The trumpets ---- near the ends, level or a little down. They open over weeks, and then a pod is there.
    const count = Math.round(P.flowers_per_stem * (bloomYear === 1 ? 0.6 : 1));
    for (let k = 0; k < count; k++) {
      const fr = makeRng(seed * 307 + i * 29 + k), [line, w0] = ends[k % ends.length], s = lerp(1 - P.flower_zone, 1, Math.sqrt(fr.next())), p = pointOn(line, s), fy = a + fr.uniform(-1.5, 1.5), start = lerp(S.first_open, S.last_open, clamp01((k + fr.next()) / count)), life = S.flower_life * fr.uniform(0.8, 1.2), t = dead ? 9 : st.head < 1 ? -9 : st.head - start, big = fr.uniform(0.85, 1.12), kt = fr.uniform(0.92, 1.08), stay = fr.next(), dip = fr.uniform(-0.55, 0.35);
      const d = unit([Math.cos(fy), dip, Math.sin(fy)]), hot = mix(tint, C.flower_color_2, 0.5 * fr.next());
      if (t < -0.35) continue;
      if (t < 0) { egg(b, p, unit([d[0], d[1] + 0.3, d[2]]), P.flower_length_in * 0.6 * ramp(-0.4, 0, t) * big, P.flower_width_in * 0.11, 3, 0.7, C.calyx_color, hot, kt); continue; }
      if (t < life) { trumpet(b, p, d, P.flower_length_in * big * lerp(0.7, 1, ramp(0, 0.04, t)), P.flower_width_in * big, fr.uniform(0, 1.5), mix(C.calyx_color, hot, 0.75), hot, C.stamen_color, kt); heads.push(new THREE.Vector3(...p)); continue; }
      if (fr.next() > P.pod_share || stay > lerp(1, S.old_pod_keep, dead ? worn : 0)) continue;
      const grown = dead ? 1 : ramp(life, life + 0.6, t), burst = dead ? 1 : ramp(4.2 + 0.5 * stay, 4.4 + 0.5 * stay, st.head), pd = unit([d[0] * 0.5, 0.75, d[2] * 0.5]), pc = mix(mix(C.pod_color, C.calyx_color, 0.4 * (1 - grown)), straw, Math.max(0.8 * burst, dry));
      egg(b, p, pd, P.pod_length_in * grown * w0, 0.07, 3, 0.5, pc, pc, kt);
      if (burst > 0.3 && stay < 0.7 * (1 - 1.5 * worn)) { const f = b.count(), sl = P.fluff_in * burst, q0 = pointOn([p, p.map((v, q) => v + pd[q] * P.pod_length_in)], 0.55); for (const v of [0, 1]) for (const o of [-1, 1]) b.vert(q0[0] - d[2] * sl * 0.45 * o, q0[1] + sl * v, q0[2] + d[0] * sl * 0.45 * o, 0, 1, 0, C.fluff_color, 1, o < 0 ? FLUFF[0] : FLUFF[1], v); b.join(f, 2, 2); }
    }
  }
  eachShoot(st, S, P.stems, shoot);

  // ---- The gray shoots at the base ---- they come with the winter rains, and grow into the stems of spring.
  const lateW = st.dead && st.leafGrow < 1, m = lateW ? st.lastMaturity : st.maturity, there = st.dead ? ramp(0, 0.9, st.winter) : (st.oldLeaves ? 1 : 0) * (1 - ramp(0.2, 0.8, st.leafGrow));
  if (there > 0.05) for (let i = 0, n = Math.round(P.winter_shoots * m); i < n; i++) {
    const rng = makeRng(seed * 601 + i), a = turn + i * GOLDEN + rng.uniform(-0.4, 0.4), r = reach * 0.8 * lerp(0.35, 1, Math.min(1, (lateW ? st.oldBloomYear : st.bloomYear) / 4)) * Math.sqrt((i + 0.5) / n), len = rng.uniform(...P.winter_shoot_in) * there;
    sprig(stemLine(Math.cos(a) * r, Math.sin(a) * r, a, rng.uniform(0.2, 0.8), 0.2, len, 2), Math.min(1.6, len * 0.6), SPRIG, (s) => mix(C.shade_color, C.young_leaf_color, 0.5 + 0.5 * s), rng.uniform(0.9, 1.1), a);
  }

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.4 - p.z - p.y * 0.4);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.5, 0));
  return { root, heads };
}
