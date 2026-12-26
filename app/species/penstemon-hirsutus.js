// Penstemon hirsutus (hairy beardtongue): a small, slender plant. Several thin, reddish, hairy stems rise
// from a low rosette. In late May and June each one carries loose pairs of nodding, tubular flowers, pale
// lavender with white lips. Then small capsules turn brown on the standing stems. The rosette stays through
// the winter, and turns partly red to burgundy in fall.
// penstemon-digitalis.js and penstemon-strictus.js use this code too. Their look files set the optional values, which are marked
// "optional" below; without them this file draws the hairy beardtongue.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// The builder and the light code come from echinacea-purpurea.js, which does not export them. Color comes
// from vertex colors, so every stage of every plant shares the same 3 materials: leaves, stems, and
// "bloom" (flowers and capsules).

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

// Leaf texture: a pale midrib, faint side veins and hairs. The strip's shape makes the outline.
// Light gray, so the vertex color sets the real color.
function leafTexture(P) {
  const W = 64, H = 256, c = document.createElement('canvas'), rng = makeRng(47);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#cccccc'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < (P.leaf_hairs ?? 400); i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '90,90,90'},0.1)`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(1, 4), rng.uniform(3, 10)); }
  g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 1.5;
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const y = H * (0.2 + i * 0.13); g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + s * 16, y + 16, W / 2 + s * 26, y + 46); g.stroke(); }
  g.fillStyle = '#f2f2f2'; g.fillRect(W / 2 - 2, 0, 4, H);
  return atlasTexture(g, W, H);
}

// The bloom atlas, 256 x 128, in columns of u:
// * TUBE: fine stripes along the flower's tube. * PLAIN: white, for capsules and stalks.
// * FACE: the open mouth from the front, on a clear ground: 2 short lobes at the top (v = 0), 3 long lobes below,
//   and a yellow beard in the throat. P.face "broad" (optional): 5 rounded lobes, a pale throat and fine violet lines.
const TUBE = [0, 0.25], PLAIN = [0.25, 0.5], FACE = [0.5, 1];
const INSET = 0.012; // Keeps the smaller mip levels of one column out of the next.
function bloomAtlas(P) {
  const W = 256, H = 128, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W / 2, H);
  for (let i = 0; i < 5; i++) { g.fillStyle = gray(i % 2 ? 236 : 222); g.fillRect(4 + i * 13, 0, 4, H); }
  const cx = W * 0.75, cy = H * 0.42, lobe = (a, len, wide, v) => {
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.fillStyle = gray(v); g.beginPath(); g.moveTo(-wide * 0.35, 0); g.bezierCurveTo(-wide * 0.8, len * 0.6, -wide * 0.6, len, 0, len); g.bezierCurveTo(wide * 0.6, len, wide * 0.8, len * 0.6, wide * 0.35, 0); g.fill();
    g.restore();
  };
  if (P.face === 'broad') {
    for (const s of [-1, 1]) lobe(Math.PI - s * 0.5, H * 0.41, H * 0.4, 238);
    for (const s of [-1, 1]) lobe(s * 1.05, H * 0.5, H * 0.4, 246);
    lobe(0, H * 0.56, H * 0.42, 255);
    const throat = g.createRadialGradient(cx, cy, 0, cx, cy, H * 0.17);
    throat.addColorStop(0, 'rgba(150,140,140,1)'); throat.addColorStop(0.7, 'rgba(215,208,214,0.9)'); throat.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = throat; g.beginPath(); g.arc(cx, cy, H * 0.17, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(150,90,170,0.55)'; g.lineWidth = 1.2;
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(cx + i * 4, cy + H * 0.08); g.lineTo(cx + i * 8, cy + H * 0.26); g.stroke(); }
    return atlasTexture(g, W, H);
  }
  for (const s of [-1, 1]) lobe(Math.PI - s * 0.55, H * 0.4, H * 0.32, 236);
  for (const s of [-1, 1]) lobe(s * 0.95, H * 0.5, H * 0.34, 246);
  lobe(0, H * 0.56, H * 0.36, 255);
  const throat = g.createRadialGradient(cx, cy, 0, cx, cy, H * 0.2);
  throat.addColorStop(0, 'rgba(150,118,150,1)'); throat.addColorStop(0.6, 'rgba(206,186,212,0.9)'); throat.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = throat; g.beginPath(); g.arc(cx, cy, H * 0.2, 0, TAU); g.fill();
  g.fillStyle = '#f0c64a'; g.beginPath(); g.ellipse(cx, cy + H * 0.1, H * 0.045, H * 0.1, 0, 0, TAU); g.fill();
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

