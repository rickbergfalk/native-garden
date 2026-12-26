// Sporobolus heterolepis (prairie dropseed): a bunchgrass. Very thin leaves rise from a tight base
// and arch over in a fountain, in combed locks. Late in summer, thin stems lift open, airy panicles
// over the mound. The mound turns gold, then orange and copper, and stands tan through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// A plant has at most 2 meshes: leaves with stems (leafMat), and panicles (panicleMat). Color comes
// from vertex colors, so every plant at every stage shares the 2 materials.
// The fine texture is the main feature. Leaves are single thin strips plus "tresses": strips that
// carry several painted hair-thin leaves. Both get softer with distance and do not vanish.
// The panicles are larger and brighter than life, and glow when the sun is behind them (artistic).

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';

const TAU = Math.PI * 2, GOLDEN = Math.PI * (3 - Math.sqrt(5));
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const f3 = (x) => Number(x).toFixed(3);

// Colors as linear [r, g, b] arrays. They are faster than THREE.Color objects in the leaf loop.
const rgb = (hex) => new THREE.Color(hex).toArray();
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- Textures ----
// Both textures hold painted parts at u < PAINTED. Parts with u = SOLID_U skip the texture.
const PAINTED = 0.9, SOLID_U = 0.95;

// Stamps tapered lines into an RGBA image. Clear pixels keep a light color, so the smaller mip
// levels make no dark fringe. Row 0 is v = 0 (the base of the part).
function painter(W, H) {
  const data = new Uint8Array(W * H * 4).fill(225);
  for (let i = 3; i < data.length; i += 4) data[i] = 0;
  return {
    line(x0, y0, x1, y1, r0, r1, gray) {
      const r = Math.max(r0, r1) + 1, dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
      const xa = Math.max(0, Math.floor(Math.min(x0, x1) - r)), xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + r));
      const ya = Math.max(0, Math.floor(Math.min(y0, y1) - r)), yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1) + r));
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const t = clamp01(((x - x0) * dx + (y - y0) * dy) / L2);
        const a = 255 * clamp01(lerp(r0, r1, t) + 0.5 - Math.hypot(x - x0 - dx * t, y - y0 - dy * t));
        const o = (y * W + x) * 4;
        if (a <= data[o + 3]) continue;
        data[o] = data[o + 1] = data[o + 2] = gray; data[o + 3] = a;
      }
    },
    texture() {
      const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
      return Object.assign(t, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
    },
  };
}

// Two tresses side by side. The leaves start close together and part toward their tips, and each
// one ends at its own length.
const TRESSES = [[0, 0.45], [0.45, 0.9]];
function tressTexture(P, seed) {
  const W = 256, H = 256, p = painter(W, H), rng = makeRng(seed * 13 + 5);
  for (const [u0, u1] of TRESSES) {
    const n = P.tress_leaves, mid = ((u0 + u1) / 2) * W, half = ((u1 - u0) / 2) * W - 6;
    for (let i = 0; i < n; i++) {
      const at = ((i + rng.uniform(0.2, 0.8)) / n) * 2 - 1, end = rng.uniform(0.72, 1), gray = Math.round(rng.uniform(165, 255));
      const wave = rng.uniform(-0.12, 0.12), r = (P.tress_leaf_share * half) * rng.uniform(0.8, 1.2);
      const x = (s) => mid + half * (at * lerp(0.75, 1, s) + wave * Math.sin(s * 5));
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * end, b = ((k + 1) / 16) * end, w = (s) => r * Math.pow(1 - s / end, 0.45);
        p.line(x(a), a * H, x(b), b * H, w(a), w(b), gray);
      }
    }
  }
  return p.texture();
}

