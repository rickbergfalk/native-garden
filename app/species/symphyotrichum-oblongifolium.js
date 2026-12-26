// Symphyotrichum oblongifolium (aromatic aster): a low, dense, rounded mound of many fine branches with
// small, narrow leaves. In late September and October it is almost covered in blue-violet daisies with
// yellow centers. Then it dries to a tan mound of small fluffy heads on brown twigs.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// The mound is a lumpy shape (see shape in buildPlant), and each stem reaches more or less far past it.
// Sprigs stand over it: cards with a painted twig of many small, narrow leaves, and a few heads. A head at
// every stage is one card of 4 triangles with a raised or sunken middle and a painted picture: a spiky bud,
// a daisy, an old daisy, or a ball of fluff. So hundreds of heads are cheap. Inside, more twig cards close
// the mound in summer. In winter the cards change to thin, forked twigs, so the light comes through.
// The light code and the geometry builder come from liatris-spicata.js.
// ../plume.js uses the material and the cards too, with many small heads on one card (flower_cluster).
// boltonia-asteroides.js uses the material and the head cards too. Its look file sets flower_rays and seed_ball.

import * as THREE from 'three';
import { makeRng, bell, stemMaterial, lerp } from '../parts.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const frac = (x) => x - Math.floor(x);
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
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

