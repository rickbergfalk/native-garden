// Zizia aurea (golden alexanders): a bushy mound of glossy, toothed leaves with leaflets in threes.
// In late spring, stems rise above it and branch. Each branch ends in a flat, open umbel: thin rays
// from one point, each with its own small cluster (an umbellet) of golden-yellow flowers, so gaps
// show between the clusters. Oval seeds follow in the same open umbel, green, then purplish, then
// brown. In fall the low leaves turn yellow, and the stems and upper leaves turn red to purple.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials:
// leaves, stems, and "bloom" (rays, flowers and seeds). Each has one builder, so a plant needs no
// merge. The umbels are larger than life, so the yellow reads at yard distance.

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

// ---- Textures ----

// A texture from a canvas, with its own mipmaps. Colors are averaged by alpha, so clear pixels make
// no dark fringe. Each level's alpha is scaled so the same share of pixels passes an alpha test of
// 0.5, so thin shapes do not vanish far away. The top of the canvas is v = 0.
function cutoutTexture(canvas) {
  const W = canvas.width, H = canvas.height, px = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const cover = (d, k) => { let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] * k >= 128; return n / (d.length / 4); };
  const target = cover(px, 1), levels = [{ data: new Uint8Array(px), width: W, height: H }];
  let prev = { d: px, w: W, h: H };
  while (prev.w > 1 || prev.h > 1) {
    const w = Math.max(1, prev.w >> 1), h = Math.max(1, prev.h >> 1), d = new Uint8Array(w * h * 4);
    const sx = prev.w > 1 ? 1 : 0, sy = prev.h > 1 ? 1 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, wt = 0;
      for (const [dx, dy] of [[0, 0], [sx, 0], [0, sy], [sx, sy]]) {
        const j = ((y * (1 + sy) + dy) * prev.w + x * (1 + sx) + dx) * 4, k = prev.d[j + 3] + 0.01;
        r += prev.d[j] * k; g += prev.d[j + 1] * k; b += prev.d[j + 2] * k; a += prev.d[j + 3]; wt += k;
      }
      const o = (y * w + x) * 4;
      d[o] = r / wt; d[o + 1] = g / wt; d[o + 2] = b / wt; d[o + 3] = a / 4;
    }
    let lo = 1, hi = 8;
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (cover(d, m) < target) lo = m; else hi = m; }
    const out = new Uint8Array(d);
    for (let i = 3; i < out.length; i += 4) out[i] = Math.min(255, out[i] * hi);
    levels.push({ data: out, width: w, height: h });
    prev = { d, w, h };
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

const gray = (v) => `rgb(${v},${v},${v})`;

