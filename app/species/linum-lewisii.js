// Linum lewisii (Lewis flax): a light, open spray of very thin stems that arch outward, with tiny blue-green leaves. From mid-May to
// July flat, sky-blue flowers with five petals open near the nodding tips. Each one lasts a morning, and new ones follow for weeks. Then
// round capsules turn from green to gold, and the dry stems stand in winter over a few short, blue-green shoots.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant is one mesh (see ../carpet.js). A stem is a strip with a painted stem and its many small leaves, so the plant stays fine and
// open for few triangles. Each flower has its own short time in the bloom, so blue is spread over the plant all through it.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { atlas, builder, fineMaterial, colorsOf, stem, egg, disc, DISC, unit, stemLine, pointOn, eachShoot, mix, ramp, clamp01, TAU, GOLDEN } from '../carpet.js';

const SPRIG = [0, 0.15], DRY = [0.16, 0.26], SHOOT = [0.27, 0.44], FACE = [0.46, 0.89];

function texture() {
  const rng = makeRng(41);
  const needle = (g, x, y, dx, dy, w, v) => { // A leaf from (x, y) to (x + dx, y + dy).
    const l = Math.hypot(dx, dy), nx = (-dy / l) * w, ny = (dx / l) * w;
    g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * 0.45 + nx, y + dy * 0.45 + ny, x + dx, y + dy); g.quadraticCurveTo(x + dx * 0.45 - nx, y + dy * 0.45 - ny, x, y); g.fill();
  };
  const sprig = (count, len, wide, stemW, thin) => (g, w, h) => {
    const m = w / 2;
    for (let i = 0; i < count; i++) { const q = i / count, side = i % 2 ? 1 : -1; if (rng.next() < thin * q) continue; needle(g, m, h * (0.01 + q * 0.95), side * w * rng.uniform(0.3, 0.47) * lerp(1, 0.7, q), h * len * rng.uniform(0.8, 1.15), wide, rng.uniform(185, 250)); }
    g.fillStyle = 'rgb(214,214,214)'; g.fillRect(m - stemW / 2, 0, stemW, h);
  };
  const face = (g, w, h) => {
    g.save(); g.translate(w / 2, h / 2); g.scale(w * DISC, h * DISC);
    for (let i = 0; i < 5; i++) {
      g.save(); g.rotate((i / 5) * TAU);
      g.beginPath(); g.moveTo(0.02, 0); g.bezierCurveTo(0.12, -0.1, 0.26, -0.27, 0.43, -0.2); g.quadraticCurveTo(0.51, -0.08, 0.49, 0); g.quadraticCurveTo(0.51, 0.08, 0.43, 0.2); g.bezierCurveTo(0.26, 0.27, 0.12, 0.1, 0.02, 0); g.closePath();
      const c = g.createRadialGradient(0, 0, 0.05, 0, 0, 0.5); c.addColorStop(0, 'rgb(226,232,255)'); c.addColorStop(0.3, 'rgb(140,172,255)'); c.addColorStop(1, 'rgb(158,190,255)');
      g.fillStyle = c; g.fill(); g.strokeStyle = 'rgba(80,96,200,0.45)'; g.lineWidth = 0.01; g.stroke();
      g.strokeStyle = 'rgba(66,84,196,0.6)'; g.lineWidth = 0.009; for (const o of [-0.26, -0.13, 0, 0.13, 0.26]) { g.beginPath(); g.moveTo(0.07, o * 0.12); g.quadraticCurveTo(0.25, o * 0.5, 0.42, o * 0.62); g.stroke(); }
      g.restore();
    }
    g.beginPath(); g.arc(0, 0, 0.075, 0, TAU); g.fillStyle = 'rgb(246,232,120)'; g.fill();
    g.restore();
  };
  return atlas(768, 1024, [[...SPRIG, sprig(74, 0.03, 6.5, 7, 0.45), 212], [...DRY, sprig(16, 0.03, 4, 9, 0.5), 212], [...SHOOT, sprig(44, 0.13, 11, 9, 0), 212], [...FACE, face, 200]]);
}

export function sharedLooks(P) {
  return { mat: fineMaterial(texture(), P.glow, 'flax') };
}

const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5 };