// The atlas, 1600 x 256, in columns of u. v = 0 is the first row of the canvas.
// * DAISY, OLD: a whole flower head from the front. The rays are gray, and the vertex color sets their
//   color. The center has its own color: yellow, then red-brown.
// * FLUFF: a ball of seed hairs. * BUD: green bracts that spread like a star.
// * TWIG: a leafy twig that grows from v = 0. * DRY: the same twig in winter: thin forks, few dry leaves.
export const DAISY = [0, 0.16], OLD = [0.16, 0.32], FLUFF = [0.32, 0.48], BUD = [0.48, 0.64];
export const TWIG = [0.64, 0.82], DRY = [0.82, 1];
const INSET = 0.003;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function atlas(P) {
  const W = 1600, H = 256, c = document.createElement('canvas'), rng = makeRng(83);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const gray = (v, a = 1) => `rgba(${Math.round(v)},${Math.round(v)},${Math.round(v)},${a})`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  const petal = (cx, cy, a, len, wide, tone) => {
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.fillStyle = tone; g.beginPath(); g.moveTo(0, -wide * 0.35); g.quadraticCurveTo(len * 0.7, -wide * 0.75, len, 0); g.quadraticCurveTo(len * 0.7, wide * 0.75, 0, wide * 0.35); g.fill();
    g.restore();
  };
  // P.stamens (allium-stellatum.js): shorter petals, and a yellow tip on a thread past each one.
  const daisy = (x0, w, n, thin, disk, dots) => {
    const cx = x0 + w / 2, cy = H / 2, R0 = H * 0.49, R = R0 * (P.stamens ? 0.84 : 1);
    if (P.stamens) for (let i = 0; i < n; i++) {
      const a = ((i + 0.22 + 0.5 * (i % 2)) * TAU) / n, x = cx + Math.cos(a) * R0 * 0.92, y = cy + Math.sin(a) * R0 * 0.92;
      g.strokeStyle = gray(240); g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
      g.fillStyle = P.stamens; g.beginPath(); g.arc(x, y, R0 * 0.075, 0, TAU); g.fill();
    }
    for (let i = 0; i < n; i++) petal(cx, cy, ((i + 0.5 + rng.uniform(-0.25, 0.25)) * TAU) / n, R * rng.uniform(0.82, 0.96), R * 0.19 * thin, gray(rng.uniform(150, 180)));
    for (let i = 0; i < n; i++) petal(cx, cy, ((i + rng.uniform(-0.25, 0.25)) * TAU) / n, R * rng.uniform(0.86, 1), R * 0.18 * thin, gray(rng.uniform(205, 255)));
    const r = R * P.disk_share;
    g.fillStyle = disk; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
    for (let i = 0; i < 60; i++) {
      const q = Math.sqrt((i + 0.5) / 60) * r * 0.94, a = i * GOLDEN;
      g.fillStyle = dots[i % dots.length]; g.beginPath(); g.arc(cx + Math.cos(a) * q, cy + Math.sin(a) * q, r * 0.1, 0, TAU); g.fill();
    }
  };
  // P.flower_cluster (../plume.js): each picture shows this many small heads instead of one.
  const group = (draw) => (!P.flower_cluster ? draw : (x0, w) => {
    for (let i = P.flower_cluster - 1; i >= 0; i--) {
      const q = Math.sqrt((i + 0.4) / P.flower_cluster) * 0.36 * H, a = i * GOLDEN + rng.uniform(-0.2, 0.2), k = rng.uniform(0.92, 1.1) * P.cluster_head_share;
      g.save(); g.translate(x0 + w / 2 + Math.cos(a) * q, H / 2 + Math.sin(a) * q); g.scale(k, k); g.rotate(rng.uniform(0, TAU)); g.translate(-w / 2, -H / 2); draw(0, w); g.restore();
    }
  });
  column(DAISY, group((x0, w) => daisy(x0, w, P.flower_rays ?? 15, P.ray_thin ?? 1, P.disk ?? '#d99a10', P.disk_dots ?? ['#ffd42e', '#f7bd1c', '#ffe05a'])));
  column(OLD, group((x0, w) => daisy(x0, w, (P.flower_rays ?? 15) - 1, 0.86 * (P.ray_thin ?? 1), P.old_disk ?? '#7c3a18', P.old_disk_dots ?? ['#a8501e', '#c8781e', '#8e3e22'])));
  column(FLUFF, group((x0, w) => {
    if (P.seed_ball) { // A round, bumpy button instead of fluff: for buds and seed heads.
      const cx = x0 + w / 2, cy = H / 2, R = H * 0.46;
      if (P.smooth_ball) { // A smooth, round bud, shaded at its edge.
        const s = g.createRadialGradient(cx, cy, 0, cx, cy, R);
        s.addColorStop(0, gray(255)); s.addColorStop(0.6, gray(235)); s.addColorStop(1, gray(150));
        g.fillStyle = s; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
        return;
      }
      g.fillStyle = gray(120); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
      for (let i = 0; i < 110; i++) { const q = Math.sqrt((i + 0.5) / 110) * R, a = i * GOLDEN; g.fillStyle = gray(rng.uniform(185, 255)); g.beginPath(); g.arc(cx + Math.cos(a) * q, cy + Math.sin(a) * q, R * 0.085, 0, TAU); g.fill(); }
      return;
    }
    const cx = x0 + w / 2, cy = H / 2, R = H * 0.49, base = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.75);
    base.addColorStop(0, gray(150, 1)); base.addColorStop(0.35, gray(195, 0.85)); base.addColorStop(1, gray(225, 0));
    g.fillStyle = base; g.beginPath(); g.arc(cx, cy, R * 0.75, 0, TAU); g.fill();
    for (let i = 0; i < 150; i++) {
      const a = rng.uniform(0, TAU), r = R * rng.uniform(0.6, 1);
      g.strokeStyle = gray(rng.uniform(190, 255), 0.85); g.lineWidth = rng.uniform(1.5, 3);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.2); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke();
    }
  }));
  column(BUD, group((x0, w) => {
    const cx = x0 + w / 2, cy = H / 2, R = H * 0.49;
    for (const [n, k, v] of [[9, 1, 150], [8, 0.78, 190], [7, 0.55, 225]]) for (let i = 0; i < n; i++) petal(cx, cy, ((i + rng.uniform(-0.2, 0.2)) * TAU) / n + k, R * k * rng.uniform(0.85, 1), R * 0.34, gray(v * rng.uniform(0.9, 1.08)));
    g.fillStyle = gray(250); g.beginPath(); g.arc(cx, cy, R * 0.2, 0, TAU); g.fill();
  }));
  // A twig with side twigs. leaves: the share of the leaves that show. thin: the width of the wood.
  const twig = (x0, w, leaves, thin, wood) => {
    const cx = x0 + w / 2;
    const line = (x, y, a, len, wide, side) => { // a: the angle from straight up the card.
      const dx = Math.sin(a), dy = Math.cos(a), bend = side ? 0 : rng.uniform(-6, 6);
      g.strokeStyle = gray(wood); g.lineWidth = wide; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * len * 0.5 + bend, y + dy * len * 0.5, x + dx * len, y + dy * len); g.stroke();
      const n = Math.round(len / 8);
      for (let i = 0; i < n; i++) {
        const t = (i + rng.uniform(0.2, 0.9)) / n, sgn = i % 2 ? 1 : -1, show = rng.next() < leaves, L = lerp(46, 26, t) * rng.uniform(0.8, 1.15) * (side ? 0.8 : 1), b = Math.PI / 2 - a - sgn * rng.uniform(0.5, 1.1);
        if (show) petal(x + dx * len * t, y + dy * len * t, b, L * (thin ? 0.7 : 1), thin ? 7 : 10, gray(rng.uniform(165, 255)));
      }
      if (leaves > 0.5 || !thin) petal(x + dx * len, y + dy * len, Math.PI / 2 - a, 24, 8, gray(250));
    };
    for (let i = 0; i < 8; i++) { const sgn = i % 2 ? 1 : -1; line(cx, 22 + i * 21, sgn * rng.uniform(0.45, 0.8), lerp(105, 48, i / 7), thin ? 3.5 : 3, true); }
    line(cx, 0, 0, H * 0.9, thin ? 5 : 4.5, false);
  };
  column(TWIG, (x0, w) => twig(x0, w, 1, 0, 150));
  column(DRY, (x0, w) => twig(x0, w, 0.24, 1, 205));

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

