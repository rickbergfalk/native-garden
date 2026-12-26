// Ceanothus americanus (New Jersey tea): a compact, rounded, dense shrub with broad, shiny, dark green leaves
// that have three clear veins. In late June and July, airy white flower clusters stand on long stalks all over
// the top. Then come groups of dark capsules, and small cups that stay on the bare twigs through the winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The woody frame works as in amorpha-canescens.js: every part is a function of one number, the plant's size,
// which grows from last year's size to this year's while the leaves grow. A branch is old wood (its first part)
// and one year's shoot (the rest). The data says that the lower stems stay woody and the upper ones die back.

import * as THREE from 'three';
import { makeRng, bell, stemMaterial, lerp } from '../parts.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const frac = (x) => x - Math.floor(x);
const TAU = Math.PI * 2;
// Colors as linear [r, g, b] arrays: faster to mix than THREE.Color, once per vertex.
const hexCache = new Map();
const rgb = (hex) => {
  if (!hexCache.has(hex)) { const c = new THREE.Color(hex); hexCache.set(hex, [c.r, c.g, c.b]); }
  return hexCache.get(hex);
};
const mix = (a, b, t) => { t = clamp01(t); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
const scaled = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ---- Textures ----

// The atlas, 1600 x 400, in columns of u. v = 0 is the first row of the canvas, and each part grows from there.
// * LEAF: an oval leaf with three main veins and small teeth, in grays. The vertex color sets its green.
// * BUD: a group of round buds, in grays. * FLOWER: an airy puff of tiny white flowers on thin rays.
// * FRUIT: a group of three-lobed capsules, in grays. * CUP: the small saucers that stay after the seeds, in grays.
const LEAF = [0, 0.2], BUD = [0.2, 0.4], FLOWER = [0.4, 0.6], FRUIT = [0.6, 0.8], CUP = [0.8, 1];
const INSET = 0.004;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function atlas(P) {
  const W = 1600, H = 400, c = document.createElement('canvas'), rng = makeRng(67);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round'; g.lineJoin = 'round';
  const gray = (v, a = 1) => `rgba(${Math.round(v)},${Math.round(v)},${Math.round(v)},${a})`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0 + w / 2, w); g.restore();
  };
  const dot = (x, y, r, v) => { g.fillStyle = gray(v); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const line = (x0, y0, x1, y1, wide, v) => { g.strokeStyle = gray(v); g.lineWidth = wide; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  column(LEAF, (cx, w) => {
    // Widest below the middle, with a pointed tip. half(t): half the width at the height t.
    const y0 = 34, y1 = H - 8, half = (t) => w * 0.47 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.72);
    line(cx, 0, cx, y0 + 10, 9, 205);
    g.fillStyle = gray(178); g.beginPath(); g.moveTo(cx, y0);
    for (const s of [1, -1]) for (let i = 0; i <= 44; i++) {
      const t = s > 0 ? i / 44 : 1 - i / 44, x = half(t) * (i % 2 ? 1 : 0.955);
      g.lineTo(cx + s * x, lerp(y0, y1, t));
    }
    g.closePath(); g.fill();
    g.save(); g.clip();
    // The blade bulges between the side veins: light and dark bands.
    for (let i = 0; i < 11; i++) for (const s of [-1, 1]) {
      const y = y0 + 40 + i * 29;
      g.strokeStyle = gray(205, 0.3); g.lineWidth = 11; g.beginPath(); g.moveTo(cx + s * 8, y); g.quadraticCurveTo(cx + s * w * 0.3, y + 22, cx + s * w * 0.5, y + 58); g.stroke();
      g.strokeStyle = gray(130, 0.42); g.lineWidth = 4; g.beginPath(); g.moveTo(cx + s * 4, y + 13); g.quadraticCurveTo(cx + s * w * 0.3, y + 36, cx + s * w * 0.5, y + 72); g.stroke();
    }
    g.lineWidth = 7; g.strokeStyle = gray(248);
    g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, y1); g.stroke();
    for (const s of [-1, 1]) { g.lineWidth = 5.5; g.beginPath(); g.moveTo(cx, y0 + 4); g.bezierCurveTo(cx + s * w * 0.3, y0 + 70, cx + s * w * 0.3, y0 + 200, cx + s * w * 0.05, y1 - 26); g.stroke(); }
    g.restore();
  });
  // A place in an oval cluster, a bit longer than wide. k: the share of the full size.
  const inOval = (cx, w, k) => { const a = rng.uniform(0, TAU), q = Math.sqrt(rng.next()) * k; return [cx + Math.cos(a) * q * w * 0.5, H * 0.52 + Math.sin(a) * q * H * 0.47]; };
  const rays = (cx, w, n, k, wide, v) => { line(cx, 0, cx, H * 0.7, wide * 1.6, v); for (let i = 0; i < n; i++) { const [x, y] = inOval(cx, w, k); line(cx, Math.max(0, lerp(H * 0.3, y, 0.4) - 30), x, y, wide, v); } };
  column(BUD, (cx, w) => { rays(cx, w, 14, 0.7, 6, 170); for (let i = 0; i < 110; i++) { const [x, y] = inOval(cx, w, 0.86), v = rng.uniform(165, 255); dot(x, y, 14, v * 0.72); dot(x - 2, y + 3, 10, v); } });
  column(FLOWER, (cx, w) => {
    rays(cx, w, 40, 0.86, 3.5, 188);
    for (let i = 0; i < P.florets; i++) {
      const [x, y] = inOval(cx, w, 0.93), a = rng.uniform(0, TAU), v = lerp(196, 246, i / P.florets) + rng.uniform(-8, 9); // The ones behind are darker.
      for (let p = 0; p < 5; p++) dot(x + Math.cos(a + (p * TAU) / 5) * 7.5, y + Math.sin(a + (p * TAU) / 5) * 7.5, 5.2, v);
      dot(x, y, 3.5, v * 0.78);
    }
  });
  column(FRUIT, (cx, w) => {
    rays(cx, w, 34, 0.8, 5, 150);
    for (let i = 0; i < 46; i++) { const [x, y] = inOval(cx, w, 0.86), a = rng.uniform(0, TAU), v = rng.uniform(150, 255); for (let p = 0; p < 3; p++) dot(x + Math.cos(a + (p * TAU) / 3) * 9, y + Math.sin(a + (p * TAU) / 3) * 9, 11, v * (1 - p * 0.13)); dot(x, y, 4, 100); }
  });
  column(CUP, (cx, w) => {
    for (let i = 0; i < 34; i++) {
      const [x, y] = inOval(cx, w, 0.86), v = rng.uniform(170, 255);
      line(cx, Math.max(0, lerp(H * 0.25, y, 0.35) - 30), x, y, 6, 130);
      g.save(); g.translate(x, y); g.rotate(rng.uniform(-0.6, 0.6)); g.scale(1, rng.uniform(0.45, 0.95)); dot(0, 0, 17, v * 0.5); dot(0, 2, 12, v); dot(0, 2, 4, 90); g.restore();
    }
  });

  // Own mipmaps: colors are averaged by alpha, so clear pixels make no dark fringe.
  const levels = [{ data: new Uint8Array(g.getImageData(0, 0, W, H).data), width: W, height: H }];
  for (let p = levels[0]; p.width > 1 || p.height > 1; p = levels[levels.length - 1]) {
    const w = Math.max(1, p.width >> 1), h = Math.max(1, p.height >> 1), sx = p.width > 1 ? 1 : 0, sy = p.height > 1 ? 1 : 0, d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, gg = 0, bb = 0, a = 0, wt = 0;
      for (const [dx, dy] of [[0, 0], [sx, 0], [0, sy], [sx, sy]]) {
        const j = ((y * (1 + sy) + dy) * p.width + x * (1 + sx) + dx) * 4, k = p.data[j + 3] + 0.01;
        r += p.data[j] * k; gg += p.data[j + 1] * k; bb += p.data[j + 2] * k; a += p.data[j + 3]; wt += k;
      }
      const o = (y * w + x) * 4;
      d[o] = r / wt; d[o + 1] = gg / wt; d[o + 2] = bb / wt; d[o + 3] = a / 4;
    }
    levels.push({ data: d, width: w, height: h });
  }
  const t = new THREE.DataTexture(levels[0].data, W, H, THREE.RGBAFormat);
  t.mipmaps = levels;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// ---- Materials ----

