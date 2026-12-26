// Clematis virginiana (virgin's bower): a vine. The scene has no fence, so it sprawls: a low, tangled mound of
// long, crossing stems, with paired leaves of three toothed leaflets. From July to early September, a froth of
// small, creamy white flowers lies over the top. Then come green whorls, and silver seed plumes that stay on the
// brown stems through the winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The data file's height is the length of the stems, not the height of the plant. The look file sets the height
// of the mound. The woody frame works as in amorpha-canescens.js: every part is a function of one number, the
// plant's size. The first part of each stem is old wood, and the rest is one year's shoot.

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
// * LEAF: one leaflet with a few large teeth, in grays. The vertex color sets its green.
// * BUD: a loose group of round buds. * FLOWER: small flowers with four narrow petals and a spray of stamens.
// * WHORL: young seed heads, thin curved tails around a small center. * PLUME: a soft cloud of twisted, feathery
//   tails with a few dark seeds. All are in grays.
const LEAF = [0, 0.2], BUD = [0.2, 0.4], FLOWER = [0.4, 0.6], WHORL = [0.6, 0.8], PLUME = [0.8, 1];
const INSET = 0.004;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function atlas(P) {
  const W = 1600, H = 400, c = document.createElement('canvas'), rng = makeRng(83);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round'; g.lineJoin = 'round';
  const gray = (v, a = 1) => `rgba(${Math.round(v)},${Math.round(v)},${Math.round(v)},${a})`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0 + w / 2, w); g.restore();
  };
  const dot = (x, y, r, v, a = 1) => { g.fillStyle = gray(v, a); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const line = (x0, y0, x1, y1, wide, v) => { g.strokeStyle = gray(v); g.lineWidth = wide; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  column(LEAF, (cx, w) => {
    // An oval leaflet with a long point, and three large teeth on each side, above the middle.
    const y0 = 22, y1 = H - 6;
    const side = [[0.03, 0.05], [0.24, 0.12], [0.4, 0.25], [0.47, 0.4], [0.48, 0.5], [0.39, 0.54], [0.4, 0.66], [0.29, 0.69], [0.27, 0.78], [0.18, 0.81], [0.08, 0.92], [0, 1]];
    line(cx, 0, cx, y0 + 20, 12, 200);
    g.fillStyle = gray(182); g.beginPath(); g.moveTo(cx, y0);
    for (const [x, t] of side) g.lineTo(cx + x * w, lerp(y0, y1, t));
    for (const [x, t] of [...side].reverse()) g.lineTo(cx - x * w, lerp(y0, y1, t));
    g.closePath(); g.fill();
    g.save(); g.clip();
    // The blade bulges between the side veins: light and dark bands.
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      const y = y0 + 14 + i * 52;
      g.strokeStyle = gray(205, 0.3); g.lineWidth = 18; g.beginPath(); g.moveTo(cx + s * 10, y + 4); g.quadraticCurveTo(cx + s * w * 0.28, y + 36, cx + s * w * 0.5, y + 96); g.stroke();
      g.strokeStyle = gray(136, 0.4); g.lineWidth = 4; g.beginPath(); g.moveTo(cx + s * 3, y + 24); g.quadraticCurveTo(cx + s * w * 0.28, y + 58, cx + s * w * 0.5, y + 120); g.stroke();
    }
    line(cx, 0, cx, y1, 7, 238);
    g.restore();
  });
  // Places spread over the card, not too near its edges, and at least `gap` px apart.
  const places = (cx, w, n, gap, k) => {
    const out = [];
    for (let i = 0; i < 900 && out.length < n; i++) {
      const a = rng.uniform(0, TAU), q = Math.sqrt(rng.next()) * k, x = cx + Math.cos(a) * q * w * 0.5, y = H * 0.52 + Math.sin(a) * q * H * 0.47;
      if (out.every(([u, v]) => Math.hypot(u - x, v - y) > gap)) out.push([x, y]);
    }
    return out;
  };
  // The stalks are green or brown, so that they do not look like petals.
  const stalks = (cx, at, wide, color) => { for (const [x, y] of at) { g.strokeStyle = color; g.lineWidth = wide; g.beginPath(); g.moveTo(cx, H / 2); g.quadraticCurveTo(lerp(cx, x, 0.6) + 12, lerp(H / 2, y, 0.4), x, y); g.stroke(); } };
  column(BUD, (cx, w) => { const at = places(cx, w, 24, 42, 0.84); stalks(cx, at, 5, '#7f9a58'); for (const [x, y] of at) { const v = rng.uniform(195, 255); dot(x, y, 19, v * 0.72); dot(x - 3, y + 4, 14, v); } });
  column(FLOWER, (cx, w) => {
    const at = places(cx, w, P.florets, 56, 0.8);
    stalks(cx, at, 4, '#6f8a4a');
    at.forEach(([x, y], i) => {
      const a0 = rng.uniform(0, TAU), v = lerp(205, 250, i / at.length), R = rng.uniform(34, 43);
      for (let p = 0; p < 4; p++) { // Four narrow petals.
        const a = a0 + (p * TAU) / 4 + rng.uniform(-0.15, 0.15);
        g.save(); g.translate(x, y); g.rotate(a);
        g.fillStyle = gray(v); g.beginPath(); g.ellipse(R * 0.56, 0, R * 0.47, 8.5, 0, 0, TAU); g.fill();
        g.strokeStyle = gray(v * 0.86); g.lineWidth = 1.5; g.beginPath(); g.moveTo(R * 0.2, 0); g.lineTo(R * 0.95, 0); g.stroke();
        g.restore();
      }
      for (let s = 0; s < 20; s++) { const a = rng.uniform(0, TAU), r = R * rng.uniform(0.4, 0.85); line(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, 2.2, rng.uniform(205, 255)); }
      g.fillStyle = '#d3d59a'; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill();
    });
  });
  // A curved, feathery tail from (x, y): it goes out, then turns to one side.
  const tail = (x, y, a, len, turn, wide, v, alpha) => {
    g.strokeStyle = gray(v, alpha); g.lineWidth = wide; g.beginPath(); g.moveTo(x, y);
    const x1 = x + Math.cos(a) * len * 0.55, y1 = y + Math.sin(a) * len * 0.55, b = a + turn;
    g.bezierCurveTo(x + Math.cos(a) * len * 0.35, y + Math.sin(a) * len * 0.35, x1, y1, x1 + Math.cos(b) * len * 0.5, y1 + Math.sin(b) * len * 0.5); g.stroke();
  };
  column(WHORL, (cx, w) => {
    const at = places(cx, w, 9, 74, 0.62);
    stalks(cx, at, 5, '#8a8a62');
    for (const [x, y] of at) { const s = rng.next() < 0.5 ? -1 : 1; for (let i = 0; i < 20; i++) tail(x, y, rng.uniform(0, TAU), rng.uniform(55, 88), s * rng.uniform(0.7, 1.7), 4.2, rng.uniform(175, 255), 1); dot(x, y, 11, 165); }
  });
  column(PLUME, (cx, w) => {
    // First a thin, even veil that joins the heads, then the tails, which cross from head to head.
    const at = places(cx, w, 9, 74, 0.72);
    for (const [x, y] of at) { const r = 74, gr = g.createRadialGradient(x, y, 8, x, y, r); gr.addColorStop(0, gray(180, 0.46)); gr.addColorStop(0.55, gray(200, 0.2)); gr.addColorStop(1, gray(205, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (const [x, y] of at) { const s = rng.next() < 0.5 ? -1 : 1; for (let i = 0; i < 29; i++) { const r = rng.uniform(4, 30), a = rng.uniform(0, TAU); tail(x + Math.cos(a) * r, y + Math.sin(a) * r, a + rng.uniform(-0.6, 0.6), rng.uniform(44, 112), s * rng.uniform(0.6, 2.1), rng.uniform(1.6, 3), rng.uniform(150, 255), rng.uniform(0.45, 0.9)); } }
    for (const [x, y] of at.slice(0, 5)) for (let i = 0; i < 6; i++) { const a = rng.uniform(0, TAU); line(x, y, x + Math.cos(a) * 11, y + Math.sin(a) * 11, 3, 125); }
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

// Leaves, flowers and plumes share one material. Flowers and plumes get extra light, and plumes glow when the
// sun is behind them. The edges are soft: alpha is a share of the pixel, and it grows as the texture shrinks.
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
  float isPlume = step( ${f3(PLUME[0])}, u );
  float isFlower = step( ${f3(BUD[0])}, u ) * ( 1.0 - step( ${f3(FLOWER[1])}, u ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 100 px wide, so the texture's columns do not blend together.
  vec4 paint = textureLod( map, vMapUv, min( lod, 4.0 ) );
  diffuseColor.a = paint.a;`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = paint.rgb * vColor.rgb;')
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * ( 1.0 - isPlume ) * lod ) );
  if ( diffuseColor.a < 0.1 ) discard;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( 0.95, roughnessFactor, isLeaf );')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `( isLeaf * ${f3(G.leaf_through)} + isFlower * ${f3(G.flower_through)} + isPlume * ${f3(G.plume_through)} ) * behind * behind`,
        '1.0',
        `isLeaf * ${f3(G.leaf_sky)} + isFlower * ${f3(G.flower_sky)} + isPlume * ${f3(G.plume_sky)}`));
  };
  const key = `virgins-bower|${[...Object.values(G), P.alpha_boost].map(f3).join(',')}`;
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

// A leaflet from o along d, 1 or 2 parts long. n: the way its upper side faces. It folds along its middle, and its
// tip droops. 4 triangles for each part.
const lw = V(0, 0, 0);
function leaflet(b, o, d, n, len, wide, droop, fold, parts, c) {
  const first = b.count(), half = wide / 2, w = lw.crossVectors(n, d).normalize(), low = scaled(c, 0.82);
  for (let j = 0; j <= parts; j++) {
    const t = j / parts, x = o.x + d.x * len * t, y = o.y + d.y * len * t - droop * len * t * t, z = o.z + d.z * len * t, cc = j ? c : low;
    for (const k of [-1, 0, 1]) {
      const up = k ? fold * half : 0;
      b.vert(x + w.x * k * half + n.x * up, Math.max(0.05, y + w.y * k * half + n.y * up), z + w.z * k * half + n.z * up, n.x - w.x * k * 0.3, n.y + 0.25, n.z - w.z * k * 0.3, cc, inCol(LEAF, (k + 1) / 2), 0.004 + t * 0.99);
    }
  }
  b.rows(first, parts + 1, 3);
}

// A leaf stalk: a flat strip from p to q, with the color of the leaf's middle vein.
function strip(b, p, q, side, wide, c) {
  const first = b.count(), u = inCol(LEAF, 0.5);
  for (const e of [p, q]) for (const k of [-1, 1]) b.vert(e.x + side.x * k * wide / 2, Math.max(0.05, e.y + side.y * k * wide / 2), e.z + side.z * k * wide / 2, side.x * k, 1, side.z * k, c, u + k * 0.003, 0.5);
  b.rows(first, 2, 2);
}

// A cluster around p that faces n: a domed card (4 triangles), and one or two cards on edge (2 each), so that it
// has a body from the side. The normals lean up, so white stays white.
function puff(b, p, n, wide, high, turn, col, c, edges) {
  const long = 1.05 + 0.5 * frac(turn * 7.3); // Each cluster has its own proportions.
  const e = Math.abs(n.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0); e.addScaledVector(n, -e.dot(n)).normalize();
  const f = V(0, 0, 0).crossVectors(n, e), x = e.clone().multiplyScalar(Math.cos(turn)).addScaledVector(f, Math.sin(turn)), y = V(0, 0, 0).crossVectors(n, x), h = wide / 2;
  const put = (i, j, k, u, v) => {
    const dx = x.x * i * h + y.x * j * h * long + n.x * k * high, dy = x.y * i * h + y.y * j * h * long + n.y * k * high, dz = x.z * i * h + y.z * j * h * long + n.z * k * high;
    return b.vert(p.x + dx, Math.max(0.05, p.y + dy), p.z + dz, dx / wide * 0.8 + n.x * 0.35, dy / wide * 0.4 + 0.8, dz / wide * 0.8 + n.z * 0.35, c, inCol(col, u), v);
  };
  const m = put(0, 0, 0.5, 0.5, 0.5), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => put(i, j, -0.25, (i + 1) / 2, 0.004 + 0.496 * (j + 1)));
  for (let i = 0; i < 4; i++) b.tri(q[i], q[(i + 1) % 4], m);
  for (let k = 0; k < edges; k++) {
    const first = b.count();
    for (const j of [-1, 1]) for (const i of [-1, 1]) put(k ? 0 : i, k ? i * 0.83 : 0, j * 0.62, (i + 1) / 2, 0.06 + 0.44 * (j + 1));
    b.rows(first, 2, 2);
  }
}

// ---- The plant ----

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.7, oldLeaves: false, oldDecay: 0, winter: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5 };

// A smooth line through the points, as a function of the distance from its start.
function vineLine(pts) {
  const at = [pts[0].clone()], far = [0], n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    for (let k = 1; k <= 6; k++) {
      const t = k / 6, t2 = t * t, t3 = t2 * t, q = V(0, 0, 0).addScaledVector(p0, (-t3 + 2 * t2 - t) / 2).addScaledVector(p1, (3 * t3 - 5 * t2 + 2) / 2).addScaledVector(p2, (-3 * t3 + 4 * t2 + t) / 2).addScaledVector(p3, (t3 - t2) / 2);
      far.push(far[far.length - 1] + q.distanceTo(at[at.length - 1])); at.push(q);
    }
  }
  const length = far[far.length - 1];
  return { length, at(s, out) { let i = 1; while (i < far.length - 1 && far[i] < s) i++; return out.lerpVectors(at[i - 1], at[i], clamp01((s - far[i - 1]) / (far[i] - far[i - 1] || 1))); } };
}

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group(), prng = makeRng(seed * 17 + 3);
  const fullR = bell(prng, plant.spread_in.value.min, plant.spread_in.value.max) / 2 * P.spread_share, fullH = bell(prng, ...P.mound_height_in);
  // The data gives the length of a stem. The first number is the share of it that this mound shows.
  const longest = bell(prng, plant.height_in.value.min, plant.height_in.value.max);
  const turned = prng.uniform(0, TAU), dark = prng.next(), lump = [prng.uniform(0, TAU), prng.uniform(0, TAU)], leanX = prng.uniform(-1, 1) * P.lopsided, leanZ = prng.uniform(-1, 1) * P.lopsided;

  // The size at the end of a year, 0 to 1. The whole frame follows from it.
  const round = (x) => Math.round(x * 20) / 20; // The yard rounds st.maturity to 0.05.
  const sizeOf = (bloomYear, maturity) => bloomYear > 0 ? lerp(S.first_bloom_size, 1, Math.min(1, (bloomYear - 1) / (P.frame_years - 1))) : S.young_size * round(maturity);
  const size = lerp(sizeOf(st.oldBloomYear, st.lastMaturity), sizeOf(st.blooms ? st.bloomYear : 0, st.maturity), st.leafGrow);
  if (size <= 0) return { root, heads: [] };

  const stems = builder(2048), cards = builder(16384), marks = [];
  const R = fullR * lerp(0.18, 1, size), H = fullH * lerp(0.22, 1, size), count = Math.max(2, P.stems * Math.pow(size, 1.25));
  // The top of the mound over a place: uneven, highest near the middle, and low at the edge.
  const top = (r, ph) => H * Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.min(1, r / R), 2.4))) * (1 + P.lumps * (Math.sin(ph * 2 + lump[0]) + Math.sin(ph * 3 + lump[1])) * Math.min(1, 2 * r / R));

  // This year's state.
  const dead = !!st.dead, living = !dead && st.leafGrow > 0, decay = st.oldDecay || 0, wear = st.winter || 0;
  const oldTwigs = st.oldLeaves && decay < 1; // Last year's shoots and plumes, while they break off in spring.
  const blooming = dead ? (st.leafGrow > 0 ? st.bloomYear : st.oldBloomYear) > 0 : st.blooms;
  const rise = dead ? 1 : st.blooms ? lerp(st.leafGrow, st.stemGrow, 0.4) : st.leafGrow;
  // The clock of the flowers: it runs on the growth of the stems until the bloom starts (head jumps from 1 to 2).
  const clock = dead ? 5 : st.head < 2 ? 2 - (1 - st.stemGrow) * 2 : st.head;

  const wood0 = rgb(P.wood_color), wood1 = rgb(P.twig_color), shootC = rgb(P.shoot_color), dryC = rgb(S.dead_stem_color);
  const young = rgb(P.young_leaf_color), leafC = mix(rgb(P.leaf_colors[0]), rgb(P.leaf_colors[1]), dark), curledC = rgb(S.curled_leaf_color);
  const falls = S.fall_leaf_colors.map(rgb);
  const gap = P.node_gap_in * lerp(1, fullR / 23, 0.8); // A wide vine has its leaves a bit further apart.
  const q = V(0, 0, 0), d = V(0, 0, 0), side = V(0, 0, 0);

  for (let i = 0; i < Math.ceil(count); i++) {
    const rng = makeRng(seed * 307 + i * 31 + 7), grown = Math.min(1, count - i); // The newest stem is still short.
    const ph = turned + frac(i * 0.618034) * TAU, way = rng.next() < 0.5 ? -1 : 1, runner = rng.next() < P.runners;
    // The stem goes out from the crown, turns, and comes back over the mound. A runner goes on over the ground.
    const root0 = rng.uniform(0, TAU), level = rng.next() < P.low_stems ? rng.uniform(0.15, 0.4) : rng.uniform(0.7, 1.12), out0 = R * P.crown_share * Math.sqrt(rng.next()); // Some stems lie low, and fill the base.
    const pts = [V(Math.cos(root0) * out0, 0, Math.sin(root0) * out0)];
    const turns = [[rng.uniform(0.22, 0.42), rng.uniform(-0.35, 0.35)], [rng.uniform(0.55, 0.85), way * rng.uniform(0.05, 0.5)],
      runner ? [rng.uniform(0.95, 1.05), way * rng.uniform(0.3, 0.7)] : [rng.uniform(0.75, 0.97), way * rng.uniform(0.6, 1.2)],
      runner ? [rng.uniform(1.1, 1.22), way * rng.uniform(0.7, 1.1)] : [rng.uniform(0.35, 0.8), way * rng.uniform(1.4, 2.4)]];
    turns.forEach(([k, a], j) => { const r = R * k, A = ph + a; pts.push(V(Math.cos(A) * r + leanX * R * k, Math.max(0.6 + 0.8 * rng.next(), top(r, A) * level * (j ? rng.uniform(0.7, 1.15) : rng.uniform(0.35, 0.9)) + (runner && j === 3 ? H * 0.12 : 0)), Math.sin(A) * r + leanZ * R * k)); });
    const L = vineLine(pts), whole = Math.min(L.length, longest) * lerp(0.35, 1, grown), wood = P.wood_share * whole, thick = P.stem_width_in / 2 * lerp(0.55, 1, size) * rng.uniform(0.8, 1.15), breaks = rng.uniform(0.35, 0.95), lagS = rng.uniform(...S.shoot_lag);
    const path = (s0, s1) => { const n = Math.max(2, Math.ceil((s1 - s0) / 4)); return Array.from({ length: n + 1 }, (_, k) => L.at(lerp(s0, s1, k / n), V(0, 0, 0))); };
    tube(stems, path(0, wood), thick, thick * 0.75, wood0, wood1); // The old wood: the same in every season.
    const oldEnd = oldTwigs && decay < breaks ? lerp(whole, wood, decay * 0.6) : 0, newEnd = living || dead ? lerp(wood, whole, rise) : 0;
    const newC = mix(shootC, dryC, dead ? 1 : ramp(0.2, 1, st.fall));
    if (oldEnd) tube(stems, path(wood, oldEnd), thick * 0.75, thick * 0.45, mix(wood1, dryC, 0.5), dryC);
    if (newEnd > wood + 0.5) tube(stems, path(wood, newEnd), thick * 0.75, thick * 0.45, mix(wood1, newC, 0.5), newC);

    // Pairs of leaves along the stem, at a fixed distance from each other. Many pairs have a flower cluster.
    for (let j = 0, s = P.first_node_in; s < whole; j++, s += gap) {
      const r = makeRng(seed * 911 + i * 131 + j * 7), t = s / whole, at = Math.min(whole, s + r.uniform(-1, 1));
      L.at(at, q); L.at(Math.min(whole, at + 1.2), d).sub(q);
      if (d.lengthSq() < 1e-6) d.set(Math.cos(ph), 0, Math.sin(ph));
      d.normalize();
      // n: the way out of the mound at this place. Leaves lie over the mound like shingles.
      const n = V(q.x - leanX * R * 0.5, 0, q.z - leanZ * R * 0.5).multiplyScalar(P.shingle * lerp(1.7, 1, clamp01(q.y / H)) / R); n.y = 1; n.normalize();
      side.crossVectors(d, n).normalize();
      const depth = clamp01(q.y / Math.max(1, top(Math.hypot(q.x, q.z), Math.atan2(q.z, q.x)))), light = lerp(P.inner_shade, 1, ramp(0.35, 0.95, depth));

      // The leaves come out one after the other, and drop one by one. A few curled, dead ones stay in winter.
      for (const k of [-1, 1]) {
        const late = 0.45 * r.next(), drop = r.next(), tone = r.uniform(0.86, 1.14), big = r.uniform(0.75, 1.15), yaw = r.uniform(-0.35, 0.6), up = r.uniform(0.2, 0.9), roll = r.uniform(-0.35, 0.35), hue = r.next(), fold = r.uniform(0.1, 0.45), droop = r.uniform(0.15, 0.5);
        const clings = drop > 1 - S.clinging_leaves, gone = drop < ramp(0.35, 1, st.fall) * 1.02;
        const curled = clings && (dead || oldTwigs && decay < 0.5 && s < oldEnd || living && st.fall > 0.9), fresh = living && !gone && !curled && s < newEnd;
        if (!curled && !fresh) continue;
        const open = curled ? 1 : ramp(late, late + 0.5, st.leafGrow) * (t > P.wood_share ? ramp(0, 0.12, newEnd / whole - t) * 0.4 + 0.6 : 1);
        if (open <= 0.05) continue;
        const tip = ramp(0.8, 1, t), len = P.leaflet_length_in * big * lerp(0.3, 1, open) * lerp(1, 0.6, tip) * lerp(0.6, 1, size) * (curled ? 0.55 : 1);
        const dir = V(0, 0, 0).addScaledVector(side, k).addScaledVector(d, yaw).addScaledVector(n, up * 0.5 + (1 - open) * 0.8).normalize(), stalk = P.leaf_stalk_in * big * lerp(0.35, 1, open);
        const foot = V(0, 0, 0).copy(q).addScaledVector(dir, stalk).addScaledVector(n, stalk * 0.25);
        const face = n.clone().addScaledVector(side, roll).addScaledVector(d, roll * 0.6), out = dir.clone().addScaledVector(n, -0.35 - 0.4 * droop); out.y -= droop * 0.3; out.normalize();
        face.addScaledVector(out, -face.dot(out)).normalize();
        const turnsAt = ramp(0.05, 0.55, st.fall) * (0.3 + 0.7 * ramp(0, 0.7, r.next()));
        const fallC = hue < S.red_leaves ? falls[2] : mix(falls[0], falls[1], r.next());
        const c = curled ? scaled(curledC, tone) : scaled(mix(mix(leafC, young, Math.max(1 - open, tip * 0.5)), fallC, turnsAt), tone * light);
        strip(cards, q, foot, d, 0.13, curled ? dryC : scaled(mix(newC, leafC, 0.4), light));
        leaflet(cards, foot, out, face, len, len * P.leaflet_width_share * lerp(0.5, 1, open) * (curled ? 0.5 : 1), droop, curled ? 1 : fold, 2, c);
        const w = V(0, 0, 0).crossVectors(face, out);
        for (const h of [-1, 1]) {
          const a = r.uniform(0.95, 1.3), dir2 = out.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, h * Math.sin(a)).addScaledVector(face, -0.22 * droop), len2 = len * r.uniform(0.74, 0.92);
          leaflet(cards, foot, dir2.normalize(), face, len2, len2 * P.leaflet_width_share * lerp(0.5, 1, open) * (curled ? 0.5 : 1), droop, curled ? 1 : fold, 1, scaled(c, 0.96));
        }
      }

      // The flower cluster: on a stalk that stands out of the leaves, over the top of the mound.
      const c1 = makeRng(seed * 503 + i * 97 + j * 13), chance = c1.next(), late = lagS + S.cluster_lag * c1.next(), k = c1.uniform(0.75, 1.2), turn = c1.uniform(0, TAU), keep = c1.next(), high = c1.uniform(0.7, 1.35), tone = c1.uniform(0.93, 1.05), lean = c1.uniform(-0.6, 0.6), sway = c1.uniform(-0.6, 0.6);
      if (t < P.first_cluster || chance > P.clusters * lerp(0.15, 1, ramp(0.25, 0.75, depth))) continue;
      const cluster = (old, tick, end, c) => {
        if (s > end) return;
        const swell = old || dead ? 1 : ramp(0.45, 1, st.stemGrow);
        if (swell < 0.05) return;
        const up = n.clone().addScaledVector(side, lean).addScaledVector(d, sway).normalize(), foot = q.clone().addScaledVector(up, P.cluster_stalk_in * high * lerp(0.4, 1, swell));
        strip(cards, q, foot, d, 0.13, c);
        strip(cards, q, foot, side, 0.13, c);
        // Plumes blow away one by one through the winter, and the last ones go when the shoots grow.
        if (keep < lerp(S.fall_plume_loss * (old || dead ? 1 : st.fall), S.plume_loss, old || dead ? Math.max(wear, decay) : 0) || old && keep < decay) return;
        const open = ramp(1.95 + late, 2.1 + late, tick), over = ramp(1.95 + late + S.open_for, 2.15 + late + S.open_for, tick), silver = ramp(S.silver_from + 0.3 * keep, S.silver_from + 0.3 + 0.3 * keep, tick), shade = lerp(0.8, 1, light) * tone;
        if (silver >= 0.5) puff(cards, foot, up, P.plume_width_in * k * lerp(0.85, 1, silver) * lerp(1, 0.85, old ? 1 : wear), P.plume_width_in * k * 0.5, turn, PLUME, scaled(mix(rgb(S.silver_plume_color), rgb(S.winter_plume_color), old ? 1 : Math.max(wear, ramp(0.3, 1, st.dead ? 1 : st.fall) * 0.5)), shade), 2);
        else if (over >= 1) { const g = lerp(0.72, 0.95, ramp(2.3 + late + S.open_for, S.silver_from, tick)); puff(cards, foot, up, P.plume_width_in * k * g, P.plume_width_in * k * 0.4, turn, WHORL, scaled(mix(rgb(S.green_plume_color), rgb(S.silver_plume_color), silver * 1.2 + 0.35 * ramp(3.6, S.silver_from, tick)), shade), 1); }
        else if (open > 0) { const w = P.cluster_width_in * k * lerp(0.72, 1, open); puff(cards, foot, up, w, w * 0.4, turn, FLOWER, scaled(mix(rgb(P.flower_color), rgb(S.faded_flower_color), over), shade), 1); }
        else { const w = P.cluster_width_in * k * 0.7 * lerp(0.35, 1, swell); puff(cards, foot, up, w, w * 0.4, turn, BUD, scaled(mix(rgb(P.bud_color), rgb(P.bud_ripe_color), ramp(1.4, 2, tick)), shade), 1); }
        if (depth > 0.6) marks.push(foot);
      };
      if (oldEnd && st.oldBloomYear > 0) cluster(true, 5, oldEnd, dryC);
      if ((living || dead) && blooming) cluster(false, clock, newEnd, dead ? dryC : mix(mix(shootC, leafC, 0.4), dryC, ramp(3.5, 4.8, clock)));
    }
  }

  for (const mesh of [stems.mesh(stemMaterial), cards.mesh(looks.mat)]) if (mesh) root.add(mesh);
  // The first head is one near the front and the top, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.z + b.y - a.z - a.y) };
}
