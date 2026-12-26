// A clump of straight stems with leaves in pairs or whorls, and a candelabra of narrow spikes at the top of each
// stem. On each spike a zone of small flowers climbs from the bottom to the top: buds above it, seed below it.
// verbena-hastata.js, verbena-stricta.js and veronicastrum-virginicum.js use it. Each look file (P) sets the shapes,
// the counts and the colors. The leaves, the stems and the geometry builder come from daisy.js. Units are inches; +Y is up.
//
// Look values that make the habit:
//   leaves_per_node [low, high]: 2 makes crossed pairs; more makes whorls.
//   tiers, tier_zone [from, to], side_spikes [low, high]: where the side spikes leave the stem (shares of the height), and
//     how many there are at each place. More side spikes than places in the top tier makes the candelabra denser.
//   side_top [low, high]: how high the tip of a side spike comes (share of the stem's height).
//   side_angle_deg [at its base, at its tip]: from straight up. forks: smaller spikes on the stalk of a side spike.
//   rim_in: how far the leaves and side spikes reach past the stems, taken off the spread before the stems get their places.
//   stem_circle_in: the least radius of the circle that the stems fill.
//   spike_sides [body, flowers]: sides of a spike (4 and 5). A side spike with 3 and 4 costs a quarter less.
//   Optional paint: face_star [radius, height share] draws the open flowers larger and in true proportion; face_gap and
//     scale_gap (0..255) set the dark between flowers and between buds. brush: { count, uneven, stamen, tip } makes an
//     irregular, finer edge of stamens. wool: { color, amount } gives the green spike and the leaves' stalks a pale, soft edge.
//   zone: the length of the flower zone, as a share of the spike. climb: how much of the bloom time the climb takes.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from './parts.js';
import { stemCount } from './season.js';
import { leafStage } from './branching.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, clamp01, ease, flowerClock, leaf, leafMaterial, mix, ramp, rgb, scaled, step05, tube, yawDir } from './daisy.js';

const f3 = (x) => Number(x).toFixed(3);

// ---- The spike's texture and material ----