// Leaves: the normals lean up (see leaf), so both faces of a leaf use the same one. The underside is paler.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(P), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: P.leaf_roughness });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.05, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, f3(G.sky)));
  };
  const key = `penstemon-hirsutus-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Flowers and capsules. Artistic license: the flowers are thin, so they get extra light (P.sun_glow):
// * through: the sun behind the petal. wrap: the sun from any side. rim: the edges of a lit petal.
// * sky: sky light through the petals, so a flower in shade still reads.
function bloomMaterial(P) {
  const G = P.sun_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomAtlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.75,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isPetal = 1.0 - step( ${f3(TUBE[1])}, vMapUv.x ) + step( ${f3(FACE[0])}, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than about 45 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 2.5 ) );`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = smoothstep( 0.25, 0.55, diffuseColor.a * ( 1.0 + 0.25 * lod ) );
  if ( diffuseColor.a < 0.04 ) discard;`)
      // Both faces use the builder's normals.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isPetal * ( ${f3(G.through)} * behind * behind + ${f3(G.wrap)} + ${f3(G.rim)} * pow( 1.0 - abs( dot( geometryNormal, geometryViewDir ) ), 2.0 ) )`, `isPetal * ${f3(G.sky)}`));
  };
  const key = `penstemon-hirsutus-bloom|${[G.through, G.wrap, G.rim, G.sky].map(f3).join(',')}`;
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

// Leaf outlines, as a share of the full width along the length. SPOON: a rosette leaf, widest near the tip, on
// a long stalk. LANCE: a stem leaf, widest low down, with a long point.
const SPOON = (s) => (s < 0.65 ? lerp(0.16, 1, ease(s / 0.65)) : Math.sqrt(1 - Math.pow((s - 0.65) / 0.35, 2)) * 0.95 + 0.05);
const LANCE = (s) => (s < 0.3 ? lerp(0.5, 1, ease(s / 0.3)) : Math.pow(1 - (s - 0.3) / 0.7, 0.85) + 0.02);
// The same, broad at the foot, so that a pair clasps the stem (P.stem_leaf_clasp, optional).
const CLASP = (s) => (s < 0.25 ? lerp(0.8, 1, ease(s / 0.25)) : Math.pow(Math.max(0, 1 - (s - 0.25) / 0.75), 0.85) + 0.02);

// ---- Flowers ----

// Rings of 4 vertices around the axis d from `at`. rings: [distance, radius, color].
function lathe(b, at, d, rings, u0, u1) {
  const [e1, e2] = perp(d), first = b.count();
  rings.forEach(([t, r, c], j) => {
    for (let s = 0; s < 5; s++) { // 5 columns: the last one closes the ring, with its own u.
      const a = (TAU * s) / 4 + 0.6, x = Math.cos(a), y = Math.sin(a), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(at.x + d.x * t + nx * r, at.y + d.y * t + ny * r, at.z + d.z * t + nz * r, nx, ny + 0.3, nz, c, lerp(u0 + INSET, u1 - INSET, s / 4), j / (rings.length - 1));
    }
  });
  b.rows(first, rings.length, 5);
}