// One open panicle, painted flat: an axis, thin branches, and small spikelets on thin stalks.
function panicleTexture(seed) {
  const W = 256, H = 512, p = painter(W, H), rng = makeRng(seed * 17 + 3);
  const mid = (PAINTED / 2) * W, B = 18;
  p.line(mid, 0, mid, H * 0.94, 1.4, 0.6, 170);
  for (let i = 0; i < B; i++) {
    const q = i / B, side = i % 2 ? 1 : -1, y0 = lerp(12, H * 0.88, q), len = lerp(102, 20, q) * rng.uniform(0.8, 1.08);
    const rise = rng.uniform(0.45, 0.95), at = (t) => [mid + side * len * t, y0 + len * rise * Math.pow(t, 0.85)];
    for (let k = 0; k < 6; k++) p.line(...at(k / 6), ...at((k + 1) / 6), 0.6, 0.5, 170);
    const n = Math.round(lerp(8, 3, q));
    for (let k = 0; k < n; k++) {
      const [x, y] = at(lerp(0.3, 1, (k + rng.next() * 0.6) / n));
      const a = rng.uniform(-0.9, 0.9) + side * 0.5, d = k === n - 1 ? 0 : rng.uniform(8, 20), gray = Math.round(rng.uniform(195, 255));
      const sx = x + Math.sin(a) * d, sy = y + Math.cos(a) * d;
      p.line(x, y, sx, sy, 0.4, 0.4, 170);
      p.line(sx, sy, sx + Math.sin(a) * 9, sy + Math.cos(a) * 9, 1.9, 0.6, gray);
    }
  }
  return p.texture();
}