// The spike atlas, 768 x 256, in columns of u. It is data, not color: red = shade of the vertex color, green = how
// much of the accent color (the eye of a flower, the tip of a stamen). v repeats along the spike.
// * FRINGE: flowers that stand out to both sides of the spike's axis, which is the middle of the column.
// * FACES: flowers side by side, seen from the front.
// * SCALES: rows of pointed buds or seed cups.
// P.flower_style: "star" (flat flowers with 5 lobes on short tubes) or "brush" (white tubes with 2 long stamens).
const FRINGE = [0, 1 / 3], FACES = [1 / 3, 2 / 3], SCALES = [2 / 3, 1];
const INSET = 0.01;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function spikeAtlas(P) {
  const W = 768, H = 256, C = 256, c = document.createElement('canvas'), rng = makeRng(71), brush = P.flower_style === 'brush', B = P.brush;
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const tone = (r, accent = 0) => `rgb(${Math.round(r)},${Math.round(accent)},0)`;
  // Draw at y and one tile above and below, so the texture repeats without a seam.
  const column = (i, draw) => { g.save(); g.beginPath(); g.rect(i * C, 0, C, H); g.clip(); for (const dy of [-H, 0, H]) { g.save(); g.translate(i * C, dy); draw(); g.restore(); } g.restore(); };
  const star = (x, y, r, a0, sx) => {
    g.save(); g.translate(x, y); g.scale(sx, 1);
    for (let k = 0; k < 5; k++) {
      const a = a0 + (k * TAU) / 5;
      g.fillStyle = tone(165 + 90 * ((k * 3) % 5) / 4); g.beginPath(); g.ellipse(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.5, r * 0.32, a, 0, TAU); g.fill();
    }
    g.fillStyle = tone(255, 255); g.beginPath(); g.arc(0, 0, r * 0.13, 0, TAU); g.fill();
    g.restore();
  };
  const hairs = brush ? B?.count ?? 20 : 8;
  const fringe = Array.from({ length: hairs }, (_, i) => ({ s: i % 2 ? 1 : -1, y: ((i + rng.uniform(0.2, 0.8)) * H) / hairs, k: rng.uniform(1 - (B?.uneven ?? 0.15), 1), up: rng.uniform(6, 26), v: rng.uniform(205, 255), a: rng.uniform(0, 1), up2: rng.uniform(-14, 14) }));
  column(0, () => {
    for (const { s, y, k, up, v, a, up2 } of fringe) { // v grows toward the tip of the spike: "up" is +y.
      const m = C / 2, at = (q, dy) => [m + s * q * 126 * k, y + dy];
      if (brush) {
        for (const d of [-1, 1]) { // Two stamens, far past the tube.
          const [x0, y0] = at(0.5, up * 0.6), [x1, y1] = at(0.93, up + d * 7 + up2 * (B ? 1.1 : 0.4));
          g.strokeStyle = tone(250); g.lineWidth = B?.stamen ?? 3.5; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
          g.fillStyle = tone(255, 255); g.beginPath(); g.ellipse(x1, y1, B?.tip ?? 6, (B?.tip ?? 6) * 0.6, 0, 0, TAU); g.fill();
        }
        const [xa, ya] = at(0.1, 0), [xb, yb] = at(0.6, up * 0.7);
        g.strokeStyle = tone(v - 25); g.lineWidth = 11; g.beginPath(); g.moveTo(xa, ya); g.lineTo(xb, yb); g.stroke();
        g.lineWidth = 6; for (const d of [-9, 0, 9]) { g.beginPath(); g.moveTo(xb, yb); g.lineTo(xb + s * 13, yb + d); g.stroke(); }
      } else {
        const [xa, ya] = at(0.1, 0), [xb, yb] = at(0.62, up * 0.5);
        g.strokeStyle = tone(v * 0.55); g.lineWidth = 10; g.beginPath(); g.moveTo(xa, ya); g.lineTo(xb, yb); g.stroke();
        star(xb + s * 12, yb, 36, a * 6, 0.7);
      }
    }
  });
  const big = P.face_star, faces = Array.from({ length: brush ? 46 : 20 }, () => ({ x: rng.uniform(0, C), y: rng.uniform(0, H), a: rng.uniform(0, TAU), v: rng.uniform(215, 255) }));
  if (big && !brush) faces.splice(0, faces.length, ...[0.1, 0.35, 0.6, 0.85].flatMap((y, i) => [0, 0.5].map((x) => ({ x: (x + (i % 2) / 4 + rng.uniform(-0.05, 0.05)) * C, y: (y + rng.uniform(-0.05, 0.05)) * H, a: rng.uniform(0, TAU), v: 255 }))));
  g.fillStyle = tone(P.face_gap ?? (brush ? 150 : 105)); g.fillRect(C, 0, C, H);
  column(1, () => { for (const { x, y, a, v } of faces) for (const dx of [-C, 0, C]) {
    if (big && !brush) { g.save(); g.translate(x + dx, y); g.scale(1, big[1]); star(0, 0, big[0], a, 1); g.restore(); continue; }
    if (!brush) { star(x + dx, y, 34, a, 1); continue; }
    const r = big ? big[0] : 9;
    g.save(); g.translate(x + dx, y); if (big) g.scale(1, big[1]);
    g.fillStyle = tone(v); for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(Math.cos(a + k * 1.57) * r, Math.sin(a + k * 1.57) * r, r, r * (big ? 0.5 : 2 / 3), a + k * 1.57, 0, TAU); g.fill(); }
    g.restore();
    if (v > 238) { g.fillStyle = tone(255, 220); g.beginPath(); g.arc(x + dx, y, 4, 0, TAU); g.fill(); }
  } });
  g.fillStyle = tone(P.scale_gap ?? 75); g.fillRect(2 * C, 0, C, H);
  column(2, () => {
    const rows = 6, cols = 3;
    for (let r = rows; r >= 0; r--) for (let i = -1; i <= cols; i++) {
      const x = ((i + (r % 2 ? 0 : 0.5) + 0.25) * C) / cols, y = ((r + 0.2) * H) / rows, w = (C / cols) * 0.52, h = (H / rows) * 1.05;
      const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, tone(130)); f.addColorStop(0.6, tone(225)); f.addColorStop(1, tone(255));
      g.fillStyle = f; g.beginPath(); g.moveTo(x - w * 0.8, y); g.quadraticCurveTo(x - w, y + h * 0.7, x, y + h); g.quadraticCurveTo(x + w, y + h * 0.7, x + w * 0.8, y); g.fill();
    }
  });

  // Own mipmaps: colors are averaged by alpha, so clear pixels make no dark fringe.
  const levels = [{ data: new Uint8Array(g.getImageData(0, 0, W, H).data), width: W, height: H }];
  for (let p = levels[0]; p.width > 1 || p.height > 1; p = levels[levels.length - 1]) {
    const w = Math.max(1, p.width >> 1), h = Math.max(1, p.height >> 1), sx = p.width > 1 ? 1 : 0, sy = p.height > 1 ? 1 : 0, d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, gg = 0, a = 0, wt = 0;
      for (const [dx, dy] of [[0, 0], [sx, 0], [0, sy], [sx, sy]]) {
        const j = ((y * (1 + sy) + dy) * p.width + x * (1 + sx) + dx) * 4, k = p.data[j + 3] + 0.01;
        r += p.data[j] * k; gg += p.data[j + 1] * k; a += p.data[j + 3]; wt += k;
      }
      const o = (y * w + x) * 4;
      d[o] = r / wt; d[o + 1] = gg / wt; d[o + 3] = a / 4;
    }
    levels.push({ data: d, width: w, height: h });
  }
  const t = new THREE.DataTexture(levels[0].data, W, H, THREE.RGBAFormat);
  Object.assign(t, { mipmaps: levels, generateMipmaps: false, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
  return t;
}

// Artistic license: the flowers get extra light (P.flower_glow), so the zones show at yard distance. through: the sun
// behind the flower. wrap: the sun from any side. sky: sky light. The fringe has soft edges: its alpha is a share
// of the pixel, and that share grows as the texture shrinks (alpha_boost), so a zone stays full far away.
function spikeMaterial(P) {
  const G = P.flower_glow, A = rgb(P.accent_color).map(f3).join(', '), wool = P.wool ? `\n irradiance += ( 1.0 - isFlower ) * ${f3(P.wool.amount)} * pow( 1.0 - abs( dot( geometryNormal, geometryViewDir ) ), 1.5 ) * vec3( ${rgb(P.wool.color).map(f3).join(', ')} ) / max( material.diffuseColor, vec3( 0.05 ) );` : '';
  const m = new THREE.MeshStandardMaterial({ map: spikeAtlas(P), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true, roughness: 0.85,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isFringe = 1.0 - step( ${f3(FRINGE[1])}, vMapUv.x ), isFlower = 1.0 - step( ${f3(FACES[1])}, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 96 px wide, so the texture's columns do not blend together.
  vec4 spikeTx = textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb = mix( diffuseColor.rgb * spikeTx.r, vec3( ${A} ), spikeTx.g * ${f3(P.accent_share)} * isFlower );
  diffuseColor.a = spikeTx.a;`)
      .replace('#include <alphatest_fragment>', `
  if ( isFringe > 0.5 ) {
    diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );
    if ( diffuseColor.a < 0.08 ) discard;
  } else diffuseColor.a = 1.0;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    float behind = 0.5 - 0.5 * dot( geometryViewDir, directLight.direction );
    reflectedLight.directDiffuse *= mix( 1.0, ${f3(G.front)}, isFlower );
    reflectedLight.directDiffuse += directLight.color * material.diffuseColor * isFlower * ( ${f3(G.through)} * behind * behind + ${f3(G.wrap)} );
  }
#endif
#if NUM_HEMI_LIGHTS > 0
  irradiance += isFlower * ${f3(G.sky)} * hemisphereLights[ 0 ].skyColor;${wool}
#endif`);
  };
  const key = `candelabra|${[...Object.values(G), P.alpha_boost, P.accent_share].map(f3).join(',')}|${A}${wool}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of a species shares, at every stage.
export const sharedLooks = (P) => ({ leafMat: leafMaterial(P), spikeMat: spikeMaterial(P) });

// ---- One spike ----

// A strip around the spike's axis. at(t): a point on the axis. rows: [t, radius, color, slope of the normal].
// tile: how many inches of the spike one repeat of the texture covers.
function lathe(b, at, frame, rows, col, sides, L, tile, shift) {
  const first = b.count();
  for (const [t, r, c, up] of rows) {
    const p = at(t), [e1, e2, d] = frame(t);
    for (let i = 0; i <= sides; i++) {
      const a = shift + (TAU * i) / sides, x = Math.cos(a), z = Math.sin(a), n = [0, 1, 2].map((k) => { const q = 'xyz'[k]; return e1[q] * x + e2[q] * z + d[q] * up; }), l = 1 / Math.hypot(...n);
      b.vert(p.x + (e1.x * x + e2.x * z) * r, p.y + (e1.y * x + e2.y * z) * r, p.z + (e1.z * x + e2.z * z) * r, n[0] * l, n[1] * l, n[2] * l, c, inCol(col, i % 2), shift + (t * L) / tile);
    }
  }
  b.rows(first, rows.length, sides + 1);
}

// Three crossed cards along the axis, for the flowers that stand out. rows: [t, half width, color].
function fringe(b, at, frame, rows, L, tile, shift, up) {
  for (let k = 0; k < 3; k++) {
    const a = shift + (Math.PI * k) / 3, first = b.count();
    for (const [t, w, c] of rows) {
      const p = at(t), [e1, e2] = frame(t), sx = e1.x * Math.cos(a) + e2.x * Math.sin(a), sy = e1.y * Math.cos(a) + e2.y * Math.sin(a), sz = e1.z * Math.cos(a) + e2.z * Math.sin(a), l = 1 / Math.hypot(1, up);
      for (const o of [-1, 1]) b.vert(p.x + sx * w * o, p.y + sy * w * o, p.z + sz * w * o, sx * o * l, (sy * o + up) * l, sz * o * l, c, inCol(FRINGE, (o + 1) / 2), shift * 3 + k * 0.37 + (t * L) / tile);
    }
    b.rows(first, rows.length, 2);
  }
}

// The spike along the curve `line` from q0 to its end. x: the flower clock of this spike. swell: how far the bud
// spike has grown. dry: 0 green seed, 1 brown. aged: 1 at the end of fall. size: 1 for the main spike.
function spike(b, P, S, line, q0, q1, { x, swell, dry, aged, wear, size, tone, tint, rng }) {
  const shift = rng.uniform(0, 1), L = line(q1).distanceTo(line(q0)), at = (t) => line(lerp(q0, q1, t));
  const frame = (t) => { const d = line(Math.min(1, lerp(q0, q1, t) + 0.02)).sub(line(lerp(q0, q1, t) - 0.02)).normalize(), e1 = V(1, 0, 0).addScaledVector(d, -d.x).normalize(); return [e1, V(0, 0, 0).crossVectors(d, e1), d]; };
  const open = ramp(-0.04, 0.1, x), climb = ramp(0, P.climb, x), shut = ramp(P.climb, P.climb + 0.35, x);
  const z1 = lerp(lerp(0.12, P.zone, open), 1, climb), z0 = Math.max(0, z1 - P.zone * open) + shut * P.zone * 0.8, flowers = open * (1 - shut);
  const R = P.spike_radius_in * lerp(0.72, 1, size) * lerp(0.5, 1, swell) * lerp(1, 0.86, wear);
  const budC = mix(rgb(P.bud_young_color), rgb(P.bud_color), ramp(-0.4, 0.1, x)), tipC = mix(rgb(P.bud_young_color), rgb(P.bud_tip_color), ramp(-0.4, 0.1, x));
  const seedC = mix(mix(mix(rgb(S.spent_color), rgb(S.seed_color), dry), rgb(S.winter_seed_color), aged), rgb(S.old_seed_color), wear);
  const color = (t) => { // The color of the spike's body at t: seed below the zone, buds above it.
    const done = open * ramp(z1 + 0.02, z1 - 0.06, t);
    return scaled(mix(mix(budC, tipC, ramp(0.4, 1, t)), seedC, done), tone * lerp(1.08, 0.92, t));
  };
  const body = (t) => R * (t > 0.88 ? lerp(1, 0.1, (t - 0.88) / 0.12) : 1) * lerp(1, P.spike_taper, Math.max(0, t - z1 * 0.6)) * (t < 0.06 ? 0.7 : 1);
  const ts = flowers > 0.05 ? [0, Math.max(0, z0 - 0.08), z0 + 0.02, z1 - 0.03, lerp(z1, 1, 0.55), 1] : [0, 0.06, 0.35, 0.66, 0.88, 1];
  const [bodySides, faceSides] = (size < 1 && P.spike_sides) || [4, 5];
  const list = [...new Set(ts.map((t) => clamp01(t)))].sort((p, q) => p - q);
  lathe(b, at, frame, list.map((t) => [t, body(t), color(t), 0.15 + t * 0.2]), SCALES, bodySides, L, P.scale_tile_in, shift);
  if (flowers <= 0.05) return null;

  const F = P.flower_reach_in * lerp(0.8, 1, size) * lerp(0.4, 1, flowers), c1 = scaled(tint.flower, tone), c0 = scaled(tint.deep, tone), fade = scaled(mix(tint.flower, rgb(S.fade_color), 0.7), tone);
  const zt = (s) => clamp01(lerp(z0, z1, s));
  // The face of the zone: flowers seen from the front. Then the ones that stand out to the sides.
  lathe(b, at, frame, [[zt(0), R * 0.9, fade, -0.5], [zt(0.2), lerp(R, F, 0.45), c1, 0], [zt(0.65), lerp(R, F, 0.36), c1, 0.3], [zt(1), R * 0.9, c0, 0.8]], FACES, faceSides, L, P.flower_tile_in, shift);
  fringe(b, at, frame, [[zt(0) - 0.01, F * 0.8, fade], [zt(0.2), F, c1], [zt(0.65), F * P.zone_taper, c1], [zt(1) + 0.01, F * 0.42, c0]], L, P.flower_tile_in, shift, P.flower_normal_up);
  return at((z0 + z1) / 2);
}

// ---- The plant ----

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, O = P.leaf_outline;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, { min: sLo, max: sHi } = plant.spread_in.value, prng = makeRng(seed * 23 + 11);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), plantR = Math.max(P.stem_circle_in, bell(prng, sLo, sHi) / 2 - P.rim_in), crown = plantR * P.crown_share;
  const turned = prng.uniform(0, TAU), windward = yawDir(prng.uniform(0, TAU)).multiplyScalar(P.windward), hue = prng.next(), lush = prng.next();
  const tint = { flower: mix(rgb(P.flower_colors[0]), rgb(P.flower_colors[1]), hue), deep: mix(rgb(P.flower_deep_colors[0]), rgb(P.flower_deep_colors[1]), hue) };
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), clock = flowerClock(st);
  const leaves = builder(6000), stems = builder(4000), spikes = builder(10000), marks = [];
  // The outline of a leaf: a stalk, then a blade that is widest at O.widest.
  const shape = (s) => (s < O.stalk ? 0.16 : s < O.widest ? lerp(O.base, 1, ease((s - O.stalk) / (O.widest - O.stalk))) : Math.pow(Math.max(0, 1 - (s - O.widest) / (1 - O.widest)), O.point) + 0.02);

  // One year's plant. old: the dead plant of December or of spring.
  function year(bloomYear, maturity, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, decay, wear }, aged = old ? 1 : st.fall, browned = old ? 1 : ramp(0.4, 1, st.fall);

    function leafAt(lr, at, yaw, u, own, size, rise) {
      const long = lerp(...P.leaf_length_in, u) * lr.uniform(0.86, 1.14) * size, bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.35, 0.35), swing = lr.uniform(-0.2, 0.2), shade = lr.uniform(0.84, 1.13), lift = lr.uniform(-9, 9), { turn, brown, curl, when, gone } = leafStage(lr, st, S, how);
      if (own < 0.05 || gone) return;
      const len = long * lerp(0.3, 1, own) * lerp(1, 0.68, brown), wide = long * lerp(0.4, 1, own) * P.leaf_width_share * lr.uniform(0.88, 1.12) * lerp(1, 0.5, brown);
      const c = scaled(mix(mix(mix(greenC, youngC, 0.25 * u + 0.6 * (1 - own)), rgb(when < 0.5 ? S.fall_leaf_color : S.fall_leaf_color_2), turn * 0.9), rgb(S.dead_leaf_color), brown), shade);
      leaf(leaves, P, P.leaf_rows, shape, at, yaw, len, wide, lerp(lerp(78, rise + lift, own), -35 - 40 * curl, brown), lerp(bend * own, 25, brown), roll * (1 + 2 * brown), swing, scaled(c, 0.85), scaled(c, 1.08));
    }

    // One stem. flowering: it carries spikes. Otherwise it is a low leafy shoot that covers the base.
    function stem(i, flowering, most) {
      const rng = makeRng(seed * (flowering ? 101 : 167) + i), far = i || !flowering ? Math.sqrt((i + rng.next() * 0.8) / most) : 0, yaw = turned + (flowering ? 0 : 1.3) + i * GOLDEN + rng.uniform(-0.4, 0.4);
      const share = i || !flowering ? rng.uniform(...P.stem_height_share) : 1, h = Math.min(hi, H * share) * (flowering ? (bloomYear === 1 ? S.first_bloom_height : 1) : lerp(S.young_height, P.shoot_height, maturity) * rng.uniform(0.75, 1.2));
      const lean = plantR * far * rng.uniform(...P.reach_share) * (flowering ? 1 : 0.6), sway = rng.uniform(-1, 1) * P.stem_sway * h, arc = rng.uniform(0.2, 0.8), falls = rng.next(), lag = i ? rng.uniform(...P.stem_lag) : 0, shade = rng.uniform(0.9, 1.1), late = rng.uniform(0, 0.25);
      if (decay > 0.15 + 0.6 * falls) return; // The old stems break off one by one.
      const early = ease(st.leafGrow), g = old ? 1 : flowering ? Math.max(early * S.spring_height, lerp(S.spring_height, 1, ease(st.stemGrow)) * ramp(0, 0.6, st.leafGrow)) : ramp(late, late + 0.75, st.leafGrow);
      if (g <= 0.02) return;
      const out = yawDir(yaw), side = V(-out.z, 0, out.x), tilt = rad((browned * 0.3 + wear * 0.7) * falls * S.old_stem_lean_deg + (old ? decay * 14 * falls : 0)), base = out.clone().multiplyScalar(crown * far);
      const line = (q) => { // The full-grown stem: q = 0 at the ground, 1 at its tip.
        const o = lean * lerp(q, q * q, arc), y = h * q;
        return base.clone().addScaledVector(out, o * Math.cos(tilt) + y * Math.sin(tilt)).addScaledVector(side, Math.sin(q * 3.6) * sway).addScaledVector(windward, h * q * q).setY(Math.max(0.05, y * Math.cos(tilt) - o * Math.sin(tilt)));
      };
      const color = (u) => scaled(mix(mix(mix(rgb(P.stem_color_base), rgb(P.stem_color_top), u), rgb(S.dead_stem_color), browned), rgb(S.old_stem_color), wear), shade);
      const spikeLen = flowering ? P.main_spike_in * rng.uniform(0.85, 1.12) * lerp(0.7, 1, h / hi) : 0, neck = flowering ? 1 - Math.min(0.42, spikeLen / h) : 1; // neck: where the main spike starts.
      const w = (P.stem_width_in / 2) * (flowering ? 1 : 0.7) * lerp(0.6, 1, g), rows = flowering ? 6 : 3, pts = [], rr = [], cc = [];
      for (let j = 0; j <= rows; j++) { const q = (j / rows) * neck * g; pts.push(line(q)); rr.push(w * lerp(1, 0.55, j / rows)); cc.push(color(j / rows)); }
      tube(stems, pts, rr, cc, 4);

      // Leaves: each node turns against the one below it, so that pairs cross and whorls do not hide each other.
      const nodes = flowering ? P.nodes : P.shoot_nodes, lz = flowering ? P.leaf_zone.map((v) => v * neck) : [0.12, 1], turn = rng.uniform(0, TAU), each = Math.round(rng.uniform(P.leaves_per_node[0] - 0.49, P.leaves_per_node[1] + 0.49));
      for (let j = 0; j < nodes; j++) {
        const f = lerp(...lz, (j + 0.5) / nodes), own = ramp(0, 0.34, g * 1.3 - f * 0.95), u = flowering ? (j + 0.5) / nodes : 0.45, small = flowering ? 1 : lerp(0.62, 0.85, maturity);
        for (let k = 0; k < each; k++) { const lr = makeRng(seed * 907 + i * 389 + j * 16 + k + (flowering ? 0 : 5e5)); leafAt(lr, line(f * g), turn + (j * Math.PI) / each + j * 0.12 + (k * TAU) / each + lr.uniform(-0.16, 0.16), u, own, small, lerp(...P.leaf_rise_deg, u)); }
      }
      if (!flowering) return;

      // The spikes. Their clock starts before the bloom, while the stem grows.
      const x = old ? 9 : clock - lag, swell = old ? 1 : ramp(-0.62, 0, x);
      if (swell <= 0 || g < 0.5) return;
      const look = (r, own, size) => { const at = old ? 9 : x - own; return { x: at, swell: old ? 1 : swell * lerp(0.75, 1, ramp(-0.3, 0.2, at)), dry: ramp(S.seed_dry[0], S.seed_dry[1], at + r.uniform(-0.2, 0.2)), aged, wear, size, tone: shade * r.uniform(0.92, 1.08), tint, rng: r }; };
      const longer = (l) => lerp(lerp(0.25, S.bloom_length, l.swell), 1, ramp(0, P.climb, l.x)); // A spike lengthens while its flowers climb.
      const show = (curve, q0, l) => { const mark = spike(spikes, P, S, curve, q0, lerp(q0, 1, longer(l)), l); if (mark) marks.push(mark); };
      const mr = makeRng(seed * 503 + i * 31);
      show((q) => line(q * g), neck, look(mr, 0, 1));

      const tiers = bloomYear === 1 ? Math.max(1, P.tiers - 1) : P.tiers;
      for (let j = 0; j < tiers; j++) { // The top tier is tier 0.
        const tr = makeRng(seed * 557 + i * 71 + j), f = lerp(P.tier_zone[1], P.tier_zone[0], tiers > 1 ? j / (P.tiers - 1) : 0) * neck, n = Math.round(tr.uniform(P.side_spikes[0] - 0.49, P.side_spikes[1] + 0.49)), turnT = tr.uniform(0, TAU);
        for (let k = 0; k < n; k++) {
          const r = makeRng(seed * 601 + i * 997 + j * 41 + k), a = turnT + (k * TAU) / n + r.uniform(-0.3, 0.3), p0 = line(f * g), late2 = lerp(...P.side_lag, (j + r.next()) / P.tiers), l = look(r, late2, r.uniform(...P.side_size));
          const a0 = P.side_angle_deg[0] * r.uniform(0.75, 1.2), a1 = P.side_angle_deg[1] * r.uniform(0.6, 1.4), rise = (Math.cos(rad(a0)) + Math.cos(rad(a1))) / 2, full = clamp01(ramp(-0.75, -0.1, x)) * ramp(0.55, 1, g);
          const len = Math.max(3, (h * lerp(P.side_top[0], P.side_top[1], r.next()) * (1 - P.tier_drop * j) - f * h) / rise);
          const dir = yawDir(a), p1 = p0.clone().addScaledVector(UP, Math.cos(rad(a0)) * len / 2).addScaledVector(dir, Math.sin(rad(a0)) * len / 2), p2 = p1.clone().addScaledVector(UP, Math.cos(rad(a1)) * len / 2).addScaledVector(dir, Math.sin(rad(a1)) * len / 2);
          const curve = (q) => { const s = q * lerp(0.3, 1, full), z = 1 - s; return V(p0.x * z * z + 2 * p1.x * z * s + p2.x * s * s, p0.y * z * z + 2 * p1.y * z * s + p2.y * s * s, p0.z * z * z + 2 * p1.z * z * s + p2.z * s * s); };
          const q0 = 1 - Math.min(P.side_spike_share, (P.side_spike_in * r.uniform(0.85, 1.15)) / len), sc = color(0.95);
          tube(stems, [0, q0 / 2, q0].map(curve), [w * 0.5, w * 0.42, w * 0.4], [sc, sc, sc], 3);
          show(curve, q0, l);
          for (let e = 0; e < P.forks; e++) { // A smaller spike from the same stalk.
            const fr = makeRng(seed * 811 + i * 997 + j * 41 + k * 5 + e), q2 = q0 * fr.uniform(0.35, 0.75), b0 = curve(q2), fa = a + (e % 2 ? -1 : 1) * fr.uniform(0.9, 1.7), fl = len * fr.uniform(...P.fork_length) * lerp(0.3, 1, full), t0 = rad(P.fork_angle_deg * fr.uniform(0.7, 1.2)), fd = yawDir(fa);
            const fork = (q) => b0.clone().addScaledVector(UP, fl * q * lerp(Math.cos(t0), 1, q * 0.5)).addScaledVector(fd, fl * Math.sin(t0) * q * (1 - 0.35 * q)), f0 = Math.max(0.15, 1 - (P.side_spike_in * 0.85) / fl);
            tube(stems, [fork(0), fork(f0)], [w * 0.38, w * 0.34], [sc, sc], 3);
            show(fork, f0, look(fr, late2 + fr.uniform(0, 0.15), 0.75));
          }
        }
      }
    }
    const nShoots = Math.round(lerp(S.young_shoots, P.shoots, maturity));
    for (let i = 0; i < nShoots; i++) stem(i, false, P.shoots);
    for (let i = 0; i < stemCount(S.first_bloom_stems, P.stems, bloomYear, P.stem_years); i++) stem(i, true, P.stems);
  }
  if (st.leafGrow > 0) year(st.bloomYear, step05(st.maturity), !!st.dead);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) year(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), spikes.mesh(looks.spikeMat)]) if (mesh) root.add(mesh);
  // The first head is the one nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.z + b.y * 0.3 - a.z - a.y * 0.3) };
}
