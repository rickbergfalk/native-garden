// Sisyrinchium campestre (prairie blue-eyed grass): a small, stiff tuft of narrow, flat leaves, like a tiny iris. In May and June,
// pale blue stars with six parts and a yellow center open at the tips of its flat stems. Then tiny round capsules turn from
// green to tan. It is an iris relative, not a grass. The leaves are gone in winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). The flowers are larger than life, because the real ones do not show in the garden view.
//
// sisyrinchium-bellum.js uses this code too. It sets these optional look values: star (the colors and the shape of the petals),
// and in the season block winter_growth and green_from (new leaves come up in winter, before the calendar's spring), dead_flat
// (how far the dead tuft lies down) and winter_loss (the share of the dead tuft that is gone by spring).

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { atlas, builder, fineMaterial, colorsOf, leaf, stem, egg, disc, DISC, unit, stemLine, pointOn, mix, ramp, clamp01, TAU } from '../carpet.js';

const BLADE = [0, 0.18], STAR = [0.2, 0.86];

const STAR_LOOK = { petals: ['rgb(202,219,255)', 'rgb(182,204,252)'], vein: 'rgba(84,92,190,0.8)', ring: null, wide: 1, notch: 0, eye: 1, fill: 240 };

function texture(P) {
  const L = { ...STAR_LOOK, ...P.star };
  const blade = (g, w, h) => {
    const m = w / 2;
    g.beginPath(); g.moveTo(m - w * 0.36, 0); g.lineTo(m - w * 0.4, h * 0.55); g.quadraticCurveTo(m - w * 0.3, h * 0.9, m, h * 0.99); g.quadraticCurveTo(m + w * 0.3, h * 0.9, m + w * 0.4, h * 0.55); g.lineTo(m + w * 0.36, 0); g.closePath(); g.fillStyle = 'rgb(214,214,214)'; g.fill();
    g.save(); g.clip(); for (const [o, v] of [[-0.22, 186], [0, 250], [0.22, 186]]) { g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = w * 0.07; g.beginPath(); g.moveTo(m + o * w, 0); g.lineTo(m + o * w * 0.6, h * 0.95); g.stroke(); } g.restore();
  };
  const star = (g, w, h) => {
    g.save(); g.translate(w / 2, h / 2); g.scale(w * DISC, h * DISC);
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate((i / 6) * TAU);
      const k = L.wide, n = L.notch; // notch: the end is cut in, with a small point in the middle.
      g.beginPath(); g.moveTo(0.03, -0.04); g.bezierCurveTo(0.16, -0.13 * k, 0.33, -0.15 * k, 0.42 + 0.5 * n, -0.05 - 0.9 * n);
      if (n) g.lineTo(0.445, -0.022); g.lineTo(0.495, 0); if (n) g.lineTo(0.445, 0.022);
      g.lineTo(0.42 + 0.5 * n, 0.05 + 0.9 * n); g.bezierCurveTo(0.33, 0.15 * k, 0.16, 0.13 * k, 0.03, 0.04); g.closePath();
      g.fillStyle = L.petals[i % 2]; g.fill();
      g.strokeStyle = L.vein; g.lineWidth = 0.011; for (const o of [-0.03, 0, 0.03]) { g.beginPath(); g.moveTo(0.1, o * 0.6); g.lineTo(0.36, o * 1.7); g.stroke(); }
      g.restore();
    }
    if (L.ring) { g.beginPath(); g.arc(0, 0, 0.19 * L.eye, 0, TAU); g.fillStyle = L.ring; g.fill(); }
    g.beginPath(); g.arc(0, 0, 0.135 * L.eye, 0, TAU); g.fillStyle = 'rgb(255,214,30)'; g.fill();
    g.beginPath(); g.arc(0, 0, 0.05 * L.eye, 0, TAU); g.fillStyle = 'rgb(214,150,20)'; g.fill();
    g.restore();
  };
  return atlas(512, 256, [[...BLADE, blade, 212], [...STAR, star, L.fill]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(P), P.glow, 'blueeyedgrass') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, lerp(W.min, W.max, P.spread_range[0]), W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), blue = own.next(), tint = mix(C.flower_color, C.flower_color_2, blue);

  // How far the new leaves are before the calendar's spring. A plant in its first spring has none.
  const early = (S.winter_growth ?? 0) * (st.dead ? ramp(S.green_from ?? 0, 1, st.winter) : st.lastMaturity ? 1 : 0);

  // One year's tuft. old: last year's, which lies flat and tan. fresh: the new leaves that come up in winter around the dead tuft.
  function year(old, age, bloomYear, fresh = false) {
    const dead = !fresh && (old || !!st.dead), decay = Math.max(old ? st.oldDecay : 0, dead ? (S.winter_loss ?? 0) * st.winter : 0), flat = (S.dead_flat ?? 1) * (dead ? 1 : fresh ? 0 : ramp(0.8, 1, st.fall)), stems = stemCount(S.first_bloom_stems, P.stems, bloomYear), leaves = Math.round(P.leaves * lerp(S.young_share, 1, age));

    // The line of blade i: a fan from a small crown. In winter it lies on the ground.
    function line(rng, share, len, N) {
      const a = turn + rng.uniform(0, TAU), out = Math.sqrt(share), r = P.base_radius_in * out * lerp(0.5, 1, age), most = Math.asin(clamp01((reach - r - P.edge_in) / Math.max(len, reach))), lean = Math.min(rad(lerp(...P.lean_deg, out)) + rng.uniform(-0.05, 0.08), most * 0.95), bow = rng.uniform(0, 0.12) * (1 - flat), now = lerp(lean, 1.35 + 0.12 * rng.next(), flat); // A blade that falls gets shorter, as it breaks and curls, so the tuft stays narrow.
      return { a, pts: stemLine(Math.cos(a) * r, Math.sin(a) * r, a, now, bow, Math.min(len, Math.max(0.5, reach - r - P.edge_in) / Math.sin(Math.max(0.02, now + bow * 0.5))), N) };
    }
    for (let i = 0; i < leaves; i++) {
      const rng = makeRng(seed * 401 + i), late = rng.uniform(0, 0.3), up = dead ? 1 : ramp(late, 1, fresh ? early : Math.max(early, st.leafGrow)), keep = rng.next(), hue = clamp01(rng.next() + hue0), tone = rng.uniform(1 - P.tone, 1 + P.tone), len = height * rng.uniform(...P.leaf_height_share) * lerp(0.12, 1, up) * lerp(0.6, 1, age), tired = dead ? 1 : fresh ? 0 : ramp(keep * 0.5, keep * 0.5 + 0.5, st.fall), tip = rng.uniform(0.55, 1), turnW = rng.uniform(0, Math.PI);
      const { pts } = line(rng, (i + 0.4) / P.leaves, len, 3);
      if (up < 0.03 || keep < decay) continue;
      const green = mix(mix(C.leaf_color, C.leaf_color_2, hue), C.summer_leaf_color, dead ? 1 : fresh ? 0 : ramp(3.2, 4.6, st.head)), c = mix(mix(green, C.fall_leaf_color, ramp(0, 0.6, tired)), C.dead_leaf_color, ramp(0.6, 1, tired));
      // A flat blade on its edge, like an iris leaf: it faces its own way.
      const f = b.count(), ax = Math.cos(turnW), az = Math.sin(turnW);
      pts.forEach((p, j) => { const s = j / (pts.length - 1), w = P.leaf_width_in / 2, cc = mix(mix(C.shade_color, c, 0.35 + 0.65 * ramp(0, 0.5, s)), C.tip_color, 0.35 * ramp(0.8, 1, s) * tip); for (const o of [-1, 1]) b.vert(p[0] + ax * w * o, p[1], p[2] + az * w * o, -az * 0.5, 0.8, ax * 0.5, cc, tone, o < 0 ? BLADE[0] : BLADE[1], s); });
      b.join(f, pts.length, 2);
    }

    if (fresh) return;

    // The flat stems, each with a bract that points up, and a few flowers one after another.
    for (let i = 0; i < stems; i++) {
      const rng = makeRng(seed * 101 + i), late = rng.uniform(0, 0.3), rise = dead ? 1 : ramp(late * 0.5, 1, st.stemGrow), keep = rng.next(), len = height * rng.uniform(...P.stem_height_share) * lerp(0.15, 1, rise) * (bloomYear === 1 ? 0.8 : 1), tone = rng.uniform(1 - P.tone, 1 + P.tone), lag = rng.uniform(0, S.stem_lag), pour = rng.uniform(0, TAU);
      const { a, pts } = line(rng, (i + 0.6) / P.stems, len, 3);
      if (rise < 0.06 || keep < decay || (dead && keep < 0.35)) continue;
      const dry = dead ? 1 : Math.max(ramp(0, 0.6, st.fall), 0.75 * ramp(4.1, 4.9, st.head)), sc = mix(C.stem_color, C.dead_leaf_color, dry), top = pts[pts.length - 1], ur = pointOn(pts, 0.8), ax = unit([top[0] - ur[0], top[1] - ur[1] + 0.001, top[2] - ur[2]]);
      stem(b, pts, P.stem_width_in, (s) => mix(C.shade_color, sc, 0.4 + 0.6 * s), tone);
      leaf(b, ...top, { yaw: a, len: P.bract_in * lerp(0.5, 1, rise), width: P.leaf_width_in * 1.1, rise: lerp(1.25, 0.1, flat), rows: 1, cell: BLADE }, (s) => mix(mix(C.bract_color, sc, 0.4), C.dead_leaf_color, dry), tone);
      if (!dead && rise < 0.6) continue;
      for (let k = 0; k < P.flowers_per_stem; k++) {
        const fr = makeRng(seed * 307 + i * 19 + k), start = lerp(S.first_open, S.last_open, (k + fr.uniform(0, 0.5)) / P.flowers_per_stem) + lag, t = dead ? 9 : st.head < 1 ? -9 : st.head - start, life = S.flower_life * fr.uniform(0.85, 1.15), fy = pour + k * 2.3 + fr.uniform(-0.4, 0.4), tilt = fr.uniform(0.5, 1.15), kt = fr.uniform(0.95, 1.05), over = ramp(life, life + 0.05, t);
        if (t < -0.35) continue;
        const d = unit([Math.cos(fy) * Math.cos(tilt) + ax[0] * 0.3, Math.sin(tilt), Math.sin(fy) * Math.cos(tilt) + ax[2] * 0.3]), L = P.flower_stalk_in * fr.uniform(0.7, 1.15), tip = [0, 1, 2].map((q) => top[q] + d[q] * L * (q === 1 ? 1 : 0.7)), ripe = dead ? 1 : ramp(life + 0.4, life + 1.1, t), lost = fr.next() < (dead ? 0.5 : 0.35 * ramp(4.5, 5, st.head));
        if (over < 1 && t > 0) {
          stem(b, [top, tip], 0.06, () => sc, tone, 1);
          disc(b, tip, unit([d[0] * 0.7, d[1] + 0.25, d[2] * 0.7]), P.flower_width_in * kt * lerp(0.4, 1, ramp(0, 0.03, t)) * (1 - 0.6 * over), { cell: STAR, sides: 6, cup: lerp(0.4, 0.1, ramp(0, 0.05, t)) + 0.3 * over, turn: fr.uniform(0, TAU), light: 0.8 }, C.eye_color, mix(tint, C.old_flower_color, over), kt);
          heads.push(new THREE.Vector3(...tip));
        } else if (t <= 0) egg(b, top, d, L * 1.2, 0.08, 3, 0.6, C.bract_color, C.bud_color, kt);
        else if (!lost) { stem(b, [top, tip], 0.05, () => sc, tone, 1); egg(b, tip, [0, 1, 0], P.capsule_in, P.capsule_in / 2, 4, 0.5, mix(C.capsule_color, C.ripe_capsule_color, ripe), mix(C.bract_color, C.ripe_capsule_color, ripe), kt); }
      }
    }
  }
  const late = !!st.dead && !(st.leafGrow > 0), last = late ? st.lastMaturity : st.maturity;
  if (st.dead && early > 0) year(false, last, 0, true);
  if (st.leafGrow > 0) year(false, st.maturity, st.bloomYear);
  if ((late && st.lastMaturity) || st.oldLeaves) year(true, st.lastMaturity, st.oldBloomYear);

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.5 - p.z - p.y * 0.5);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.5, 0));
  return { root, heads };
}
