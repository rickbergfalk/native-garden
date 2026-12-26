// Dalea purpurea (purple prairie clover): many thin, wiry stems that spread from one crown, with very
// fine leaflets. Each stem carries a dense, cone-shaped flower head, and up to 3 smaller ones on side
// stalks. The flowers open as a rose-purple ring with orange anthers. The ring starts at the bottom of
// the cone and climbs to its top. Then dark seed cones stand on the stems through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials: leaves,
// stems and heads. Each has one builder, so a plant needs no merge. The method follows
// liatris-aspera.js. The ring gets an artistic treatment so it reads at yard distance: larger than
// life, with extra light where the sun or the sky reaches it.
//
// dalea-candida.js (white prairie clover) uses this file with its own look values. The values that only
// it sets have a default here: broad_leaflets, leaf_pairs, cone_taper, low_leaf_size and ring_start.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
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

// The head atlas, 512 x 256, in columns of u. It is data, not color: red = shade of the vertex
// color, green = how much of the accent color (anthers on the flowers, pale hairs on the cone).
// * SHAG: flowers side by side. Petals from v = 0, then stamens that end in anthers.
// * PETALS: small flowers on a darker ground, for the band under the ring's brush.
// * CONE: rows of round calyxes with pale, hairy tips. v runs from the base of the cone to its top.
const SHAG = [0, 0.5], PETALS = [0.5, 0.75], CONE = [0.75, 1];
const INSET = 0.012;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function headAtlas() {
  const W = 512, H = 256, c = document.createElement('canvas'), rng = makeRng(83);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const tone = (r, accent = 0) => `rgb(${Math.round(r)},${Math.round(accent)},0)`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  column(SHAG, (x0, w) => {
    for (let i = 0; i < 22; i++) { // Narrow petals.
      const x = x0 + ((i + 0.5) * w) / 22 + rng.uniform(-3, 3), len = H * rng.uniform(0.5, 0.78), dx = rng.uniform(-14, 14), r = rng.uniform(5.5, 8);
      g.fillStyle = tone(rng.uniform(165, 250));
      g.beginPath(); g.moveTo(x - 3, 0); g.quadraticCurveTo(x + dx * 0.5 - r * 1.5, len * 0.7, x + dx, len); g.quadraticCurveTo(x + dx * 0.5 + r * 1.5, len * 0.7, x + 3, 0); g.fill();
    }
    for (let i = 0; i < 15; i++) { // Stamens.
      const x = x0 + ((i + 0.5) * w) / 15, len = H * rng.uniform(0.74, 0.93), dx = rng.uniform(-9, 9);
      g.strokeStyle = tone(235); g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, H * 0.3); g.lineTo(x + dx, len); g.stroke();
      g.fillStyle = tone(255, 255);
      g.beginPath(); g.ellipse(x + dx, len, 4.6, 8, 0, 0, TAU); g.fill();
    }
  });
  column(PETALS, (x0, w) => {
    g.fillStyle = tone(135); g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 80; i++) {
      const x = x0 + rng.uniform(0, w), y = rng.uniform(0, H), r = rng.uniform(13, 21), a0 = rng.uniform(0, TAU);
      for (let k = 0; k < 5; k++) {
        const a = a0 + (k * TAU) / 5;
        g.fillStyle = tone(rng.uniform(165, 250));
        g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.2, a, 0, TAU); g.fill();
      }
      if (i % 3 === 0) { g.fillStyle = tone(255, 230); g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill(); }
    }
  });
  column(CONE, (x0, w) => {
    g.fillStyle = tone(70); g.fillRect(x0, 0, w, H);
    const rows = 13, cols = 3; // The column goes around the cone 4 times, mirrored.
    for (let row = rows; row >= -1; row--) for (let i = -1; i <= cols; i++) {
      const x = x0 + ((i + (row % 2 ? 0 : 0.5) + 0.25) * w) / cols, y = ((row + 0.5) * H) / rows, rx = (w / cols) * 0.5, ry = (H / rows) * 0.72;
      const body = g.createRadialGradient(x, y + ry * 0.25, 1, x, y, ry);
      body.addColorStop(0, tone(255, 110)); body.addColorStop(0.45, tone(225, 30)); body.addColorStop(1, tone(130));
      g.fillStyle = body; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
      g.strokeStyle = tone(255, 235); g.lineWidth = 2; // The pale teeth of the calyx.
      for (const o of [-0.4, 0, 0.4]) { g.beginPath(); g.moveTo(x + o * rx * 0.5, y + ry * 0.15); g.lineTo(x + o * rx * 1.1, y + ry * 0.7); g.stroke(); }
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
  t.mipmaps = levels;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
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
    reflectedLight.directDiffuse *= ${front};
    reflectedLight.directDiffuse += directLight.color * dc * ( ${amount} );
  }
#endif
#if NUM_HEMI_LIGHTS > 0
  irradiance += ( ${sky} ) * hemisphereLights[ 0 ].skyColor;
#endif`;
const BUILDER_NORMAL = '#include <normal_fragment_begin>\n normal = normalize( vNormal );';

// Leaflets: opaque slivers. Both faces use the builder's normal, so a leaf seen from below is not black.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', BUILDER_NORMAL)
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  m.customProgramCacheKey = () => `dalea-leaf|${f3(G.through)},${f3(G.sky)}`;
  return m;
}

// Heads: cones, flowers and the brush of petals and stamens. The brush has soft edges: its alpha is a
// share of the pixel, and that share grows as the texture shrinks (alpha_boost), so a ring stays full
// far away.
function headMaterial(P) {
  const G = P.ring_glow, A = rgb(P.anther_color).map(f3).join(', ');
  const m = new THREE.MeshStandardMaterial({ map: headAtlas(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.85,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isShag = 1.0 - step( ${f3(SHAG[1])}, vMapUv.x ), isCone = step( ${f3(CONE[0])}, vMapUv.x ), isPetal = 1.0 - isCone;
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  vec4 headTx = textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 accent = mix( vec3( ${A} ), diffuseColor.rgb * 1.5 + vec3( ${f3(P.cone_hair)} ), isCone );
  diffuseColor.rgb = mix( diffuseColor.rgb * headTx.r, accent, headTx.g );
  diffuseColor.a = headTx.a;`)
      .replace('#include <alphatest_fragment>', `
  if ( isShag > 0.5 ) {
    diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );
    if ( diffuseColor.a < 0.08 ) discard;
  } else diffuseColor.a = 1.0;`)
      .replace('#include <normal_fragment_begin>', BUILDER_NORMAL)
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isPetal * ( ${f3(G.through)} * behind * behind + ${f3(G.wrap)} )`,
        `mix( 1.0, ${f3(G.front)}, isPetal )`, `isPetal * ${f3(G.sky)}`));
  };
  const key = `dalea-head|${[...Object.values(G), P.alpha_boost, P.cone_hair].map(f3).join(',')}|${A}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { leafMat: leafMaterial(P), headMat: headMaterial(P) };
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

// One leaflet: a flat sliver from (x, y, z) toward (dx, dy, dz), 2 triangles. (sx, sy, sz) is its side.
function leaflet(b, x, y, z, dx, dy, dz, sx, sy, sz, len, w, n, c0, c1) {
  const mx = x + dx * len * 0.55, my = y + dy * len * 0.55, mz = z + dz * len * 0.55, h = w / 2;
  const a = b.vert(x, Math.max(0.03, y), z, n[0], n[1], n[2], c0, 0, 0);
  const l = b.vert(mx - sx * h, Math.max(0.03, my - sy * h), mz - sz * h, n[0], n[1], n[2], c1, 0, 0.5);
  const r = b.vert(mx + sx * h, Math.max(0.03, my + sy * h), mz + sz * h, n[0], n[1], n[2], c1, 1, 0.5);
  const t = b.vert(x + dx * len, Math.max(0.03, y + dy * len), z + dz * len, n[0], n[1], n[2], c1, 0, 1);
  b.tri(a, r, l); b.tri(l, r, t);
}

// A compound leaf toward the yaw phi, `rise` above level: one long end leaflet that starts at the stem
// (so it also draws the leaf's stalk), and `pairs` pairs of leaflets that spread from it.
function leaf(b, base, phi, rise, len, leafletLen, width, pairs, spreadA, c0, c1) {
  const cp = Math.cos(phi), sp = Math.sin(phi), ce = Math.cos(rise), se = Math.sin(rise);
  const D = [cp * ce, se, sp * ce], S = [-sp, 0, cp];
  // Lit like the outside of a soft mass: half the blade's own normal, half up and out.
  const n = [-cp * se * 0.5 + cp * 0.35, ce * 0.5 + 0.5, -sp * se * 0.5 + sp * 0.35], l = Math.hypot(...n);
  n[0] /= l; n[1] /= l; n[2] /= l;
  leaflet(b, base.x, base.y, base.z, ...D, ...S, len, width, n, c0, c1);
  const cs = Math.cos(spreadA), ss = Math.sin(spreadA);
  for (let i = 0; i < pairs; i++) {
    const at = len * (0.52 - i * 0.24), x = base.x + D[0] * at, y = base.y + D[1] * at, z = base.z + D[2] * at;
    for (const o of [-1, 1]) {
      leaflet(b, x, y, z, D[0] * cs + S[0] * ss * o, D[1] * cs + 0.12, D[2] * cs + S[2] * ss * o,
        S[0] * cs - D[0] * ss * o, -D[1] * ss * o, S[2] * cs - D[2] * ss * o, leafletLen, width, n, c0, c1);
    }
  }
}

// A leaf with broad leaflets (look value broad_leaflets): a thin stalk, one oval leaflet at its end, and
// `pairs` pairs of oval leaflets below it, with gaps between them. Each leaflet has 4 triangles.
function broadLeaf(b, base, phi, rise, len, leafletLen, width, pairs, spreadA, c0, c1) {
  const cp = Math.cos(phi), sp = Math.sin(phi), ce = Math.cos(rise), se = Math.sin(rise);
  const D = [cp * ce, se, sp * ce], S = [-sp, 0, cp];
  const n = [-cp * se * 0.5 + cp * 0.3, ce * 0.5 + 0.5, -sp * se * 0.5 + sp * 0.3], l = Math.hypot(...n);
  n[0] /= l; n[1] /= l; n[2] /= l;
  const oval = (x, y, z, dx, dy, dz, sx, sy, sz, L, droop) => {
    const at = (s, h, tone) => b.vert(x + dx * L * s + sx * h, Math.max(0.03, y + dy * L * s + sy * h - droop * s * s), z + dz * L * s + sz * h, n[0] + sx * h, n[1] + sy * h, n[2] + sz * h, tone, 0, s);
    const h = width / 2, a = at(0, 0, c0), l1 = at(0.36, -h * 0.9, c1), r1 = at(0.36, h * 0.9, c1), l2 = at(0.74, -h * 0.82, c1), r2 = at(0.74, h * 0.82, c1), t = at(1, 0, c1);
    b.tri(a, r1, l1); b.tri(l1, r1, l2); b.tri(r1, r2, l2); b.tri(l2, r2, t);
  };
  const stalk = Math.max(0, len - leafletLen * 0.9), ex = base.x + D[0] * stalk, ey = base.y + D[1] * stalk, ez = base.z + D[2] * stalk;
  leaflet(b, base.x, base.y, base.z, ...D, ...S, stalk + 0.1, width * 0.22, n, c0, c0);
  oval(ex, ey, ez, ...D, ...S, leafletLen, leafletLen * 0.18);
  const cs = Math.cos(spreadA), ss = Math.sin(spreadA);
  for (let i = 0; i < pairs; i++) {
    const at = stalk * (0.97 - i * (0.72 / Math.max(2, pairs))), k = 1 - 0.1 * i, x = base.x + D[0] * at, y = base.y + D[1] * at, z = base.z + D[2] * at;
    for (const o of [-1, 1]) {
      oval(x, y, z, D[0] * cs + S[0] * ss * o, D[1] * cs + 0.1, D[2] * cs + S[2] * ss * o,
        S[0] * cs - D[0] * ss * o, -D[1] * ss * o, S[2] * cs - D[2] * ss * o, leafletLen * k, leafletLen * 0.16);
    }
  }
}

// A round tube through the points. radii and colors: one per point.
function tube(b, pts, radii, colors, sides) {
  const first = b.count(), d = V(0, 0, 0), e1 = V(1, 0, 0), e2 = V(0, 0, 1);
  pts.forEach((p, i) => {
    d.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    e1.addScaledVector(d, -e1.dot(d)).normalize(); e2.crossVectors(d, e1); // Carry the frame along, so the tube does not twist.
    for (let s = 0; s < sides; s++) {
      const a = (TAU * s) / sides, x = Math.cos(a), y = Math.sin(a);
      const nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(p.x + nx * radii[i], p.y + ny * radii[i], p.z + nz * radii[i], nx, ny, nz, colors[i], 0.2, 0.5);
    }
  });
  b.rows(first, pts.length, sides, { wrap: true });
}

// The frame of one head: origin at the top of its stalk, y along `axis`.
function headFrame(b, origin, axis, turn) {
  const e1 = V(0, 0, 0).crossVectors(axis, Math.abs(axis.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), e2 = V(0, 0, 0).crossVectors(axis, e1);
  return {
    b, turn,
    vert(x, y, z, nx, ny, nz, c, u, v) {
      const l = 1 / (Math.hypot(nx, ny, nz) || 1);
      b.vert(origin.x + e1.x * x + axis.x * y + e2.x * z, origin.y + e1.y * x + axis.y * y + e2.y * z, origin.z + e1.z * x + axis.z * y + e2.z * z,
        (e1.x * nx + axis.x * ny + e2.x * nz) * l, (e1.y * nx + axis.y * ny + e2.y * nz) * l, (e1.z * nx + axis.z * ny + e2.z * nz) * l, c, u, v);
    },
  };
}

// A surface turned around the head's axis. rows: [y, radius, color, v, slope of the normal].
// The texture column runs around it, mirrored every 90 degrees, so it has no seam.
const SIDES = 8, WAVE = [0, 0.5, 1, 0.5];
function lathe(F, rows, col, { lump = 0, point1 = false } = {}) {
  const first = F.b.count();
  rows.forEach(([y, r, c, v, ny], j) => {
    for (let i = 0; i <= SIDES; i++) {
      const ph = F.turn + (TAU * i) / SIDES, x = Math.cos(ph), z = Math.sin(ph), k = r * (1 + (((i + j) % 2) * 2 - 1) * lump);
      F.vert(x * k, y, z * k, x, ny, z, c, inCol(col, WAVE[i % 4]), v);
    }
  });
  F.b.rows(first, rows.length, SIDES + 1, { point1 });
}

// A ring of cards that stand out from the cone like a brush. Each card leaves the cone at (r, y) and
// points along `flare` (the angle from the axis). jag: every other edge leans up or down by this
// angle, so neighbor rings mesh and do not read as brims.
const CARDS = 6;
function brush(F, { y, r, flare, len, c0, c1, twist, jag, cy }) {
  const first = F.b.count();
  for (let j = 0; j <= 1; j++) for (let i = 0; i <= CARDS; i++) {
    const a = flare + (i % 2 ? jag : -jag), R = r + Math.sin(a) * len * j, Y = y + Math.cos(a) * len * j;
    const ph = F.turn + twist + (TAU * i) / CARDS, x = Math.cos(ph), z = Math.sin(ph);
    F.vert(x * R, Y, z * R, x, (Y - cy) * 0.9 + 0.1, z, j ? c1 : c0, inCol(SHAG, i % 2), 0.01 + j * 0.97); // Lit like a ball.
  }
  F.b.rows(first, 2, CARDS + 1);
}

// ---- One head through the year ----

// The cone's radius at t (0 = base, 1 = top), as a share of the full radius. taper: how much it narrows.
const coneShape = (taper) => (t) => Math.min(1, 0.45 + t * 7) * (1 - taper * t) * Math.sqrt(1 - Math.pow(clamp01((t - 0.7) / 0.3), 2.6));
const CONE_ROWS = [0, 0.07, 0.3, 0.54, 0.76, 0.93, 1];

// phase: the head stage (see plantState in season.js). late: how much later than the plant's first head
// it opens, in the same units. side: a side head, which has a shorter bloom. size: 1 for a top head.
function head(b, P, S, rng, origin, axis, len, size, late, side, phase, budGrow, worn) {
  const F = headFrame(b, origin, axis, rng.uniform(0, TAU));
  const profile = coneShape(P.cone_taper ?? 0.16);
  const tone = rng.uniform(0.92, 1.08), jit = rng.uniform(-0.04, 0.04), shedAt = rng.uniform(4.5, 5.3), shedLen = rng.uniform(0.35, 0.8), shedTop = rng.next() < 0.6;
  const start = 2 + late + jit, span = S.ring_span * (side ? 0.7 : 1);
  const opening = ramp(start - 0.05, start + 0.12, phase), climb = ramp(start, start + span, phase), closing = ramp(start + span, start + span + 0.2, phase);
  // The flowers are open between z0 and z1 (shares of the cone's length). They climb from its base.
  // S.ring_start: a narrower ring at first, which grows to ring_height as it climbs.
  const ringH = lerp(S.ring_start ?? S.ring_height, S.ring_height, climb), z1 = lerp(ringH * lerp(0.55, 1, opening), 0.97, climb), z0 = Math.max(0, z1 - ringH) + closing * 0.1;
  const flowers = opening * (1 - closing);
  const k = lerp(0.3, 1, budGrow), R = P.cone_radius_in * lerp(0.75, 1, size) * lerp(0.45, 1, budGrow) * lerp(0.94, 1, climb);
  const L = len * k * lerp(S.bud_head_length, 1, climb);
  const dry = ramp(3.1, 4.2, phase), shed = phase >= shedAt ? ramp(shedAt, shedAt + 0.2, phase) : 0;

  // The cone: gray-green calyxes above the ring, faded flowers just below it, brown ones lower down.
  const bud = mix(rgb(P.bud_young_color), rgb(P.bud_color), budGrow), seed = mix(mix(rgb(S.spent_color), rgb(S.seed_color), dry), rgb(S.winter_seed_color), worn);
  const rows = CONE_ROWS.map((t) => {
    const done = opening * ramp(z1 + 0.02, z1 - 0.1, t), old = Math.max(closing, ramp(0.05, 0.4, z0 - t));
    let c = mix(bud, mix(rgb(S.faded_color), seed, Math.max(old, dry)), Math.max(done, closing)), r = profile(t);
    if (shed) { // Part of the cone has dropped its seeds. A thin, pale core stays.
      const gone = shed * (shedTop ? ramp(1 - shedLen - 0.1, 1 - shedLen, t) : ramp(shedLen + 0.1, shedLen, t));
      r *= lerp(1, 0.42, gone); c = mix(c, rgb(S.core_color), gone * 0.8);
    }
    return [t * L, r * R, scaled(c, tone), 0.02 + t * Math.min(0.96, 0.5 + L * 0.2), (t - 0.35) * (t > 0.7 ? 2.2 : 0.6)];
  });
  lathe(F, rows, CONE, { lump: 0.05, point1: true });
  if (flowers <= 0.02) return;

  // The ring: a band of small flowers, under a brush of petals and stamens.
  const out = P.petal_length_in * lerp(0.75, 1, size) * lerp(0.35, 1, flowers), y0 = z0 * L, y1 = z1 * L, cy = (y0 + y1) / 2;
  const deep = scaled(rgb(P.flower_deep_color), tone), mid = scaled(rgb(P.flower_color), tone), tip = scaled(rgb(P.flower_tip_color), tone);
  const at = (t) => profile(clamp01(lerp(z0, z1, t))) * R;
  lathe(F, [[y0 - out * 0.1, at(0) * 0.9, deep, 0.05, -0.7], [lerp(y0, y1, 0.3), at(0.3) + out * 0.24, mid, 0.35, -0.1], [lerp(y0, y1, 0.75), at(0.75) + out * 0.2, mid, 0.65, 0.4], [y1 + out * 0.08, at(1) * 0.96, deep, 0.95, 1]], PETALS);
  const n = size > 0.8 ? 5 : 4;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    brush(F, { y: lerp(y0, y1, 0.08 + t * 0.8), r: at(t) * 0.9, cy, flare: rad(lerp(P.ring_flare_deg[0], P.ring_flare_deg[1], t)), len: out * (1 + 0.12 * Math.sin(Math.PI * t)) + at(t) * 0.1,
      c0: mid, c1: tip, twist: (i % 2) * 0.52 + i * 0.13, jag: rad(i === 0 || i === n - 1 ? 14 : 24) });
  }
}

// ---- The plant ----

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, decay = st.oldDecay || 0;
  looks = looks || sharedLooks(P, seed);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in.value;
  const prng = makeRng(seed * 13 + 5);
  // A clump is one plant: its stems share a height (from height_in), each a little off.
  const plantH = bell(prng, lo, hi), plantR = bell(prng, spread.min, spread.max) / 2, crownR = plantR * P.crown_share;
  const stems = builder(2048), leaves = builder(12000), headsB = builder(8192), marks = [];
  // Each plant's own turn of the spiral and windward side.
  const turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU), wx = Math.cos(windward) * P.windward, wz = Math.sin(windward) * P.windward;

  // The color of a leaf. up: 0 at the ground, 1 at the top. fresh: 1 at a growing tip. Fall color starts low.
  function leafColor(rng, up, fresh, dead) {
    const shade = rng.uniform(0.82, 1.14), pick = rng.next();
    if (dead) return scaled(mix(rgb(S.dead_leaf_color), rgb(S.dead_leaf_color_2), pick), shade);
    const c = mix(mix(rgb(P.leaf_color), rgb(P.leaf_color_2), pick), rgb(P.leaf_young_color), fresh);
    return scaled(mix(c, mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), pick), clamp01(st.fall * (1.8 - up) - 0.2 * pick)), shade);
  }

  // One stem, with its leaves, side stalks and heads. bloomYear: the flowering year that it is from, or 0
  // for a low leafy shoot. m: the plant's maturity, for the size of a shoot. old: last year's stem, which
  // keeps the shape that it had in December, then leans over and goes in spring.
  function stem(i, bloomYear, m, old = false) {
    const flowering = bloomYear > 0, rng = makeRng(seed * (flowering ? 101 : 151) + i), dead = old || st.dead ? 1 : 0;
    // Place i in the crown. Later places are farther out, so the clump grows outward.
    const far = Math.sqrt((i + rng.next()) / (flowering ? P.stems : P.shoots)), yaw = turned + (flowering ? 0 : 1.2) + i * GOLDEN + rng.uniform(-0.8, 0.8);
    const small = flowering ? (bloomYear === 1 ? S.first_bloom_height : 1) : lerp(S.young_height, P.shoot_height, m) * rng.uniform(0.75, 1.25);
    const H = Math.min(hi, plantH * rng.uniform(...P.stem_height_share) * (1 - P.edge_drop * far * far)) * small;
    const reach = Math.min(plantR * (flowering ? lerp(0.25, 1, far) * (rng.next() < P.wide_stem_chance ? 1.6 : 1) : 0.7) * rng.uniform(...P.reach_share), H * 0.75), droop = rng.uniform(...P.stem_turn_up), go = rng.uniform(0.4, 1), lean = rng.uniform(-0.05, 0.35);
    const sway = rng.uniform(-1, 1) * P.stem_sway * H, sway2 = rng.uniform(-1, 1) * P.stem_sway * H * 0.5;
    if (old && decay > go) return;
    const g = dead ? 1 : flowering && st.blooms ? Math.max(st.stemGrow, S.shoot_height * st.leafGrow) : st.leafGrow;
    if (g <= 0) return;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), fallen = old ? decay * lean : 0, cf = Math.cos(fallen), sf = Math.sin(fallen);
    // The full-grown stem's path: q = 0 at the ground, 1 at the top. A young stem follows its lower part.
    // Stems leave the crown at an angle and turn up.
    const path = (q, up = 0, side = 0, out = 0) => {
      const o = reach * ((1 + droop) * q - droop * q * q) + out, h = Math.sqrt(H * H - reach * reach * 0.8) * q + up;
      const s = Math.sin(Math.PI * q) * sway + Math.sin(TAU * q) * sway2 + side, O = crownR * far + o * cf + h * sf, Y = h * cf - o * sf;
      return V(cy * O - sy * s + wx * H * q * q, Math.max(0.05, Y), sy * O + cy * s + wz * H * q * q);
    };
    // A growing stem lengthens at its tip: the parts for the upper stem wait there, packed together.
    const pw = 4 + 60 * Math.pow(g, 6), raw = (f) => Math.pow(Math.pow(f, -pw) + Math.pow(g, -pw), -1 / pw), top = raw(1);
    const place = (f) => (g * raw(f)) / top;

    // Stems: yellow-green low down and red-brown near the heads, then dark.
    const brown = dead ? 1 : clamp01(st.fall * 0.8 + (flowering ? ramp(3, 4.5, st.head) * 0.5 : 0)), deadC = mix(rgb(S.fall_stem_color), rgb(S.dead_stem_color), dead);
    const cLow = mix(rgb(P.stem_color_base), deadC, brown), cTop = mix(mix(rgb(P.stem_color_young), rgb(P.stem_color_top), ramp(0.7, 1, g)), deadC, brown);
    const W = (P.stem_width_in / 2) * lerp(0.6, 1, g), pts = [], radii = [], cols = [];
    for (let j = 0; j <= P.stem_rows; j++) { const s = j / P.stem_rows; pts.push(path(g * s)); radii.push(W * lerp(1, 0.6, s)); cols.push(mix(cLow, cTop, s)); }
    tube(stems, pts, radii, cols, 4);

    const leafAt = (lr, base, phi, up, wait, k) => {
      const stay = lr.next(), rise = lerp(...P.leaf_rise_deg, up) + lr.uniform(-16, 16), size = lr.uniform(0.75, 1.2) * k * lerp(1, 0.72, up) * lerp(P.low_leaf_size ?? 1, 1, ramp(0, 0.5, up));
      const c0 = lr.uniform(0.7, 0.85), drop = clamp01(st.fall * 1.5 - 0.5) * (1 - S.dead_leaf_keep);
      if (wait > 2.4 || (dead ? stay > S.dead_leaf_keep * (1 - decay) * (up < 0.75 ? 1 : 0.4) : stay < drop)) return;
      const tight = dead ? 0 : ramp(0.72, 1.4, wait) * ramp(1, 0.85, g), late = ramp(1.5, 0.4, st.head) * 0.35;
      const c = leafColor(lr, up, Math.max(tight * 0.85, (1 - st.leafGrow) * 0.8, late * up), dead), s = size * lerp(1, 0.6, tight);
      (P.broad_leaflets ? broadLeaf : leaf)(leaves, base, phi, rad(dead ? rise - 60 : lerp(rise, 76, tight)), P.leaf_length_in * s * (dead ? 0.6 : 1), P.leaflet_length_in * s * (dead ? 0.6 : 1),
        P.leaflet_width_in * (dead ? 0.7 : 1), up > 0.8 || dead ? 1 : P.leaf_pairs ?? 2, rad(dead ? 20 : lerp(P.leaflet_spread_deg, 14, tight)), scaled(c, c0), c);
    };
    const nL = Math.round(P.stem_leaves * Math.min(1, 0.4 + H / 40)), leafTop = flowering ? P.stem_leaf_top : 0.98;
    for (let j = 0; j < nL; j++) {
      const lr = makeRng(seed * 307 + i * 97 + j), t = (j + lr.uniform(0.1, 0.9)) / nL, f = lerp(0.05, leafTop, Math.pow(t, 0.9));
      leafAt(lr, path(place(f)), j * GOLDEN + yaw + lr.uniform(-0.3, 0.3), t, f / g, 1);
    }

    if (!flowering) return;
    const phase = dead ? 5 : st.head, budGrow = ramp(0.55, 1, g), worn = old ? 1 : st.dead ? 1 : ramp(4.6, 5, phase);
    const lens = (r) => bell(r, ...P.head_length_in) * Math.min(1, 0.72 + H / 90);
    // Side stalks from the upper stem, each with a smaller head that opens later.
    const br = makeRng(seed * 503 + i * 97), nb = bloomYear === 1 ? 1 : br.pick(P.side_heads), lag = i ? br.uniform(0, S.stem_lag) : 0;
    for (let j = 0; j < nb; j++) {
      const f = lerp(0.82, 0.5, (j + br.uniform(0.1, 0.9)) / Math.max(nb, 2)), a = j * 2.3 + br.uniform(-0.6, 0.6) + i, tilt = rad(br.uniform(...P.side_stalk_deg)), full = H * (1 - f) * br.uniform(0.55, 0.95) + 1.5;
      const grow = ramp(f, 1, g), sz = br.uniform(...P.side_head_size), hl = lens(br) * sz, hr = makeRng(seed * 701 + i * 31 + j);
      if (grow <= 0.05) continue;
      const ln = full * grow, ps = [], curve = br.uniform(0.2, 0.5), fp = place(f);
      for (let s = 0; s <= 4; s++) {
        const q = s / 4, o = Math.sin(tilt) * ln * (q * (1 + curve) - curve * q * q);
        ps.push(path(fp, Math.cos(tilt) * ln * q, Math.sin(a) * o, Math.cos(a) * o));
      }
      tube(stems, ps, [0.62, 0.56, 0.52, 0.5, 0.5].map((x) => x * W), [0, 0.25, 0.5, 0.75, 1].map((s) => mix(cTop, cTop, s)), 3);
      for (let q = 0; q < P.side_stalk_leaves; q++) leafAt(hr, ps[q % 3], a + q * GOLDEN + yaw, 0.85, 1 / Math.max(0.5, grow), 0.8);
      if (phase >= 1) head(headsB, P, S, hr, ps[4], ps[4].clone().sub(ps[3]).normalize(), hl, sz, lag + S.side_head_delay * lerp(0.6, 1, j / 2), true, phase, budGrow * lerp(0.7, 1, ramp(1, 2.3, phase)), worn);
    }
    if (phase >= 1) {
      const hr = makeRng(seed * 911 + i), end = path(g), axis = end.clone().sub(path(g - 0.05)).normalize();
      head(headsB, P, S, hr, end, axis, lens(hr), 1, lag, false, phase, budGrow, worn);
      marks.push(end.clone().addScaledVector(axis, 0.9));
    }
  }

  // The flowering stems, and low leafy shoots that round out the clump and hide its base.
  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;
  function clump(maturity, bloomYear, old) {
    const m = step(maturity), shoots = Math.round(lerp(S.young_shoots, P.shoots, m));
    for (let i = 0; i < shoots; i++) stem(i, 0, m, old);
    for (let i = 0; i < stemCount(S.first_bloom_stems, P.stems, bloomYear); i++) stem(i, bloomYear, m, old);
  }
  if (st.leafGrow > 0) clump(st.maturity, st.bloomYear, false);
  if ((st.dead && !st.leafGrow) || st.oldLeaves || st.oldStems) clump(st.lastMaturity, st.oldBloomYear, true);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), headsB.mesh(looks.headMat)]) if (mesh) root.add(mesh);
  // The first head is the one nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.z - a.z) };
}
