// Liatris aspera (button blazing star): a clump of narrow basal leaves and tall, unbranched stems,
// some of them bent over. The upper half of each stem is crowded with round flower heads. They open from the top down:
// green buttons, then shaggy purple balls, then closed brown heads, then tan balls of fluff, then
// empty stars that stand through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials: leaves,
// stems and heads. Each has one builder, so a plant needs no merge. The method follows
// asclepias-syriaca.js. Flowers and fluff get extra light where the sun or the sky reaches them
// (artistic).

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

// Leaf texture, read as data and not as a color: red = shade of the blade, green = the pale midrib.
function leafTexture() {
  const W = 64, H = 64, c = document.createElement('canvas'), rng = makeRng(41);
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(215,0,0)'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) { // Fine lines along the blade.
    g.fillStyle = `rgba(${rng.next() < 0.5 ? 170 : 250},0,0,0.3)`; g.fillRect(rng.uniform(0, W), 0, rng.uniform(1, 3), H);
  }
  g.globalCompositeOperation = 'lighter';
  const mid = g.createLinearGradient(W / 2 - 7, 0, W / 2 + 7, 0);
  mid.addColorStop(0, 'rgba(0,255,0,0)'); mid.addColorStop(0.4, 'rgba(0,255,0,1)'); mid.addColorStop(0.6, 'rgba(0,255,0,1)'); mid.addColorStop(1, 'rgba(0,255,0,0)');
  g.fillStyle = mid; g.fillRect(W / 2 - 7, 0, 14, H);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

// The head atlas, 1024 x 256, in columns of u. v = 0 is the first row of the canvas.
// * SHAG: florets side by side: tubes at v = 0, then pointed lobes, then long curly styles.
// * FLUFF: a brush of fine straight hairs, from v = 0 out.
// * FLORETS: small star flowers on a darker ground, for the dome inside an open head.
// * BRACTS: round overlapped bracts with pale margins; v from the base of the head to its top.
// * SOLID: plain white (the vertex color is the color).
const SHAG = [0, 0.25], FLUFF = [0.25, 0.5], FLORETS = [0.5, 0.6875], BRACTS = [0.6875, 0.9], SOLID = [0.92, 0.98];
const INSET = 0.008;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function headAtlas() {
  const W = 1024, H = 256, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const gray = (v, a = 1) => `rgba(${Math.round(v)},${Math.round(v)},${Math.round(v)},${a})`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  column(SHAG, (x0, w) => {
    for (let i = 0; i < 13; i++) { // Tubes that end in pointed lobes.
      const x = x0 + ((i + 0.5) * w) / 13 + rng.uniform(-4, 4), len = H * rng.uniform(0.42, 0.62), v = rng.uniform(165, 225);
      g.fillStyle = gray(v);
      g.beginPath(); g.moveTo(x - 6, 0); g.lineTo(x - 9, len * 0.65); g.lineTo(x - 13, len); g.lineTo(x - 3, len * 0.78); g.lineTo(x + 1, len * 1.05);
      g.lineTo(x + 4, len * 0.78); g.lineTo(x + 13, len * 0.97); g.lineTo(x + 9, len * 0.65); g.lineTo(x + 6, 0); g.fill();
    }
    for (let i = 0; i < 17; i++) { // Styles: long, pale, and curled at the end.
      const x = x0 + ((i + 0.5) * w) / 17, len = H * rng.uniform(0.7, 0.97), s = rng.next() < 0.5 ? -1 : 1, bend = rng.uniform(12, 40);
      g.strokeStyle = gray(rng.uniform(215, 255)); g.lineWidth = rng.uniform(4, 6.5);
      g.beginPath(); g.moveTo(x, H * 0.2); g.bezierCurveTo(x - s * bend * 0.6, len * 0.5, x + s * bend * 0.2, len * 0.8, x + s * bend, len); g.stroke();
    }
  });
  column(FLUFF, (x0, w) => {
    const base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, gray(200, 0.7)); base.addColorStop(0.35, gray(215, 0.25)); base.addColorStop(0.7, gray(235, 0));
    g.fillStyle = base; g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 130; i++) {
      const x = x0 + rng.uniform(0, w), len = H * rng.uniform(0.5, 0.98), dx = rng.uniform(-24, 24), v = rng.uniform(165, 255);
      const fade = g.createLinearGradient(0, 0, 0, len);
      fade.addColorStop(0, gray(v * 0.8, 0.9)); fade.addColorStop(0.7, gray(v, 0.85)); fade.addColorStop(1, gray(v, 0.25));
      g.strokeStyle = fade; g.lineWidth = rng.uniform(1, 2.2);
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + dx, len); g.stroke();
    }
  });
  column(FLORETS, (x0, w) => {
    g.fillStyle = gray(160); g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 70; i++) {
      const x = x0 + rng.uniform(0, w), y = rng.uniform(0, H), r = rng.uniform(16, 26), a0 = rng.uniform(0, TAU);
      for (let k = 0; k < 5; k++) {
        const a = a0 + (k * TAU) / 5;
        g.fillStyle = gray(rng.uniform(170, 245));
        g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.17, a, 0, TAU); g.fill();
      }
      g.fillStyle = gray(105); g.beginPath(); g.arc(x, y, r * 0.16, 0, TAU); g.fill();
    }
  });
  column(BRACTS, (x0, w) => {
    g.fillStyle = gray(150); g.fillRect(x0, 0, w, H);
    const rows = 4, cols = 2;
    for (let row = rows; row >= 0; row--) for (let i = -1; i <= cols; i++) { // Lower bracts lie over the ones above.
      const x = x0 + ((i + (row % 2 ? 0 : 0.5) + 0.25) * w) / cols, y = ((row + 0.35) * H) / rows, rx = (w / cols) * 0.56, ry = (H / rows) * 0.85;
      const shape = (k) => { g.beginPath(); g.ellipse(x, y, rx * k, ry * k, 0, 0, TAU); g.fill(); };
      g.fillStyle = gray(120); shape(1.08);
      g.fillStyle = 'rgb(255,238,240)'; shape(1);
      const body = g.createRadialGradient(x, y, ry * 0.1, x, y, ry * 0.95);
      body.addColorStop(0, gray(250)); body.addColorStop(0.7, gray(205)); body.addColorStop(1, gray(225));
      g.fillStyle = body; shape(0.86);
    }
  });
  g.fillStyle = '#fff'; g.fillRect(0.9 * W, 0, W, H);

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

