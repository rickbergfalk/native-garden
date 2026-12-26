// Monarda punctata (spotted bee balm): stiff, red-brown stems with narrow leaves. In late summer each stem carries tiers, one over
// the other: a ring of pink to nearly white bracts that arch down, and on it a ring of arched, pale yellow flowers with purple
// spots. The bloom climbs from the lowest tier to the top. The bracts stay pink long after the flowers, then turn tan and drop,
// and thin stems with round, dark brown balls stand in winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). It shares no code with monarda-fistulosa.js, whose heads are single and have no tiers.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, stemLine, pointOn, eachShoot, mix, ramp, clamp01, TAU, GOLDEN } from '../carpet.js';

const BLADE = [0, 0.18], BRACT = [0.2, 0.44], FLOWER = [0.46, 0.64], BALL = [0.66, 0.86];

function texture() {
  const blade = (g, w, h) => {
    const m = w / 2, half = (s) => w * 0.47 * (s < 0.35 ? lerp(0.25, 1, Math.sin((s / 0.35) * Math.PI / 2)) : Math.pow(Math.max(0, 1 - (s - 0.35) / 0.65), 0.75));
    g.fillStyle = 'rgb(198,198,198)'; g.beginPath(); g.moveTo(m, 0);
    for (const d of [1, -1]) for (let i = 0; i <= 60; i++) { const s = d > 0 ? i / 60 : 1 - i / 60, tooth = s > 0.25 && i % 6 === 0 ? 1 : 0.9; g.lineTo(m + d * half(s) * tooth, s * h * 0.99); }
    g.fill(); g.strokeStyle = 'rgb(246,246,246)'; g.lineWidth = w * 0.08; g.beginPath(); g.moveTo(m, 0); g.lineTo(m, h * 0.9); g.stroke();
  };
  const bract = (g, w, h) => {
    const m = w / 2; g.beginPath(); g.moveTo(m - w * 0.12, 0); g.bezierCurveTo(m - w * 0.58, h * 0.25, m - w * 0.5, h * 0.66, m, h * 0.99); g.bezierCurveTo(m + w * 0.5, h * 0.66, m + w * 0.58, h * 0.25, m + w * 0.12, 0);
    g.fillStyle = 'rgb(240,240,240)'; g.fill(); g.save(); g.clip();
    g.strokeStyle = 'rgb(205,200,205)'; g.lineWidth = w * 0.035;
    for (const o of [-0.26, 0, 0.26]) { g.beginPath(); g.moveTo(m + o * w * 0.4, 0); g.quadraticCurveTo(m + o * w * 1.3, h * 0.5, m + o * w * 0.1, h * 0.95); g.stroke(); }
    g.restore();
  };
  const flower = (g, w, h) => { // From its base, over the arch, to the mouth. The spots are purple in every light.
    const m = w / 2; g.beginPath(); g.moveTo(m - w * 0.14, 0); g.bezierCurveTo(m - w * 0.2, h * 0.3, m - w * 0.48, h * 0.45, m - w * 0.4, h * 0.8); g.lineTo(m - w * 0.2, h * 0.99); g.lineTo(m, h * 0.88); g.lineTo(m + w * 0.2, h * 0.99); g.lineTo(m + w * 0.4, h * 0.8); g.bezierCurveTo(m + w * 0.48, h * 0.45, m + w * 0.2, h * 0.3, m + w * 0.14, 0);
    g.fillStyle = 'rgb(250,250,250)'; g.fill(); g.fillStyle = 'rgb(130,70,110)'; const r = makeRng(9);
    for (let i = 0; i < 26; i++) { const y = r.uniform(0.3, 0.9); g.beginPath(); g.ellipse(m + r.uniform(-0.28, 0.28) * w, y * h, w * 0.045, h * 0.014, 0, 0, TAU); g.fill(); }
  };
  const ball = (g, w, h) => { g.fillStyle = 'rgb(150,150,150)'; g.fillRect(0, 0, w, h); const r = makeRng(5); for (let i = 0; i < 90; i++) { const x = r.uniform(0, w), y = r.uniform(0, h); g.fillStyle = 'rgb(248,248,248)'; g.beginPath(); g.ellipse(x, y, w * 0.045, h * 0.035, 0, 0, TAU); g.fill(); g.fillStyle = 'rgb(105,105,105)'; g.beginPath(); g.ellipse(x, y, w * 0.018, h * 0.014, 0, 0, TAU); g.fill(); } };
  return atlas(512, 256, [[...BLADE, blade, 205], [...BRACT, bract, 235], [...FLOWER, flower, 235], [...BALL, ball, 180]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(), P.glow, 'spottedbalm') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.6, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), pinker = own.uniform(-0.2, 0.45), windYaw = own.uniform(0, TAU), limp = own.uniform(0.8, 1.3), worn = st.winter;

  // One tier around the point p of a stem. t: its own clock: 0 its first flowers open. size: 1 on a main stem.
  // top: the bracts of the last tier stand up more, around a green knob.
  function tier(id, p, t, size, top, dead, dry, tone) {
    const rng = makeRng(seed * 601 + id), spin = rng.uniform(0, TAU), hue = clamp01(0.5 + pinker + rng.uniform(-0.25, 0.25)), stay = rng.next(), grow = dead ? 1 : ramp(-1, -0.25, t), pale = dead ? 1 : ramp(-0.75, -0.1, t), over = ramp(S.tier_life, S.tier_life + 0.15, t);
    if (grow <= 0.03 || (dead && stay < 0.5 * worn * S.ball_loss)) return;
    const rBall = P.ball_in * 0.5 * size * lerp(0.45, 1, grow), tan = mix(C.dry_bract_color, C.dry_bract_color_2, hue), n = Math.round(P.bracts * (size < 0.9 ? 0.8 : 1));
    // The bracts: green first, then nearly white, then pink. The tips stay a little greener.
    const show = mix(C.pale_bract_color, mix(C.bract_color_2, C.bract_color, hue), ramp(-0.35, 0.15, t) * lerp(0.55, 1, hue)), age = ramp(0.15, 0.75, dry + 0.3 * ramp(1.2, 2, t));
    const cIn = mix(mix(C.young_leaf_color, show, pale), tan, age), cOut = mix(mix(C.young_leaf_color, mix(show, C.bract_tip_color, 0.25), pale), tan, age);
    for (let i = 0; i < n; i++) {
      const q = rng.next(), r1 = rng.next(), r2 = rng.uniform(-1, 1), yaw = spin + ((i + 0.3 * r2) / n) * TAU, out = i % 2;
      if (q < ramp(0.35, 1, dry) * S.bract_drop + (dead ? 1.3 * worn : 0)) continue;
      const L = P.bract_length_in * size * lerp(0.75, 1.15, r1) * lerp(0.3, 1, grow) * (out ? 1.08 : 0.92) * lerp(1, 0.8, dry), rise = lerp(1.25, top ? 0.75 : 0.35, ramp(-0.5, 0.05, t)) + 0.12 * r2 - 0.35 * dry, x = Math.cos(yaw) * rBall * 0.3, z = Math.sin(yaw) * rBall * 0.3;
      leaf(b, p[0] + x, p[1] - rBall * 0.35, p[2] + z, { yaw, len: L, width: L * P.bract_width_share * lerp(1, 0.65, dry), rise, bend: lerp(0.3, top ? 1 : P.bract_bend, ramp(-0.4, 0.1, t)) + 0.4 * dry, roll: 0.25 * r2, rows: 2, floor: 0.2, cell: BRACT }, (s) => mix(cIn, cOut, s), tone * lerp(0.9, 1.08, r1));
    }
    // The ball of green calyxes, which dries dark.
    const ballC = mix(C.calyx_color, mix(C.ball_color, C.weathered_color, 0.35 * worn), Math.max(ramp(0.8, 2, t) * 0.7, dry));
    egg(b, [p[0], p[1] - rBall * 0.75, p[2]], [0, 1, 0], rBall * 1.7, rBall * lerp(0.95, 0.85, dry), 6, 0.5, mix(ballC, C.shade_color, 0.25), ballC, tone, BALL);
    // The flowers: they open around the ring, and shrivel in the same order.
    if (t > -0.12 && over < 1 && dry < 0.6) for (let i = 0; i < P.tier_flowers; i++) {
      const when = rng.uniform(-0.1, 0.18), long = rng.uniform(0.85, 1.12), o = ramp(when, when + 0.08, t) * (1 - ramp(S.tier_life + when - 0.08, S.tier_life + when + 0.04, t)), yaw = spin + ((i + 0.5) / P.tier_flowers) * TAU + rng.uniform(-0.15, 0.15);
      if (o <= 0.05) continue;
      const L = P.flower_length_in * long * lerp(0.4, 1, o) * lerp(0.85, 1, size);
      leaf(b, p[0] + Math.cos(yaw) * rBall * 0.6, p[1] + rBall * 0.35, p[2] + Math.sin(yaw) * rBall * 0.6, { yaw, len: L, width: P.flower_width_in, rise: 1.1, bend: 2.5, rows: 3, floor: 0.2, cell: FLOWER, tilt: 0.2 }, (s) => mix(C.flower_base_color, C.flower_color, ramp(0, 0.4, s)), tone);
    }
    if (!dead && dry < 0.5 && t > -0.5) heads.push(new THREE.Vector3(...p));
  }

  // Tiers along the top of a stem. at: the point at a distance (in) below the tip. x: the plant's flower clock less the stem's lag.
  function spire(id, count, at, x, size, dead, dry, tone) {
    for (let k = 0; k < count; k++) tier(id * 8 + k, at(k * P.tier_gap_in * size), dead ? 9 : x - (count - 1 - k) * S.tier_lag, size * (k ? 1 : 0.86), k === 0, dead, dry, tone);
  }

  function shoot(i, old, flowering, age, bloomYear) {
    const rng = makeRng(seed * 101 + i), a = turn + i * GOLDEN + rng.uniform(-0.4, 0.4), out = Math.sqrt((i + 0.3) / P.stems), dead = old || !!st.dead, free = rng.uniform(0, TAU);
    const share = rng.uniform(...P.stem_height_share), late = rng.uniform(0, 0.3), stand = rng.next(), sag = rng.uniform(0.3, 1), hue = clamp01(rng.next() + hue0), red = rng.next(), tone = rng.uniform(1 - P.tone, 1 + P.tone), bow = rad(rng.uniform(...P.stem_bow_deg)), lean0 = rad(lerp(...P.stem_lean_deg, out) * limp + rng.uniform(-3, 3)), lag = rng.uniform(0, S.stem_lag), tiers = Math.round(lerp(...P.tiers, rng.next()) * (bloomYear === 1 ? 0.75 : 1));
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const up = dead ? 1 : ramp(late, 1, st.leafGrow), rise = dead ? 1 : st.stemGrow, tall = height * share * (flowering ? lerp(S.spring_height * up, 1, rise) * (bloomYear === 1 ? S.first_bloom_height : 1) : S.seedling_height * up * lerp(0.7, 1, age));
    if (tall < 0.5) return;
    const dry = dead ? 1 : ramp(0.1 + 0.25 * red, 0.95, st.fall), yaw = Math.atan2(Math.sin(a) * out + Math.sin(windYaw) * 0.25, Math.cos(a) * out + Math.cos(windYaw) * 0.25), r = P.base_radius_in * out * lerp(0.5, 1, age), pts = stemLine(Math.cos(a) * r, Math.sin(a) * r, yaw, lean0 + rad(S.old_stem_lean_deg) * sag * worn, bow, tall, 5);
    const straw = mix(mix(C.dead_stem_color, C.dead_stem_color_2, red), C.weathered_color, 0.5 * worn), stemC = mix(mix(C.stem_color, C.stem_color_2, red), straw, dry), green = mix(C.leaf_color, C.leaf_color_2, hue);
    stem(b, pts, P.stem_width_in, (s) => mix(C.shade_color, stemC, 0.5 + 0.5 * s), tone);
    const x = dead ? 9 : st.head >= 2 ? st.head - 2 - lag : st.stemGrow - 1 - lag, zone = flowering ? ((tiers - 0.4) * P.tier_gap_in) / tall : 0, leafTop = Math.max(0.35, 1 - zone * ramp(0.4, 0.9, rise));

    // Pairs of narrow leaves that arch down, with small ones in their axils.
    const nodes = flowering ? P.nodes : S.seedling_nodes;
    for (let k = 0; k < nodes; k++) {
      const s = lerp(0.06, leafTop, (k + 0.5) / nodes), p = pointOn(pts, s), size = lerp(0.8, 1.05, Math.sin(Math.PI * (k + 0.5) / nodes)), low = 1 - k / nodes;
      for (let q = 0; q < 4; q++) {
        const lr = makeRng(seed * 211 + i * 97 + k * 4 + q), small = q > 1, keep = lr.next(), g = dead ? 1 : ramp(s * 0.4, s * 0.4 + 0.5, flowering ? Math.max(up * 0.75, rise) : up), len = lr.uniform(...P.leaf_length_in) * size * (small ? 0.5 : 1) * lerp(0.35, 1, g) * lerp(0.75, 1, age) * lerp(1, 0.7, dry), roll = lr.uniform(-0.4, 0.4), lt = lr.uniform(0.86, 1.14), rise0 = lr.uniform(0.3, 0.75) + (small ? 0.3 : 0), bend = lr.uniform(0.7, 1.4);
        if (g < 0.05 || keep > lerp(1, S.dead_leaf_keep * (1 - worn), ramp(0.55, 1, dry)) || (!small && keep < 0.75 * low * ramp(2.6, 4, st.head) && !dead)) continue;
        const c = mix(mix(mix(green, C.young_leaf_color, 0.4 * ramp(0.6, 1, s) + 0.4 * (1 - g)), C.fall_leaf_color, ramp(keep * 0.3, 0.6, dry)), straw, ramp(0.6, 1, dry));
        leaf(b, ...p, { yaw: free + (k % 2) * (Math.PI / 2) + q * Math.PI + (small ? 0.5 : 0) + lr.uniform(-0.25, 0.25), len, width: len * P.leaf_width_share * lerp(1, 0.6, dry), rise: lerp(rise0, -0.6, ramp(0.4, 1, dry)), bend, roll, rows: 2, floor: 0.15 + 0.5 * keep, cell: BLADE }, () => c, tone * lt * lerp(0.75, 1, ramp(0, 0.5, s)));
      }
    }
    if (!flowering || (!dead && rise < 0.4)) return;
    const tipSize = lerp(0.9, 1.08, share);
    spire(i * 10, tiers, (d) => pointOn(pts, 1 - d / tall), x, tipSize, dead, dry, tone);

    // Side stems from the upper leaf pairs, with 1 or 2 tiers. They bloom later.
    const sides = Math.round(P.side_stems * (bloomYear === 1 ? 0.5 : 1));
    for (let k = 0; k < sides; k++) {
      const sr = makeRng(seed * 701 + i * 11 + k), from = clamp01(1 - zone - 0.04 - 0.1 * k - sr.uniform(0, 0.05)), len = tall * sr.uniform(...P.side_length_share) * ramp(0.35, 1, rise), ya = free + k * 2.2 + sr.uniform(-0.4, 0.4), count = sr.next() < P.two_tier_share ? 2 : 1, p = pointOn(pts, from), y = x - sr.uniform(0.1, S.side_lag);
      if (len < 1 || p[1] < 1.5) continue;
      const o = lerp(0.42, 0.55, sr.next()), q = [p, [p[0] + Math.cos(ya) * len * o * 0.65, p[1] + len * 0.45, p[2] + Math.sin(ya) * len * o * 0.65], [p[0] + Math.cos(ya) * len * o * 0.95, p[1] + len * 0.95, p[2] + Math.sin(ya) * len * o * 0.95]];
      stem(b, q, P.stem_width_in * 0.75, () => stemC, tone, 1);
      spire(i * 10 + k + 1, count, (d) => pointOn(q, 1 - d / len), y, P.side_size, dead, dry, tone);
    }
  }
  eachShoot(st, S, P.stems, shoot);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.4 - p.z - p.y * 0.4);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.6, 0));
  return { root, heads };
}
