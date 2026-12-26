// Anemone patens (pasqueflower): the first bloom of the year. In April, before its leaves, low, silky cups of pale
// lavender to purple-blue with a gold center open on furry stems only a few inches high. The silver hairs glow
// at the rim against the light. Then the stems rise and carry feathery, silvery seed heads in May and June,
// over finely cut leaves that last through the summer.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// The builder and the light code come from penstemon-hirsutus.js, which does not export them. Color comes
// from vertex colors, so every stage of every plant shares the same 3 materials: leaves, stems, and "bloom"
// (flowers, hairs and plumes).

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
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
const gray = (v) => { v = Math.round(Math.min(255, v)); return `rgb(${v},${v},${v})`; };

// ---- Textures ----

// A texture from a canvas, with its own mipmaps: colors are averaged by alpha, so clear pixels make no dark
// fringe. The first row of the canvas is v = 0.
function atlasTexture(g, W, H) {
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

// One leaflet, cut into narrow, pointed lobes that fan forward, on a clear ground. The base is at v = 0. Light gray,
// so the vertex color sets the real color.
function leafTexture() {
  const W = 128, H = 256, c = document.createElement('canvas'), rng = makeRng(53);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const lobe = (x0, y0, a, len, w) => {
    const x1 = x0 + Math.sin(a) * len, y1 = y0 + Math.cos(a) * len, px = Math.cos(a) * w, py = -Math.sin(a) * w, mx = lerp(x0, x1, 0.55), my = lerp(y0, y1, 0.55);
    g.fillStyle = gray(rng.uniform(196, 222));
    g.beginPath(); g.moveTo(x0 - px * 0.6, y0 - py * 0.6); g.quadraticCurveTo(mx - px * 1.5, my - py * 1.5, x1, y1); g.quadraticCurveTo(mx + px * 1.5, my + py * 1.5, x0 + px * 0.6, y0 + py * 0.6); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(lerp(x0, x1, 0.9), lerp(y0, y1, 0.9)); g.stroke();
  };
  lobe(W / 2, 0, 0, H * 0.99, 8);
  for (const s of [-1, 1]) {
    lobe(W / 2, H * 0.12, s * 0.42, H * 0.56, 6.5);
    lobe(W / 2, H * 0.36, s * 0.36, H * 0.5, 6);
    lobe(W / 2 + s * 24, H * 0.34, s * 0.08, H * 0.4, 5.5);
    lobe(W / 2 + s * 14, H * 0.6, s * 0.3, H * 0.28, 5);
  }
  return atlasTexture(g, W, H);
}

// The bloom atlas, 512 x 256, in columns of u:
// * SEPAL: fine lines along the sepal and pale, silky edges. * GOLD: the ring of stamens, with a pale middle.
// * HAIR: silky hairs that rise from the base (v = 0) and spread. * PLUME: one thin tail with fine side hairs, base at
//   v = 0. * FUR: short, loose hairs that stick out on both sides of a stem.
const SEPAL = [0, 0.25], GOLD = [0.25, 0.5], HAIR = [0.5, 0.75], PLUME = [0.75, 0.875], FUR = [0.875, 1];
const INSET = 0.008; // Keeps the smaller mip levels of one column out of the next.
function bloomAtlas() {
  const W = 512, H = 256, Q = 128, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const line = (x0, y0, cx, cy, x1, y1, w, tone) => { g.strokeStyle = tone; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); };
  g.fillStyle = gray(232); g.fillRect(0, 0, Q, H);
  for (let i = 0; i < 13; i++) { const x = 10 + i * 9; line(x, 0, x, H / 2, lerp(x, Q / 2, 0.3), H, 1.4, 'rgba(140,130,170,0.28)'); }
  for (const x of [0, Q - 9]) { g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(x, 0, 9, H); }
  // The gold center is painted in its own colors. The card is square; the picture is an ellipse in a 1:2 column.
  g.save(); g.beginPath(); g.rect(Q, 0, Q, H); g.clip(); g.translate(Q * 1.5, H / 2); g.scale(0.5, 1);
  g.fillStyle = '#d99a1c'; g.beginPath(); g.arc(0, 0, H * 0.34, 0, TAU); g.fill();
  for (let i = 0; i < 130; i++) { const a = i * GOLDEN, r = H * (0.2 + 0.27 * Math.sqrt(rng.next())); g.fillStyle = ['#ffd633', '#f7bf1f', '#ffe470'][i % 3]; g.beginPath(); g.ellipse(Math.cos(a) * r, Math.sin(a) * r, H * 0.032, H * 0.02, a, 0, TAU); g.fill(); }
  g.fillStyle = '#d6cf8c'; g.beginPath(); g.arc(0, 0, H * 0.13, 0, TAU); g.fill();
  for (let i = 0; i < 26; i++) { const a = rng.uniform(0, TAU), r = H * 0.14 * rng.next(); g.fillStyle = '#f4efcf'; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, H * 0.018, 0, TAU); g.fill(); }
  g.restore();
  g.save(); g.beginPath(); g.rect(Q * 2, 0, Q, H); g.clip();
  for (let i = 0; i < 95; i++) { const x = Q * 2 + rng.uniform(6, Q - 6), l = H * rng.uniform(0.3, 0.97), s = rng.uniform(-22, 22); line(x, 0, x + s * 0.1, l * 0.6, x + s, l, rng.uniform(0.9, 1.9), gray(rng.uniform(196, 255))); }
  g.restore();
  g.save(); g.beginPath(); g.rect(Q * 3, 0, Q / 2, H); g.clip();
  const x = Q * 3.25, half = Q * 0.23;
  for (let i = 0; i < 150; i++) { const y = H * (i / 150) * 0.95, s = i % 2 ? 1 : -1, w = half * Math.sin(Math.PI * (0.2 + 0.72 * (i / 150))) * rng.uniform(0.5, 1.1); line(x, y, x + s * w * 0.5, y + 5, x + s * w, y + rng.uniform(9, 22), 1.1, gray(rng.uniform(205, 255))); }
  line(x, 0, x, H / 2, x, H * 0.99, 9, gray(225));
  g.restore();
  g.save(); g.beginPath(); g.rect(Q * 3.5, 0, Q / 2, H); g.clip();
  const fx = Q * 3.75;
  for (let i = 0; i < 260; i++) { const y = H * rng.next(), s = i % 2 ? 1 : -1, w = half * rng.uniform(0.4, 1.1); line(fx, y, fx + s * w * 0.5, y + rng.uniform(-2, 3), fx + s * w, y + rng.uniform(-3, 9), rng.uniform(0.6, 1.1), gray(rng.uniform(205, 255))); }
  g.restore();
  return atlasTexture(g, W, H);
}

