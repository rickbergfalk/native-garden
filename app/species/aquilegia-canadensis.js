// Aquilegia canadensis (wild columbine): a low, airy mound of blue-green leaves with rounded, lobed
// leaflets in threes. In late spring thin, branched, dark red stems rise above it, and red and yellow
// flowers hang from arching stalks: five upright red spurs with a knob at the tip, red sepals, yellow
// petal mouths, and a bundle of yellow stamens below. After bloom each stalk turns up and carries five
// upright, beaked pods, which dry to tan and open. The low leaves stay green late.
// aquilegia-formosa.js uses this code too. Its look file sets the optional values, which are marked "optional" below;
// without them this file draws the wild columbine.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials: leaves,
// stems, and "bloom" (flowers and pods). Each has one builder, so a plant needs no merge. The flowers
// are larger than life, so the red and yellow drops read at yard distance.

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

// Two leaflets side by side, base at v = 0: a wedge that opens to three rounded lobes, each with
// shallow scallops. Shape 0 (u 0..0.5) has shallow lobes, shape 1 (u 0.5..1) deep ones.
// Light gray, so the vertex color sets the real color.
function leafTexture() {
  const S = 512, w = S / 2, c = document.createElement('canvas'), rng = makeRng(71);
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  for (const which of [0, 1]) {
    const at = (x, y) => [w * (which + 0.5 + x), S * y]; // x: -0.5..0.5, y: 0 at the base, 1 at the tip.
    // [angle, length, half width, shade]: the side lobes first, then the middle one over them.
    const lobes = which ? [[-0.86, 0.74, 0.17, 176], [0.86, 0.74, 0.17, 182], [0, 0.94, 0.19, 212]] : [[-0.72, 0.78, 0.2, 180], [0.72, 0.78, 0.2, 186], [0, 0.93, 0.23, 210]];
    for (const [a, len, half, shade] of lobes) {
      const p = (s, o) => at(Math.sin(a) * len * s * 0.72 + Math.cos(a) * o, Math.cos(a) * len * s - Math.sin(a) * o * 1.2);
      g.beginPath(); g.moveTo(...p(0, 0));
      g.quadraticCurveTo(...p(0.42, -half * 0.55), ...p(0.68, -half));
      // Three scallops around the end of the lobe.
      g.quadraticCurveTo(...p(0.96, -half * 1.5), ...p(0.88, -half * 0.42));
      g.quadraticCurveTo(...p(1.18, 0), ...p(0.88, half * 0.42));
      g.quadraticCurveTo(...p(0.96, half * 1.5), ...p(0.68, half));
      g.quadraticCurveTo(...p(0.42, half * 0.55), ...p(0, 0));
      g.closePath(); g.fillStyle = gray(shade); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 4; g.stroke();
      for (const o of [-0.55, 0, 0.55]) { // Veins fan out from the base.
        g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = o ? 2 : 3.5;
        g.beginPath(); g.moveTo(...p(0.05, 0)); g.quadraticCurveTo(...p(0.5, o * half * 0.4), ...p(0.88, o * half)); g.stroke();
      }
    }
  }
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${rng.uniform(0.03, 0.1)})`; g.fillRect(rng.uniform(0, S), rng.uniform(0, S), 4, 4); }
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
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.1 + vec3( 0.1, 0.12, 0.12 ), ${f3(G.under_pale)} );`)
      // The leaf normals lean up (see leaflet), so both faces of a leaf use the same one.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(f3(G.through), f3(G.sky)));
  };
  const key = `aquilegia-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Flowers and pods: plain vertex colors. Artistic license (P.bloom_glow): through and sky add light
// that passes through the thin petals, so the red does not go dark on the shaded side.
function bloomMaterial(P) {
  const G = P.bloom_glow;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= ${f3(G.albedo)};`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(f3(G.through), f3(G.sky)));
  };
  const key = `aquilegia-bloom|${[G.albedo, G.through, G.sky].map(f3).join(',')}`;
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
// droop: how far it bends down along its length. shape: 0 or 1, the leaflet in the texture.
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