// Leaves, heads and the cushion share one material. Artistic license: rays and fluff are thin, so they
// get extra light (P.glow). The edges are soft: alpha is a share of the pixel, and that share grows as the
// texture shrinks (alpha_boost), so the heads stay full far away.
export function moundMaterial(P) {
  const G = P.glow;
  const m = new THREE.MeshStandardMaterial({ map: atlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.85,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float u = vMapUv.x;
  float isRay = 1.0 - step( ${f3(OLD[1])}, u );
  float isFluff = step( ${f3(FLUFF[0])}, u ) * ( 1.0 - step( ${f3(FLUFF[1])}, u ) );
  float isLeaf = step( ${f3(TWIG[0])}, u );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 200 px wide, so the texture's columns do not blend together.
  vec4 paint = textureLod( map, vMapUv, min( lod, 3.0 ) );
  // The center of a daisy keeps its painted color: it is the only paint that is not gray.
  float isDisk = isRay * smoothstep( 0.15, 0.5, ( paint.r - paint.b ) / max( paint.r, 0.01 ) );
  diffuseColor.a = paint.a;`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix( paint.rgb * vColor.rgb, paint.rgb, isDisk );')
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * ( 1.0 - 0.7 * isLeaf ) * lod ) );
  if ( diffuseColor.a < 0.1 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isRay * ( ${f3(G.ray_through)} * behind * behind + ${f3(G.ray_wrap)} ) + ( isFluff + isLeaf ) * ${f3(G.fluff_through)} * behind * behind`,
        `mix( mix( 1.0, ${f3(G.ray_front)}, isRay ), ${f3(G.fluff_front)}, isFluff )`,
        `isRay * ${f3(G.ray_sky)} + isFluff * ${f3(G.fluff_sky)} + isLeaf * ${f3(G.leaf_sky)}`));
  };
  const key = `aromatic-aster|${[...Object.values(G), P.alpha_boost].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { mat: moundMaterial(P) };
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

// A card with a painted twig, from o along d. w: across the card. n: the direction that lights it.
// The card bends by `sag` at its tip. 4 triangles.
export function spray(b, o, d, w, n, len, wide, sag, col, flip, c0, c1) {
  const first = b.count();
  for (let j = 0; j < 3; j++) {
    const t = j / 2, c = j ? mix(c0, c1, t) : c0, x = o.x + d.x * len * t, y = o.y + d.y * len * t - sag * len * t * t, z = o.z + d.z * len * t;
    for (const k of [-1, 1]) b.vert(x + (w.x * k * wide) / 2, Math.max(0.05, y + (w.y * k * wide) / 2), z + (w.z * k * wide) / 2, n.x + w.x * k * 0.35, n.y + 0.35 + w.y * k * 0.35, n.z + w.z * k * 0.35, c, inCol(col, (k * flip + 1) / 2), 0.004 + t * 0.99);
  }
  b.rows(first, 3, 2);
}

// One head: a square card around o that faces n, with its middle moved out by `raise`. 4 triangles.
// light: the direction that lights it. cMid, cEdge: colors at the middle and the corners.
export function head(b, o, n, light, R, raise, turn, col, cMid, cEdge) {
  const ax = Math.abs(n.y) > 0.9 ? 1 : 0, ay = 1 - ax;
  let x = ay * n.z, y = -ax * n.z, z = ax * n.y - ay * n.x; const l = 1 / Math.hypot(x, y, z); x *= l; y *= l; z *= l;
  const X = n.y * z - n.z * y, Y = n.z * x - n.x * z, Z = n.x * y - n.y * x, c = Math.cos(turn) * R, s = Math.sin(turn) * R;
  const m = b.vert(o.x + n.x * raise, o.y + n.y * raise, o.z + n.z * raise, light.x, light.y, light.z, cMid, inCol(col, 0.5), 0.5), first = b.count();
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = i * c - j * s, q = i * s + j * c, k = 0.35 / R;
    b.vert(o.x + x * p + X * q, o.y + y * p + Y * q, o.z + z * p + Z * q, light.x + (x * p + X * q) * k, light.y + (y * p + Y * q) * k, light.z + (z * p + Z * q) * k, cEdge, inCol(col, (i + 1) / 2), 0.004 + 0.992 * (j + 1) / 2);
  }
  for (let i = 0; i < 4; i++) b.tri(m, first + i, first + ((i + 1) % 4));
}

// ---- The plant ----

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing', winter: 0 };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, decay = st.oldDecay || 0, wear = st.winter || 0;
  looks = looks || sharedLooks(P, seed);
  const prng = makeRng(seed * 13 + 5), wide = plant.spread_in.value;
  const fullH = bell(prng, plant.height_in.value.min, plant.height_in.value.max);
  // Wider than tall, inside the spread of the data file.
  const fullR = Math.min(wide.max * P.widest_share, Math.max(wide.min, fullH * prng.uniform(...P.width_to_height))) / 2;
  const blue = prng.next(), turned = prng.uniform(0, TAU), lump = [0, 1, 2].map(() => prng.uniform(0, TAU)), bumps = [0, 1, 2].map(() => prng.uniform(0.4, 1.3)), tipX = prng.uniform(-1, 1) * P.lopsided, tipZ = prng.uniform(-1, 1) * P.lopsided;
  const ray = mix(rgb(P.ray_colors[0]), rgb(P.ray_colors[1]), blue), rayMid = mix(rgb(P.ray_deep_colors[0]), rgb(P.ray_deep_colors[1]), blue);
  const greenA = rgb(P.leaf_colors[0]), greenB = rgb(P.leaf_colors[1]), dullness = prng.uniform(0, 0.35);
  const stems = builder(1024), mound = builder(16384), marks = [];

  // The mound of one year. bloomYear and maturity set its size. dead: this year's or last year's dry mound.
  // old: last year's, while it leaves in spring.
  function draw(bloomYear, maturity, { dead = false, old = false } = {}) {
    const full = bloomYear > 0 ? lerp(S.first_bloom_size, 1, Math.min(1, (bloomYear - 1) / (P.mound_years - 1))) : Math.max(0.12, maturity * S.young_size);
    // The mound is leafy and half its size in May, and at its full size before the buds.
    const g = dead ? 1 : bloomYear > 0 ? S.spring_size * st.leafGrow + (1 - S.spring_size) * ramp(0, 0.75, st.stemGrow) : st.leafGrow;
    const sink = dead ? 1 - 0.12 * wear - 0.3 * decay : 1, R = fullR * full * lerp(0.35, 1, g), H = fullH * lerp(0.15, 1, full) * lerp(0.12, 1, g) * sink;
    const y0 = H * P.widest_at;
    // The surface: azimuth ph, share of the height h. Fills p (place) and n (outward).
    const shape = (ph, h, k, p, n) => {
      const y = h * H, up = y > y0, t = up ? (y - y0) / (H - y0) : (y0 - y) / y0;
      const r = (up ? Math.sqrt(Math.max(0, 1 - t * t)) : 1 - 0.22 * t * t) * R * (1 + P.lumps * (bumps[0] * Math.sin(ph * 2 + lump[0]) + bumps[1] * Math.sin(ph * 3 + lump[1] + h * 2) + bumps[2] * 0.8 * Math.sin(ph * 5 + lump[2] - h * 3)));
      const cx = Math.cos(ph), sz = Math.sin(ph), top = H * (up ? 1 : 0.4);
      p.set((cx * r + tipX * h * R) * k, y * lerp(1, k, 0.8), (sz * r + tipZ * h * R) * k);
      n.set((cx * r) / (R * R), up ? (y - y0) / (top * top) : -0.15 / R, (sz * r) / (R * R)).normalize();
    };
    const dry = dead ? 1 : ramp(0.45, 1, st.fall), fresh = dead ? 0 : 1 - ramp(0, 0.6, st.stemGrow) * (bloomYear > 0 ? 1 : 0.6);
    const clock = dead ? 5 : st.head < 2 ? 2 - (1 - st.stemGrow) * 3 : st.head, bud = dead ? 1 : ramp(0.7, 1, st.stemGrow);

    const p = V(0, 0, 0), n = V(0, 0, 0);
    // The stems: from the crown to the inside of the surface, arching out.
    const nStems = Math.max(5, Math.round(P.stems * lerp(0.2, 1, full * full))), paths = [];
    const stemC = mix(mix(rgb(P.stem_color), rgb(P.stem_base_color), 0.2), rgb(S.dead_stem_color), dry), stemBase = mix(rgb(P.stem_base_color), rgb(S.dead_stem_color), dry);
    for (let i = 0; i < nStems; i++) {
      const rng = makeRng(seed * 101 + i), ph = turned + i * GOLDEN, lean = i % 9 === 4;
      // Each stem has its own reach. One in nine leans far out, low down.
      const h = lean ? rng.uniform(0.35, 0.6) : lerp(0.3, 0.98, frac(i * 0.618 + 0.3)), far = lean ? P.lean_out : rng.uniform(...P.stem_reach);
      shape(ph, h, 1, p, n); const mark = p.clone();
      shape(ph, h, 0.84 * far, p, n);
      const go = rng.uniform(0.5, 1), r = R * P.crown_share * Math.sqrt(rng.next()), base = V(Math.cos(ph) * r, 0, Math.sin(ph) * r), end = p.clone();
      const ctrl = base.clone().lerp(end, 0.45); ctrl.y = lerp(ctrl.y, end.y, rng.uniform(0.25, 0.6)); ctrl.x += rng.uniform(-1, 1) * R * 0.1; ctrl.z += rng.uniform(-1, 1) * R * 0.1;
      const at = (t) => V(0, 0, 0).addScaledVector(base, (1 - t) * (1 - t)).addScaledVector(ctrl, 2 * t * (1 - t)).addScaledVector(end, t * t);
      const pts = [0, 0.25, 0.5, 0.75, 1].map(at);
      paths.push({ pts, mark, far, gone: old && decay > go });
      if (!(old && decay > go)) tube(stems, pts, (P.stem_width_in / 2) * lerp(0.5, 1, full * g), P.stem_width_in * 0.22, stemBase, stemC);
    }

    // The sprigs, spread evenly over the surface. Sprig i keeps its place when the mound gets more of them.
    const nSprigs = Math.max(16, Math.round(P.sprigs * full * full)), size = lerp(0.5, 1, g) * lerp(0.75, 1, full);
    const cell = Math.sqrt((TAU * R * (H + R * 0.35)) / nSprigs), e1 = V(0, 0, 0), e2 = V(0, 0, 0), q = V(0, 0, 0), d = V(0, 0, 0), hn = V(0, 0, 0), light = V(0, 0, 0);
    // Inside: crossed twigs that close the mound in summer. In fall most of them go, and the rest are bare.
    const inner = Math.round(P.inner_twigs * lerp(0.3, 1, full * full));
    for (let i = 0; i < inner && g > 0.05; i++) {
      const rng = makeRng(seed * 911 + i * 13), ph = turned + i * GOLDEN + 1, h = lerp(0.03, 0.55, frac(i * 0.7548777 + 0.1)), k = rng.uniform(0.45, 0.86), gone = rng.next(), change = rng.next(), a = rng.uniform(0, TAU), t = rng.uniform(0.8, 1.15), len = Math.min(P.inner_length_in * size, H * 0.62);
      if (gone > lerp(1, S.inner_keep, dry) || (old && gone < decay * S.inner_keep)) continue;
      shape(ph, h, k, p, n);
      const bare = dry > change * 0.8 + 0.05, c = scaled(mix(mix(mix(greenA, greenB, 0.3), rgb(P.young_leaf_color), fresh * 0.6), rgb(S.dead_leaf_color), bare ? 1 : dry * 0.8), t * lerp(P.inner_shade, 0.9, dry) * lerp(0.75, 1.1, h * 1.8));
      d.copy(n).multiplyScalar(0.4).addScaledVector(UP, 0.9).normalize(); q.copy(p); q.y = Math.max(0.1, p.y - len * 0.3);
      e1.set(Math.cos(a), 0, Math.sin(a)).addScaledVector(d, -(Math.cos(a) * d.x + Math.sin(a) * d.z)).normalize(); e2.crossVectors(d, e1);
      spray(mound, q, d, e1, n, len, len * 0.72, 0.05, bare ? DRY : TWIG, 1, scaled(c, 0.7), c);
      spray(mound, q, d, e2, n, len, len * 0.72, 0.05, bare ? DRY : TWIG, -1, scaled(c, 0.7), c);
    }
    for (let i = 0; i < nSprigs; i++) {
      const rng = makeRng(seed * 307 + i * 31 + 7);
      const h = lerp(0.03, 1, Math.pow(frac(i * 0.7548777 + 0.31), 1.1)), ph = turned + frac(i * 0.5698403) * TAU, out = rng.uniform(...P.sprig_out) + (rng.next() < P.stray_share ? P.stray_out : 0), kind = rng.next(), many = rng.uniform(...P.heads_vary), stay = rng.next(), tone = rng.uniform(0.88, 1.1), pick = rng.next(), late = rng.uniform(0, 0.6);
      if ((old && stay < decay) || (!dead && late > st.leafGrow)) continue; // New sprigs come up one after the other.
      // A sprig belongs to the nearest stem and reaches as far as that stem does.
      shape(ph, h, 1, p, n);
      let own = null, best = 1e9;
      for (const s of paths) { const D = s.mark.distanceToSquared(p); if (D < best) { best = D; own = s; } }
      if (own.gone) continue;
      shape(ph, h, out * own.far, p, n);
      let near = own.pts[1]; best = 1e9;
      for (let j = 1; j < 5; j++) { const D = own.pts[j].distanceToSquared(p) + (own.pts[j].y > p.y ? 20 : 0); if (D < best) { best = D; near = own.pts[j]; } }
      const low = ramp(0.38, 0.05, h); // Low leaves turn brown before and during the bloom.
      const wither = Math.max(dry, low * ramp(0.7, 1, st.stemGrow) * 0.8 * (dead ? 0 : 1));
      const shade = tone * lerp(0.62, 1, ramp(0.05, 0.5, h)) * lerp(0.75, 1, ramp(0.8, 1, out));
      if (dry > 0.05) tube(stems, [near, p], P.stem_width_in * lerp(0.08, 0.2, dry), 0.03, stemC, stemC);

      // The leafy twigs: two crossed cards that rise along the sprig, and some that lie on the mound and
      // face out. In fall they change to dry twigs one after the other, and in winter some break off.
      const live = mix(mix(mix(greenA, greenB, clamp01(pick + dullness)), rgb(P.young_leaf_color), fresh * 0.75), rgb(S.fall_leaf_color), dead ? 0 : ramp(0, 0.6, st.fall) * (0.4 + 0.6 * pick));
      const dryC = mix(rgb(S.dead_leaf_color), rgb(S.dead_leaf_color_2), pick), len0 = P.twig_length_in * size, keep = lerp(1, lerp(S.low_twig_keep, S.top_twig_keep, ramp(0.35, 0.65, h)), dry) * lerp(1, S.worn_twig_keep, dead ? wear : 0);
      for (let j = 0; j < P.twigs + 2; j++) {
        const turn = rng.uniform(-1, 1), len = len0 * rng.uniform(0.75, 1.2) * (j < 2 ? 1.1 : 0.9), change = rng.next(), drop = rng.next(), t = rng.uniform(0.85, 1.12), flip = rng.next() < 0.5 ? -1 : 1, off = rng.uniform(-0.5, 0.5), sag = rng.uniform(0, 0.15);
        if (drop > keep) continue;
        const bare = dry > change * 0.9 + 0.05, c = scaled(mix(live, dryC, Math.max(wither, bare ? 0.8 : 0)), shade * t);
        e1.crossVectors(Math.abs(n.y) > 0.9 ? V(1, 0, 0) : UP, n).normalize(); e2.crossVectors(n, e1); // e1 around the mound, e2 up along it.
        if (j < 2) {
          d.copy(n).multiplyScalar(0.55).addScaledVector(UP, 0.7).addScaledVector(e1, turn * 0.25).normalize();
          q.copy(p).addScaledVector(d, -len * 0.93);
          hn.crossVectors(d, j ? e1 : n).normalize();
        } else {
          const a = turn * 1.1 + (j % 2 ? 0.5 : -0.5) + (n.y > 0.9 ? j * 2 : 0);
          d.copy(e2).multiplyScalar(Math.cos(a)).addScaledVector(e1, Math.sin(a)).addScaledVector(n, 0.3).normalize();
          q.copy(p).addScaledVector(d, -len * 0.55).addScaledVector(e1, off * cell).addScaledVector(n, -1.3 - Math.abs(off) * 2);
          hn.crossVectors(d, n).normalize();
        }
        spray(mound, q, d, hn, n, len, len * P.twig_width_share, sag + wither * 0.08, bare ? DRY : TWIG, flip, scaled(c, 0.6), c);
      }

      // The heads: one at the tip and the others around it, so the clusters of nearby sprigs meet.
      if (!(bloomYear > 0) || bud < 0.05) continue;
      const nHeads = Math.round(P.sprig_heads * many * lerp(1, 0.4, low));
      for (let j = 0; j < nHeads; j++) {
        const hr = makeRng(seed * 503 + i * 97 + j), a = i + j * GOLDEN, r = j ? cell * 0.7 * Math.sqrt((j + hr.uniform(-0.3, 0.3)) / nHeads) : 0, mixed = hr.next(), lag = lerp(...S.head_lag, 0.65 * hr.next() + 0.35 * pick) + (kind < S.late_share || mixed < 0.07 ? S.late_lag : kind > 1 - S.early_share || mixed > 0.95 ? -S.early_lag : 0), k = hr.uniform(0.86, 1.12), t = tone * hr.uniform(0.92, 1.08), turn = hr.uniform(0, 1.6), lose = hr.next();
        e1.crossVectors(Math.abs(n.y) > 0.9 ? V(1, 0, 0) : UP, n).normalize(); e2.crossVectors(n, e1);
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        q.copy(p).addScaledVector(e1, x).addScaledVector(e2, y).addScaledVector(n, 0.25 - (r * r) / (cell * 3.5) + hr.uniform(-0.7, 0.5));
        q.y = Math.max(0.5, q.y);
        // Heads look out and up to the light, each its own way.
        hn.copy(n).addScaledVector(e1, x * 0.12 + hr.uniform(-0.45, 0.45)).addScaledVector(e2, y * 0.12 + hr.uniform(-0.35, 0.45)).addScaledVector(UP, 0.25).normalize();
        if (dry > 0 && h < 0.5 && lose < S.low_head_loss * dry * ramp(0.5, 0.3, h)) continue; // The low heads drop with the leaves.
        light.copy(hn).multiplyScalar(0.5).addScaledVector(n, 0.5).addScaledVector(UP, 0.25).normalize();
        const at = 2 + lag, open = ramp(at, at + 0.16, clock), old1 = ramp(at + 0.35, at + 0.6, clock), fade = ramp(at + S.open_for, at + S.open_for + 0.3, clock);
        const f0 = S.fluff_start + S.fluff_span * clamp01((lag - S.head_lag[0]) / (S.head_lag[1] - S.head_lag[0])), fluff = ramp(f0, f0 + 0.2, clock), deep = lerp(0.7, 1, ramp(0.05, 0.45, h));
        if (j === 0 && h > 0.35 && h < 0.8) marks.push(q.clone());
        if (fluff > 0.05 && !(dead && lose < S.fluff_loss * wear)) {
          const c = scaled(mix(rgb(S.fluff_color), rgb(S.winter_fluff_color), dead ? wear : 0), t * deep);
          head(mound, q, hn, light, P.fluff_width_in * 0.5 * k * lerp(0.6, 1, fluff), P.fluff_width_in * 0.22, turn, FLUFF, scaled(mix(c, rgb(S.dry_head_color), 0.45), 1), c);
        } else if (open > 0.05 && fade < 0.95) {
          // The rays spread, then lift and roll up as they fade.
          const Rr = P.head_width_in * 0.5 * k * lerp(0.45, 1, open) * lerp(1, 0.62, fade), c = scaled(mix(ray, rgb(S.faded_ray_color), fade * 0.8), t * deep);
          head(mound, q, hn, light, Rr, -Rr * lerp(0.75, 0.18, open) - Rr * 0.4 * fade, turn, old1 > lose * 0.9 + 0.05 ? OLD : DAISY, scaled(rayMid, t * deep), c);
        } else {
          const spent = fade >= 0.95, show = ramp(at - 0.3, at, clock), R1 = P.bud_width_in * 0.5 * k * (spent ? 1.05 : lerp(0.4, 1, bud));
          const c = spent ? mix(rgb(S.dry_head_color), rgb(S.dead_leaf_color_2), dry * 0.4) : rgb(P.bud_color), m = spent ? scaled(rgb(S.dry_head_color), 1.15) : mix(rgb(P.bud_tip_color), rayMid, show * 0.7);
          head(mound, q, hn, light, R1, R1 * 0.7, turn, BUD, scaled(m, t * deep), scaled(c, t * deep));
        }
      }
    }
  }

  // Dec 31 and Jan 1 draw the same dry mound. The yard rounds st.maturity to 0.05.
  const round = (x) => Math.round(x * 20) / 20;
  if (st.leafGrow > 0) draw(st.blooms ? st.bloomYear : 0, round(st.maturity), { dead: !!st.dead });
  else if (st.dead) draw(st.oldBloomYear, round(st.lastMaturity), { dead: true });
  if (st.oldLeaves && decay < 1) draw(st.oldBloomYear, round(st.lastMaturity), { dead: true, old: true });

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), mound.mesh(looks.mat)]) if (mesh) root.add(mesh);
  // The first head is the one nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.z - a.z) };
}
