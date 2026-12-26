// Carex pensylvanica (Pennsylvania sedge): a low, soft tuft of thin, arching blades. Plants 6 to 10 in apart knit into
// a carpet like an uncut lawn. In April and May, small cream spikes stand just over the new leaves for a short time.
// The blades turn yellow from the tips down, then tan, and lie flat like a mop in winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// A bed can hold hundreds of these, so a plant is one mesh with one shared material and few triangles. Most blades are
// "tresses": strips that carry several painted, hair-thin blades (the painter, the material and the builder come from
// sporobolus-heterolepis.js, which does not export them; ../sedge.js uses them from here). Stems and spikes are plain strips in the same mesh.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';

const TAU = Math.PI * 2;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const f3 = (x) => Number(x).toFixed(3);

// Colors as linear [r, g, b] arrays. They are faster than THREE.Color objects in the leaf loop.
const rgb = (hex) => new THREE.Color(hex).toArray();
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- Texture ----
// The texture holds painted blades at u < PAINTED. Parts with u = SOLID_U skip it.
const PAINTED = 0.9, SOLID_U = 0.95;

// Stamps tapered lines into an RGBA image. Clear pixels keep a light color, so the smaller mip
// levels make no dark fringe. Row 0 is v = 0 (the base of the part). `over`: the line covers what is under it.
export function painter(W, H) {
  const data = new Uint8Array(W * H * 4).fill(225);
  for (let i = 3; i < data.length; i += 4) data[i] = 0;
  return {
    line(x0, y0, x1, y1, r0, r1, gray, over = false) {
      const r = Math.max(r0, r1) + 1, dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
      const xa = Math.max(0, Math.floor(Math.min(x0, x1) - r)), xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + r));
      const ya = Math.max(0, Math.floor(Math.min(y0, y1) - r)), yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1) + r));
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const t = clamp01(((x - x0) * dx + (y - y0) * dy) / L2);
        const a = 255 * clamp01(lerp(r0, r1, t) + 0.5 - Math.hypot(x - x0 - dx * t, y - y0 - dy * t));
        const o = (y * W + x) * 4;
        if (over && a > 0) {
          for (let k = 0; k < 3; k++) data[o + k] = lerp(data[o + 3] ? data[o + k] : gray, gray, a / 255);
          data[o + 3] = Math.max(data[o + 3], a);
        }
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