// Leaves: opaque strips with a pale midrib. Both faces use the builder's normal, so a leaf seen
// from below is not black.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', 'vec4 leafTx = texture2D( map, vMapUv );')
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= leafTx.r * 1.2;
  if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.15 + vec3( 0.06, 0.07, 0.05 ), ${f3(G.under_pale)} );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.6 + vec3( 0.06, 0.06, 0.03 ), leafTx.g * ${f3(G.vein)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  m.customProgramCacheKey = () => `liatris-leaf|${[G.under_pale, G.through, G.sky, G.vein].map(f3).join(',')}`;
  return m;
}

// Heads: bracts, flowers, fluff and stars. Artistic license: florets and seed hairs are thin, so
// they get extra light (P.head_glow). Shag and fluff have soft edges: their alpha is a share of the
// pixel, and that share grows as the texture shrinks (alpha_boost), so a head stays a full ball of
// color far away.
function headMaterial(P) {
  const G = P.head_glow;
  const m = new THREE.MeshStandardMaterial({ map: headAtlas(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.8,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float u = vMapUv.x;
  float isShag = 1.0 - step( ${f3(SHAG[1])}, u );
  float isFluff = step( ${f3(FLUFF[0])}, u ) * ( 1.0 - step( ${f3(FLUFF[1])}, u ) );
  float isPetal = max( isShag, step( ${f3(FLORETS[0])}, u ) * ( 1.0 - step( ${f3(FLORETS[1])}, u ) ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 4.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  if ( isShag + isFluff > 0.5 ) {
    diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );
    if ( diffuseColor.a < 0.08 ) discard;
  } else diffuseColor.a = 1.0;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isPetal * ( ${f3(G.petal_through)} * behind * behind + ${f3(G.petal_wrap)} ) + isFluff * ( ${f3(G.fluff_through)} * behind * behind + ${f3(G.fluff_wrap)} )`,
        `mix( mix( 1.0, ${f3(G.petal_front)}, isPetal ), ${f3(G.fluff_front)}, isFluff )`,
        `isPetal * ${f3(G.petal_sky)} + isFluff * ${f3(G.fluff_sky)}`));
  };
  const key = `liatris-head|${[...Object.values(G), P.alpha_boost].map(f3).join(',')}`;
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

// A narrow leaf: a strip 3 vertices across, folded along the midrib. It leaves `base` toward the yaw
// phi at riseDeg above level and arches down by bendDeg toward its tip.
function leaf(b, segs, base, phi, len, width, riseDeg, bendDeg, roll, fold, c0, c1, colorTip = c1) {
  const first = b.count(), cp = Math.cos(phi), sp = Math.sin(phi), cr = Math.cos(roll), sr = Math.sin(roll);
  let { x, y, z } = base;
  for (let j = 0; j <= segs; j++) {
    const s = j / segs, e = rad(riseDeg - bendDeg * s * s), ce = Math.cos(e), se = Math.sin(e);
    if (j) { x += (cp * ce * len) / segs; y = Math.max(0.05, y + (se * len) / segs); z += (sp * ce * len) / segs; }
    // Half width: narrow at the base, widest past the middle of the lower half, a long point.
    const w = (width / 2) * (j === segs ? 0 : 0.42 + 0.58 * Math.sin(Math.PI * Math.min(1, 0.12 + s * 0.88)));
    const c = s < 0.35 ? mix(c0, c1, s / 0.35) : mix(c1, colorTip, (s - 0.35) / 0.65);
    // Side vector (S) and blade normal (N), rolled about the leaf's length.
    const Nx = -cp * se * cr + sp * sr, Ny = ce * cr, Nz = -sp * se * cr - cp * sr;
    const Sx = -sp * cr - cp * se * sr, Sy = ce * sr, Sz = cp * cr - sp * se * sr;
    for (const o of [-1, 0, 1]) {
      const up = fold * Math.abs(o) * w, l = 1 / Math.hypot(1, o * fold);
      b.vert(x + Sx * o * w + Nx * up, Math.max(0.03, y + Sy * o * w + Ny * up), z + Sz * o * w + Nz * up,
        (Nx - Sx * o * fold) * l, (Ny - Sy * o * fold) * l, (Nz - Sz * o * fold) * l, c, (o + 1) / 2, s);
    }
  }
  b.rows(first, segs + 1, 3);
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

// The frame of one head: origin at the stem, `a` out along the head's axis, scaled by `size`.
// vert() takes a place and a normal in the head's own frame (y = along the axis).
function headFrame(b, origin, axis, size, turn) {
  const e1 = V(0, 0, 0).crossVectors(axis, Math.abs(axis.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), e2 = V(0, 0, 0).crossVectors(axis, e1);
  const dir = (x, y, z) => [e1.x * x + axis.x * y + e2.x * z, e1.y * x + axis.y * y + e2.y * z, e1.z * x + axis.z * y + e2.z * z];
  return {
    b, turn,
    vert(x, y, z, nx, ny, nz, c, u, v) {
      const p = dir(x * size, y * size, z * size), n = dir(nx, ny, nz), l = 1 / (Math.hypot(nx, ny, nz) || 1);
      b.vert(origin.x + p[0], origin.y + p[1], origin.z + p[2], n[0] * l, n[1] * l, n[2] * l, c, u, v);
    },
  };
}

// Part of an egg shape around the head's axis, from the polar angle th0 to th1 (0 = the top).
// The texture column runs around it, mirrored every 90 degrees, so it has no seam.
// lump: moves every other vertex in and out, for the bumpy outline of the bracts.
const SIDES = 8, WAVE = [0, 0.5, 1, 0.5];
function dome(F, { cy, rx, ry, th0, th1, rows, col, cTop, cBase, lump = 0, v0 = 0, v1 = 1, sides = SIDES }) {
  const first = F.b.count();
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, th = lerp(th0, th1, t), s = Math.sin(th), co = Math.cos(th), c = mix(cTop, cBase, t), v = lerp(v1, v0, t);
    for (let i = 0; i <= sides; i++) {
      const ph = F.turn + (TAU * i) / sides, x = Math.cos(ph), z = Math.sin(ph), k = 1 + (((i + j) % 2) * 2 - 1) * lump * s;
      F.vert(x * s * rx * k, cy + co * ry * k, z * s * rx * k, (x * s) / rx, co / ry, (z * s) / rx, c, inCol(col, WAVE[i % 4]), v);
    }
  }
  F.b.rows(first, rows + 1, sides + 1, { point0: th0 < 0.01, point1: th1 > Math.PI - 0.01 });
}

// A ring of cards that stand out from the head like a brush: florets or seed hairs. Each card leaves
// the ball (radius r) at the polar angle `at`, points along `flare`, and curls by `curl` toward its tip.
// jag: every other edge leans up or down by this angle, so neighbor rings mesh and do not read as brims.
const CARDS = 6;
function brush(F, { cy, r, at, flare, len, curl = 0, rows = 1, col, c0, c1, twist = 0, jag = 0 }) {
  const first = F.b.count();
  const R = [Math.sin(at) * r, Math.sin(at) * r], H = [cy + Math.cos(at) * r, cy + Math.cos(at) * r];
  for (let j = 0; j <= rows; j++) {
    const s = j / rows, a = flare + curl * (s - 0.5 / rows), c = mix(c0, c1, s);
    if (j) for (const e of [0, 1]) { const g = a + (e ? jag : -jag); R[e] += (Math.sin(g) * len) / rows; H[e] += (Math.cos(g) * len) / rows; }
    for (let i = 0; i <= CARDS; i++) {
      const rr = R[i % 2], Y = H[i % 2];
      const ph = F.turn + twist + (TAU * i) / CARDS, x = Math.cos(ph), z = Math.sin(ph);
      // Lit like the surface of a ball, not like flat cards.
      F.vert(x * rr, Y, z * rr, x * rr, Y - cy + 0.1, z * rr, c, inCol(col, i % 2), 0.01 + s * 0.97);
    }
  }
  F.b.rows(first, rows + 1, CARDS + 1);
}

// An empty head: dry bracts spread like the petals of a star around a pale disc.
function star(F, P, rng, spread, cIn, cEdge) {
  const n = 8, L = P.bud_radius_in * 1.25, r0 = P.bud_radius_in * 0.35, y0 = P.bud_radius_in * 0.7;
  for (let i = 0; i < n; i++) {
    const ph = F.turn + ((i + rng.uniform(-0.25, 0.25)) * TAU) / n, x = Math.cos(ph), z = Math.sin(ph), len = L * rng.uniform(0.75, 1.1);
    const a = rad(lerp(25, 78, spread) + rng.uniform(-14, 14)), a2 = a + rad(25), first = F.b.count();
    let R = r0, Y = y0;
    for (const [w, step, ang, c] of [[0.05, 0, a, cEdge], [0.1, 0.6, a, cIn], [0, 0.4, a2, cIn]]) {
      R += Math.sin(ang) * len * step; Y += Math.cos(ang) * len * step;
      for (const o of [-1, 1]) F.vert(x * R - z * w * o, Y, z * R + x * w * o, -x * Math.cos(ang), Math.sin(ang), -z * Math.cos(ang), c, inCol(SOLID, 0.5), 0.5);
    }
    F.b.rows(first, 3, 2, { point1: true });
  }
  dome(F, { cy: y0 * 0.55, rx: r0 * 1.15, ry: y0 * 0.6, th0: 0, th1: Math.PI, rows: 2, col: SOLID, cTop: cIn, cBase: cEdge });
}

// ---- The heads through the year ----

// One head at the stem's stage `phase` (see plantState in season.js). x: its place on the spike,
// 0 at the top and 1 at the bottom. Heads open, fade and shed from the top down.
function head(b, P, S, rng, origin, axis, size, x, phase, budGrow, st, old) {
  const F = headFrame(b, origin, axis, size, rng.uniform(0, TAU));
  const jit = rng.uniform(-1, 1), keep = rng.next(), tone = rng.uniform(0.9, 1.08);
  const at = 2 + S.open_span * x + jit * 0.05;
  const open = ramp(at - 0.03, at + 0.14, phase);
  const from = S.fade_start + S.fade_span * x + jit * 0.05, fade = ramp(from, from + 0.25, phase);
  const fl = S.fluff_start + S.fluff_span * x + jit * 0.06, fluff = ramp(fl, fl + 0.14, phase);
  const gone = keep < S.winter_fluff_keep ? 0 : ramp(S.fluff_loss + keep * 0.1, S.fluff_loss + keep * 0.1 + 0.05, phase);
  const worn = old || st.dead ? 1 : ramp(4.85, 5, phase);
  const R = P.bud_radius_in;

  if (gone >= 1 || (gone > 0 && fluff >= 1 && gone > 0.5)) { // Empty.
    star(F, P, rng, rng.uniform(0.45, 1), mix(rgb(S.star_color), rgb(S.winter_star_color), worn * 0.85), rgb(S.star_dark_color));
    return;
  }
  if (fluff > 0) { // A ball of tan hairs, over a small dark cup.
    const k = lerp(0.35, 1, fluff) * lerp(1, 0.72, worn), L = (S.fluff_radius_in - R * 0.7) * k, cy = R * 1.25;
    const c1 = scaled(mix(rgb(S.fluff_color), rgb(S.winter_fluff_color), worn), tone), c0 = mix(rgb(S.fluff_deep_color), rgb(S.star_dark_color), worn * 0.35);
    dome(F, { cy: R * 0.75, rx: R * 0.72, ry: R * 0.8, th0: Math.PI * 0.45, th1: Math.PI, rows: 2, sides: 6, col: BRACTS, cTop: rgb(S.seed_head_color), cBase: rgb(S.star_dark_color) });
    // A core fills the gaps between the hairs, and the top ring leans across the middle to hide it.
    dome(F, { cy, rx: L * 0.5, ry: L * 0.5, th0: 0, th1: Math.PI * 0.8, rows: 2, sides: 6, col: FLUFF, cTop: mix(c0, c1, 0.6), cBase: c0, v0: 0.42, v1: 0.02 });
    for (const [deg, twist] of [[12, 0.1], [40, 0.5], [68, 0], [96, 0.5], [126, 0]]) {
      brush(F, { cy, r: R * 0.5 * k, at: rad(deg), flare: rad(deg < 20 ? -24 : deg), len: L * 1.15, col: FLUFF, c0, c1, twist, jag: rad(deg < 20 ? 8 : 12) });
    }
    return;
  }
  if (open > 0 && fade < 1) { // In flower: a cup of bracts, a dome of florets, and a shaggy brush.
    const k = lerp(0.3, 1, open) * lerp(1, 0.55, fade), dead = rgb(S.fade_color), L = P.floret_length_in * k, D = P.floret_dome_in * lerp(0.8, 1, k);
    const tip = scaled(mix(rgb(P.flower_tip_color), dead, fade), tone), mid = scaled(mix(rgb(P.flower_color), dead, fade), tone), deep = mix(rgb(P.flower_deep_color), scaled(dead, 0.6), fade);
    const cy = R * 1.3;
    dome(F, { cy: R * 0.85, rx: R * 0.7, ry: R * 0.88, th0: Math.PI * 0.42, th1: Math.PI, rows: 2, sides: 6, col: BRACTS, cTop: rgb(P.bract_open_color), cBase: rgb(P.bud_base_color) });
    dome(F, { cy, rx: D, ry: D * 0.95, th0: 0, th1: Math.PI * 0.6, rows: 2, sides: 6, col: FLORETS, cTop: mix(mid, tip, 0.4), cBase: mix(deep, mid, 0.7) });
    // Rings of florets from the rim of the cup to the top, close enough to read as one round ball.
    brush(F, { cy, r: D * 0.8, at: rad(104), flare: rad(112 + 15 * fade), len: L * 1.1, col: SHAG, c0: mid, c1: tip, jag: rad(12) });
    for (const [deg, twist] of [[78, 0.5], [55, 0], [34, 0.5], [12, 0.1]]) {
      brush(F, { cy, r: D * 0.8, at: rad(deg), flare: rad(deg < 20 ? -22 : deg * 1.02), len: L, col: SHAG, c0: mid, c1: tip, twist, jag: rad(deg < 20 ? 8 : 15) });
    }
    return;
  }
  // Closed: a green button before the flowers, a brown one after them. A tuft shows at its mouth.
  const seed = phase > 2 && fade >= 1, k = seed ? 1 : lerp(0.35, 1, budGrow), dry = seed ? ramp(3, 4.3, phase) : 0;
  const blush = seed ? 0 : ramp(at - 0.35, at, phase);
  const top = seed ? mix(rgb(S.seed_head_tip_color), rgb(S.seed_head_color), dry) : mix(rgb(P.bud_color), rgb(P.flower_tip_color), blush * 0.35);
  dome(F, { cy: R * k * (seed ? 1.12 : 0.95), rx: R * k * (seed ? 0.86 : 1), ry: R * k * (seed ? 1.2 : 1), th0: 0, th1: Math.PI, rows: 4, col: BRACTS,
    cTop: scaled(top, tone), cBase: seed ? rgb(S.seed_head_color) : rgb(P.bud_base_color), lump: 0.1 });
  if (seed) brush(F, { cy: R * 1.7, r: R * 0.3, at: rad(40), flare: rad(20), len: R * 0.75, col: SHAG, c0: rgb(S.fade_color), c1: rgb(S.fluff_color) });
}

// ---- The plant ----

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.55, oldStems: false, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, decay = st.oldDecay || 0;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spread = plant.spread_in.value;
  const prng = makeRng(seed * 13 + 5);
  // A clump is one plant: its stems share a height (from height_in), each a little off.
  const plantH = bell(prng, lo, hi);
  const plantR = bell(prng, spread.min, spread.max) / 2, crownR = plantR * P.crown_share;
  // Each plant's own turn of the leaf spiral, windward side and number of stems.
  const turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU), full = Math.round(prng.uniform(P.stems[0] - 0.5, P.stems[1] + 0.49)), most = P.stems[1];
  const stems = builder(1024), leaves = builder(4096), headsB = builder(16384), marks = [];

  const crownSpot = (i, rng) => { // Place i in the crown. Later places are farther out, so the clump grows outward.
    const r = crownR * Math.sqrt((i + rng.next() * 0.8) / most), yaw = turned + i * GOLDEN + rng.uniform(-0.4, 0.4);
    return { r, yaw, base: V(Math.cos(yaw) * r, 0, Math.sin(yaw) * r) };
  };
  const green = rgb(P.leaf_color), young = rgb(P.leaf_young_color), redBase = rgb(P.leaf_base_color);
  // The color of a leaf. up: 0 at the ground, 1 at the top of the stem. Fall color starts low.
  function leafColor(rng, up, fresh, dead) {
    const shade = rng.uniform(0.85, 1.12), pick = rng.next();
    if (dead) return scaled(mix(rgb(S.dead_leaf_color), rgb(S.dead_leaf_color_2), pick), shade);
    const c = mix(mix(green, young, fresh), mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), pick * 0.8), clamp01(st.fall * (2.1 - up) - 0.2 * pick));
    return scaled(c, shade);
  }

  // The tuft of basal leaves. old: last year's, flat and dead.
  function basal(m, { old = false } = {}) {
    const n = Math.round(lerp(S.young_leaves, P.basal_leaves, Math.pow(m, 1.3))), size = lerp(S.young_leaf_size, 1, m);
    const dead = old || st.dead ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 211 + i * 7 + 1);
      const { r, yaw, base } = crownSpot((i % most) + 0.4, rng);
      const phi = yaw + rng.uniform(-2.4, 2.4), out = (r / Math.max(crownR, 0.1)) * 14;
      const full = rng.uniform(...P.basal_leaf_length_in) * size, late = rng.uniform(0, 0.35), grow = dead ? 1 : ramp(late, late + 0.65, st.leafGrow);
      const rise = lerp(P.basal_leaf_rise_deg[0], P.basal_leaf_rise_deg[1], rng.next()) - out, bend = P.basal_leaf_bend_deg * rng.uniform(0.5, 1.3), roll = rng.uniform(-0.4, 0.4), stay = rng.next();
      if (grow <= 0 || (old && stay < decay)) continue;
      const c = leafColor(rng, 0, (1 - st.leafGrow) * 0.8, dead);
      const len = full * lerp(0.15, 1, grow) * (dead ? 0.8 : 1);
      leaf(leaves, 4, base, phi, len, P.basal_leaf_width_in * lerp(0.45, 1, size) * (dead ? 0.55 : 1) * lerp(0.6, 1, grow),
        dead ? rise * lerp(0.4, 0.1, decay) : rise + (1 - grow) * 10, dead ? bend * 0.5 : bend * grow, roll * (1 + dead * 2), P.leaf_fold,
        dead ? c : mix(c, redBase, 0.6), c);
    }
  }

  // One flowering stem. Last year's stems keep the shape that they had in December, then lean over
  // and go one by one in spring.
  function stem(i, bloomYear, { old = false } = {}) {
    const rng = makeRng(seed * 101 + i);
    const { r, yaw, base } = crownSpot(i, rng);
    const H = Math.min(hi, Math.max(lo * 0.8, plantH * rng.uniform(...P.stem_height_share))) * (bloomYear === 1 ? S.first_bloom_height : 1);
    const lazy = rng.next() < P.lazy_stem_chance ? P.lazy_stem_lean_deg : 0, tip = rng.uniform(4, 18), go = rng.uniform(0.55, 1);
    if (old && decay > go) return;
    // A stem that flops without neighbors (see habit.js): each one another amount, and its top turns up to the light again.
    const flop = Math.max(0, lazy - 12) * makeRng(seed * 977 + i).uniform(0.6, 1.3);
    const lean = rad(rng.uniform(0.5, P.stem_lean_deg) + (r / Math.max(crownR, 0.1)) * P.edge_lean_deg + Math.min(12, lazy) + flop * 1.5 + (old ? decay * tip : 0));
    const sway = rng.uniform(-1, 1) * P.stem_sway, sway2 = rng.uniform(-1, 1) * P.stem_sway;
    const share = rng.uniform(...P.spike_share);
    const g = old || st.dead ? 1 : Math.max(st.stemGrow, S.shoot_height * st.leafGrow);
    // Each stem leans its own way, so some cross, and then bends further over. One or two bend far.
    const br = makeRng(seed * 701 + i), dir = yaw + br.uniform(-1, 1) * P.stem_cross, far = br.next() < P.bent_stem_chance;
    let arc = rad(far ? br.uniform(...P.bent_stem_deg) : br.uniform(...P.stem_bend_deg)) - rad(flop * 1.6);
    if (Math.abs(arc) < 0.01) arc = 0.01;
    const late = i ? br.uniform(...P.stem_lag) : 0, drift = Math.sin(rad(P.windward_deg)) * H, wx = Math.cos(windward) * drift, wz = Math.sin(windward) * drift;
    const cy = Math.cos(dir), sy = Math.sin(dir);
    // The full-grown stem's path: q = 0 at the ground, 1 at the top. A young stem follows its lower part.
    const path = (q) => {
      const s = Math.sin(Math.PI * q) * sway * H, s2 = Math.sin(TAU * q) * sway2 * H * 0.4;
      const out = (H * (Math.cos(lean) - Math.cos(lean + arc * q))) / arc, up = (H * (Math.sin(lean + arc * q) - Math.sin(lean))) / arc;
      return V(base.x + cy * (out + s2) - sy * s + wx * q * q, up, base.z + sy * (out + s2) + cy * s + wz * q * q);
    };
    const tangent = (q) => path(q + 0.02).sub(path(q - 0.02)).normalize();
    // A growing stem lengthens at its tip: the parts for the upper stem wait there, packed together.
    const p = 4 + 60 * Math.pow(g, 6), raw = (f) => Math.pow(Math.pow(f, -p) + Math.pow(g, -p), -1 / p), top = raw(1);
    const place = (f) => (g * raw(f)) / top;

    // The stem: dark red low down, green at a growing tip.
    const deadC = rgb(S.dead_stem_color), brown = old || st.dead ? 1 : st.fall * 0.7;
    const cTop = mix(rgb(P.stem_color_young), rgb(P.stem_color_top), ramp(0.6, 1, g));
    const pts = [], radii = [], cols = [], k = P.stem_rows, W = (P.stem_width_in / 2) * Math.min(1, 0.55 + H / 70) * lerp(0.5, 1, g);
    for (let j = 0; j <= k; j++) {
      const s = j / k;
      pts.push(path(g * s)); radii.push(W * lerp(1, 0.45, s)); cols.push(mix(mix(rgb(P.stem_color_base), cTop, s), deadC, brown));
    }
    tube(stems, pts, radii, cols, 5);

    // Leaves in a spiral, long and narrow low down, small up in the spike.
    const nL = Math.round(P.stem_leaves * Math.min(1, 0.45 + H / 60)), dead = old || st.dead ? 1 : 0;
    for (let j = 0; j < nL; j++) {
      const lr = makeRng(seed * 307 + i * 97 + j);
      const f = lerp(0.03, P.stem_leaf_top, (j + lr.uniform(0.1, 0.9)) / nL), up = f / P.stem_leaf_top, wait = f / g;
      const phi = j * GOLDEN + yaw + lr.uniform(-0.3, 0.3), len = lerp(P.stem_leaf_length_in[0], P.stem_leaf_length_in[1], Math.pow(up, 0.75)) * lr.uniform(0.8, 1.2) * Math.min(1, 0.55 + H / 70);
      const rise = lerp(...P.stem_leaf_rise_deg, up) + lr.uniform(-10, 10), bend = P.stem_leaf_bend_deg * lr.uniform(0.4, 1.5), roll = lr.uniform(-0.4, 0.4), stay = lr.next();
      if (wait > 3 || (dead && stay > S.dead_leaf_keep * (1 - decay))) continue;
      const tight = ramp(0.75, 1.5, wait) * (dead ? 0 : 1), size = lerp(1, 0.4, tight) * (dead ? 0.7 : 1);
      const c = leafColor(lr, up, tight * 0.8, dead);
      // Leaves at a growing tip stand up in a brush. Dead leaves hang and curl.
      leaf(leaves, up > 0.5 ? 2 : 3, path(place(f)), phi, Math.max(len, tight * 2.6) * size, lerp(...P.stem_leaf_width_in, up) * (dead ? 0.6 : lerp(1, 0.75, tight)),
        dead ? rise - 45 : lerp(rise, 80, tight), dead ? 80 : bend, roll * (1 + dead * 2), P.leaf_fold, c, c);
    }

    // Heads in a spiral on the upper part of the stem. One sits on the tip.
    // Each stem opens, fades and sheds a little after the first one (stem_lag).
    if (!(old || st.dead) && st.head < 1) return;
    const phase = old || st.dead ? 5 : st.head < 2 ? st.head : Math.max(1, st.head - late * ramp(5, 4.5, st.head));
    const n = Math.min(P.heads_max, Math.max(4, Math.round((H * share) / P.head_spacing_in)));
    const budGrow = ramp(0.68, 1, g);
    for (let j = 0; j < n; j++) {
      const hr = makeRng(seed * 503 + i * 97 + j);
      const x = j / (n - 1), f = 1 - share * clamp01(x + (j ? hr.uniform(-P.head_scatter, P.head_scatter) / n : 0)), q = place(f);
      const at = path(q), t = tangent(q), phi = j * GOLDEN * 1.03 + yaw + hr.uniform(-0.3, 0.3);
      const out = V(Math.cos(phi), 0, Math.sin(phi)), tilt = P.head_tilt * hr.uniform(0.7, 1.3);
      const axis = out.clone().addScaledVector(t, j ? tilt : 1.6).normalize(); // The top head tips over, so it shows its face.
      const size = hr.uniform(...P.head_size) * (j === 0 ? 1.08 : lerp(0.86, 1.04, Math.min(1, x * 3)) - 0.12 * ramp(0.75, 1, x));
      const origin = j ? at.clone().addScaledVector(out, 0.05) : at;
      head(headsB, P, S, hr, origin, axis, size, x, phase, budGrow * lerp(1, 0.75, x), st, old);
      if (j === Math.floor(n * 0.35)) marks.push(origin.clone().addScaledVector(axis, 0.4));
    }
  }

  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const last = Math.round(st.lastMaturity * 20) / 20, count = (year) => stemCount(S.first_bloom_stems, full, year, P.stem_years);
  if (st.leafGrow > 0) basal(Math.round(st.maturity * 20) / 20);
  else if (st.dead) basal(last);
  if (st.oldLeaves) basal(last, { old: true });
  if (st.blooms && st.leafGrow > 0 && !(st.dead && st.winterForm !== 'standing')) {
    for (let i = 0; i < count(st.bloomYear); i++) stem(i, st.bloomYear);
  }
  if (st.oldStems) for (let i = 0; i < count(st.oldBloomYear); i++) stem(i, st.oldBloomYear, { old: true });

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), headsB.mesh(looks.headMat)]) if (mesh) root.add(mesh);
  // The first head is the one nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.z - a.z) };
}