// Three leaflets at `at`, the middle one along f. n: the upper side.
// look: len, fold (0 open .. 1 closed, as on a new shoot), droop, wide, c0, c1, shape.
function ternate(leaves, P, at, f, n, look) {
  const s = new THREE.Vector3().crossVectors(f, n).normalize(), spread = lerp(1.45, 0.35, look.fold);
  for (const side of [0, -1, 1]) {
    const a = side * spread, dir = f.clone().multiplyScalar(Math.cos(a)).addScaledVector(s, Math.sin(a)), l = look.len * (side ? 0.92 : 1);
    if (look.fold) dir.addScaledVector(n, look.fold * 0.5).normalize();
    leaflet(leaves, P, at.clone().addScaledVector(dir, look.len * 0.08), dir, n, l, l * P.leaflet_width_share * look.wide * lerp(1, 0.6, look.fold), look.droop, side ? look.shape : 1 - look.shape, look.c0, look.c1);
  }
}

// A leaf: a stalk from `base`, then either one group of three leaflets, or (arm > 0) three groups on
// their own small stalks. look: phi (yaw), rise (degrees above level), stalk and arm (inches), blade
// (the blade's tilt, radians), roll, stem (stalk color), and the values for ternate().
function compoundLeaf(leaves, stems, P, base, look) {
  const { phi, fold } = look, o = yawDir(phi), e = rad(look.rise);
  const d0 = V(o.x * Math.cos(e), Math.sin(e), o.z * Math.cos(e)), e1 = e * 0.7, d1 = V(o.x * Math.cos(e1), Math.sin(e1), o.z * Math.cos(e1));
  const mid = base.clone().addScaledVector(d0, look.stalk * 0.55), end = mid.clone().addScaledVector(d1, look.stalk * 0.45);
  end.y = Math.max(end.y, 0.12); mid.y = Math.max(mid.y, 0.1);
  const r = P.stem_width_in * 0.3;
  if (look.stalk > 0.3) tube(stems, [base, mid, end], [r * 1.2, r, r * 0.8], [look.stem, look.stem, look.stem], 3);
  const e2 = lerp(look.blade, 1.2, fold), f = V(o.x * Math.cos(e2), Math.sin(e2), o.z * Math.cos(e2)), s0 = V(-o.z, 0, o.x);
  const n = new THREE.Vector3().crossVectors(s0, f).normalize(); if (n.y < 0) n.negate();
  n.addScaledVector(s0, look.roll).normalize();
  const s = new THREE.Vector3().crossVectors(f, n).normalize();
  if (!look.arm) { ternate(leaves, P, end, f, n, look); return; }
  for (const side of [0, -1, 1]) {
    const a = side * lerp(1.2, 0.3, fold), dir = f.clone().multiplyScalar(Math.cos(a)).addScaledVector(s, Math.sin(a)).addScaledVector(n, 0.15).normalize();
    const at = end.clone().addScaledVector(dir, look.arm * (side ? 0.85 : 1.1));
    at.y = Math.max(at.y, 0.12);
    tube(stems, [end, at], [r * 0.8, r * 0.6], [look.stem, look.stem], 3);
    ternate(leaves, P, at, dir, n, { ...look, shape: side ? look.shape : 1 - look.shape });
  }
}

// ---- Flowers and pods ----

// The flower's shape: rows along its axis, as shares of flower_length_in. t runs from the stalk (0)
// down to the stamens; the spurs point back up past the stalk (t < 0).
// Each spur: [t, distance from the axis, half width].
const SPUR = [[-0.44, 0.125, 0.026], [-0.375, 0.125, 0.013], [-0.1, 0.105, 0.042], [0.08, 0.095, 0.066], [0.17, 0.092, 0.073], [0.3, 0.1, 0.08]];
// P.spur_rows and P.spur_bud_rows (optional) give another shape: 5 rows or 6, the tip first and the yellow mouth last.
const SPUR_BUD = [[-0.23, 0.05, 0.022], [-0.18, 0.052, 0.014], [-0.06, 0.06, 0.03], [0.08, 0.06, 0.045], [0.14, 0.055, 0.042], [0.22, 0.04, 0.03]];