// ---- Material ----
// Artistic light terms, all from the scene's own lights, so they stop at night and in shade:
// * through: the sun behind the part. * wrap: the sun from any side. * sky: extra sky light.
// Painted blades have a sharp edge up close. Far away, they cover a share of each pixel, and `boost` raises that
// share, because thin parts fade as the texture shrinks. Both faces use the builder's normals.
export function fineMaterial(map, G, name) {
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
  const key = `pennsedge-${name}|${[G.through, G.wrap, G.sky, G.boost].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// The material that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { bladeMat: fineMaterial(tressTexture(P, seed), P.blade_glow, 'blade') };
}

// ---- Geometry ----
// One builder holds all parts of a plant that share a material, so a plant needs no merge.
export function builder() {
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

// The look at full growth, for callers that pass no stage.
const FULL = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6 };

// Builds one plant. state is from plantState() in season.js; omit it for a full-grown plant.
// Each blade and each stem draws from its own random sequence, so a plant keeps its shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = FULL) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group(), heads = [], b = builder();
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in;
  const plantRng = makeRng(seed * 97 + 1);
  const height = bell(plantRng, lerp(H.min, H.max, P.height_range[0]), lerp(H.min, H.max, P.height_range[1])), reach = bell(plantRng, W.min, W.max) / 2;
  const hue0 = plantRng.uniform(-0.25, 0.25), comb = plantRng.uniform(0, TAU), pace = plantRng.uniform(-0.12, 0.12);
  // The clump leans a little one way, so a carpet has no pattern.
  const cx = Math.cos(comb) * P.comb, cz = Math.sin(comb) * P.comb;
  const C = {};
  for (const o of [P, S]) for (const k of Object.keys(o)) if (/_color(_2)?$/.test(k)) C[k] = rgb(o[k]);
  // After January 1 the dead mop is last year's growth, so it keeps last year's size.
  const lateWinter = !!st.dead && st.leafGrow < 1;

  // One tress of blades, or one single blade. `old`: last year's.
  function blade(i, tress, old, age) {
    const rng = makeRng(seed * 401 + i + (tress ? 5000 : 0));
    const yaw = rng.uniform(0, TAU), out = Math.sqrt(rng.next()), size = lerp(S.young_size, 1, age);
    const tilt0 = lerp(P.blade_tilt_deg[0], P.blade_tilt_deg[1], out) + rng.uniform(-8, 8), bend0 = rng.uniform(...P.blade_bend_deg);
    const len0 = height * rng.uniform(...P.blade_length) * lerp(1, 1.1, out), delay = rng.uniform(0, P.blade_delay), keep = rng.next();
    const curl = rng.uniform(-0.6, 0.6), roll = rng.uniform(-0.7, 0.7), tone = 1 + rng.uniform(-P.blade_tone, P.blade_tone), hue = clamp01(rng.next() + hue0);
    const early = rng.uniform(-0.2, 0.2) + pace, floor = rng.uniform(0.08, 0.9), pick = rng.next() < 0.5 ? 0 : 1, wide = rng.uniform(0.8, 1.2), nj = rng.uniform(-0.45, 0.45);
    // `down`: 0 a full tuft, 1 the flat winter mop. It moves in the last part of fall, so the year end changes nothing.
    let len = len0 * size, down = old || st.dead ? 1 : ramp(0.55, 1, st.fall), g = 1;
    if (old) {
      if (keep < Math.pow(st.oldDecay, 0.8) || keep > S.old_blade_keep) return;
    } else if (!st.dead) {
      g = clamp01((st.leafGrow - delay) / (1 - delay));
      if (g <= 0) return;
      len *= lerp(0.12, 1, g);
    }
    if (down > 0 && !old && keep > lerp(1, S.old_blade_keep, down)) return;
    const t0 = rad(lerp(tilt0 * lerp(0.6, 1, g), lerp(tilt0, 82, 0.7), down)), t1 = rad(lerp(bend0 * lerp(0.35, 1, g), 70, down));

    const green = mix(mix(C.blade_color, C.blade_color_2, hue), C.young_blade_color, 1 - ramp(0.4, 1, st.leafGrow));
    const gold = mix(C.fall_color, C.fall_color_2, hue), dry = mix(C.dead_color, C.dead_color_2, hue);
    const colorAt = (s) => {
      // Color moves from the tip down: yellow, then tan. The base keeps some green for longest.
      const f = old || st.dead ? 1 : clamp01(st.fall * 1.5 - (1 - s) * 0.4 + early * st.fall);
      let c = mix(mix(C.blade_base_color, green, ramp(0, 0.35, s)), C.blade_tip_color, 0.6 * ramp(0.6, 1, s));
      if (f > 0) c = mix(mix(c, gold, ramp(0, 0.5, f)), dry, ramp(0.62, 1, f) * (old || st.dead ? 1 : ramp(0.5, 1, st.fall)));
      return old ? mix(c, C.old_color, 0.6) : c;
    };

    const segs = P.blade_segments, first = b.count(), w0 = ((tress ? P.tress_width_in : P.blade_width_in) * wide * lerp(0.6, 1, size) * lerp(0.6, 1, g)) / 2;
    const r = P.base_radius_in * out * lerp(0.4, 1, age), step = len / segs, [u0, u1] = tress ? TRESSES[pick] : [SOLID_U, SOLID_U];
    let x = Math.cos(yaw) * r, y = 0, z = Math.sin(yaw) * r;
    for (let j = 0; j <= segs; j++) {
      const s = j / segs, a = Math.min(t0 + t1 * s, 2.5), ya = yaw + curl * s * (1 + down), ca = Math.cos(a), sa = Math.sin(a), cy = Math.cos(ya), sy = Math.sin(ya);
      if (j) {
        const h = step * sa * P.reach_scale * (reach / 4.5) * lerp(1, S.mop_reach, down);
        x += cy * h + cx * step * s; z += sy * h + cz * step * s; y = Math.max(y + step * ca, floor * lerp(1, 1.4, down));
      }
      const cr = Math.cos(roll), sr = Math.sin(roll), ax = -sy * cr + ca * cy * sr, ay = -sa * sr, az = cy * cr + ca * sy * sr;
      const w = w0 * (tress ? lerp(0.4, 1, ramp(0, 0.5, s)) : Math.max(0.1, Math.pow(1 - s, 0.6)));
      // The normal follows the dome of the tuft, with a small turn per blade, so a carpet is shaded softly.
      let nx = cy * 0.55 * s - sy * nj, ny = 1, nz = sy * 0.55 * s + cy * nj;
      const nl = 1 / Math.hypot(nx, ny, nz);
      nx *= nl; ny *= nl; nz *= nl;
      const c = colorAt(s), k = tone * lerp(P.base_shade, 1, ramp(0, 0.6, s));
      b.vert(x - ax * w, y - ay * w, z - az * w, nx, ny, nz, c, k, u0, s);
      b.vert(x + ax * w, y + ay * w, z + az * w, nx, ny, nz, c, k, u1, s);
    }
    b.join(first, segs + 1, 2);
  }
  function tuft(old) {
    const age = old || lateWinter ? st.lastMaturity : st.maturity, n = lerp(S.young_count, 1, age);
    for (let i = 0; i < Math.round(P.tress_count * n); i++) blade(i, true, old, age);
    for (let i = 0; i < Math.round(P.blade_count * n); i++) blade(i, false, old, age);
  }

  // One thin stem with its spike: a dark, scaly bud, then a brush of cream stamens, then a tan husk that soon goes.
  // The clock cannot run ahead of the leaves, because the calendar draws the bloom and the emergence separately.
  const up = Math.min(st.stemGrow, ramp(0.02, 0.35, st.leafGrow)), phase0 = Math.min(st.head, 1 + 2 * ramp(0.1, 0.6, st.leafGrow));
  function stem(i) {
    const rng = makeRng(seed * 101 + i);
    const yaw = rng.uniform(0, TAU), lean = rad(rng.uniform(...P.stem_lean_deg)), shift = rng.uniform(-0.3, 0.3), end = rng.uniform(3.2, 4), tall0 = rng.uniform(...P.stem_height_in);
    const turn = rng.uniform(0, Math.PI), tone = rng.uniform(0.92, 1.08), phase = phase0 + shift * ramp(1, 2, phase0);
    const gone = ramp(end, end + 0.35, phase);
    if (gone >= 1 || up <= 0) return;
    const tall = tall0 * up * (1 - 0.7 * gone), r = P.base_radius_in * 0.7 * rng.next();
    const dx = Math.cos(yaw) * Math.sin(lean), dy = Math.cos(lean), dz = Math.sin(yaw) * Math.sin(lean), x0 = Math.cos(yaw) * r, z0 = Math.sin(yaw) * r;
    const at = (d) => [x0 + dx * d, dy * d, z0 + dz * d];
    // A flat outline [distance, half width, color] along the stem, in one of two crossed planes.
    const flat = (rows, a, u = [SOLID_U, SOLID_U]) => {
      const ex = Math.cos(a), ez = Math.sin(a), f = b.count();
      for (const [d, w, c, v = 0] of rows) { const p = at(d); for (const e of [-1, 1]) b.vert(p[0] + ex * w * e, p[1], p[2] + ez * w * e, ex * e * 0.3, 0.95, ez * e * 0.3, c, tone, u[e < 0 ? 0 : 1], v); }
      b.join(f, rows.length, 2);
    };
    const open = ramp(1.35, 2, phase), old = ramp(2.6, 3.3, phase), L = P.spike_length_in * lerp(0.55, 1, open) * (1 - 0.8 * gone), w = P.spike_width_in * 0.5 * lerp(0.35, 1, open) * lerp(1, 0.6, old);
    const stalk = mix(C.stem_color, C.spike_dry_color, gone), scale = mix(C.spike_scale_color, C.spike_dry_color, old), body = mix(mix(C.spike_scale_color, C.spike_color, open), C.spike_dry_color, old);
    for (const q of [0, 1]) flat([[0, P.stem_width_in / 2, stalk], [tall, P.stem_width_in * 0.4, stalk]], turn + (q * Math.PI) / 2);
    // A thin, solid core, and the stamens: a fan of painted lines from the tress picture.
    for (const q of [0, 1]) flat([[tall - L * 0.1, w * 0.12, scale], [tall + L * 0.35, w * 0.34, mix(scale, body, 0.45)], [tall + L * 0.85, w * 0.08, body]], turn + (q * Math.PI) / 2);
    if (open > 0.1) for (const q of [0, 1]) flat([[tall + L * 0.05, w * 0.5, mix(scale, body, 0.6), 0.1], [tall + L * 0.5, w * 1.1, body, 0.5], [tall + L, w * 1.15, body, 0.9]], turn + 0.8 + (q * Math.PI) / 2, TRESSES[q]);
    heads.push(new THREE.Vector3(...at(tall + L * 0.5)));
  }

  if (st.dead || st.leafGrow > 0) tuft(false);
  if (st.oldLeaves) tuft(true);
  if (st.blooms && !st.dead && st.head >= 1 && st.head < 4.4) for (let i = 0, n = stemCount(S.first_bloom_stems, P.stem_count, st.bloomYear); i < n; i++) stem(i);

  const mesh = b.mesh(looks.bladeMat);
  if (mesh) root.add(mesh);
  return { root, heads };
}