// Two leaflet shapes side by side, base at v = 0. SINGLE (u 0..0.5): one lance-shaped, toothed
// leaflet. TERNATE (u 0.5..1): a leaflet divided into three toothed parts, as on the lower leaves.
// Light gray, so the vertex color sets the real color.
const SINGLE = 0, TERNATE = 1;
function leafTexture() {
  const S = 512, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  // One toothed blade from (x, y) at angle a (0 = toward the tip). Units: 1 = the size of the cell.
  // kx: the cell's width in pixels, because a narrow leaflet is stretched to fill its cell.
  const blade = (x0, kx, x, y, a, len, width, shade, teeth) => {
    const at = (s, o) => {
      const px = x + Math.sin(a) * len * s + Math.cos(a) * o, py = y + Math.cos(a) * len * s - Math.sin(a) * o;
      return [x0 + px * kx, py * S];
    };
    const half = (s) => (width / 2) * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 0.9);
    g.beginPath(); g.moveTo(...at(0, 0));
    for (const side of [1, -1]) for (let i = 0; i <= teeth; i++) { // Up one side, then down the other.
      const k = side > 0 ? i : teeth - i, s = 0.1 + (k / teeth) * 0.9, out = [Math.min(1, s + 0.035), half(s) * 1.0], notch = [s + 0.045, half(Math.min(1, s + 0.045)) * 0.84];
      if (k === teeth) { g.lineTo(...at(1, 0)); continue; }
      for (const [t, o] of side > 0 ? [out, notch] : [notch, out]) g.lineTo(...at(Math.min(1, t), side * o));
    }
    g.closePath(); g.fillStyle = gray(shade); g.fill();
    g.save(); g.clip();
    for (let i = 1; i < teeth; i++) for (const side of [-1, 1]) { // Side veins, with a soft shadow beside each.
      const s = (i / teeth) * 0.86;
      for (const [d, color, w] of [[0.02, 'rgba(0,0,0,0.1)', 5], [0, 'rgba(255,255,255,0.22)', 1.6]]) {
        g.strokeStyle = color; g.lineWidth = w;
        g.beginPath(); g.moveTo(...at(s + d, 0)); g.quadraticCurveTo(...at(s + 0.05 + d, side * width * 0.2), ...at(s + 0.16 + d, side * width * 0.5)); g.stroke();
      }
    }
    g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(...at(0, 0)); g.lineTo(...at(0.94, 0)); g.stroke();
  };
  const w = S / 2;
  blade(0, w, 0.5, 0, 0, 0.99, 0.97, 196, 11);
  // The ternate cell is drawn square: its strip is about as wide as it is long.
  for (const side of [-1, 1]) blade(w, w, 0.5, 0.2, side * 0.98, 0.56, 0.27, 184, 8);
  blade(w, w, 0.5, 0.26, 0, 0.73, 0.33, 200, 9);
  g.strokeStyle = gray(235); g.lineWidth = 7; g.beginPath(); g.moveTo(w * 1.5, 0); g.lineTo(w * 1.5, S * 0.3); g.stroke();
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,255,255,${rng.uniform(0.03, 0.12)})`; g.fillRect(rng.uniform(0, S), rng.uniform(0, S), 3, 5); }
  return cutoutTexture(c);
}

// The bloom texture, 512 x 256: a round umbellet of flowers (u 0..CELL), a round umbellet of seeds
// on their stalks (u CELL..2*CELL), and a last column: a group of 5 flowers (v 0..0.25), and plain white (SOLID_U,
// v = 0.7), where the vertex color is the color.
const CELL = 0.4375, SOLID_U = 0.9375, SOLID_V = 0.7;
function bloomTexture() {
  const W = 512, H = 256, c = document.createElement('canvas'), rng = makeRng(67);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }), kx = CELL * W * 0.5, ky = H * 0.5;
  g.lineCap = 'round';
  // Draw in a cell with x and y from -1 to 1.
  const cell = (i, draw) => { g.save(); g.translate((i + 0.5) * CELL * W, ky); g.scale(kx, ky); draw(); g.restore(); };
  const dot = (x, y, rx, ry, a, color) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); };
  const flower = (x, y, k, t, v) => {
    dot(x, y, 0.135 * k, 0.135 * k, 0, gray(150));
    for (let p = 0; p < 5; p++) { const a = t + (TAU * p) / 5; dot(x + Math.cos(a) * 0.088 * k, y + Math.sin(a) * 0.088 * k, 0.068 * k, 0.05 * k, a, gray(v)); }
    dot(x, y, 0.035 * k, 0.035 * k, 0, gray(170));
  };
  // Flowers: small stalks, then about 20 flowers, each 5 folded petals around a darker middle.
  const spots = Array.from({ length: 21 }, (_, i) => { const r = Math.sqrt((i + 0.3) / 21) * 0.83, a = i * GOLDEN; return [Math.cos(a) * r, Math.sin(a) * r]; });
  cell(0, () => {
    g.strokeStyle = gray(120); g.lineWidth = 0.05;
    for (const [x, y] of spots) { g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y); g.stroke(); }
    for (const [x, y] of spots) flower(x, y, 1, rng.uniform(0, TAU), Math.round(rng.uniform(222, 255)));
  });
  cell(1, () => {
    for (let i = 0; i < 13; i++) {
      const a = (TAU * i) / 13 + rng.uniform(-0.15, 0.15), r = i % 3 ? rng.uniform(0.62, 0.78) : rng.uniform(0.3, 0.45), x = Math.cos(a) * r, y = Math.sin(a) * r;
      g.strokeStyle = gray(210); g.lineWidth = 0.05; g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y); g.stroke();
      dot(x, y, 0.19, 0.1, a, gray(150)); dot(x, y - 0.015, 0.16, 0.055, a, gray(235)); // A ridged oval.
    }
  });
  g.fillStyle = '#fff'; g.fillRect(2 * CELL * W, H * 0.375, W, H);
  g.save(); g.translate(SOLID_U * W, H * 0.125); g.scale(H * 0.125, H * 0.125); 
  for (const [x, y, k, v] of [[-0.42, -0.5, 3.1, 235], [0.45, -0.42, 3, 245], [-0.5, 0.3, 2.9, 250], [0.42, 0.46, 3.1, 255], [-0.02, -0.02, 3.2, 255]]) flower(x, y, k, x * 9, v);
  g.restore();
  return cutoutTexture(c);
}

// ---- Materials ----

const f3 = (x) => Number(x).toFixed(3);
// The canvas has an alpha channel, so a part-covered pixel would let the page show through. This
// blend writes the color and keeps the canvas alpha.
const KEEP_CANVAS_ALPHA = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// Sunlight that comes through a thin part toward the camera: 0 with the sun behind the camera, full
// with the sun behind the part. It uses the sun's light after its shadow. sky: extra sky light.
const lightGlsl = (through, sky) => `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    float behind = 0.5 - 0.5 * dot( geometryViewDir, directLight.direction );
    reflectedLight.directDiffuse += directLight.color * material.diffuseColor * ( ${through} ) * behind * behind;
  }
#endif
#if NUM_HEMI_LIGHTS > 0
  irradiance += ( ${sky} ) * hemisphereLights[ 0 ].skyColor;
#endif`;