// One flower that hangs from `at` along the unit axis A.
// look: size, open (0 bud .. 1 open), ripe (bud color: 0 green .. 1 red), fade (0..1 withers).
function flower(b, P, rng, at, A, look) {
  const L = P.flower_length_in * look.size, W = L * P.flower_width, [e1, e2] = perp(A), { open, fade } = look;
  const turn = rng.uniform(0, TAU), shade = rng.uniform(0.9, 1.1), pale = rng.uniform(0, 0.12), deep = rng.uniform(0, 0.45), flare = rng.uniform(-0.05, 0.09) * open; // Some flowers are coral, some crimson, and some open wider.
  const spent = rgb(P.spent_color), green = rgb(P.bud_color);
  const col = (hex) => scaled(mix(mix(green, mix(rgb(hex), [1, 0.6, 0.45], pale), look.ripe), spent, fade * 0.8), shade);
  const tipC = col(P.spur_tip_color), red = mix(col(P.spur_color), tipC, deep), sep = mix(col(P.sepal_color), tipC, deep * 0.8), yel = mix(mix(red, rgb(P.petal_color), lerp(0.2, 1, open)), spent, fade * 0.7);
  const spur = P.spur_rows ?? SPUR, spurBud = P.spur_bud_rows ?? SPUR_BUD;
  const rows = [tipC, tipC, red, mix(red, yel, 0.12), mix(red, yel, 0.85), yel];
  if (spur.length === 5) rows.splice(3, 1);
  // A point at t along the axis, r out from it at the azimuth's unit (x, y), and q to the side.
  const vert = (t, r, q, x, y, nr, nq, nt, c) => {
    const X = x * r - y * q, Y = y * r + x * q, NX = x * nr - y * nq, NY = y * nr + x * nq;
    return b.vert(at.x + (e1.x * X + e2.x * Y) * W + A.x * t * L, at.y + (e1.y * X + e2.y * Y) * W + A.y * t * L, at.z + (e1.z * X + e2.z * Y) * W + A.z * t * L,
      e1.x * NX + e2.x * NY + A.x * nt, e1.y * NX + e2.y * NY + A.y * nt, e1.z * NX + e2.z * NY + A.z * nt, c, 0, 0);
  };
  const sides = P.spur_sides;
  for (let k = 0; k < 5; k++) {
    const a = turn + (TAU * k) / 5, x = Math.cos(a), y = Math.sin(a), first = b.count(), splay = rng.uniform(-0.01, 0.045) * open + flare * 0.5;
    spur.forEach(([t1, r1, w1], j) => {
      const [t0, r0, w0] = spurBud[j], t = lerp(t0, t1, open), r = lerp(r0, r1, open) + splay * Math.max(0, -t) * 2.2, w = lerp(w0, w1, open) * (1 - 0.3 * fade);
      for (let i = 0; i < sides; i++) {
        const q = (TAU * (i + 0.5)) / sides, cq = Math.cos(q), sq = Math.sin(q);
        vert(t + (j === spur.length - 1 ? cq * 0.03 : 0), r + cq * w, sq * w, x, y, cq, sq, 0, rows[j]);
      }
    });
    b.rows(first, spur.length, sides, true);
    // A sepal between two spurs: a broad, pointed blade that spreads out and down. sepal_out, sepal_end and sepal_half_width (optional):
    // how far its tip is from the axis, how far down, and how wide it is.
    const as = a + TAU / 10, sx = Math.cos(as), sy = Math.sin(as), out = lerp(0.06, rng.uniform(...(P.sepal_out ?? [0.28, 0.38])) + flare, open), end = lerp(0.3, rng.uniform(...(P.sepal_end ?? [0.17, 0.29])), open), wide = lerp(0.055, P.sepal_half_width ?? 0.112, open) * (1 - 0.4 * fade);
    const c1 = mix(sep, tipC, 0.25), f = vert(0, 0.04, 0, sx, sy, 0.8, 0, -0.5, c1), mt = end * 0.52, mr = lerp(0.09, out * 0.62, open);
    vert(mt, mr, -wide, sx, sy, 0.8, -0.4, -0.3, sep); vert(mt - 0.02, mr + 0.02, 0, sx, sy, 0.9, 0, -0.3, scaled(sep, 1.08)); vert(mt, mr, wide, sx, sy, 0.8, 0.4, -0.3, sep);
    vert(end, out, 0, sx, sy, 0.8, 0, -0.4, mix(sep, yel, 0.12));
    b.tri(f, f + 1, f + 2); b.tri(f, f + 2, f + 3); b.tri(f + 1, f + 4, f + 2); b.tri(f + 2, f + 4, f + 3);
  }
  // The stamens: a bundle that hangs below the mouth, each with a small anther at its end. stamen_ends (optional): how far down the
  // inner and the outer ones reach. stamen_half_width (optional).
  if (open < 0.5) return;
  const st = mix(rgb(P.stamen_color), spent, fade * 0.6), n = P.stamens;
  for (let k = 0; k < n; k++) {
    const a = turn + k * GOLDEN, x = Math.cos(a), y = Math.sin(a), far = Math.sqrt((k + 0.3) / n), t1 = lerp(...(P.stamen_ends ?? [0.65, 0.53]), far) + rng.uniform(-0.03, 0.03), r1 = far * 0.075, w = P.stamen_half_width ?? 0.014;
    const f = vert(0.16, 0.012, -w, x, y, 1, 0, 0, yel); vert(0.16, 0.012, w, x, y, 1, 0, 0, yel);
    vert(t1 - 0.04, r1, -w, x, y, 1, 0, 0, st); vert(t1 - 0.04, r1, w, x, y, 1, 0, 0, st);
    vert(t1 - 0.02, r1, -w * 2.1, x, y, 1, 0, 0, st); vert(t1 - 0.02, r1, w * 2.1, x, y, 1, 0, 0, st); vert(t1 + 0.012, r1, 0, x, y, 1, 0, 0, scaled(st, 0.85));
    b.tri(f, f + 1, f + 2); b.tri(f + 1, f + 3, f + 2); b.tri(f + 2, f + 3, f + 4); b.tri(f + 3, f + 5, f + 4); b.tri(f + 4, f + 5, f + 6);
  }
}