const f3 = (x) => Number(x).toFixed(3);

// Sunlight through a thin part toward the camera. `behind` is 0 with the sun behind the camera and 1
// with the sun behind the part. It uses the sun's light after its shadow, so it stops in shade and at
// night. `amount`, `front` and `sky` are GLSL; front scales the ordinary sunlight first.
const lightGlsl = (amount, front, sky) => `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    // directLight is the last directional light (the sun), with its shadow applied.
    float behind = 0.5 - 0.5 * dot( geometryViewDir, directLight.direction );
    vec3 dc = material.diffuseColor;
    // Light that passes through is filtered twice: a deeper color.
    vec3 deep = dc * mix( vec3( 1.0 ), dc / max( max( dc.r, max( dc.g, dc.b ) ), 1e-3 ), 0.5 );
    reflectedLight.directDiffuse *= ${front};
    reflectedLight.directDiffuse += directLight.color * deep * ( ${amount} );
  }
#endif
#if NUM_HEMI_LIGHTS > 0
  irradiance += ( ${sky} ) * hemisphereLights[ 0 ].skyColor;
#endif`;

// Leaves and clusters share one material. The leaves have a soft shine, and the white clusters get extra light.
// The edges are soft: alpha is a share of the pixel, and it grows as the texture shrinks (alpha_boost).
function cardMaterial(P) {
  const G = P.glow;
  const m = new THREE.MeshStandardMaterial({ map: atlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: P.leaf_roughness,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float u = vMapUv.x;
  float isLeaf = 1.0 - step( ${f3(LEAF[1])}, u );
  float isFlower = step( ${f3(FLOWER[0])}, u ) * ( 1.0 - step( ${f3(FLOWER[1])}, u ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 100 px wide, so the texture's columns do not blend together.
  vec4 paint = textureLod( map, vMapUv, min( lod, 4.0 ) );
  diffuseColor.a = paint.a;`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = paint.rgb * vColor.rgb;')
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );
  if ( diffuseColor.a < 0.1 ) discard;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( 0.95, roughnessFactor, isLeaf );')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `( isLeaf * ${f3(G.leaf_through)} + isFlower * ${f3(G.flower_through)} ) * behind * behind`,
        '1.0',
        `isLeaf * ${f3(G.leaf_sky)} + ( isFlower + 0.6 * step( ${f3(BUD[0])}, u ) * ( 1.0 - step( ${f3(BUD[1])}, u ) ) ) * ${f3(G.flower_sky)}`));
  };
  const key = `new-jersey-tea|${[...Object.values(G), P.alpha_boost].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { mat: cardMaterial(P) };
}

// ---- Geometry ----

// Collects triangles for one mesh, with a normal, a color and a uv per vertex, in typed arrays that grow.
function builder(cap = 4096) {
  let pos = new Float32Array(cap * 3), nor = new Float32Array(cap * 3), col = new Float32Array(cap * 3), uv = new Float32Array(cap * 2), idx = new Uint32Array(cap * 3);
  let n = 0, k = 0;
  const grown = (a) => { const b = new a.constructor(a.length * 2); b.set(a); return b; };
  return {
    count: () => n,
    vert(x, y, z, nx, ny, nz, c, u, v) {
      if (n * 3 + 3 > pos.length) { pos = grown(pos); nor = grown(nor); col = grown(col); uv = grown(uv); }
      const i = n * 3;
      pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
      nor[i] = nx; nor[i + 1] = ny; nor[i + 2] = nz;
      col[i] = c[0]; col[i + 1] = c[1]; col[i + 2] = c[2];
      uv[n * 2] = u; uv[n * 2 + 1] = v;
      return n++;
    },
    tri(a, b, c) {
      if (k + 3 > idx.length) idx = grown(idx);
      idx[k++] = a; idx[k++] = b; idx[k++] = c;
    },
    // Join rows of `across` vertices, added in order from vertex `first`. wrap: close each row.
    // point0, point1: the first or the last row is a single point, so it needs half the triangles.
    rows(first, rowCount, across, { wrap = false, point0 = false, point1 = false } = {}) {
      for (let j = 0; j < rowCount - 1; j++) for (let i = 0; i < across - (wrap ? 0 : 1); i++) {
        const a = first + j * across + i, a1 = first + j * across + ((i + 1) % across);
        if (!(point0 && j === 0)) this.tri(a, a1, a + across);
        if (!(point1 && j === rowCount - 2)) this.tri(a1, a1 + across, a + across);
      }
    },
    mesh(mat) {
      if (!k) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, n * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, n * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv.slice(0, n * 2), 2));
      g.setAttribute('color', new THREE.BufferAttribute(col.slice(0, n * 3), 3));
      g.setIndex(new THREE.BufferAttribute(idx.slice(0, k), 1));
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true;
      return mesh;
    },
  };
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// A thin round stem through the points, 3 sides.
function tube(b, pts, r0, r1, c0, c1) {
  const first = b.count(), d = V(0, 0, 0), e1 = V(1, 0, 0), e2 = V(0, 0, 1), last = pts.length - 1;
  pts.forEach((p, i) => {
    d.subVectors(pts[Math.min(i + 1, last)], pts[Math.max(i - 1, 0)]).normalize();
    e1.addScaledVector(d, -e1.dot(d)).normalize(); e2.crossVectors(d, e1);
    const r = lerp(r0, r1, i / last), c = mix(c0, c1, i / last);
    for (let s = 0; s < 3; s++) {
      const a = (TAU * s) / 3, x = Math.cos(a), y = Math.sin(a), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, c, 0.2, 0.5);
    }
  });
  b.rows(first, pts.length, 3, { wrap: true });
}

// A point on a branch: a quadratic curve from a to c, with b as its control point.
const onCurve = (s, t, out) => out.set(0, 0, 0).addScaledVector(s.a, (1 - t) * (1 - t)).addScaledVector(s.b, 2 * t * (1 - t)).addScaledVector(s.c, t * t);

// A leaf from o along d (level and up), with its sides along w. It folds along its middle and droops. 8 triangles.
function leaf(b, o, d, w, light, len, wide, droop, fold, c0, c1) {
  const first = b.count();
  for (let j = 0; j < 3; j++) {
    const t = j / 2, c = mix(c0, c1, t), x = o.x + d.x * len * t, y = o.y + d.y * len * t - droop * len * t * t, z = o.z + d.z * len * t, half = wide / 2;
    for (const k of [-1, 0, 1]) b.vert(x + w.x * k * half, Math.max(0.05, y + w.y * k * half + (k ? fold * half : 0)), z + w.z * k * half, light.x - w.x * k * 0.3, light.y, light.z - w.z * k * 0.3, c, inCol(LEAF, (k + 1) / 2), 0.004 + t * 0.99);
  }
  b.rows(first, 3, 3);
}

// A flower cluster from o along d: two upright cards that cross, and one that lies across the middle, so it
// is round from every side. 6 triangles.
function cluster(b, o, d, len, wide, turn, col, c) {
  const e = Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0); e.addScaledVector(d, -e.dot(d)).normalize();
  const f = V(0, 0, 0).crossVectors(d, e), x = e.clone().multiplyScalar(Math.cos(turn)).addScaledVector(f, Math.sin(turn)), y = V(0, 0, 0).crossVectors(d, x);
  const quad = (p, q, s, t, flat) => { // Center p, sides along q and s. The normals lean up, so white stays white.
    const first = b.count();
    for (const j of [-1, 1]) for (const i of [-1, 1]) {
      const dx = q.x * i * wide / 2 + s.x * j * t / 2, dy = q.y * i * wide / 2 + s.y * j * t / 2, dz = q.z * i * wide / 2 + s.z * j * t / 2;
      b.vert(p.x + dx, Math.max(0.05, p.y + dy), p.z + dz, dx / wide * 0.8 + d.x * 0.3, dy / wide * 0.5 + 0.75, dz / wide * 0.8 + d.z * 0.3, c, inCol(col, (i + 1) / 2), flat ? 0.12 + 0.8 * (j + 1) / 2 : 0.004 + 0.992 * (j + 1) / 2);
    }
    b.rows(first, 2, 2);
  };
  const mid = o.clone().addScaledVector(d, len / 2);
  quad(mid, x, d, len, false); quad(mid, y, d, len, false); quad(mid, x, y, wide, true);
}

// ---- The plant ----

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5 };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group(), prng = makeRng(seed * 17 + 3), spread = plant.spread_in.value;
  const fullH = bell(prng, plant.height_in.value.min, plant.height_in.value.max) * P.height_share;
  // Wider than tall, inside the spread of the data file.
  const fullR = Math.min(spread.max * P.widest_share, Math.max(spread.min * P.narrowest_share, fullH * prng.uniform(...P.width_to_height))) / 2;
  const turned = prng.uniform(0, TAU), dark = prng.next(), lump = [prng.uniform(0, TAU), prng.uniform(0, TAU)];
  const tipX = prng.uniform(-1, 1) * P.lopsided, tipZ = prng.uniform(-1, 1) * P.lopsided;

  // The size at the end of a year, 0 to 1. The whole frame follows from it.
  const round = (x) => Math.round(x * 20) / 20; // The yard rounds st.maturity to 0.05.
  const sizeOf = (bloomYear, maturity) => bloomYear > 0 ? lerp(S.first_bloom_size, 1, Math.min(1, (bloomYear - 1) / (P.frame_years - 1))) : S.young_size * round(maturity);
  const size0 = sizeOf(st.oldBloomYear, st.lastMaturity), size1 = sizeOf(st.blooms ? st.bloomYear : 0, st.maturity);
  // The frame grows with the leaves: 0 before leaf-out, 1 from midsummer until the next spring.
  const size = lerp(size0, size1, st.leafGrow);
  if (size <= 0) return { root, heads: [] };

  const stems = builder(2048), cards = builder(16384), marks = [];
  const R = fullR * lerp(0.2, 1, size), H = fullH * lerp(0.3, 1, size), count = Math.max(3, P.branches * Math.pow(size, 1.3));
  // A place on the outline: direction ph, height h (0 to 1), out from the middle by k.
  const place = (ph, h, k) => {
    const r = R * k * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(h - P.widest_at) / (h > P.widest_at ? 1.06 - P.widest_at : 1.3 * P.widest_at), 2))) * (1 + P.lumps * (Math.sin(ph * 2 + lump[0]) + Math.sin(ph * 3 + lump[1])));
    return V(Math.cos(ph) * r + tipX * h * R, h * H * lerp(1, k, 0.7), Math.sin(ph) * r + tipZ * h * R);
  };

  // This year's state. dry: how far the leaves and the shoots have died.
  const dead = !!st.dead, living = !dead && st.leafGrow > 0, decay = st.oldDecay || 0;
  const oldTwigs = st.oldLeaves && decay < 1; // Last year's shoots, while they break off in spring.
  const fallen = dead ? 1 : st.fall, blooming = dead ? (st.leafGrow > 0 ? st.bloomYear : st.oldBloomYear) > 0 : st.blooms;
  // A shoot grows a part of its length with its leaves, and the rest until the bloom.
  const rise = dead ? 1 : st.blooms ? lerp(st.leafGrow, st.stemGrow, 0.5) : st.leafGrow;
  // The clock of the flowers: it runs on the growth of the stems until the bloom starts (head jumps from 1 to 2).
  const clock = dead ? 5 : st.head < 2 ? 2 - (1 - st.stemGrow) * 2 : st.head;

  const wood0 = rgb(P.wood_color), wood1 = rgb(P.twig_color), shootC = rgb(P.shoot_color), dryC = rgb(S.dead_stem_color);
  const young = rgb(P.young_leaf_color), leafC = mix(rgb(P.leaf_colors[0]), rgb(P.leaf_colors[1]), dark), fallC = rgb(S.fall_leaf_color);

  // The main stems: from the crown, out and up. Each branch belongs to the main stem nearest to its direction.
  const mains = [];
  for (let m = 0; m < P.main_stems; m++) {
    const rng = makeRng(seed * 211 + m * 17), ph = turned + ((m + rng.uniform(-0.3, 0.3)) * TAU) / P.main_stems, h = rng.uniform(...P.main_height), k = rng.uniform(0.3, 0.55);
    const a = V(Math.cos(ph), 0, Math.sin(ph)).multiplyScalar(R * rng.uniform(0.03, 0.14)), c = place(ph + rng.uniform(-0.3, 0.3), h, k); c.y = h * H;
    const b = a.clone().lerp(c, 0.55); b.y = c.y * rng.uniform(0.2, 0.4); b.x += rng.uniform(-1, 1) * R * 0.16; b.z += rng.uniform(-1, 1) * R * 0.16;
    mains.push({ ph, a, b, c, used: 0 });
  }
  const q = V(0, 0, 0), d = V(0, 0, 0), w = V(0, 0, 0), light = V(0, 0, 0), path = (s, t0, t1, n) => Array.from({ length: n + 1 }, (_, i) => onCurve(s, lerp(t0, t1, i / n), V(0, 0, 0)));

  for (let i = 0; i < Math.ceil(count); i++) {
    const rng = makeRng(seed * 307 + i * 31 + 7), grown = Math.min(1, count - i); // The newest branch is still short.
    const h = lerp(P.lowest, 1, frac(i * 0.7548777 + 0.45)), ph = turned + frac(i * 0.5698403) * TAU, reach = rng.uniform(...P.reach) * (rng.next() < 0.1 ? 1.12 : 1);
    let main = mains[0], best = 9;
    for (const m of mains) { const D = Math.abs(frac((ph - m.ph) / TAU + 0.5) - 0.5); if (D < best) { best = D; main = m; } }
    const from = clamp01(lerp(0.12, 0.95, h) + rng.uniform(-0.12, 0.08)), tip = place(ph, h, reach), a = onCurve(main, from, V(0, 0, 0));
    main.used = Math.max(main.used, from * grown);
    tip.lerpVectors(a, tip, grown);
    const b = V(lerp(a.x, tip.x, rng.uniform(0.5, 0.75)), lerp(a.y, tip.y, rng.uniform(0.15, 0.4)), lerp(a.z, tip.z, rng.uniform(0.5, 0.75)));
    const s = { a, b, c: tip }, thick = P.branch_width_in / 2 * lerp(0.6, 1, size), wood = P.wood_share, length = a.distanceTo(tip), out = V(Math.cos(ph), 0.55, Math.sin(ph)).normalize();
    const flowers = rng.next() > P.no_flower_share && h > P.lowest_flowers, nClusters = Math.round(rng.uniform(...P.clusters) * lerp(0.6, 1, size)), lag = rng.uniform(...S.shoot_lag), breaks = rng.uniform(0.25, 0.95), shade = rng.uniform(0.92, 1.08) * lerp(0.82, 1, h);

    // The old wood: the same in every season.
    tube(stems, path(s, 0, wood, 3), thick, thick * 0.65, wood0, wood1);

    // One year's shoot, with its flower clusters. up: how much of its length it has. old: last year's.
    const shoot = (up, old, c, tick) => {
      const end = lerp(wood, 1, up);
      if (up > 0.03) tube(stems, path(s, wood, end, 3), thick * 0.65, thick * 0.35, mix(c, wood1, old ? 0 : 0.35), c);
      if (!flowers || !blooming && !old || old && !(st.oldBloomYear > 0)) return;
      const swell = old || dead ? 1 : ramp(0.55, 1, st.stemGrow);
      if (swell < 0.05) return;
      for (let j = 0; j < nClusters; j++) {
        const r = makeRng(seed * 503 + i * 97 + j * 7), az = ph + j * 2.4 + r.uniform(-0.4, 0.4), late = lag + S.side_lag * r.next() * (j ? 1 : 0), k = (j ? r.uniform(0.68, 1) : r.uniform(0.9, 1.15)) * lerp(0.75, 1, grown), turn = r.uniform(0, 1.6), t = r.uniform(0.92, 1.05), keep = r.next(), lean = j ? r.uniform(0.35, 0.95) : r.uniform(0, 0.3), stalk = P.stalk_length_in * r.uniform(0.6, 1.2) * (j ? 1 : 0.6) * lerp(0.3, 1, swell);
        if (old && keep < decay) continue;
        // One cluster at the tip, and the others on long stalks from the leaves under it, up to one level.
        const base = onCurve(s, end - (j ? r.uniform(0.02, 0.2) : 0), V(0, 0, 0)), dir = out.clone().multiplyScalar(0.5).addScaledVector(UP, 0.75).addScaledVector(V(Math.cos(az), 0, Math.sin(az)), lean).normalize();
        const foot = base.clone().addScaledVector(dir, stalk), open = ramp(1.95 + late, 2.1 + late, tick), over = ramp(1.95 + late + S.open_for, 2.15 + late + S.open_for, tick);
        const fruitC = mix(mix(rgb(S.young_fruit_color), rgb(S.fruit_color), ramp(3.2, 4, tick)), rgb(S.ripe_fruit_color), ramp(4, 4.6, tick)), cupAt = lerp(4.5, 4.95, keep);
        tube(stems, [base, foot], P.stalk_width_in / 2, P.stalk_width_in / 3, c, old || tick > 3.5 ? mix(c, dryC, ramp(3.5, 4.5, tick)) : c);
        if (keep < S.cluster_loss * (old ? 1 : fallen)) continue; // Some clusters break off in the fall. Their stalks stay as bare twigs.
        const wide = P.cluster_width_in * k, long = wide * P.cluster_long;
        if (over >= 1) { const m = tick > cupAt ? S.cup_size : 0.78; cluster(cards, foot, dir, long * m, wide * m, turn, tick > cupAt ? CUP : FRUIT, scaled(tick > cupAt ? rgb(S.cup_color) : fruitC, t)); }
        else if (open > 0) { const m = lerp(0.72, 1, open) * lerp(1, 0.82, over); cluster(cards, foot, dir, long * m, wide * m, turn, FLOWER, scaled(mix(rgb(P.flower_color), rgb(S.faded_flower_color), over), t)); }
        else { const m = 0.68 * lerp(0.4, 1, swell); cluster(cards, foot, dir, long * m, wide * m, turn, BUD, scaled(mix(rgb(P.bud_color), rgb(P.bud_ripe_color), ramp(1.4, 2, tick)), t)); }
        if (j === 0 && h > 0.3 && h < 0.85) marks.push(foot.clone());
      }
    };
    if (oldTwigs && decay < breaks) shoot(lerp(1, 0.4, decay), true, dryC, 5);
    if (living || dead) shoot(rise, false, mix(shootC, dryC, dead ? 1 : ramp(0.1, 1, st.fall)), clock);

    // The leaves: on the old wood and along the shoot. They come out one after the other, and drop one by one.
    if (!living) continue;
    const nLeaves = Math.round(P.leaves * clamp01(length / (H * 0.55)) * lerp(0.7, 1, grown));
    for (let j = 0; j < nLeaves; j++) {
      const r = makeRng(seed * 911 + i * 131 + j * 7), t0 = lerp(P.first_leaf, 1, (j + r.uniform(0, 0.8)) / nLeaves), late = 0.45 * r.next(), drop = r.next(), tone = r.uniform(0.86, 1.14), side = r.uniform(-0.5, 0.5), rise1 = r.uniform(0.05, 0.75), k = r.uniform(0.78, 1.12), turnC = r.next(), fold = r.uniform(0.15, 0.5), droop = r.uniform(0.15, 0.6);
      const t = t0 < wood ? t0 : lerp(wood, t0, rise), unfold = ramp(late, late + 0.5, st.leafGrow);
      if (unfold <= 0 || drop < ramp(0.35, 1, st.fall) * 1.02) continue;
      onCurve(s, t, q); onCurve(s, Math.min(1, t + 0.05), d).sub(q).normalize();
      const az = ph + j * 2.4 + side, tipward = ramp(0.75, 1, t0);
      // Leaves stand out from the shoot. Low ones reach out and droop, top ones stand up.
      light.set(Math.cos(az), 0, Math.sin(az)).addScaledVector(d, -0.5 * (Math.cos(az) * d.x + Math.sin(az) * d.z)).addScaledVector(d, rise1 * 0.7 + tipward * 0.5);
      const dir = light.clone(); dir.y += 0.1 + (1 - unfold) * 0.8; dir.normalize();
      w.crossVectors(dir, UP).normalize().addScaledVector(UP, side * 0.7).normalize();
      light.copy(dir).multiplyScalar(0.25).addScaledVector(out, 0.35).addScaledVector(UP, 0.8).normalize();
      const len = P.leaf_length_in * k * lerp(0.3, 1, unfold) * lerp(1, 0.62, tipward) * lerp(0.7, 1, size), inner = lerp(P.inner_shade, 1, ramp(0.1, 0.8, t0));
      const c = scaled(mix(mix(leafC, young, Math.max(1 - unfold, tipward * lerp(0.85, 0.35, rise))), fallC, ramp(0.1, 0.5, st.fall) * (0.35 + 0.65 * turnC)), tone * shade * inner);
      leaf(cards, q, dir, w, light, len, len * P.leaf_width_share * lerp(0.55, 1, unfold), droop * lerp(0.3, 1, unfold), fold, scaled(c, 0.85), c);
    }
  }
  for (const m of mains) if (m.used > 0) tube(stems, path(m, 0, m.used, 4), P.main_width_in / 2 * lerp(0.35, 1, size), P.branch_width_in * 0.5, wood0, wood1);

  for (const mesh of [stems.mesh(stemMaterial), cards.mesh(looks.mat)]) if (mesh) root.add(mesh);
  // The first head is the one nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.z - a.z) };
}