// ---- Materials ----

const f3 = (x) => Number(x).toFixed(3);

// Sunlight through a thin part toward the camera. `behind` is 0 with the sun behind the camera and 1
// with the sun behind the part. It uses the sun's light after its shadow, so it stops in shade and at
// night. `amount` is GLSL. sky: extra sky light.
const lightGlsl = (amount, sky) => `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    // directLight is the last directional light (the sun), with its shadow applied.
    float behind = 0.5 - 0.5 * dot( geometryViewDir, directLight.direction );
    vec3 dc = material.diffuseColor;
    // Light that passes through is filtered twice: a deeper color.
    vec3 deep = dc * mix( vec3( 1.0 ), dc / max( max( dc.r, max( dc.g, dc.b ) ), 1e-3 ), 0.5 );
    reflectedLight.directDiffuse += directLight.color * deep * ( ${amount} );
  }
#endif
#if NUM_HEMI_LIGHTS > 0
  irradiance += ( ${sky} ) * hemisphereLights[ 0 ].skyColor;
#endif`;

// A texture read that keeps thin parts solid at a distance: the share of the pixel grows as the texture shrinks.
const lodRead = (max) => `
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  diffuseColor *= textureLod( map, vMapUv, min( lod, ${f3(max)} ) );`;
const softCut = (boost) => `
  diffuseColor.a = smoothstep( 0.2, 0.55, diffuseColor.a * ( 1.0 + ${f3(boost)} * lod ) );
  if ( diffuseColor.a < 0.06 ) discard;`;
// Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
const SOFT = { alphaTest: 0.5, alphaToCoverage: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// Leaves: the normals lean up (see leaf), so both faces of a leaf use the same one. The underside is paler.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: P.leaf_roughness, ...SOFT });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', lodRead(4))
      .replace('#include <alphatest_fragment>', softCut(0.3))
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.05, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, f3(G.sky)));
  };
  const key = `anemone-patens-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Flowers, hairs and plumes. Artistic license: they are thin, so they get extra light.
// * P.sun_glow: the sepals. through: the sun behind them. wrap: the sun from any side. sky: sky light.
// * P.hair_glow: the hairs and plumes, much brighter with the sun behind them.
// The outside of a sepal is deeper and bluer than the inside.
function bloomMaterial(P) {
  const G = P.sun_glow, A = P.hair_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomAtlas(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.8, ...SOFT });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isHair = step( ${f3(HAIR[0])}, vMapUv.x ), isSepal = 1.0 - step( ${f3(SEPAL[1])}, vMapUv.x );${lodRead(3.5)}
  if ( isSepal > 0.5 && ! gl_FrontFacing ) diffuseColor.rgb *= vec3( ${P.outside_tint.map(f3).join(', ')} );`)
      .replace('#include <alphatest_fragment>', softCut(0.3))
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `mix( ${f3(G.through)}, ${f3(A.through)}, isHair ) * behind * behind + mix( ${f3(G.wrap)}, ${f3(A.wrap)}, isHair )`, `mix( ${f3(G.sky)}, ${f3(A.sky)}, isHair )`));
  };
  const key = `anemone-patens-bloom|${[G.through, G.wrap, G.sky, A.through, A.wrap, A.sky, ...P.outside_tint].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { leafMat: leafMaterial(P), bloomMat: bloomMaterial(P) };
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
    rows(first, rowCount, across, wrap = false) {
      for (let j = 0; j < rowCount - 1; j++) for (let i = 0; i < across - (wrap ? 0 : 1); i++) {
        const a = first + j * across + i, a1 = first + j * across + ((i + 1) % across);
        this.tri(a, a1, a + across); this.tri(a1, a1 + across, a + across);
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
const yawDir = (a) => V(Math.cos(a), 0, Math.sin(a));
// Two unit vectors at right angles to d, with e1 x e2 = d.
function perp(d) {
  const e1 = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize();
  return [e1, new THREE.Vector3().crossVectors(d, e1)];
}
// The point and the direction at a share f along a list of points.
function along(pts, f) {
  const x = clamp01(f) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x));
  return [pts[i].clone().lerp(pts[i + 1], x - i), pts[i + 1].clone().sub(pts[i]).normalize()];
}

// A round tube through the points, r0 to r1 thick, colored c0 to c1.
function tube(b, pts, r0, r1, c0, c1, sides) {
  const first = b.count(), d = V(0, 0, 0), last = pts.length - 1;
  let e1 = null, e2 = null;
  pts.forEach((p, i) => {
    d.subVectors(pts[Math.min(i + 1, last)], pts[Math.max(i - 1, 0)]).normalize();
    if (!e1) [e1, e2] = perp(d);
    else { e1.addScaledVector(d, -e1.dot(d)).normalize(); e2.crossVectors(d, e1); } // Carry the frame along, so the tube does not twist.
    const r = lerp(r0, r1, i / last), c = mix(c0, c1, i / last);
    for (let s = 0; s < sides; s++) {
      const a = (TAU * s) / sides, x = Math.cos(a), y = Math.sin(a), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, c, 0, 0);
    }
  });
  b.rows(first, pts.length, sides, true);
}

// A leaf: a folded strip, 3 vertices across. It leaves `base` toward the yaw phi at riseDeg above level,
// bends down by bendDeg toward its tip, and swings sideways by swing (radians).
function leaf(b, P, k, shape, base, phi, len, width, riseDeg, bendDeg, roll, swing, c0, c1) {
  const first = b.count();
  let x = base.x, y = base.y, z = base.z;
  for (let j = 0; j <= k; j++) {
    const s = j / k, e = rad(riseDeg - bendDeg * s * s), ce = Math.cos(e), se = Math.sin(e), cp = Math.cos(phi + swing * s), sp = Math.sin(phi + swing * s), r = roll * (0.4 + s), cr = Math.cos(r), sr = Math.sin(r);
    if (j) { x += (cp * ce * len) / k; y = Math.max(0.08, y + (se * len) / k); z += (sp * ce * len) / k; }
    const w = (width / 2) * shape(s), c = mix(c0, c1, s);
    for (const o of [-1, 0, 1]) {
      const h = o * w * cr, v = o * w * sr + (o ? w * P.leaf_fold : 0);
      const nx = -cp * se + sp * o * 0.35, ny = ce + P.leaf_normal_up, nz = -sp * se - cp * o * 0.35, q = 1 / Math.hypot(nx, ny, nz);
      b.vert(x - sp * h - cp * se * v, Math.max(0.05, y + ce * v), z + cp * h - sp * se * v, nx * q, ny * q, nz * q, c, 0.5 + o * 0.48, s);
    }
  }
  b.rows(first, k + 1, 3);
}

const FULL = () => 1; // The texture makes the outline.
const U = (col, t) => lerp(col[0] + INSET, col[1] - INSET, t);

// ---- Flowers ----

// A flat strip along points, for hairs and plumes. side: the direction across it. normal: what lights it.
function strip(b, pts, side, w0, w1, normal, col, c0, c1) {
  const first = b.count(), k = pts.length - 1;
  pts.forEach((p, i) => {
    const s = i / k, w = lerp(w0, w1, s) / 2, c = mix(c0, c1, s);
    for (const o of [-1, 1]) b.vert(p.x + side.x * w * o, p.y + side.y * w * o, p.z + side.z * w * o, normal.x, normal.y, normal.z, c, U(col, (o + 1) / 2), 0.01 + 0.98 * s);
  });
  b.rows(first, k + 1, 2);
}

// Six sepals around the axis d. open: 0 a closed egg, 1 an open cup, more is a flat star.
function cup(b, at, d, L, width, open, spin, c0, c1, gone) {
  const [e1, e2] = perp(d), k = 5;
  for (let i = 0; i < 6; i++) {
    if (i < gone * 6) continue;
    const a = spin + (i * TAU) / 6, layer = i % 2 ? 1 : 0.92, rx = e1.x * Math.cos(a) + e2.x * Math.sin(a), ry = e1.y * Math.cos(a) + e2.y * Math.sin(a), rz = e1.z * Math.cos(a) + e2.z * Math.sin(a), sx = d.y * rz - d.z * ry, sy = d.z * rx - d.x * rz, sz = d.x * ry - d.y * rx, first = b.count();
    let r = L * 0.05, t = 0;
    for (let j = 0; j <= k; j++) {
      const s = j / k, e = rad(lerp(66 - 112 * s, 84 - 78 * s + 58 * s * s, open)); // The angle away from the axis.
      if (j) { r += (Math.sin(e) * L * layer) / k; t += (Math.cos(e) * L * layer) / k; }
      const w = (width / 2) * (s < 0.5 ? lerp(0.42, 1, ease(s * 2)) : Math.pow(Math.max(0, 1 - Math.pow((s - 0.5) * 2, 2)), 0.8) + 0.03), c = mix(c0, c1, s);
      for (const o of [-1, 0, 1]) {
        const lift = o ? w * 0.3 : 0, rr = r - lift * Math.cos(e), tt = t + lift * Math.sin(e); // The edges curl in, toward the axis.
        b.vert(at.x + rx * rr + d.x * tt + sx * w * o, Math.max(0.05, at.y + ry * rr + d.y * tt + sy * w * o), at.z + rz * rr + d.z * tt + sz * w * o, rx * 0.5 + sx * o * 0.25, ry * 0.5 + 0.9, rz * 0.5 + sz * o * 0.25, c, U(SEPAL, (o + 1) / 2), s);
      }
    }
    b.rows(first, k + 1, 3);
  }
}

// The ring of gold stamens: a card of 4 triangles that faces along d, with a raised middle.
function gold(b, at, d, R, raise, c) {
  const [e1, e2] = perp(d), m = b.vert(at.x + d.x * raise, at.y + d.y * raise, at.z + d.z * raise, d.x, d.y + 0.6, d.z, c, U(GOLD, 0.5), 0.5), first = b.count();
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.vert(at.x + (e1.x * i + e2.x * j) * R, at.y + (e1.y * i + e2.y * j) * R, at.z + (e1.z * i + e2.z * j) * R, d.x, d.y + 0.6, d.z, c, U(GOLD, (i + 1) / 2), 0.004 + 0.496 * (j + 1));
  for (let i = 0; i < 4; i++) b.tri(m, first + i, first + ((i + 1) % 4));
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 0.8, fall: 0, dead: 0, stemGrow: 1, head: 2.45, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winter: 0, winterForm: 'collapsed' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in?.value || P.spread_in, prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lerp(lo, hi, 0.25), hi), R = bell(prng, spread.min, spread.max) / 2, hue = prng.next(), turned = prng.uniform(0, TAU), tone = prng.next(), sunward = yawDir(prng.uniform(0, TAU));
  const pick3 = (list) => (hue < 0.5 ? mix(rgb(list[0]), rgb(list[1]), hue * 2) : mix(rgb(list[1]), rgb(list[2]), hue * 2 - 1));
  const sepal = pick3(P.flower_colors), deep = pick3(P.flower_deep_colors), greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), tone), silver = rgb(P.hair_color);
  const leaves = builder(3000), stems = builder(2500), bloom = builder(6000), heads = [];
  // The flowers' own clock: 0 the first flower opens, 1 the last ones open, 2 the plumes are full, 3 the seed is gone.
  // The calendar can put the bloom before the shoots. Then the plant opens its flowers as it comes up.
  const upTo = st.leafGrow >= 1 ? 9 : st.leafGrow < 0.2 ? st.leafGrow * 5 - 1 : ((st.leafGrow - 0.2) / 0.8) * 3;
  const clock = Math.min(st.head >= 2 ? st.head - 2 : st.stemGrow - 1, upTo);
  const rise = ease(ramp(0, 0.22, st.leafGrow));

  // ---- Leaves ----
  // Each leaf has a thin stalk and 5 cut leaflets that fan out from its tip. dead: they lie flat and tan.
  function foliage(maturity, growth, dead, wear, decay) {
    const n = Math.round(lerp(S.seedling_leaves, P.leaf_count, ramp(0.1, 1, maturity))), size = lerp(S.young_leaf_size, 1, ramp(0.3, 1, maturity));
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), place = Math.sqrt((i + 0.4) / P.leaf_count), phi = turned + i * GOLDEN + rng.uniform(-0.4, 0.4), long = rng.uniform(...P.leaf_stalk_in), up0 = lerp(P.leaf_rise_deg[1], P.leaf_rise_deg[0], place) + rng.uniform(-9, 9), len = rng.uniform(...P.leaflet_length_in), shade = rng.uniform(0.82, 1.16), when = rng.next(), keep = rng.next(), tilt = rng.uniform(-26, 24), twist = rng.uniform(-0.5, 0.5);
      if (dead && (keep > lerp(S.dead_leaf_keep, S.dead_leaf_keep * 0.6, wear) || decay > 0.2 + 0.7 * when)) continue;
      const own = dead ? 1 : clamp01(growth * 1.5 - 0.5 * when);
      if (own < 0.04) continue;
      const turn = dead ? 1 : ramp(when * 0.45, when * 0.45 + 0.35, st.fall), brown = dead ? 1 : ramp(0.45 + when * 0.3, 0.72 + when * 0.28, st.fall), out = yawDir(phi), up = rad(lerp(lerp(86, up0, own), 4, brown)), l = long * size * own * lerp(1, 0.5, brown);
      const base = V(out.x * R * 0.3 * place, 0.1, out.z * R * 0.3 * place), tip = base.clone().addScaledVector(out, Math.cos(up) * l).add(V(0, Math.sin(up) * l + 0.15, 0));
      const live = mix(greenC, rgb(P.young_leaf_color), 0.85 * (1 - own)), c = scaled(mix(mix(live, mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), keep), turn), mix(rgb(S.dead_leaf_color), rgb(S.old_leaf_color), wear), brown), shade);
      tube(stems, [base, tip], 0.05, 0.035, mix(rgb(P.stem_color), c, 0.5), c, 3);
      for (let q = 0; q < 5; q++) {
        const f = q - 2, ll = len * size * lerp(0.3, 1, own) * (1 - 0.09 * Math.abs(f)) * lerp(1, 0.8, brown);
        leaf(leaves, P, 2, FULL, tip, phi + twist + f * P.leaflet_fan * own, ll, ll * P.leaflet_width_share * lerp(1, 0.7, brown), lerp(lerp(80, 24 + tilt - 7 * Math.abs(f), own), 2, brown), lerp(P.leaflet_bend_deg * own, 20, brown), f * 0.18, 0, scaled(c, 0.86), scaled(c, 1.1));
      }
    }
  }

  // ---- Flower stems ----
  function flower(i, year) {
    const rng = makeRng(seed * 101 + i), yaw = turned + i * GOLDEN + rng.uniform(-0.5, 0.5), place = Math.sqrt((i + 0.25) / P.stems), lag = i ? rng.uniform(...P.stem_lag) : 0, lean0 = rng.uniform(...P.stem_lean_deg), high = rng.uniform(0.72, 1.12), bend = rng.uniform(-1, 1), wide = rng.uniform(0.78, 1.3), nod = rng.uniform(...P.flower_nod_deg), size = rng.uniform(0.86, 1.14) * (year === 1 ? 0.88 : 1), spin = rng.uniform(0, TAU), life = P.flower_life * rng.uniform(0.85, 1.15), blow = rng.uniform(2.15, 2.8), falls = rng.uniform(0.3, 0.8), wither = rng.uniform(2.4, 3.6), t = rng.uniform(0.93, 1.07);
    if (rise <= 0.03 || st.fall > falls) return;
    if (clock > wither) return; // Some bare stems break off in June.
    const x = clock - lag, open = ramp(-0.35, 0.08, x), gone = ramp(life + 0.08, life + 0.32, x), taller = ease(ramp(life * 0.75, 2, x)), plume = ease(ramp(life + 0.1, 1.75, x)), empty = ramp(blow, blow + 0.2, x);
    const h0 = lerp(P.bloom_height_in[0], P.bloom_height_in[1], place < 0.5 ? high * 0.8 : high * 0.55), h1 = Math.max(h0, plantH * high * 0.92), h = lerp(h0 * lerp(0.55, 1, ramp(-0.8, 0.1, x)), h1, taller) * rise;
    const out = yawDir(yaw), side = V(-out.z, 0, out.x), lean = rad(lean0 * (0.35 + place) * lerp(1, 0.5, taller)), k = 3, pts = [V(out.x * R * P.crown_share * place, 0, out.z * R * P.crown_share * place)];
    for (let j = 1; j <= k; j++) {
      const a = lean * lerp(1.4, 0.7, j / k), p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (bend * 0.05 * h * (j - 2)) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    const dry = ramp(2.4, 3, x), sc = mix(mix(rgb(P.stem_color), rgb(P.stem_color_ripe), taller), rgb(S.dead_stem_color), Math.max(dry * 0.6, st.fall)), tip = pts[k];
    tube(stems, pts, P.stem_width_in / 2, P.stem_width_in * 0.36, scaled(sc, 0.9), sc, 4);
    // Fur: two crossed strips of hairs along the stem.
    const fur = lerp(P.stem_fur_in, P.stem_fur_in * 0.55, taller) * (1 - 0.7 * dry), fc = scaled(mix(silver, rgb(P.stem_color), 0.3), 0.95);
    if (fur > 0.05) for (const s of [side, out]) strip(bloom, pts, s, fur, fur, V(0, 1, 0), FUR, fc, fc);

    // The flower faces out and up, and buds nod.
    const face = rad(lerp(nod, nod * 0.55, open)) * (1 - 0.8 * plume), o2 = out.clone().addScaledVector(sunward, 0.5).normalize(), d = V(o2.x * Math.sin(face), Math.cos(face), o2.z * Math.sin(face)).normalize(), [e1, e2] = perp(d);
    const L = P.sepal_length_in * size * lerp(0.62, 1, open) * lerp(0.35, 1, rise);
    // The collar: silky, cut bracts under the flower. The stem grows above it, so the collar stays behind on the way up.
    const low = along(pts, lerp(1, 0.62, taller))[0], cl = P.collar_in * size * lerp(0.5, 1, rise), green = mix(silver, greenC, 0.45 + 0.5 * taller), wideC = lerp(0.7, 1.75, Math.max(open * Math.min(1, wide), taller * 0.5)), upC = lerp(1, 0.5, open * (1 - taller)); // It folds back with the open flower.
    if (dry < 1) for (let q = 0; q < 6; q++) {
      const a = spin + q * (TAU / 6), r = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a)), s = e1.clone().multiplyScalar(-Math.sin(a)).addScaledVector(e2, Math.cos(a)), p1 = low.clone().addScaledVector(r, cl * wideC * 0.5).addScaledVector(d, cl * 0.42 * upC), p2 = p1.clone().addScaledVector(r, cl * wideC * 0.35).addScaledVector(d, cl * 0.5 * upC);
      strip(bloom, [low, p1, p2], s, cl * 0.5, cl * 0.75, V(r.x * 0.4, 1, r.z * 0.4), HAIR, scaled(green, 0.85 * (1 - 0.4 * dry)), scaled(mix(silver, green, 0.25 + 0.6 * taller), 1 - 0.4 * dry));
    }
    if (gone < 1) {
      const fade = ramp(life - 0.15, life + 0.1, x), c0 = scaled(mix(deep, rgb(S.faded_flower_color), fade * 0.7), t), c1 = scaled(mix(mix(deep, sepal, lerp(0.35, 1, open)), rgb(S.faded_flower_color), fade * 0.6), t);
      cup(bloom, tip, d, L, L * P.sepal_width_share, open * wide + 0.25 * fade, spin, mix(c0, c1, 0.55), c1, gone);
      if (open > 0.15) gold(bloom, tip.clone().addScaledVector(d, L * 0.24), d, P.gold_in * 0.5 * size * lerp(0.6, 1, open), L * 0.2, scaled([1, 1, 1], 1 - 0.3 * fade));
      if (open > 0.8 && !fade) heads.push({ p: tip.clone().addScaledVector(d, L * 0.4), score: tip.z + tip.x * 0.6 + d.z * 3 });
    }
    // The seed head: a loose, silvery ball of long, feathered tails that curve.
    if (plume > 0.05 && empty < 1) {
      const n = Math.round(P.plume_tails * lerp(0.6, 1, plume)), pr = makeRng(seed * 503 + i), PL = P.plume_length_in * size * lerp(0.35, 1, plume), young = mix(rgb(P.young_plume_color), rgb(P.plume_color), plume);
      for (let q = 0; q < n; q++) {
        const z = 1 - (1.62 * (q + 0.5)) / n, a = q * GOLDEN + pr.uniform(-0.3, 0.3), rr = Math.sqrt(1 - z * z), lose = pr.next(), curve = pr.uniform(-0.75, 0.75), ll = PL * pr.uniform(0.75, 1.15), shade = pr.uniform(0.88, 1.06);
        const zz = lerp(Math.max(z, 0.55), z, plume), dir = e1.clone().multiplyScalar(Math.cos(a) * rr).addScaledVector(e2, Math.sin(a) * rr).addScaledVector(d, zz).normalize();
        if (lose < empty) continue;
        const across = e1.clone().multiplyScalar(-Math.sin(a)).addScaledVector(e2, Math.cos(a)).applyAxisAngle(dir, pr.uniform(-0.8, 0.8)), p1 = tip.clone().addScaledVector(dir, ll * 0.45), p2 = p1.clone().addScaledVector(dir, ll * 0.3).addScaledVector(across, curve * ll * 0.22), p3 = p2.clone().addScaledVector(dir, ll * 0.2).addScaledVector(across, curve * ll * 0.5).addScaledVector(UP, pr.uniform(-0.1, 0.16) * ll);
        strip(bloom, [tip, p1, p2, p3], new THREE.Vector3().crossVectors(across, dir).lerp(across, 0.5).normalize(), P.plume_width_in * 0.6, P.plume_width_in, V(dir.x * 0.5, dir.y * 0.4 + 0.8, dir.z * 0.5), PLUME, scaled(mix(young, rgb(P.plume_core_color), 0.55), shade), scaled(young, shade));
      }
      if (plume > 0.6 && gone >= 1) heads.push({ p: tip.clone(), score: tip.z + tip.x * 0.6 - 5 });
    }
  }

  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;
  if (st.leafGrow > 0) {
    // The leaves of a plant that blooms wait for the flowers.
    if (st.dead) foliage(step(st.maturity), 1, true, st.winter || 0, 0);
    else foliage(step(st.maturity), st.blooms ? ramp(0.45, 1.9, clock) : st.leafGrow, false, 0, 0);
    if (st.blooms && !st.dead) for (let i = 0, n = stemCount(S.first_bloom_stems, P.stems, st.bloomYear); i < n; i++) flower(i, st.bloomYear);
  } else if (st.dead) foliage(step(st.lastMaturity), 1, true, st.winter || 0, 0);
  if (st.oldLeaves) foliage(step(st.lastMaturity), 1, true, st.winter || 0, st.oldDecay);

  // The close view looks at the first flower, from the front right.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