// Five pods side by side, each with a thin beak, that stand up along the axis A.
// look: size, grow (0..1), dry (0 green .. 1 tan), split (0 closed .. 1 open).
function pods(b, P, rng, at, A, look) {
  const { grow, dry, split } = look, L = P.pod_length_in * look.size * lerp(0.35, 1, grow), B = P.pod_beak_in * look.size, [e1, e2] = perp(A), turn = rng.uniform(0, TAU), shade = rng.uniform(0.88, 1.1);
  const c = scaled(mix(rgb(P.pod_color), rgb(P.pod_dry_color), dry), shade), inside = mix(scaled(c, 0.75), rgb(P.pod_inside_color), split), beak = mix(scaled(c, 0.9), rgb(P.pod_dry_color), 0.4);
  // [height, distance from the axis, half width]
  const w = L * lerp(0.08, 0.1, grow), rows = [[0, 0.03 * L, w * 0.5], [L * 0.35, w * 1.05, w], [L * 0.75, w * 1.15 + split * L * 0.08, w * 0.95], [L, w * 1.05 + split * L * 0.24, w * 0.35]];
  for (let k = 0; k < 5; k++) {
    const a = turn + (TAU * k) / 5, x = Math.cos(a), y = Math.sin(a), ox = e1.x * x + e2.x * y, oy = e1.y * x + e2.y * y, oz = e1.z * x + e2.z * y, qx = e2.x * x - e1.x * y, qy = e2.y * x - e1.y * y, qz = e2.z * x - e1.z * y;
    const put = (h, r, q, nr, nq, col) => b.vert(at.x + A.x * h + ox * r + qx * q, at.y + A.y * h + oy * r + qy * q, at.z + A.z * h + oz * r + qz * q, ox * nr + qx * nq, oy * nr + qy * nq + 0.15, oz * nr + qz * nq, col, 0, 0);
    const first = b.count();
    // Three sides: the outer ridge and two flanks. The slit on the inner side opens when the pod is dry.
    rows.forEach(([h, r, hw], j) => {
      put(h, r + hw, 0, 1, 0, scaled(c, 1.12)); put(h, r - hw * 0.35, hw, 0.2, 1, c); put(h, r - hw * (0.8 - split * 0.5), 0, -1, 0, j ? inside : c); put(h, r - hw * 0.35, -hw, 0.2, -1, c);
    });
    b.rows(first, rows.length, 4, true);
    const r = rows[3][1], hw = L * 0.022, bend = lerp(0.35, 0.8, split) + rng.uniform(-0.1, 0.25), f = put(L * 0.97, r, -hw * 2, 1, 0, beak); put(L * 0.97, r, hw * 2, 1, 0, beak);
    put(L + B * 0.55, r + B * bend * 0.3, -hw, 1, 0, beak); put(L + B * 0.55, r + B * bend * 0.3, hw, 1, 0, beak); put(L + B * 0.95, r + B * bend, 0, 1, 0, beak);
    b.tri(f, f + 1, f + 2); b.tri(f + 1, f + 3, f + 2); b.tri(f + 2, f + 3, f + 4);
  }
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldStemCount: null, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lo, hi), R = bell(prng, spread.min, spread.max) / 2, redness = prng.next(), turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU), lush = prng.next();
  const leaves = builder(4500), stems = builder(3500), bloom = builder(9000), heads = [];

  const lg = st.leafGrow;
  // The flowers' own clock: -0.6 the first small buds, 0 the first flowers open, 1 the last ones fade,
  // 2 all pods are full size, 3 all are dry and open. The calendar can put a plant's first flowers
  // before its leaves are out. The flowers then wait.
  const clock = st.dead ? 3 : Math.min(st.head >= 2 ? st.head - 2 : st.head >= 1 ? lerp(-0.6, 0, ramp(0.5, 1, st.stemGrow)) : -9, lg >= 1 ? 9 : lerp(-0.7, 0.3, ramp(0.5, 1, lg)));
  const wear = st.dead ? 1 : ramp(1.6, 3, clock); // After midsummer the flowering stems dry from the pods down.
  const greens = [mix(rgb(P.leaf_colors[0]), rgb(P.leaf_colors[1]), lush), ...P.leaf_colors.slice(1).map(rgb)], purpleC = rgb(P.leaf_center_color), youngC = rgb(P.young_leaf_color), shootC = rgb(P.shoot_leaf_color), deadC = rgb(S.dead_leaf_color), wornC = rgb(S.worn_leaf_color);
  const fallC = S.fall_leaf_colors.map(rgb);
  const redS = rgb(P.stem_red_color), deadS = rgb(S.dead_stem_color);

  // ---- The mound of low leaves ----
  // decay: null for this year's leaves, 0..1 for the winter leaves as they wither in spring.
  function mound(maturity, growth, turn, winter, decay = 0) {
    const m = ramp(0.25, 1, maturity), n = Math.round(lerp(S.seedling_leaves, P.basal_leaves, Math.pow(m, 1.2))), size = lerp(S.young_leaf_size, 1, m), g = ease(growth);
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), rank = (i + 0.5) / P.basal_leaves; // 0 in the middle, 1 at the edge.
      // The inner leaves lean any way, so they fill the middle.
      const low = i % 3 === 1, at = turned + i * GOLDEN + rng.uniform(-0.4, 0.4), phi = at + (rank < 0.4 ? rng.uniform(-2, 2) : 0), r = R * P.crown_share * Math.sqrt(rank) * lerp(0.3, 1, m);
      const stalk0 = lerp(...P.basal_petiole_in, rng.next()) * (0.55 + (0.45 * plantH) / 24) * lerp(0.65, 1, rank) * (low ? 0.4 : 1), rise0 = low ? rng.uniform(15, 50) : lerp(P.basal_rise_deg[1], P.basal_rise_deg[0], Math.sqrt(rank)) + rng.uniform(-14, 14); // One in three stays low and hides the base.
      const len0 = rng.uniform(...P.leaflet_length_in), arm0 = rng.uniform(...P.leaf_arm_in), roll = rng.uniform(-0.45, 0.45), blade = rng.uniform(-1, 0.3), droop = rng.uniform(0.15, 0.8), shade = rng.uniform(0.76, 1.18) * lerp(0.86, 1.05, rank), when = rng.next(), pick = rng.next(), keep = rng.next(), order = rng.next() * 0.3;
      // Some low leaves stay through winter, flat on the ground. The others die by the end of fall.
      const stays = keep < S.winter_leaf_keep;
      if (winter && (!stays || keep < S.winter_leaf_keep * decay)) continue;
      const own = winter ? 1 : clamp01(g * 1.3 - order); // Leaves come up one after the other.
      if (own <= 0.02) continue;
      const lie = winter ? 1 : ramp(0.55 + 0.25 * when, 1, turn), wilt = winter ? decay * 0.8 : stays ? 0 : lie;
      if (!winter && !stays && turn > 0.97 - 0.12 * when) continue;
      const young = 1 - own, t = stays ? 0 : ramp(when * 0.5, when * 0.5 + 0.35, turn);
      const to = fallC[Math.floor(pick * fallC.length)], cold = rgb(pick < 0.6 ? S.winter_leaf_color : S.winter_leaf_color_2);
      const own1 = mix(greens[i % greens.length], greens[0], 0.35), center = order < 0.3 * P.purple_center_share ? P.purple_center : 0;
      const base = mix(mix(mix(own1, youngC, young * 1.4), shootC, ramp(0.35, 0.9, young)), wornC, wear * S.summer_wear * (0.4 + 0.9 * when));
      const tint = (e, inner) => scaled(mix(mix(mix(mix(base, purpleC, inner * center), to, Math.pow(t, e)), cold, stays ? lie * 0.85 : 0), deadC, wilt), shade * (1 - 0.24 * inner));
      const stem = mix(mix(rgb(P.stem_color_base), redS, 0.3 + 0.5 * redness), deadS, wilt);
      compoundLeaf(leaves, stems, P, V(Math.cos(at) * r, 0, Math.sin(at) * r), {
        phi, rise: lerp(lerp(85, rise0, own), 5, lie), stalk: stalk0 * size * lerp(0.2, 1, own) * lerp(1, 0.75, lie), arm: arm0 * size * lerp(0.15, 1, own), len: len0 * size * lerp(0.4, 1, own) * lerp(1, 0.8, wilt),
        droop: lerp(droop, 0.8, wilt), fold: Math.max(young, wilt * 0.3), roll: roll * (1 + wilt), blade: lerp(blade, 0, lie), wide: lerp(1, 0.75, wilt), shape: i % 2, c0: tint(1.5, 1), c1: tint(0.8, 0), stem,
      });
    }
  }

  // ---- Flowering stems ----
  // when: 'now' is this year's stem; 'old' is last year's, from January until it rots away in spring.
  // The dead stem of December and the old stem of January use the same values, so nothing jumps.
  function stem(i, when, firstTime) {
    const rng = makeRng(seed * 101 + i), old = when === 'old', dead = old || st.dead ? 1 : 0, decay = old ? st.oldDecay : 0, x = dead ? 3 : clock, dry = dead ? 1 : wear;
    const share = Math.sqrt((i + 0.4) / P.stems), r = R * P.crown_share * share, yaw = turned + i * GOLDEN + rng.uniform(-0.9, 0.9);
    const full = THREE.MathUtils.clamp(plantH * rng.uniform(...P.stem_height_share), lo * 0.8, hi) * (firstTime ? S.first_bloom_height : 1);
    const lean0 = rng.uniform(...P.stem_lean_deg), sway = rng.uniform(-1, 1), falls = rng.next(), red = clamp01(0.45 + 0.5 * redness + rng.uniform(-0.2, 0.2));
    if (decay > 0.05 + 0.5 * falls) return; // The old stems rot away one by one.
    const br0 = makeRng(seed * 811 + i), bend = rad(br0.uniform(-1, 1) * P.stem_bend_deg);
    const g = dead ? 1 : x >= 0 ? 1 : Math.min(ease(st.stemGrow), lg), h = full * 0.86 * g;
    if (h < 1.2) return;
    const lean = rad(lerp(lean0 + share * P.edge_lean_deg + ramp(0.6, 1, st.dead || old ? 1 : st.fall) * lerp(...S.old_stem_lean_deg, falls), 84, ramp(0.05, 0.5, decay) * falls));
    const out = yawDir(yaw), side = V(-out.z, 0, out.x), k = P.stem_segments, pts = [V(out.x * r, 0, out.z * r)];
    for (let j = 1; j <= k; j++) {
      const s = j / k, a = lean * lerp(1.5, 0.5, s) + bend * (s - 0.35) * 2 * (1 - decay);
      pts.push(pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (sway * P.stem_sway_in * g * Math.cos(Math.PI * (s * 2 + 0.4 * sway))) / k).addScaledVector(yawDir(windward), (Math.sin(rad(P.windward_deg)) * 2 * s * h) / k).addScaledVector(UP, (Math.cos(a) * h) / k));
      pts[j].y = Math.max(pts[j].y, 0.12);
    }
    const grayS = mix(deadS, rgb(S.old_stem_color), decay);
    const cb = mix(mix(rgb(P.stem_color_base), redS, red), grayS, dry * 0.95), ct = mix(mix(rgb(P.stem_color_top), redS, red * 0.8), grayS, dry), w = (P.stem_width_in / 2) * lerp(0.6, 1, clamp01(h / 18));
    tube(stems, pts, pts.map((_, j) => w * lerp(1.25, 0.65, j / k)), pts.map((_, j) => mix(cb, ct, (j / k) * 1.2)), 4);

    // A stem leaf: one group of three leaflets, smaller and narrower toward the top.
    const leafAt = (at, phi, size, u, lr) => {
      const len0 = lr.uniform(...P.leaflet_length_in), rise = lr.uniform(20, 50), roll = lr.uniform(-0.45, 0.45), blade = lr.uniform(-1, 0.1), droop = lr.uniform(0.1, 0.5), shade = lr.uniform(0.84, 1.12), when = lr.next(), pick = lr.next();
      // Stem leaves turn and drop after the pods ripen. A few dead ones hang on.
      const t = ramp(when * 0.4, when * 0.4 + 0.35, dry), wilt = ramp(0.3 + when * 0.4, 0.6 + when * 0.4, dry);
      if (wilt >= 1 && pick > 0.2 * (1 - decay)) return;
      const own = dead ? 1 : clamp01(g * 1.6 - u * 0.5);
      if (own < 0.05) return;
      const base = mix(mix(greens[Math.floor(when * greens.length)], youngC, 0.2 + (1 - own)), shootC, (1 - own) * 0.8), c = scaled(mix(mix(base, fallC[Math.floor(pick * 3)], t * 0.8), deadC, wilt), shade);
      compoundLeaf(leaves, stems, P, at, { phi, rise: lerp(lerp(75, rise, own), -40, wilt), stalk: lerp(2.6, 0.2, u) * own, arm: 0, len: len0 * size * lerp(0.4, 1, own) * lerp(1, 0.65, wilt), droop: lerp(droop, 1.1, wilt),
        fold: Math.max((1 - own) * 0.8, wilt * 0.5), roll, blade: lerp(blade, -0.8, wilt), wide: lerp(1, 0.68, u), shape: when < 0.5 ? 0 : 1, c0: scaled(c, 0.8), c1: scaled(c, 1.08), stem: mix(cb, ct, 0.5) });
    };

    // One flower on its small stalk. The stalk arches over to hang the flower, then turns up in fruit.
    const flowerAt = (from, d, az, lag, id) => {
      const fr = makeRng(seed * 307 + i * 37 + id), y = x - lag, nodTo = rad(fr.uniform(...P.nod_deg)), len0 = fr.uniform(...P.pedicel_length_in), vig = fr.uniform(...P.flower_size), last = fr.next(), late = fr.uniform(-0.15, 0.15);
      const bud = ramp(-0.75, -0.05, y);
      if (bud <= 0) return;
      const open = ramp(-0.1, 0.02, y), fade = ramp(0.36, 0.52, y), up = ease(ramp(0.45, 0.8, y)), nod = ramp(0.05, 0.4, bud) * (1 - up);
      const dir0 = d.clone().lerp(UP, 0.65 * up * (dead ? 0.6 : 1)).normalize(), o = yawDir(az);
      o.addScaledVector(dir0, -o.dot(dir0)).normalize();
      const a0 = rad(lerp(10, 22, nod)), a1 = lerp(rad(6), nodTo, nod), n = P.pedicel_segments, pp = [from.clone()], v = V(0, 0, 0), len = len0 * lerp(0.25, 1, bud) * (firstTime ? 0.85 : 1);
      for (let j = 1; j <= n; j++) {
        const t = a0 + (a1 - a0) * Math.pow((j - 0.5) / n, 1.5);
        v.copy(dir0).multiplyScalar(Math.cos(t)).addScaledVector(o, Math.sin(t));
        pp.push(pp[j - 1].clone().addScaledVector(v, len / n));
        pp[j].y = Math.max(pp[j].y, 0.15);
      }
      tube(stems, pp, pp.map(() => w * 0.48), pp.map(() => ct), 3);
      const at = pp[n], axis = dir0.clone().multiplyScalar(Math.cos(a1)).addScaledVector(o, Math.sin(a1)).normalize();
      if (y < 0.54) { // The petals drop at 0.54. The pods show from then on.
        flower(bloom, P, fr, at, axis, { size: vig * lerp(0.35, 1, Math.max(bud * 0.85, open)), open: open * (1 - 0.45 * fade), ripe: ramp(0.15, 0.6, bud), fade });
        heads.push(at.clone().addScaledVector(axis, P.flower_length_in * 0.06));
        return;
      }
      if (last > lerp(1, S.winter_pod_keep, ramp(2.8, 3, x)) * (1 - decay)) return;
      const dryP = ramp(1.9 + late, 2.5 + late, x);
      pods(bloom, P, fr, at, axis, { size: vig, grow: ramp(0.5, 1, y), dry: dryP, split: ramp(2.2 + late, 2.8 + late, x) });
      heads.push(at.clone().addScaledVector(axis, P.pod_length_in * 0.5));
    };

    const phi0 = rng.uniform(0, TAU), reach = dead ? 1 : ramp(0.3, 1, g);
    P.nodes.forEach((f, q) => {
      if (firstTime && q === 1) return;
      const nr = makeRng(seed * 503 + i * 11 + q), [at, d] = along(pts, f), phi = phi0 + q * 2.5 + nr.uniform(-0.4, 0.4);
      leafAt(at, phi, P.stem_leaf_size * lerp(1.1, 0.75, f), f, nr);
      const slot = P.branch_nodes.indexOf(q);
      if (slot < 0 || x < -0.7) return;
      const br = makeRng(seed * 701 + i * 11 + q), l = full * br.uniform(...P.branch_length_share) * lerp(0.15, 1, reach), a = rad(br.uniform(...P.branch_out_deg)), turnY = br.uniform(-0.4, 0.4), o = yawDir(phi + turnY), bp = [at];
      for (let j = 1; j <= 3; j++) {
        const s = a * lerp(1.25, 0.5, j / 3);
        bp.push(bp[j - 1].clone().addScaledVector(d, (Math.cos(s) * l) / 3).addScaledVector(o, (Math.sin(s) * l) / 3));
        bp[j].y = Math.max(bp[j].y, 0.12);
      }
      tube(stems, bp, [w * 0.7, w * 0.62, w * 0.56, w * 0.5], [ct, ct, ct, ct], 3);
      const [end, dir] = along(bp, 1), az = phi + turnY;
      leafAt(end, az + 2.2, P.stem_leaf_size * 0.55, 1, br);
      for (let z = 0; z < P.branch_flowers[slot]; z++) flowerAt(end, dir, az + (z ? 2.4 : -0.4) + br.uniform(-0.5, 0.5), lerp(...P.flower_lag, clamp01((2 - slot) * 0.2 + z * 0.35 + br.uniform(0, 0.3))), q * 3 + z);
    });
    const [end, dir] = along(pts, 1);
    leafAt(end, phi0 + 1, P.stem_leaf_size * 0.55, 1, makeRng(seed * 907 + i));
    flowerAt(end, dir, yaw + rng.uniform(-0.8, 0.8), rng.uniform(0, 0.08), 20);
    flowerAt(end, dir, yaw + Math.PI + rng.uniform(-0.8, 0.8), rng.uniform(0.15, 0.4), 21);
  }

  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20, last = step(st.lastMaturity);
  const clump = (year, when) => { for (let i = 0; i < stemCount(S.first_bloom_stems, P.stems, year); i++) stem(i, when, year === 1); };
  if (st.dead) mound(lg > 0 ? step(st.maturity) : last, 1, 1, true);
  else if (lg > 0) mound(step(st.maturity), lg, st.fall, false);
  if (st.oldLeaves) mound(last, 1, 1, true, st.oldDecay);
  // The stems of a plant that collapses are gone once it is dormant, so none of them is left on New Year's night.
  if (lg > 0 && !(st.dead && st.winterForm === 'collapsed')) clump(st.bloomYear, 'now');
  if (st.oldStems) clump(st.oldBloomYear, 'old');

  // The close view looks at the first head, from the front right: put the nearest one first.
  heads.sort((a, b) => b.x * 0.5 + b.z * 0.9 - a.x * 0.5 - a.z * 0.9);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads };
}