function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: G.gloss, ...KEEP_CANVAS_ALPHA });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.05, ${f3(G.under_pale)} );`)
      // The leaf normals lean up (see leaflet), so both faces of a leaf use the same one.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      // The gloss: a pale sheen of sky where the blade turns away from the camera.
      .replace('#include <lights_fragment_begin>', `${lightGlsl(f3(G.through), f3(G.sky))}
#if NUM_HEMI_LIGHTS > 0
  reflectedLight.directSpecular += hemisphereLights[ 0 ].skyColor * ( ${f3(G.sheen)} * pow( 1.0 - abs( dot( geometryViewDir, normal ) ), 3.0 ) );
#endif`);
  };
  const key = `zizia-leaf|${[G.under_pale, G.through, G.sky, G.sheen].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Rays, flowers and seeds. Artistic license (P.bloom_glow): albedo darkens the yellow a little in
// plain light, because a brighter yellow passes the tone mapper's limit and bleaches; through and sky
// add light through the thin petals. The under side of a cluster is green: it shows the small stalks.
function bloomMaterial(P) {
  const G = P.bloom_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomTexture(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.8, ...KEEP_CANVAS_ALPHA });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 32 px wide, so the texture's cells do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 4.0 ) );
  // Far away, a cluster of flowers closes up, so its yellow does not thin out.
  if ( vMapUv.x < ${f3(CELL)} || vMapUv.x > ${f3(CELL * 2)} ) diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= ${f3(G.albedo)};
  if ( ! gl_FrontFacing && vMapUv.x < ${f3(CELL)} ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${rgb(P.ray_color).map(f3).join(', ')} ), 0.45 );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(f3(G.through), f3(G.sky)));
  };
  const key = `zizia-bloom|${[G.albedo, G.through, G.sky].map(f3).join(',')}|${P.ray_color}|${P.alpha_boost}`;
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

// A round tube through the points. radii and colors: one per point.
function tube(b, pts, radii, colors, sides) {
  const first = b.count(), d = V(0, 0, 0);
  let e1 = null, e2 = null;
  pts.forEach((p, i) => {
    d.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    if (!e1) [e1, e2] = perp(d);
    else { e1.addScaledVector(d, -e1.dot(d)).normalize(); e2.crossVectors(d, e1); } // Carry the frame along, so the tube does not twist.
    for (let s = 0; s < sides; s++) {
      const a = (TAU * s) / sides, x = Math.cos(a), y = Math.sin(a);
      const nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(p.x + nx * radii[i], p.y + ny * radii[i], p.z + nz * radii[i], nx, ny, nz, colors[i], 0, 0);
    }
  });
  b.rows(first, pts.length, sides, true);
}

// One leaflet: a folded strip, 3 vertices across, from p along dir. n: the leaf's upper side.
// droop: how far it bends down along its length. shape: SINGLE or TERNATE.
function leaflet(b, P, p, dir, n, len, width, droop, shape, c0, c1) {
  const k = P.leaflet_segments, first = b.count(), ax = new THREE.Vector3().crossVectors(n, dir).normalize();
  let x = p.x, y = p.y, z = p.z;
  for (let j = 0; j <= k; j++) {
    const s = j / k, sag = droop * s, w = width / 2, c = mix(c0, c1, s);
    const dx = dir.x - n.x * sag, dy = dir.y - n.y * sag, dz = dir.z - n.z * sag, q = len / k / Math.hypot(dx, dy, dz);
    if (j) { x += dx * q; y = Math.max(0.06, y + dy * q); z += dz * q; }
    for (const o of [-1, 0, 1]) {
      const lift = o ? w * P.leaflet_fold * (1 - 0.5 * s) : 0;
      const nx = n.x + dir.x * sag - ax.x * o * 0.35, ny = n.y + dir.y * sag - ax.y * o * 0.35 + P.leaf_normal_up, nz = n.z + dir.z * sag - ax.z * o * 0.35, m = 1 / Math.hypot(nx, ny, nz);
      b.vert(x + ax.x * o * w + n.x * lift, Math.max(0.04, y + ax.y * o * w + n.y * lift), z + ax.z * o * w + n.z * lift, nx * m, ny * m, nz * m, c, (shape + 0.5 + o * 0.49) / 2, s);
    }
  }
  b.rows(first, k + 1, 3);
}

// A compound leaf: a stalk from `base`, then three leaflets, the middle one on a small stalk.
// look: phi (yaw), rise (degrees above level), stalk and len (inches), shape, droop, fold (0 open ..
// 1 closed, as on a new shoot), roll, c0 and c1 (leaflet base and tip colors), stem (stalk color).
function compoundLeaf(leaves, stems, P, base, look) {
  const { phi, len, fold } = look, o = yawDir(phi), e = rad(look.rise);
  // The stalk rises, then bends over a little, and the blade opens nearly level at its end.
  const d0 = V(o.x * Math.cos(e), Math.sin(e), o.z * Math.cos(e)), e1 = e * 0.75, d1 = V(o.x * Math.cos(e1), Math.sin(e1), o.z * Math.cos(e1));
  const mid = base.clone().addScaledVector(d0, look.stalk * 0.55), end = mid.clone().addScaledVector(d1, look.stalk * 0.45);
  end.y = Math.max(end.y, 0.1);
  const r = P.stem_width_in * 0.27 * lerp(0.6, 1, clamp01(look.stalk / 5));
  if (look.stalk > 0.4) tube(stems, [base, mid, end], [r * 1.2, r, r * 0.8], [look.stem, look.stem, look.stem], 3);
  const e2 = lerp(look.blade, 1.25, fold), f = V(o.x * Math.cos(e2), Math.sin(e2), o.z * Math.cos(e2)), s0 = V(-o.z, 0, o.x);
  const n = new THREE.Vector3().crossVectors(s0, f).normalize(); if (n.y < 0) n.negate();
  n.addScaledVector(s0, look.roll).normalize();
  const s = new THREE.Vector3().crossVectors(f, n).normalize();
  const share = look.shape === TERNATE ? 0.98 : P.leaflet_width_share, spread = lerp(1.05, 0.3, fold);
  for (const side of [0, -1, 1]) {
    const v = look.vary * side, a = side * spread * (1 + 0.3 * v), dir = f.clone().multiplyScalar(Math.cos(a)).addScaledVector(s, Math.sin(a)), l = len * (side ? 0.84 * (1 + 0.22 * v) : 1);
    const p = side ? end : end.clone().addScaledVector(f, len * 0.14);
    leaflet(leaves, P, p, dir, n, l, l * share * lerp(1, 0.55, fold) * look.wide, look.droop * (1 + 0.5 * v), look.shape, look.c0, look.c1);
  }
}

// ---- Umbels ----

// One umbel at `at`: thin rays from one point, each with an umbellet of flowers or seeds.
// look: size, ripe (bud color, 0 green .. 1 yellow), open (0..1), fade (flowers brown and gone),
// seed (how big the seeds are), blush and dry (seed colors), left (share of seeds still there), ray (color).
function umbel(b, P, S, rng, at, axis, look, hue) {
  const n = P.umbellets, [e1, e2] = perp(axis), R = P.umbel_radius_in * look.size * lerp(0.5, 1, Math.max(look.open, look.seed));
  const o = V(0, 0, 0), end = V(0, 0, 0), A = V(0, 0, 0), u1 = V(0, 0, 0), u2 = V(0, 0, 0);
  const budC = mix(rgb(P.bud_color), rgb(P.bud_ripe_color), look.ripe);
  for (let i = 0; i < n; i++) {
    const q = Math.sqrt((i + 0.45) / n), az = i * GOLDEN + rng.uniform(-0.16, 0.16), jr = rng.uniform(0.84, 1.14), jy = rng.uniform(-0.06, 0.06), late = rng.uniform(0, 0.3), shade = rng.uniform(0.93, 1.05), turn = rng.uniform(0, TAU), sz = rng.uniform(0.86, 1.1) * lerp(0.82, 1.16, q); // The outer umbellets are larger.
    o.copy(e1).multiplyScalar(Math.cos(az)).addScaledVector(e2, Math.sin(az));
    end.copy(at).addScaledVector(o, R * q * jr).addScaledVector(axis, R * (P.umbel_rise + P.umbel_dome * (1 - q * q) + jy));
    // The ray: two thin strips that cross, wider at the umbel's center.
    const w = P.ray_width_in / 2;
    for (const sd of [new THREE.Vector3().crossVectors(axis, o), axis]) {
      const f = b.count(), up = sd === axis ? 0.3 : 0.9;
      b.vert(at.x - sd.x * w, at.y - sd.y * w, at.z - sd.z * w, o.x, up, o.z, look.ray, SOLID_U, SOLID_V);
      b.vert(at.x + sd.x * w, at.y + sd.y * w, at.z + sd.z * w, o.x, up, o.z, look.ray, SOLID_U, SOLID_V);
      b.vert(end.x + sd.x * w * 0.8, end.y + sd.y * w * 0.8, end.z + sd.z * w * 0.8, o.x, up, o.z, look.ray, SOLID_U, SOLID_V);
      b.tri(f, f + 1, f + 2);
    }
    A.copy(axis).addScaledVector(o, 0.55 * q).normalize();
    u1.crossVectors(A, Math.abs(A.y) > 0.9 ? V(1, 0, 0) : UP).normalize(); u2.crossVectors(A, u1);
    const at2 = (x, y, h) => [end.x + u1.x * x + u2.x * y + A.x * h, end.y + u1.y * x + u2.y * y + A.y * h, end.z + u1.z * x + u2.z * y + A.z * h];

    const flowers = look.fade < 0.35 + late * 1.6;
    if (flowers) {
      const open = ramp(late, late + 0.6, look.open), r = P.umbellet_radius_in * sz * look.size * lerp(P.bud_size, 1, open), h = r * lerp(0.75, 0.55, open);
      const c = scaled(mix(mix(budC, hue.petal, open), rgb(P.flower_deep_color), look.fade * 0.8), shade), deep = mix(mix(budC, hue.deep, open), c, 0.4);
      // The dome of painted flowers.
      const f = b.count(), segs = 7;
      b.vert(...at2(0, 0, h), A.x, A.y + 0.5, A.z, c, CELL / 2, 0.5);
      for (let j = 0; j < segs; j++) {
        const a = turn + (TAU * j) / segs, x = Math.cos(a), y = Math.sin(a), nx = u1.x * x + u2.x * y, ny = u1.y * x + u2.y * y, nz = u1.z * x + u2.z * y;
        b.vert(...at2(x * r, y * r, 0), nx + A.x, ny + A.y + 0.5, nz + A.z, deep, CELL * (0.5 + 0.48 * x), 0.5 + 0.48 * y);
      }
      for (let j = 0; j < segs; j++) b.tri(f, f + 1 + j, f + 1 + ((j + 1) % segs));
      // Raised flowers on small cards that face up and out, so the cluster is a lumpy half ball from the side.
      const m = open > 0 ? P.florets : Math.ceil(P.florets / 2), fs = P.floret_size_in * look.size * lerp(0.8, 1, open) * 0.5;
      for (let j = 0; j < m; j++) {
        const a = turn + (TAU * j) / m + 0.4, e = j % 2 ? 0.95 : 0.45, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), t = b.count();
        // The card's middle, on a half ball just above the dome; X is around it, Y is up along it.
        const cx = ca * se * r, cy = sa * se * r, cz = ce * h * 1.35 + fs * 0.3, nx = u1.x * ca + u2.x * sa, ny = u1.y * ca + u2.y * sa, nz = u1.z * ca + u2.z * sa;
        for (const [X, Y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          b.vert(...at2(cx + (-sa * X - ca * ce * Y) * fs, cy + (ca * X - sa * ce * Y) * fs, cz + se * Y * fs), nx * se + A.x, ny * se + A.y + 0.4, nz * se + A.z, Y > 0 ? c : mix(c, deep, 0.7), SOLID_U + X * 0.058, 0.125 + Y * 0.118);
        }
        b.tri(t, t + 1, t + 2); b.tri(t + 1, t + 3, t + 2);
      }
      continue;
    }
    // Seeds: a painted ring of small stalks and ovals, and a few modeled ovals that point up and out.
    const grow = look.seed, green = mix(rgb(P.seed_young_color), rgb(P.seed_color), grow), c = scaled(mix(mix(green, rgb(P.seed_blush_color), look.blush * hue.red), rgb(P.seed_dry_color), look.dry), shade);
    const r = P.umbellet_radius_in * sz * look.size * lerp(0.8, 1.05, grow), segs = 6, keep = rng.next();
    if (keep < look.left * 1.6) {
      const f = b.count(), pc = mix(c, look.ray, 0.35);
      b.vert(...at2(0, 0, 0), A.x, A.y + 0.4, A.z, pc, CELL * 1.5, 0.5);
      for (let j = 0; j < segs; j++) {
        const a = turn + (TAU * j) / segs, x = Math.cos(a), y = Math.sin(a);
        b.vert(...at2(x * r, y * r, r * 0.5), A.x, A.y + 0.4, A.z, pc, CELL * (1.5 + 0.48 * x), 0.5 + 0.48 * y);
      }
      for (let j = 0; j < segs; j++) b.tri(f, f + 1 + j, f + 1 + ((j + 1) % segs));
    }
    const L = P.seed_length_in * look.size * lerp(0.55, 1, grow), hw = L * 0.27;
    for (let j = 0; j < P.seeds_per_umbellet; j++) {
      const a = turn + (TAU * j) / P.seeds_per_umbellet + rng.uniform(-0.25, 0.25), up = j ? rng.uniform(0.5, 1.1) : 3, far = r * (j ? rng.uniform(0.5, 0.75) : 0.3), stays = rng.next(), sh = rng.uniform(0.85, 1.15);
      if (stays > look.left) continue;
      const x = Math.cos(a), y = Math.sin(a), k = 1 / Math.hypot(1, up), t = b.count(), sc = scaled(c, sh);
      const pt = (d, side, lift, col) => { // d: along the seed; side and lift: across it.
        const l = far + d, X = x * l * k - y * side - x * up * k * lift, Y = y * l * k + x * side - y * up * k * lift, Z = l * up * k + lift * k;
        const nx = -y * side - x * up * k * lift, ny = x * side - y * up * k * lift, nz = lift * k, q = 1 / hw;
        b.vert(...at2(X, Y, Z), (u1.x * nx + u2.x * ny + A.x * nz) * q, (u1.y * nx + u2.y * ny + A.y * nz) * q + 0.4, (u1.z * nx + u2.z * ny + A.z * nz) * q, col, SOLID_U, SOLID_V);
      };
      pt(0, 0, 0, sc); pt(L * 0.45, hw, -hw * 0.5, sc); pt(L * 0.45, -hw, -hw * 0.5, sc); pt(L * 0.45, 0, hw, scaled(sc, 1.2)); pt(L, 0, 0, sc);
      for (const [i0, i1] of [[1, 3], [3, 2], [2, 1]]) { b.tri(t, t + i0, t + i1); b.tri(t + i0, t + 4, t + i1); }
    }
  }
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.3, oldStems: false, oldStemCount: null, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lo, hi), R = bell(prng, spread.min, spread.max) / 2, redness = prng.next(), tone = prng.uniform(-1, 1), turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU), lush = prng.next();
  const hue = { petal: scaled(rgb(P.flower_color), 1), deep: mix(rgb(P.flower_deep_color), rgb(P.flower_color), 0.25 + 0.2 * tone), red: lerp(0.7, 1, redness) };
  const leaves = builder(4500), stems = builder(2600), bloom = builder(13000), heads = [];

  const lg = st.leafGrow, grow = ease(lg);
  // The calendar can put a plant's first flowers before its leaves are out. The flowers then wait.
  const cap = lg >= 1 ? 9 : lg < 0.45 ? 0 : 1 + ((lg - 0.45) / 0.55) * 1.6;
  const phase = st.dead ? 5 : Math.min(st.head, cap);
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush * 0.6), darkC = rgb(P.leaf_color_2), youngC = rgb(P.young_leaf_color), shootC = rgb(P.shoot_leaf_color), deadC = rgb(S.dead_leaf_color);
  const basalFall = S.fall_basal_colors.map(rgb), stemFall = S.fall_stem_colors.map(rgb);
  // The color of a leaf. young: 1 a new leaf, 0 full grown. turn: fall color. brown: dead.
  const leafColor = (young, turn, pick, colors, brown, shade) => {
    const to = colors[Math.floor(pick * colors.length)];
    const base = mix(mix(mix(greenC, darkC, pick * 0.7), youngC, young * 1.4), shootC, ramp(0.2, 0.8, young) * lerp(0.75, 1, redness));
    return [mix(mix(base, to, Math.pow(turn, 1.5)), deadC, brown), mix(mix(mix(base, youngC, 0.15), to, Math.pow(turn, 0.7)), deadC, brown * 1.2)].map((c) => scaled(c, shade));
  };
  const stalkRed = lerp(0.1, 0.75, redness);

  // ---- The mound of basal leaves ----
  // decay: null for this year's leaves, 0..1 for last year's dead ones as they rot away in spring.
  function mound(maturity, growth, turn, dead, decay = 0) {
    const m = ramp(0.25, 1, maturity), n = Math.round(lerp(S.seedling_leaves, P.basal_leaves, Math.pow(m, 1.3))), size = lerp(S.young_leaf_size, 1, m), g = ease(growth);
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), rank = (i + 0.5) / P.basal_leaves; // 0 in the middle, 1 at the edge.
      // Half of the leaves stay low, on short stalks, and hide the bases of the others.
      const low = i % 2 === 0 && i > 3, phi = turned + i * GOLDEN + rng.uniform(-0.4, 0.4), r = R * P.crown_share * Math.sqrt(rank) * rng.uniform(0.7, 1.1) * lerp(0.3, 1, m) * (low ? 1.25 : 1);
      const stalk0 = lerp(...P.basal_petiole_in, rng.next()) * clamp01(plantH / 24 + 0.15) * (low ? lerp(0.15, 0.5, (i * 0.618034) % 1) : 1), rise0 = low ? rng.uniform(15, 60) : lerp(P.basal_rise_deg[1], P.basal_rise_deg[0], Math.sqrt(rank)) + rng.uniform(-12, 12);
      const len0 = rng.uniform(...P.leaflet_length_in), roll = rng.uniform(-0.25, 0.25), blade = rng.uniform(-0.55, 0.3), droop = rng.uniform(0.15, 0.6), shade = rng.uniform(0.82, 1.12), when = rng.next(), pick = rng.next(), keep = rng.next(), order = rng.next() * 0.3, vary = rng.uniform(-1, 1), slim = rng.uniform(0.72, 1.12);
      if (dead && keep > S.dead_leaf_keep * (1 - decay)) continue;
      const own = dead ? 1 : clamp01((g * 1.3 - order)); // Leaves come up one after the other.
      if (own <= 0.02) continue;
      const t = ramp(when * 0.4, when * 0.4 + 0.25, turn), wilt = dead ? 1 : ramp(0.7, 1.05, turn) * (0.4 + 0.6 * pick);
      if (!dead && ramp(0.75, 1, turn) * (1 - S.dead_leaf_keep) > 1 - keep + 0.0001 && keep > S.dead_leaf_keep) continue;
      const [c0, c1] = leafColor(1 - own, t, pick, basalFall, wilt, shade), young = 1 - own;
      const stem = mix(mix(rgb(P.stem_color_base), rgb(P.stem_red_color), Math.max(stalkRed * 0.8, young)), deadC, wilt);
      compoundLeaf(leaves, stems, P, V(Math.cos(phi) * r, 0, Math.sin(phi) * r), {
        phi, rise: lerp(lerp(85, rise0, own), 6, wilt), stalk: stalk0 * size * lerp(0.16, 1, own) * lerp(1, 0.8, wilt), len: len0 * size * lerp(0.3, 1, own) * (1.12) * lerp(1, 0.75, wilt),
        shape: size > 0.6 && i % 3 ? TERNATE : SINGLE, droop: lerp(droop, 0.9, wilt * 0.5), fold: Math.max(young * 0.9, wilt * 0.25), roll: roll * (1 + 2 * wilt), blade: lerp(blade, 0, wilt), wide: slim * lerp(1, 0.7, wilt), vary, c0, c1, stem,
      });
    }
  }

  // ---- Flowering stems ----
  // when: 'now' is this year's stem; 'old' is last year's, from January until it rots away in spring.
  // The dead stem of December and the old stem of January use the same values, so nothing jumps.
  function stem(i, when, firstTime) {
    const rng = makeRng(seed * 101 + i), old = when === 'old', dead = old || st.dead ? 1 : 0, decay = old ? st.oldDecay : 0, turn = dead ? 1 : st.fall;
    const share = Math.sqrt((i + 0.4) / P.stems), r = R * P.crown_share * share, yaw = turned + 1 + i * GOLDEN + rng.uniform(-0.9, 0.9);
    const full = THREE.MathUtils.clamp(plantH * rng.uniform(...P.stem_height_share) * lerp(1.03, 0.9, share), lo * 0.8, hi) * (firstTime ? S.first_bloom_height : 1);
    const br0 = makeRng(seed * 811 + i), bend = rad(br0.uniform(-1, 1) * P.stem_bend_deg), wide = br0.next() < P.far_lean_share ? P.far_lean_deg : 0;
    const lean0 = rng.uniform(...P.stem_lean_deg) + wide, sway = rng.uniform(-1, 1), falls = rng.next(), red = clamp01(stalkRed + rng.uniform(-0.2, 0.2));
    if (decay > 0.05 + 0.4 * falls) return; // The old stems rot away one by one.
    const g = dead ? 1 : grow * lerp(0.5, 1, phase >= 2 ? 1 : ease(st.stemGrow));
    const h = full * g;
    if (h < 0.8) return;
    const lean = rad(lerp(lean0 + share * P.edge_lean_deg + dead * decay * lerp(...S.old_stem_lean_deg, falls), 84, ramp(0.05, 0.45, decay) * falls));
    const out = yawDir(yaw), side = V(-out.z, 0, out.x), k = P.stem_segments, pts = [V(out.x * r, 0, out.z * r)];
    for (let j = 1; j <= k; j++) {
      const s = j / k, a = lean * lerp(1.6, 0.4, s) + bend * (s - 0.35) * 2 * (1 - decay); // Stems lean out at the base, and then turn up or bend over.
      pts.push(pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (sway * P.stem_sway_in * Math.cos(Math.PI * s * 1.3) * g) / k).addScaledVector(yawDir(windward), (Math.sin(rad(P.windward_deg)) * 2 * s * h) / k).addScaledVector(UP, (Math.cos(a) * h) / k));
      pts[j].y = Math.max(pts[j].y, 0.12);
    }
    const deadS = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), decay), redS = rgb(P.stem_red_color);
    // Red climbs the stem as the seeds ripen, and the whole stem is red in fall.
    const blush = Math.max(ramp(3.7, 4.5, phase) * 0.8 * hue.red, ramp(0, 0.4, turn));
    const tint = (base, amount) => mix(mix(mix(base, redS, amount), rgb(S.fall_stem_red_color), blush), deadS, dead ? 1 : ramp(0.65, 1, turn) * 0.8);
    const cb = tint(rgb(P.stem_color_base), red), ct = tint(rgb(P.stem_color_top), red * 0.35), w = (P.stem_width_in / 2) * lerp(0.55, 1, clamp01(h / 20));
    tube(stems, pts, pts.map((_, j) => w * lerp(1.15, 0.7, j / k)), pts.map((_, j) => mix(cb, ct, (j / k) * 1.3)), 5);

    // A leaf at each node. The upper two nodes also carry a branch. On a young stem the nodes sit closer
    // to the tip, so leaves cover it.
    const phi0 = rng.uniform(0, TAU);
    const leafAt = (at, phi, size, u, lr) => {
      const len0 = lr.uniform(...P.leaflet_length_in), rise = lr.uniform(20, 48), roll = lr.uniform(-0.3, 0.3), blade = lr.uniform(-0.75, 0.2), droop = lr.uniform(0.1, 0.55), shade = lr.uniform(0.84, 1.14), whenR = lr.next(), pick = lr.next(), keep = lr.next(), vary = lr.uniform(-1, 1), slim = lr.uniform(0.68, 1.05);
      if (dead ? keep > S.dead_leaf_keep * 0.5 * (1 - decay) : keep > S.dead_leaf_keep * 0.5 && keep * 0.9 + 0.1 > 1 - ramp(0.7, 1, turn) * 0.95) return;
      const own = dead ? 1 : clamp01(g * 1.7 - u * 0.4), t = Math.max(ramp(whenR * 0.35, whenR * 0.35 + 0.22, turn), ramp(3.7, 4.7, phase) * S.summer_blush * hue.red * (dead ? 0 : 1)), wilt = dead ? 1 : ramp(0.7, 1.05, turn) * (0.4 + 0.6 * pick);
      const [c0, c1] = leafColor(1 - own, t, pick, stemFall, wilt, shade);
      compoundLeaf(leaves, stems, P, at, { phi, rise: lerp(lerp(75, rise, own), -35, wilt * 0.8), stalk: lerp(3.6, 0.6, u) * size * own, len: len0 * size * lerp(0.35, 1, own) * lerp(1, 0.7, wilt), shape: u < 0.42 ? TERNATE : SINGLE,
        droop: lerp(droop, 1.1, wilt), fold: Math.max((1 - own) * 0.8, wilt * 0.4), roll: roll * (1 + wilt), blade: lerp(blade, -0.7, wilt), wide: slim * lerp(1, 0.6, wilt), vary, c0, c1, stem: mix(cb, ct, 0.5) });
    };
    const reach = dead ? 1 : Math.max(ramp(0.25, 1, st.stemGrow), ramp(1.9, 2, phase));
    const top = (end, axis, q, lag, size) => {
      const p = phase - 2 - lag;
      umbel(bloom, P, S, makeRng(seed * 601 + i * 11 + q), end, axis, {
        size: size * lerp(0.55, 1, Math.max(reach * 0.6, ramp(-0.3, 0.2, p))),
        ripe: phase < 2 ? ramp(0.55, 1, st.stemGrow) * lerp(1, 0.3, lag * 3) : 1, open: ramp(-0.3, 0, p), fade: ramp(0.5, 1.05, p),
        seed: ramp(0.7, 2, p), blush: ramp(3.4, 4.1, phase), dry: dead ? 1 : ramp(4.55, 5, phase), left: lerp(1, S.winter_seed_keep, ramp(4.6, 5, phase)) * (1 - decay),
        ray: tint(rgb(P.ray_color), 0),
      }, hue);
      heads.push(end.clone().addScaledVector(axis, P.umbel_radius_in * 0.6));
    };
    P.nodes.forEach((f, q) => {
      if (firstTime && q === 1) return;
      const nr = makeRng(seed * 503 + i * 11 + q), [at, d] = along(pts, lerp(Math.min(1, f * 1.34), f, reach)), phi = phi0 + q * 2.5 + nr.uniform(-0.4, 0.4);
      leafAt(at, phi, lerp(1.25, 0.95, q / P.nodes.length), f * 0.8, nr);
      if (!P.branch_nodes.includes(q)) return;
      const br = makeRng(seed * 701 + i * 11 + q), yes = br.next(), len = full * br.uniform(...P.branch_length_share), a = rad(br.uniform(...P.branch_out_deg)), lag = br.uniform(...P.umbel_lag), vig = br.uniform(0.74, 0.95), turnY = br.uniform(-0.4, 0.4);
      if (yes > P.branch_chance * (firstTime ? 0.6 : 1) || phase < 1) return;
      const o = yawDir(phi + turnY), l = len * lerp(0.2, 1, reach), bp = [at];
      for (let j = 1; j <= 3; j++) {
        const s = a * lerp(1.2, 0.35, j / 3);
        bp.push(bp[j - 1].clone().addScaledVector(d, (Math.cos(s) * l) / 3).addScaledVector(o, (Math.sin(s) * l) / 3));
        bp[j].y = Math.max(bp[j].y, 0.12);
      }
      tube(stems, bp, [w * 0.75, w * 0.65, w * 0.6, w * 0.55], [ct, ct, ct, ct], 4);
      for (const s of [-1, 1]) leafAt(bp[s < 0 ? 1 : 2], phi + turnY + s * br.uniform(0.8, 1.7), 0.7, 0.8, br);
      const [end, dir] = along(bp, 1);
      top(end, dir.lerp(UP, dead ? 0 : 0.45).normalize(), q, lag, vig);
    });
    if (phase >= 1) { const [end, dir] = along(pts, 1); top(end, dir.lerp(UP, dead ? 0 : 0.4).normalize(), 9, rng.uniform(0, 0.12), rng.uniform(0.95, 1.1)); }
  }

  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20, last = step(st.lastMaturity);
  const clump = (year, when) => { for (let i = 0; i < stemCount(S.first_bloom_stems, P.stems, year); i++) stem(i, when, year === 1); };
  if (st.dead) mound(lg > 0 ? step(st.maturity) : last, 1, 1, true);
  else if (lg > 0) mound(step(st.maturity), lg, st.fall, false);
  if (st.oldLeaves) mound(last, 1, 1, true, st.oldDecay);
  if (lg > 0) clump(st.bloomYear, 'now');
  if (st.oldStems) clump(st.oldBloomYear, 'old');

  // The close view looks at the first head, from the front right: put the nearest one first.
  heads.sort((a, b) => b.x * 0.5 + b.z * 0.9 - a.x * 0.5 - a.z * 0.9);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads };
}