// The mouth: a card of 4 triangles that faces along d, with its middle inside the tube, so that the white lobes
// flare forward and show from the side too. The lower lobes are longer.
function mouth(b, at, d, R, c) {
  const side = V(-d.z, 0, d.x).normalize(), down = V(0, 0, 0).crossVectors(d, side), u = (FACE[0] + FACE[1]) / 2;
  // The normals lean up, so the white stays clear on a flower that hangs.
  if (down.y > 0) { down.negate(); side.negate(); }
  const m = b.vert(at.x - d.x * R * 0.22, at.y - d.y * R * 0.22, at.z - d.z * R * 0.22, d.x, d.y + 1.3, d.z, c, u, 0.42), first = b.count();
  for (const [i, j] of [[-1, -0.72], [1, -0.72], [1, 1.1], [-1, 1.1]]) {
    const f = j > 0 ? 0.1 : 0.25;
    b.vert(at.x + side.x * i * R + down.x * j * R + d.x * f * R, at.y + side.y * i * R + down.y * j * R + d.y * f * R, at.z + side.z * i * R + down.z * j * R + d.z * f * R,
      d.x + side.x * i * 0.3, d.y + 1.4, d.z + side.z * i * 0.3, c, lerp(FACE[0] + INSET, FACE[1] - INSET, (i + 1) / 2), j < 0 ? 0.005 : 0.995);
  }
  for (let i = 0; i < 4; i++) b.tri(m, first + i, first + ((i + 1) % 4));
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.75, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winter: 0, winterForm: 'evergreen' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, wear = st.winter || 0;
  looks = looks || sharedLooks(P, seed);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in?.value || P.spread_in, prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lerp(lo, hi, 0.35), hi), R = bell(prng, lerp(spread.min, spread.max, 0.3), spread.max) / 2, hue = prng.next(), turned = prng.uniform(0, TAU), tone = prng.next(), windward = yawDir(prng.uniform(0, TAU));
  const petal = mix(rgb(P.flower_colors[0]), rgb(P.flower_colors[1]), hue), greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), tone);
  const leaves = builder(2500), stems = builder(3000), bloom = builder(8000), heads = [], plain = (PLAIN[0] + PLAIN[1]) / 2;
  // The flowers' own clock: -1 the stems start, 0 the first flowers open, 1 the last ones open, 2 all have dropped,
  // 3 the capsules are dry. P.flower_lead (optional) opens the flowers earlier, while the stems still grow, and
  // P.flower_speed (optional) makes the flowers of one plant pass faster than bloom_days.
  const clock = (st.head >= 2 ? (st.head - 2) * (P.flower_speed ?? 1) : st.stemGrow - 1) + (P.flower_lead ?? 0);

  // ---- The rosette ----
  // It never goes away. red: how far the leaves have turned. A leaf keeps its place from year to year. In spring
  // the old leaves go one by one (decay) while the new ones come up.
  function rosette(maturity, growth, red, worn, decay) {
    const m = ramp(0.2, 1, maturity), n = Math.round(lerp(S.seedling_leaves, P.leaf_count, m)), size = lerp(S.young_leaf_size, 1, m), crowns = Math.max(1, Math.round(P.crowns * m));
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), crown = i % crowns, rank = Math.floor(i / crowns) / Math.ceil(n / crowns); // rank: 0 the inner leaves of a crown, 1 the outer ones.
      const ca = turned + crown * GOLDEN, cr = R * P.crown_share * Math.sqrt(crown / P.crowns), phi = turned + i * 2.1 + crown + rng.uniform(-0.4, 0.4), len0 = rng.uniform(...P.leaf_length_in), wide = P.leaf_width_in * rng.uniform(0.8, 1.2), rise0 = lerp(P.leaf_rise_deg[1], P.leaf_rise_deg[0], rank) + rng.uniform(-10, 10), bend0 = rng.uniform(...P.leaf_bend_deg), roll = rng.uniform(-0.5, 0.5), swing = rng.uniform(-0.5, 0.5), shade = rng.uniform(0.82, 1.15), when = rng.next(), pick = rng.next();
      if (decay > 0.15 + 0.7 * when) continue;
      const own = clamp01(growth * 1.4 - 0.4 * when);
      if (own < 0.05) continue;
      const turn = ramp(pick * 0.6, pick * 0.6 + 0.4, red) * (pick < S.green_leaf_share ? 0.25 : 1);
      const live = mix(greenC, rgb(P.young_leaf_color), (1 - own) * 0.9 + 0.2 * (1 - rank)), c = scaled(mix(mix(live, mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), when), turn), rgb(S.winter_leaf_color), worn * 0.45), shade);
      const len = len0 * size * lerp(0.3, 1, own);
      leaf(leaves, P, P.leaf_segments, SPOON, V(Math.cos(ca) * cr, 0.1, Math.sin(ca) * cr), phi, len, wide * Math.sqrt(size) * lerp(0.35, 1, own), lerp(lerp(80, rise0, own), 12, worn * 0.7), bend0 * own, roll, swing, scaled(mix(c, rgb(P.leaf_stalk_color), 0.4), 0.95), scaled(c, 1.08));
    }
  }

  // ---- Flower stems ----
  // old: a dead stem, in December (this year's) or from January on (last year's). Both use the same values, so
  // nothing changes on New Year's night. decay: how far the old stems have gone in spring.
  function stem(i, year, old, decay) {
    const rng = makeRng(seed * 101 + i), yaw = turned + i * GOLDEN + rng.uniform(-0.5, 0.5), place = Math.sqrt((i + 0.2) / P.stems), wild = rng.next(), lean0 = rng.uniform(...P.stem_lean_deg), bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), wave = rng.uniform(0, TAU), high = rng.next(), falls = rng.next(), lag = i ? rng.uniform(...P.stem_lag) : 0, shade = rng.uniform(0.88, 1.12);
    if (decay > 0.1 + 0.6 * falls) return; // The old stems break off one by one.
    const x = old ? 9 : clock - lag, g = old ? 1 : ease(ramp(-0.95, 0.35, x)), dry = old ? 1 : st.fall;
    const full = plantH * (i ? lerp(P.stem_height_share, 1, high) : 0.96) * (year === 1 ? S.first_bloom_height : 1), h = full * g;
    if (h < 0.6) return;
    const lean = rad(lean0 * (0.5 + place) + (wild < P.far_lean_share ? P.far_lean_deg : 0) + wear * falls * falls * S.old_stem_lean_deg + (P.old_stem_fall_deg ?? 20) * decay * falls), out = yawDir(yaw), side = V(-out.z, 0, out.x);
    const k = P.stem_segments, pts = [out.clone().multiplyScalar(R * P.crown_share * place)];
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * (1.7 - 1.3 * s) + rad(P.stem_bend_deg) * bend * (s - 0.35);
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (sway * P.stem_sway_in * Math.cos(wave + s * 4) * h) / full / k).addScaledVector(windward, (Math.sin(rad(P.windward_deg)) * s * h) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), wear), woodC = scaled(mix(rgb(P.stem_color_base), deadC, Math.max(dry, old ? 1 : 0.6 * ramp(2.2, 3, x))), shade), topC = scaled(mix(rgb(P.stem_color_top), deadC, Math.max(dry, 0.7 * ramp(2.2, 3, x))), shade), w = (P.stem_width_in / 2) * lerp(0.6, 1, ramp(2, 12, h));
    tube(stems, pts, w * 1.2, w * 0.6, woodC, topC, 4);

    // Pairs of narrow leaves on the lower half. They get smaller toward the top.
    const phi0 = rng.uniform(0, Math.PI);
    for (let j = 0; j < P.stem_leaf_pairs; j++) for (const pair of [0, 1]) {
      const lr = makeRng(seed * 307 + i * 37 + j * 2 + pair), u = (j + 0.4) / P.stem_leaf_pairs, len0 = lr.uniform(...P.stem_leaf_length_in) * lerp(1, P.stem_leaf_taper ?? 0.55, u), rise0 = lr.uniform(...P.stem_leaf_rise_deg), bend0 = lr.uniform(20, 75), roll = lr.uniform(-0.4, 0.4), swing = lr.uniform(-0.3, 0.3), when = lr.next(), keep = lr.next(), curl = lr.uniform(0.4, 1.2), shadeL = lr.uniform(0.85, 1.15), hues = S.stem_leaf_fall_colors;
      const own = old ? 1 : clamp01(0.25 + g * 1.4 - 0.5 * u), from = hues ? 0.3 : 0, brown = old ? 1 : ramp(from + 0.35 * when, from + 0.35 * when + 0.35 + (hues ? 0 : 0.05), st.fall), red = old ? 1 : hues ? ramp(keep * 0.5, keep * 0.5 + 0.2, st.fall) : ramp(when * 0.3, when * 0.3 + 0.25, st.fall);
      if (keep > lerp(1, S.dead_leaf_keep * (1 - 0.5 * (old ? wear : 0)), ramp(0.6, 1, brown))) continue;
      // stem_leaf_fall_colors (optional): each leaf takes one color of the list, and its tip leans to the next one. Some leaves
      // are then yellow, some red and some still green on one plant.
      const hue = hues ? Math.floor(lr.next() * hues.length) : 0, turned1 = (color) => scaled(mix(mix(mix(greenC, rgb(P.young_leaf_color), 0.4 * (1 - own)), color, red * (hues ? 0.92 : 0.7)), rgb(S.dead_leaf_color), brown), shadeL);
      const c = turned1(rgb(hues ? hues[hue] : S.fall_leaf_color)), cTip = hues ? turned1(mix(rgb(hues[hue]), rgb(hues[(hue + 1) % hues.length]), 0.6)) : c;
      leaf(leaves, P, 3, P.stem_leaf_clasp ? CLASP : LANCE, along(pts, u * P.leafy_share)[0], phi0 + (j * Math.PI) / 2 + pair * Math.PI + lr.uniform(-0.3, 0.3), len0 * lerp(0.2, 1, own) * lerp(1, 0.7, brown), len0 * P.stem_leaf_width_share * lerp(0.3, 1, own) * lerp(1, 0.55, brown), lerp(lerp(82, rise0, own), -30 * curl, brown), lerp(bend0 * own, 60 * curl, brown), roll * (1 + 2 * brown), swing + brown * curl, scaled(c, 0.88), scaled(cTip, 1.1));
    }

    // The flowers: pairs of short branches from the upper nodes, each with 1 to 3 nodding flowers. They open from
    // the bottom to the top. cluster_in, cluster_layer_in (optional): how far the flowers of one branch stand apart.
    // one_sided_deg (optional): all flowers of a stem turn to one side of it, this far to the left and right of that side.
    const oneSide = P.one_sided_deg == null ? null : { at: turned + makeRng(seed * 907 + i).uniform(-0.45, 0.45), half: rad(P.one_sided_deg) };
    const cluster = P.cluster_in ?? [0.25, 0.6], layer = P.cluster_layer_in ?? 0.5;
    for (let j = 0; j < P.flower_nodes; j++) for (const pair of [0, 1]) {
      const br = makeRng(seed * 503 + i * 41 + j * 2 + pair), u = j / (P.flower_nodes - 1), f = lerp(P.flower_zone, 0.985, Math.pow(u, 0.85)) + (u < 1 ? br.uniform(-0.03, 0.03) : 0), turnTo = br.uniform(-0.45, 0.45), phi = oneSide ? oneSide.at + (pair ? 1 : -1) * oneSide.half + turnTo : phi0 + 0.6 + (j * Math.PI) / 2 + pair * Math.PI + turnTo, long = br.uniform(...P.branch_length_in) * lerp(1, 0.35, u), up = rad(br.uniform(...P.branch_rise_deg)), n = Math.max(1, Math.round(lerp(P.branch_flowers, 1, Math.pow(u, 1.3)) + br.uniform(-0.6, 0.4)));
      const y = x - u * P.open_span - br.uniform(0, 0.12), bud = ramp(-0.7, -0.12, y);
      if (bud <= 0) continue;
      const [from, dir] = along(pts, f), o = yawDir(phi), tip = from.clone().addScaledVector(o, Math.cos(up) * long * bud).addScaledVector(dir, Math.sin(up) * long * bud);
      tube(stems, [from, tip], w * 0.55, w * 0.4, topC, topC, 3);
      for (let q = 0; q < n; q++) {
        const fr = makeRng(seed * 701 + i * 331 + j * 17 + pair * 7 + q), late = q * 0.14 + fr.uniform(0, 0.12), z = y - late, spin = (q - (n - 1) / 2) * (oneSide ? 0.5 : 1.0) + fr.uniform(-0.3, 0.3), nod = fr.uniform(...P.flower_nod_deg), size = fr.uniform(0.86, 1.12), life = P.flower_life * fr.uniform(0.85, 1.15), lose = fr.next(), t = fr.uniform(0.92, 1.08), stalk = fr.uniform(...cluster);
        const open = ramp(-0.1, 0.06, z), gone = z > life, ripe = old ? 1 : ramp(life, life + 0.6, z), brown = old ? 1 : ramp(2.1, 2.9, clock), od = yawDir(phi + spin);
        const at = tip.clone().addScaledVector(od, stalk * bud * 0.8).addScaledVector(UP, (q - (n - 1) / 2) * layer * bud * (q % 2 ? 1 : -1));
        if (!gone) {
          // The tube: a dark calyx, a thin neck, then a wider throat that turns white at the mouth. A bud is short and closed.
          tube(stems, [tip, at], w * 0.4, w * 0.4, topC, topC, 3);
          const fade = ramp(life - 0.14, life, z), L = P.flower_length_in * size * lerp(0.3 * bud, 1, open) * lerp(1, 0.85, fade), r = P.flower_throat_in * 0.5 * size * lerp(0.55 * bud, 1, open), e = rad(-nod * lerp(0.7, 1, open)), d = V(od.x * Math.cos(e), Math.sin(e), od.z * Math.cos(e));
          const body = scaled(mix(mix(rgb(P.bud_color), petal, open), rgb(S.faded_flower_color), fade), t), white = mix(rgb(P.lip_color), rgb(S.faded_flower_color), fade * 0.7);
          lathe(bloom, at, d, [[-0.04, r * 0.62, rgb(P.calyx_color)], [L * 0.22, r * 0.52, scaled(body, 0.82)], [L * 0.62, r * lerp(0.95, 0.98, open), body], [L, r * lerp(0.2, 1.05, open), mix(body, white, 0.5 * open)]], TUBE[0], TUBE[1]);
          if (open > 0.3) mouth(bloom, at.clone().addScaledVector(d, L), d, P.lip_width_in * 0.5 * size * open * lerp(1, 0.75, fade), white);
          if (open > 0.8 && fade < 0.3) heads.push({ p: at.clone().addScaledVector(d, L * 0.5), score: at.z + at.x * 0.6 + d.z * 5 });
        } else if (!(lose < (old ? S.capsule_loss * wear + decay * 0.5 : 0))) {
          // The capsule: egg-shaped, with a point, and it turns up. Green, then brown.
          const s2 = P.capsule_in * size * lerp(0.55, 1, ripe), at2 = tip.clone().addScaledVector(od, stalk * 0.6).addScaledVector(UP, (q - (n - 1) / 2) * layer * 0.9 + 0.1), d = V(od.x * 0.5, 0.86, od.z * 0.5).normalize();
          const c = scaled(mix(mix(rgb(P.capsule_color), rgb(S.dry_capsule_color), brown), rgb(S.old_capsule_color), old ? ramp(0, 0.5, wear) : 0), t);
          tube(stems, [tip, at2], w * 0.4, w * 0.4, topC, topC, 3);
          lathe(bloom, at2, d, [[0, s2 * 0.12, scaled(c, 0.8)], [s2 * 0.38, s2 * 0.42, c], [s2 * 1.1, 0.01, scaled(c, 1.15)]], plain - INSET, plain + INSET);
        }
      }
    }
  }

  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;
  const grown = (year, maturity, old, decay) => {
    rosette(maturity, old ? 1 : st.leafGrow, old ? 1 : st.fall, old ? wear : 0, decay);
    for (let i = 0, n = stemCount(S.first_bloom_stems, P.stems, year); i < n; i++) stem(i, year, old, decay);
  };
  if (st.leafGrow > 0) grown(st.blooms ? st.bloomYear : 0, step(st.maturity), !!st.dead, 0);
  else if (st.dead) grown(st.oldBloomYear, step(st.lastMaturity), true, 0);
  if (st.oldLeaves) grown(st.oldBloomYear, step(st.lastMaturity), true, st.oldDecay);

  // The close view looks at the first flower, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