export function buildPlant(P, plant, seed, looks = null, st = BLOOM) {
  looks = looks || sharedLooks(P);
  const S = P.season, root = new THREE.Group(), heads = [], b = builder(), C = colorsOf(P);
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in, own = makeRng(seed * 97 + 1);
  const height = bell(own, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(own, W.min, W.max) / 2;
  const turn = own.uniform(0, TAU), hue0 = own.uniform(-0.3, 0.3), blue = own.next(), windYaw = own.uniform(0, TAU), limp = own.uniform(0.75, 1.25), tint = mix(C.flower_color, C.flower_color_2, blue);

  // A strip along the points that carries a painted sprig. Two of them cross. v0..v1: the part of the picture.
  function sprig(pts, w, cell, color, tone, planes = 2, turnS = 0) {
    for (let q = 0; q < planes; q++) {
      const first = b.count(), a = turnS + (q * Math.PI) / 2, ex = Math.cos(a), ez = Math.sin(a);
      pts.forEach((p, j) => { const s = j / (pts.length - 1), c = color(s), k = (w / 2) * lerp(1, 0.6, s); for (const o of [-1, 1]) b.vert(p[0] + ex * k * o, p[1], p[2] + ez * k * o, ex * o * 0.4, 0.88, ez * o * 0.4, c, tone, o < 0 ? cell[0] + 0.002 : cell[1] - 0.002, s); });
      b.join(first, pts.length, 2);
    }
  }

  // ---- One stem ---- old: from last year. flowering: false for a stem of a plant that is too young to bloom.
  function shoot(i, old, flowering, age, bloomYear) {
    const rng = makeRng(seed * 101 + i), out = Math.sqrt((i + 0.4) / P.stems), a = turn + i * GOLDEN + rng.uniform(-0.4, 0.4), dead = old || !!st.dead, worn = st.winter, share = rng.uniform(...P.stem_height_share), late = rng.uniform(0, 0.3), stand = rng.next(), hue = clamp01(rng.next() + hue0), falls = rng.next(), tone = rng.uniform(1 - P.tone, 1 + P.tone), curve = rng.uniform(0.7, 1.3), pick = rng.next();
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const up = dead ? 1 : ramp(late, 1, st.leafGrow), rise = dead ? 1 : st.stemGrow, len = height * share * (flowering ? lerp(S.spring_height * up, 1, rise) * (bloomYear === 1 ? S.first_bloom_height : 1) : S.seedling_height * up * lerp(0.7, 1, age));
    if (len < 0.4) return;
    // The stems of old plants arch out until their tips are at the edge of the plant.
    const dry = dead ? 1 : ramp(0.5 * pick, 0.5 + 0.5 * pick, Math.max(st.fall, 0.45 * ramp(4, 5, st.head))), r = P.base_radius_in * out * lerp(0.5, 1, age), yaw = Math.atan2(Math.sin(a) * (out + 0.15) + Math.sin(windYaw) * 0.2, Math.cos(a) * (out + 0.15) + Math.cos(windYaw) * 0.2);
    const most = Math.asin(clamp01((reach * 1.05 - r) / Math.max(len * 0.9, reach))), lean = Math.min(rad(lerp(...P.stem_lean_deg, out)) * limp, most * 0.75) * lerp(0.6, 1, rise) + rad(S.old_stem_lean_deg) * falls * (0.2 * dry + worn), bow = rad(lerp(...P.stem_bow_deg, out)) * curve * limp * lerp(0.3, 1, rise);
    const pts = stemLine(Math.cos(a) * r, Math.sin(a) * r, yaw, lean, bow, len, 5), straw = mix(mix(C.dead_stem_color, C.dead_stem_color_2, pick), C.weathered_color, 0.6 * worn), green = mix(mix(C.leaf_color, C.leaf_color_2, hue), C.young_leaf_color, dead ? 0 : 0.6 * (1 - rise)), c = mix(green, straw, dry);
    sprig(pts, P.sprig_width_in * (len < 6 ? 1.2 : 1), dry > 0.75 ? DRY : SPRIG, (s) => mix(mix(C.shade_color, c, 0.45), c, ramp(0, 0.35, s)), tone, 2, rng.uniform(0, 1.5));
    if (!flowering || (!dead && rise < 0.5)) return;

    // ---- The flowers ---- on thin stalks near the tip. They open from the lowest one up.
    const count = Math.round(lerp(...P.flowers_per_stem, rng.next()) * (bloomYear === 1 ? 0.8 : 1)), grown = ramp(0.5, 1, rise);
    for (let k = 0; k < count; k++) {
      const fr = makeRng(seed * 307 + i * 29 + k), q = (k + 0.5) / count, s = 1 - P.flower_zone * (1 - q) - 0.01, side = yaw + (k % 2 ? 1 : -1) * fr.uniform(0.3, 1.5), start = lerp(S.first_open, S.last_open, clamp01(q * 0.55 + fr.next() * 0.45)), stay = fr.next(), kt = fr.uniform(0.94, 1.08), big = fr.uniform(0.85, 1.12), life = S.flower_life * fr.uniform(0.8, 1.2);
      const t = dead ? 9 : st.head < 1 ? -9 : st.head - start, open = ramp(-0.03, 0.03, t), over = ramp(life, life + 0.03, t), seed1 = ramp(life + 0.05, life + 0.6, t);
      if (dead && stay > lerp(0.95, S.old_pod_keep, worn)) continue;
      // A bud hangs, a flower stands up to the sun, and a capsule stands on a stalk that bends a little.
      const p = pointOn(pts, s), L = fr.uniform(...P.flower_stalk_in) * lerp(0.4, 1, grown), o = [Math.cos(side), 0, Math.sin(side)], nod = t < 0 ? 1 - 0.7 * ramp(-0.12, 0, t) : 0.15, tip = [p[0] + o[0] * L * 0.75, p[1] + L * lerp(0.75, 0.1, nod), p[2] + o[2] * L * 0.75], sc = mix(c, straw, 0.6 * seed1 * dry);
      stem(b, [p, tip], P.stem_width_in, () => sc, tone, 1);
      if (open <= 0) { const m = ramp(-0.9, 0, t); egg(b, tip, unit([o[0] * 0.5, lerp(-1, 0.4, ramp(-0.12, 0, t)), o[2] * 0.5]), P.bud_in * lerp(0.5, 1, m) * lerp(0.7, 1, grown), P.bud_in * 0.22, 3, 0.45, C.calyx_color, mix(C.calyx_color, C.bud_color, m * m), kt); continue; }
      if (over < 1) {
        const d = unit([o[0] * 0.7 + Math.cos(yaw) * 0.25, fr.uniform(0.45, 1), o[2] * 0.7 + Math.sin(yaw) * 0.25]), w = P.flower_width_in * big * lerp(0.4, 1, open) * lerp(1, 0.5, over);
        disc(b, tip, d, w, { cell: FACE, sides: 5, cup: lerp(0.4, 0.1, open), turn: fr.uniform(0, TAU), light: 0.8 }, C.eye_color, tint, kt);
        heads.push(new THREE.Vector3(...tip));
      } else { const pc = mix(mix(C.capsule_color, C.dry_capsule_color, Math.max(dry, 0.85 * ramp(3.8, 4.8, st.head - 0.5 * (1 - q)) * (dead ? 0 : 1))), C.weathered_color, 0.5 * worn), z = P.capsule_in * lerp(0.5, 1, dead ? 1 : seed1); egg(b, tip, unit([o[0] * 0.3, 1, o[2] * 0.3]), z, z * 0.5, 5, 0.5, mix(pc, C.calyx_color, 0.3 * (1 - dry)), pc, kt); }
    }
  }
  eachShoot(st, S, P.stems, shoot);

  // ---- The short shoots at the base ---- blue-green and dense. They come in fall, stay through winter, and grow into the stems of spring.
  const late = st.dead && st.leafGrow < 1, m = late ? st.lastMaturity : st.maturity, there = st.dead ? 1 : Math.max(ramp(0.3, 1, st.fall), (st.oldLeaves ? 1 : 0) * (1 - ramp(0.1, 0.7, st.leafGrow)));
  if (there > 0.05) for (let i = 0, n = Math.round(P.winter_shoots * lerp(0.4, 1, m)); i < n; i++) {
    const rng = makeRng(seed * 601 + i), a = turn + i * GOLDEN + rng.uniform(-0.4, 0.4), r = P.base_radius_in * 1.5 * Math.sqrt((i + 0.5) / n), len = rng.uniform(...P.winter_shoot_in) * there * lerp(0.7, 1, m), cold = rng.next();
    sprig(stemLine(Math.cos(a) * r, Math.sin(a) * r, a, rng.uniform(0.5, 1.1), 0.3, len, 2), 1.3 * Math.min(1, len / 2.5), SHOOT, (s) => mix(mix(C.shade_color, C.winter_shoot_color, 0.5 + 0.5 * s), C.winter_shoot_color_2, cold * 0.6 * st.winter), rng.uniform(0.9, 1.1), 2, a);
  }

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  heads.sort((p, q) => q.z + q.y * 0.3 - p.z - p.y * 0.3);
  if (!heads.length) heads.push(new THREE.Vector3(0, height * 0.5, 0));
  return { root, heads };
}