// ---- Materials ----
// Artistic light terms, all from the scene's own lights, so they stop at night and in shade:
// * through: the sun behind the part. * wrap: the sun from any side. * sky: extra sky light.
// Painted parts have a sharp edge up close. Far away, they cover a share of each pixel, and
// `boost` raises that share, because thin parts fade as the texture shrinks.
// Both faces use the builder's normals, so the mound is shaded as one soft surface.
function fineMaterial(map, G, name) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, side: THREE.DoubleSide, roughness: 0.8,
    alphaTest: 0.3, alphaToCoverage: true,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  if ( vMapUv.x < ${f3(PAINTED)} ) {
    diffuseColor *= textureLod( map, vMapUv, min( lod, 4.0 ) );
    float near = smoothstep( 0.3, 0.7, diffuseColor.a ), far = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(G.boost)} * lod ) );
    diffuseColor.a = mix( near, far, smoothstep( 0.3, 2.0, lod ) );
  }`)
      .replace('#include <alphatest_fragment>', 'if ( diffuseColor.a < 0.04 ) discard;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    // directLight is the last directional light (the sun), with its shadow applied.
    float behind = 0.5 - 0.5 * dot( geometryViewDir, directLight.direction );
    reflectedLight.directDiffuse += directLight.color * material.diffuseColor * ( ${f3(G.through)} * behind * behind + ${f3(G.wrap)} );
  }
#endif
#if NUM_HEMI_LIGHTS > 0
  irradiance += ${f3(G.sky)} * hemisphereLights[ 0 ].skyColor;
#endif`);
  };
  const key = `dropseed-${name}|${[G.through, G.wrap, G.sky, G.boost].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return {
    leafMat: fineMaterial(tressTexture(P, seed), P.leaf_glow, 'leaf'),
    panicleMat: fineMaterial(panicleTexture(seed), P.panicle_glow, 'panicle'),
  };
}

// ---- Geometry ----
// One builder holds all parts of a plant that share a material, so a plant needs no merge.
function builder() {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  const vert = (x, y, z, nx, ny, nz, c, k, u, v) => {
    pos.push(x, y, z); nor.push(nx, ny, nz); col.push(c[0] * k, c[1] * k, c[2] * k); uv.push(u, v);
  };
  return {
    vert,
    count: () => pos.length / 3,
    // Joins rows of n vertices, `rows` of them, from vertex `first`. closed: a tube.
    join(first, rows, n, closed = false) {
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = first + j * n + i, b = first + j * n + ((i + 1) % n);
        idx.push(a, a + n, b, b, a + n, b + n);
      }
    },
    tri: (a, b, c) => idx.push(a, b, c),
    mesh(mat) {
      if (!idx.length) return null;
      const g = new THREE.BufferGeometry();
      for (const [name, xs, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2]])
        g.setAttribute(name, new THREE.Float32BufferAttribute(xs, size));
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true;
      return mesh;
    },
  };
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in bloom.
// Each leaf and each stem draws from its own random sequence, so a plant keeps its shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, m = st.maturity;
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group(), heads = [];
  const leaves = builder(), panicles = builder();

  // The plant's own size, from the data file's ranges. height is to the top of the panicles.
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in;
  const height = bell(makeRng(seed * 97 + 1), H.min, H.max);
  // A tall plant is likely a wide one: the spread leans toward the plant's place in the height range.
  const reach = lerp(bell(makeRng(seed * 97 + 2), W.min, W.max), lerp(W.min, W.max, (height - H.min) / (H.max - H.min || 1)), P.size_link) / 2;
  const baseShare = (age) => lerp(S.young_base_share, 1, age);
  const collapsed = st.winterForm !== 'standing';
  // After January 1 the dead mound is last year's growth: it keeps last year's size and stems.
  const lateWinter = !!st.dead && st.leafGrow < 1;
  // How far the winter has worn the dead mound, 0 to 1. It is 1 while the new shoots come up.
  const worn = st.winter;
  // Whole plants differ in fall color: 0 turns gold and stays gold, 1 turns orange and copper early.
  const plantRng = makeRng(seed * 89 + 11), warm = plantRng.next();
  // The clump leans mostly one way.
  const windYaw = plantRng.uniform(0, TAU);

  const C = Object.fromEntries(['leaf_base_color', 'leaf_color', 'leaf_color_2', 'leaf_tip_color'].map((k) => [k, rgb(P[k])]));
  for (const k of Object.keys(S)) if (k.endsWith('_color') || k.endsWith('_color_2')) C[k] = rgb(S[k]);

  // The locks: leaves in one lock share a direction and a droop, as if combed.
  const lockRng = makeRng(seed * 211 + 7);
  const locks = Array.from({ length: P.locks }, (_, i) => ({
    yaw: ((i + lockRng.uniform(-0.35, 0.35)) / P.locks) * TAU, bend: lockRng.uniform(-18, 18), len: lockRng.uniform(0.86, 1.08), tone: lockRng.uniform(-0.08, 0.08),
  }));

  // One leaf, or one tress of leaves. `old`: last year's.
  function leaf(i, tress, old, age, sizeAge) {
    const rng = makeRng(seed * 401 + i + (tress ? 50000 : 0));
    const lock = locks[Math.floor(rng.next() * locks.length)], inLock = rng.next() < P.lock_share;
    const yaw0 = inLock ? lock.yaw + rng.gauss() * P.lock_width : rng.uniform(0, TAU);
    const r = Math.sqrt(rng.next()) * baseShare(age), at = yaw0 + rng.uniform(-2, 2);
    const outer = (r / baseShare(age)) * 0.6 + rng.next() * 0.4;
    let tilt = lerp(P.leaf_tilt_deg[0], P.leaf_tilt_deg[1], Math.pow(outer, 1.2));
    let bend = lerp(P.leaf_bend_deg[0], P.leaf_bend_deg[1], outer) + rng.uniform(-1, 1) * P.leaf_bend_vary_deg + (inLock ? lock.bend : 0);
    let len = rng.uniform(...P.leaf_length) * (inLock ? lock.len : 1);
    const delay = rng.uniform(0, P.leaf_delay), heart = rng.next() < P.heart_share;
    if (heart) {
      // Short leaves that stand up in the middle, so that the mound has no hole from the side.
      tilt = lerp(P.heart_tilt_deg[0], P.heart_tilt_deg[1], outer); bend = lerp(P.heart_bend_deg[0], P.heart_bend_deg[1], outer) + lock.bend; len *= P.heart_length;
    }
    const curl = rng.uniform(-0.35, 0.35), roll = rad(rng.uniform(-1, 1) * (tress ? P.tress_roll_deg : 80));
    const tone = 1 + rng.uniform(-P.leaf_tone, P.leaf_tone) + (inLock ? lock.tone : 0);
    const hue = rng.next(), early = rng.uniform(-0.18, 0.18), keep = rng.next(), floor = rng.uniform(0.1, 0.7);
    const wide = rng.uniform(0.8, 1.2), nj = rng.uniform(-0.5, 0.5), pick = rng.next() < 0.5 ? 0 : 1;

    let tall = 1;
    if (old) {
      // Last year's leaves sink, thin out and go while the new ones grow.
      if (keep < Math.pow(st.oldDecay, 1.3) || keep > S.old_leaf_keep) return;
      tall = S.late_winter_mound * lerp(1, 0.6, st.oldDecay); bend *= 1.45;
    } else if (st.dead) {
      // Full in early winter. Then the leaves go one by one, and the mound sinks and drapes.
      if (keep > lerp(1, S.old_leaf_keep, worn)) return;
      tall = lerp(S.winter_mound, S.late_winter_mound, worn); bend *= lerp(1.15, 1.45, worn);
      if (collapsed) tall *= 0.35;
    } else {
      // Young shoots stand up like a brush. They arch over as they get long.
      const g = clamp01((st.leafGrow - delay) / (1 - delay));
      if (g <= 0 && delay > 0.03) return;
      len *= Math.max(g, 0.06); bend *= Math.pow(g, 0.7); tilt *= lerp(0.65, 1, g);
      tall = lerp(1.25, 1, g) * lerp(1, S.winter_mound, st.fall); bend *= lerp(1, 1.15, st.fall);
    }
    bend *= lerp(0.8, 1, age);

    // Colors at the base, the middle and the tip.
    const green = mix(C.leaf_color, C.leaf_color_2, hue);
    const gold = mix(C.fall_gold_color, C.fall_gold_color_2, hue), late = mix(gold, mix(C.fall_orange_color, C.fall_copper_color, hue), S.fall_orange_share[0] + (S.fall_orange_share[1] - S.fall_orange_share[0]) * warm);
    const dry = mix(C.dead_color, C.dead_color_2, hue);
    const colorAt = (s) => {
      if (old || st.dead) {
        // The last fall color goes in the first weeks of winter. Then the mound bleaches.
        const first = 1 - ramp(0, 0.35, worn);
        let c = mix(mix(dry, late, S.early_winter_copper * first), C.weathered_color, S.weathered_share * worn + 0.3 * st.oldDecay);
        return mix(c, C.dead_base_color, 0.7 * (1 - 0.5 * first) * (1 - ramp(0, 0.4, s)));
      }
      let c = s < 0.35 ? mix(C.leaf_base_color, green, s / 0.35) : mix(green, C.leaf_tip_color, ramp(0.6, 1, s));
      if (st.fall > 0) {
        // Color starts at the tips and moves down: gold, then orange and copper, then partly tan.
        const f = clamp01(st.fall * 1.75 - (1 - s) * 0.35 + early * st.fall);
        c = mix(c, gold, ramp(0, 0.5, f));
        c = mix(c, late, ramp(lerp(0.75, 0.35, warm), lerp(1.3, 0.95, warm), f));
        c = mix(c, dry, 0.45 * ramp(0.88, 1, st.fall));
      }
      return c;
    };

    const segs = heart ? 4 : tress ? P.tress_segments : P.leaf_segments, first = leaves.count();
    const width = tress ? P.tress_width_in * lerp(0.5, 1, sizeAge) * lerp(0.5, 1, old || st.dead ? 1 : st.leafGrow) : P.leaf_width_in;
    const hx = reach * sizeAge * P.reach_scale * len, hy = height * P.mound_share * sizeAge * P.mound_scale * len * tall;
    const bx = Math.cos(at) * r * P.base_radius_in, bz = Math.sin(at) * r * P.base_radius_in;
    const cr = Math.cos(roll), sr = Math.sin(roll), t0 = rad(tilt), t1 = rad(bend);
    let x = bx, y = 0, z = bz;
    for (let j = 0; j <= segs; j++) {
      const s = j / segs, a = Math.min(t0 + t1 * Math.pow(s, 1.3), 2.9), yaw = yaw0 + curl * s * s;
      const ca = Math.cos(a), sa = Math.sin(a), cy = Math.cos(yaw), sy = Math.sin(yaw);
      if (j) { x += (sa * cy * hx) / segs; y = Math.max(y + (ca * hy) / segs, floor); z += (sa * sy * hx) / segs; }
      // The strip's width direction: across the leaf, turned by `roll` around it.
      const ax = -sy * cr + ca * cy * sr, ay = -sa * sr, az = cy * cr + ca * sy * sr;
      const w = (width * wide * (tress ? lerp(0.35, 1, ramp(0, 0.6, s)) : Math.max(0.12, Math.pow(1 - s, 0.6)))) / 2;
      // The normal follows the dome of the mound, with a small turn per leaf.
      let nx = cy * (0.25 + 0.75 * s) - sy * nj, ny = 1 - 0.35 * s, nz = sy * (0.25 + 0.75 * s) + cy * nj;
      const nl = 1 / Math.hypot(nx, ny, nz);
      nx *= nl; ny *= nl; nz *= nl;
      const c = colorAt(s), k = tone * lerp(P.base_shade, 1, ramp(0, P.base_shade_reach, s));
      const u = tress ? TRESSES[pick] : [SOLID_U, SOLID_U];
      leaves.vert(x - ax * w, y - ay * w, z - az * w, nx, ny, nz, c, k, u[0], s);
      leaves.vert(x + ax * w, y + ay * w, z + az * w, nx, ny, nz, c, k, u[1], s);
    }
    leaves.join(first, segs + 1, 2);
  }
  function mound(old) {
    const age = old || lateWinter ? st.lastMaturity : m, sizeAge = lerp(S.young_size, 1, age), countAge = Math.pow(age, S.young_count_power);
    const nl = Math.max(S.min_leaves, Math.round(P.leaf_count * countAge)), nt = Math.round(P.tress_count * countAge * age);
    for (let i = 0; i < nl; i++) leaf(i, false, old, age, sizeAge);
    for (let i = 0; i < nt; i++) leaf(i, true, old, age, sizeAge);
  }

  // The panicle's look at a stage (see plantState in season.js):
  // 1 a narrow purple-green spike, 2 open and in flower, 3 grains swell, 4-5 pale empty hulls.
  const phase0 = st.head >= 1 ? st.head : 0;
  // pink: 0 straw, 1 the pinkest panicle.
  function panicleLook(phase, pink) {
    let c = mix(C.bud_color, mix(C.flower_color_2, C.flower_color, pink), ramp(1.3, 2.1, phase));
    c = mix(c, C.grain_color, ramp(2.5, 3.5, phase));
    c = mix(c, C.hull_color, ramp(3.9, 4.6, phase));
    return { color: c, open: ramp(1.2, 2.3, phase), size: lerp(0.45, 1, ramp(1, 1.9, phase)), round: ramp(2.8, 3.4, phase) * (1 - ramp(4, 4.7, phase)),
      keep: lerp(1, S.hull_keep, ramp(3.8, 5, phase)) };
  }

  // One flowering stem with its panicle. `old`: last year's. bloomYear: the flowering year it grew in.
  function stem(i, old, bloomYear) {
    const rng = makeRng(seed * 101 + i);
    const baseR = P.base_radius_in * baseShare(old || lateWinter ? st.lastMaturity : m);
    const yaw = rng.uniform(0, TAU), r = baseR * 0.7 * Math.sqrt(rng.next()), tallShare = rng.uniform(...P.stem_height_share);
    const leanShare = rng.next(), stand = rng.next(), sag = rng.uniform(0.4, 1), tone = rng.uniform(0.88, 1.12), pl0 = rng.uniform(...P.panicle_length_share), turn = rng.uniform(0, TAU);
    const shift = rng.uniform(-1, 1) * S.panicle_shift, pink = rng.next(), size = rng.uniform(...P.panicle_size), card = rng.next();
    const dead = old || !!st.dead, spring = old ? st.oldDecay : 0;
    // Dead stems break and lean over, one by one.
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - spring)) return;
    const tall = height * tallShare * (bloomYear === 1 ? S.first_bloom_height : 1) * (dead ? 1 : Math.pow(st.stemGrow, P.stem_grow_power));
    if (tall < 2) return;
    const lean = rad(lerp(P.stem_lean_deg[0], P.stem_lean_deg[1], leanShare) + (dead ? S.old_stem_lean_deg * sag * (worn + 0.6 * spring) : 0));
    // The top moves out along the stem's own direction, and all tops move a little the same way.
    const lx = Math.cos(yaw) * Math.sin(lean) + Math.cos(windYaw) * P.stem_wind, lz = Math.sin(yaw) * Math.sin(lean) + Math.sin(windYaw) * P.stem_wind;
    const flat = Math.min(1, Math.hypot(lx, lz)), ox0 = lx * tall, oz0 = lz * tall, up = tall * Math.sqrt(Math.max(0.1, 1 - flat * flat)), cy = Math.cos(yaw), sy = Math.sin(yaw);
    // A point on the stem: nearly straight, and it leans out more toward its top.
    const px = (s) => cy * r + ox0 * Math.pow(s, P.stem_curve), py = (s) => up * s, pz = (s) => sy * r + oz0 * Math.pow(s, P.stem_curve);

    let c0 = C.stem_base_color, c1 = C.stem_top_color;
    if (dead) { c1 = mix(mix(C.fall_stem_color, C.dead_color, ramp(-0.4, 0.3, worn)), C.weathered_color, 0.6 * worn); c0 = mix(c1, C.dead_base_color, 0.4 * ramp(-0.2, 0.3, worn)); }
    else if (st.fall > 0) { c0 = mix(c0, C.fall_stem_color, st.fall); c1 = mix(c1, C.fall_stem_color, st.fall); }
    const rows = P.stem_segments + 1, first = leaves.count();
    for (let j = 0; j < rows; j++) {
      const s = j / (rows - 1), w = (P.stem_width_in / 2) * lerp(1, 0.45, s), c = mix(c0, c1, s), k = tone * lerp(P.base_shade, 1, ramp(0, 0.35, s));
      for (let e = 0; e < 3; e++) {
        const a = (e / 3) * TAU, ex = Math.cos(a), ez = Math.sin(a);
        leaves.vert(px(s) + ex * w, py(s), pz(s) + ez * w, ex * 0.8, 0.6, ez * 0.8, c, k, SOLID_U, 0);
      }
    }
    leaves.join(first, rows, 3, true);

    // Each stem has its own pace: buds, open and ripe panicles show together.
    const phase = dead ? 5 : phase0 < 1 ? 0 : Math.max(1, Math.min(5, phase0 + shift * ramp(1, 2, phase0) * ramp(5, 4, phase0)));
    if (phase < 1) return;
    const look = panicleLook(phase, pink);
    look.keep *= lerp(1, S.winter_hull_keep, worn);
    const color = mix(look.color, C.weathered_color, 0.5 * worn);
    const twig = mix(c1, color, 0.45);
    const pl = height * pl0 * look.size * size, s0 = Math.max(0.3, 1 - pl / tall);
    const midS = (s0 + 1) / 2;
    heads.push(new THREE.Vector3(px(midS), py(midS), pz(midS)));

    // Painted cards, crossed along the stem, fill the cloud between the modeled branches.
    const cw = pl * P.panicle_width_share * lerp(0.22, 1, look.open) * 0.5;
    for (let q = 0; q < (dead ? (card < 1 - 1.4 * worn ? 1 : 0) : 2); q++) {
      const a = turn + q * (Math.PI / 2), ex = Math.cos(a) * cw, ez = Math.sin(a) * cw, f = panicles.count(), k = tone * P.card_shade;
      for (const [s, v] of [[s0, 0], [1, 1]]) for (const [e, u] of [[-1, 0], [1, PAINTED - 0.001]])
        panicles.vert(px(s) + ex * e, py(s), pz(s) + ez * e, cy * 0.4, 0.9, sy * 0.4, color, k, u, v);
      panicles.join(f, 2, 2);
    }

    // Branches and spikelets.
    const nb = P.branches;
    for (let b = 0; b < nb; b++) {
      const br = makeRng(seed * 307 + i * 61 + b);
      const q = (b + br.next() * 0.6) / nb, s = lerp(s0, 0.97, q), a = turn + b * GOLDEN + br.uniform(-0.4, 0.4);
      const bl = pl * P.panicle_width_share * 0.62 * (1 - 0.72 * q) * br.uniform(0.8, 1.2) * lerp(0.6, 1, look.open);
      const ang = rad(lerp(8, br.uniform(...P.branch_angle_deg), look.open)), dx = Math.sin(ang) * Math.cos(a), dy = Math.cos(ang), dz = Math.sin(ang) * Math.sin(a);
      const x0 = px(s), y0 = py(s), z0 = pz(s);
      // Two thin triangles that share the branch line, at right angles, so one always shows.
      const tw = P.branch_width_in, f = panicles.count(), nx = dx * 0.5, nz = dz * 0.5;
      const sx = -Math.sin(a) * tw, sz = Math.cos(a) * tw;
      panicles.vert(x0 - sx, y0, z0 - sz, nx, 0.85, nz, twig, tone, SOLID_U, 0);
      panicles.vert(x0 + sx, y0, z0 + sz, nx, 0.85, nz, twig, tone, SOLID_U, 0);
      panicles.vert(x0, y0 - tw, z0, nx, 0.85, nz, twig, tone, SOLID_U, 0);
      panicles.vert(x0, y0 + tw, z0, nx, 0.85, nz, twig, tone, SOLID_U, 0);
      panicles.vert(x0 + dx * bl, y0 + dy * bl, z0 + dz * bl, nx, 0.85, nz, twig, tone, SOLID_U, 0);
      panicles.tri(f, f + 1, f + 4); panicles.tri(f + 2, f + 3, f + 4);
      const ns = Math.round(lerp(P.spikelets_per_branch, P.spikelets_per_branch * 0.5, q));
      for (let k = 0; k < ns; k++) {
        const t = k === 0 ? 1 : br.uniform(0.35, 1), off = k === 0 ? 0 : bl * 0.16 * lerp(0.4, 1, look.open);
        const ox = br.uniform(-1, 1), oy = br.uniform(-0.4, 1), oz = br.uniform(-1, 1), turnK = br.uniform(0, TAU), kt = tone * br.uniform(0.72, 1.12), stay = br.next();
        if (stay > look.keep) continue;
        const cx = x0 + dx * bl * t + ox * off, cyy = y0 + dy * bl * t + oy * off, cz = z0 + dz * bl * t + oz * off;
        // A kite: pointed at the tip in flower, round when the grain is ripe.
        const L = P.spikelet_length_in * lerp(1, 0.8, look.round) * lerp(0.6, 1, look.open), wd = P.spikelet_width_in * lerp(0.45, 1, look.open) * lerp(1, 1.6, look.round) * 0.5;
        let vx = dx + ox * 0.5, vy = dy + 0.3 + oy * 0.3, vz = dz + oz * 0.5;
        const vl = L / Math.hypot(vx, vy, vz);
        vx *= vl; vy *= vl; vz *= vl;
        const wx = Math.cos(turnK) * wd, wz = Math.sin(turnK) * wd, belly = lerp(0.4, 0.5, look.round), g = panicles.count();
        panicles.vert(cx, cyy, cz, nx, 0.85, nz, twig, kt, SOLID_U, 0);
        panicles.vert(cx + vx * belly - wx, cyy + vy * belly, cz + vz * belly - wz, nx, 0.85, nz, color, kt, SOLID_U, 0);
        panicles.vert(cx + vx * belly + wx, cyy + vy * belly, cz + vz * belly + wz, nx, 0.85, nz, color, kt, SOLID_U, 0);
        panicles.vert(cx + vx, cyy + vy, cz + vz, nx, 0.85, nz, color, kt, SOLID_U, 0);
        panicles.tri(g, g + 1, g + 2); panicles.tri(g + 1, g + 3, g + 2);
      }
    }
  }

  if (st.dead || st.leafGrow > 0) mound(false);
  if (st.oldLeaves) mound(true);
  // In late winter, plantState gives last year's stems as oldStems.
  if (st.blooms && !lateWinter && st.stemGrow > 0 && !(st.dead && collapsed)) {
    const n = stemCount(S.first_bloom_stems, P.stem_count, st.bloomYear);
    for (let i = 0; i < n; i++) stem(i, false, st.bloomYear);
  }
  if (st.oldStems) {
    const n = stemCount(S.first_bloom_stems, P.stem_count, st.oldBloomYear);
    for (let i = 0; i < n; i++) stem(i, true, st.oldBloomYear);
  }

  for (const mesh of [leaves.mesh(looks.leafMat), panicles.mesh(looks.panicleMat)]) if (mesh) root.add(mesh);
  return { root, heads };
}
