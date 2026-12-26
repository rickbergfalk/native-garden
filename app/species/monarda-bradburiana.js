// Monarda bradburiana (Bradbury's monarda): a low, tidy clump of leafy stems. Each stem ends in one round
// head of pale pink to white, spotted, two-lipped flowers, over a star of purplish bracts, in June. The
// flowers curve out from the rim of a green-brown button. Broad gray-green leaves, tinged red, hide the
// stems. In fall the leaves turn burgundy, then brown, and they stay with the round seed heads in winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// The builder and the light code come from echinacea-purpurea.js, which does not export them. Color comes
// from vertex colors, so every stage of every plant shares the same 3 materials: leaves, stems, and
// "bloom" (heads and bracts).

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

// Leaf texture: a pale midrib, arched side veins, and small teeth cut out of both edges. The strip's shape
// makes the outline. Light gray, so the vertex color sets the real color.
function leafTexture() {
  const W = 128, H = 256, c = document.createElement('canvas'), rng = makeRng(47);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#cacaca'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '90,90,90'},0.09)`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(2, 8), rng.uniform(2, 8)); }
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const y = H * (0.08 + i * 0.13);
    for (const [dy, style, w] of [[-4, 'rgba(90,90,90,0.22)', 6], [0, 'rgba(255,255,255,0.35)', 2]]) {
      g.strokeStyle = style; g.lineWidth = w;
      g.beginPath(); g.moveTo(W / 2, y + dy); g.quadraticCurveTo(W / 2 + s * 40, y + 14 + dy, W / 2 + s * 58, y + 56 + dy); g.stroke();
    }
  }
  g.fillStyle = '#f0f0f0'; g.fillRect(W / 2 - 3, 0, 6, H);
  g.globalCompositeOperation = 'destination-out';
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { // Each tooth points to the tip.
    const y = H * (0.3 + i * 0.07), x = W / 2 + s * (W / 2 + 1);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - s * 9, y + 13); g.lineTo(x, y + 15); g.fill();
  }
  return atlasTexture(g, W, H);
}

// The bloom atlas, 256 x 256, in columns of u. The base of a part is at v = 0, its tip at v = 1.
// * LIP: the wide lower lip: a narrow tube, then a spotted lip with 3 lobes. The spots keep their color.
// * UPPER: the narrow upper lip with the stamens at its tip.
// * PLAIN: white, for the button and its teeth. * BRACT: a pale bract with a dark midrib.
const LIP = [0, 0.25], UPPER = [0.25, 0.5], PLAIN = [0.5, 0.75], BRACT = [0.75, 1];
const INSET = 0.012; // Keeps the smaller mip levels of one column out of the next.
function bloomAtlas() {
  const W = 256, H = 256, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0 + w / 2, w); g.restore();
  };
  column(LIP, (cx, w) => {
    const band = g.createLinearGradient(cx - w * 0.45, 0, cx + w * 0.45, 0);
    for (const [at, v] of [[0, 205], [0.25, 240], [0.5, 255], [0.75, 240], [1, 205]]) band.addColorStop(at, gray(v));
    g.fillStyle = band;
    g.beginPath(); g.moveTo(cx - w * 0.16, 0); g.bezierCurveTo(cx - w * 0.16, H * 0.35, cx - w * 0.46, H * 0.4, cx - w * 0.44, H * 0.78);
    g.lineTo(cx - w * 0.3, H * 0.88); g.lineTo(cx - w * 0.16, H * 0.86); g.lineTo(cx - w * 0.12, H); g.lineTo(cx + w * 0.12, H); g.lineTo(cx + w * 0.16, H * 0.86); g.lineTo(cx + w * 0.3, H * 0.88);
    g.lineTo(cx + w * 0.44, H * 0.78); g.bezierCurveTo(cx + w * 0.46, H * 0.4, cx + w * 0.16, H * 0.35, cx + w * 0.16, 0); g.fill();
    for (let i = 0; i < 34; i++) {
      const y = H * rng.uniform(0.36, 0.86), x = cx + rng.uniform(-0.34, 0.34) * w;
      g.fillStyle = `rgba(176,58,140,${rng.uniform(0.55, 0.95)})`; g.beginPath(); g.ellipse(x, y, rng.uniform(1.4, 2.6), rng.uniform(3, 7), 0, 0, TAU); g.fill();
    }
  });
  column(UPPER, (cx, w) => {
    g.fillStyle = gray(246);
    g.beginPath(); g.moveTo(cx - w * 0.3, 0); g.quadraticCurveTo(cx - w * 0.42, H * 0.5, cx - w * 0.12, H * 0.88); g.lineTo(cx, H); g.lineTo(cx + w * 0.12, H * 0.88); g.quadraticCurveTo(cx + w * 0.42, H * 0.5, cx + w * 0.3, 0); g.fill();
    g.fillStyle = gray(205); g.fillRect(cx - 1, 0, 2, H * 0.8);
  });
  column(PLAIN, (cx, w) => { g.fillStyle = '#ffffff'; g.fillRect(cx - w / 2, 0, w, H); });
  column(BRACT, (cx, w) => {
    g.fillStyle = gray(225); g.fillRect(cx - w / 2, 0, w, H);
    g.fillStyle = gray(160); g.fillRect(cx - 2, 0, 4, H);
    g.strokeStyle = gray(185); g.lineWidth = 1.5;
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(cx, H * (0.05 + i * 0.16)); g.quadraticCurveTo(cx + s * w * 0.3, H * (0.1 + i * 0.16), cx + s * w * 0.45, H * (0.28 + i * 0.16)); g.stroke(); }
  });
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
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: P.leaf_roughness });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.05, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, f3(G.sky)));
  };
  const key = `monarda-bradburiana-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Heads. Artistic license, as for wild bergamot: the flowers are thin, so they get extra light (P.sun_glow):
// * through: the sun behind the petal. wrap: the sun from any side. rim: the edges of a lit petal.
// * sky: sky light through the petals, so a head in shade still reads.
function bloomMaterial(P) {
  const G = P.sun_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomAtlas(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.75,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isPetal = 1.0 - step( ${f3(UPPER[1])}, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 32 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = smoothstep( 0.25, 0.55, diffuseColor.a * ( 1.0 + 0.25 * lod ) );
  if ( diffuseColor.a < 0.04 ) discard;`)
      // Both faces use the builder's normals.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isPetal * ( ${f3(G.through)} * behind * behind + ${f3(G.wrap)} + ${f3(G.rim)} * pow( 1.0 - abs( dot( geometryNormal, geometryViewDir ) ), 2.0 ) )`, `isPetal * ${f3(G.sky)}`));
  };
  const key = `monarda-bradburiana-bloom|${[G.through, G.wrap, G.rim, G.sky].map(f3).join(',')}`;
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

// Leaf outline: a short stalk, an egg-shaped blade that is widest low down, and a point.
const OVATE = (s) => (s < 0.3 ? lerp(0.2, 1, ease(s / 0.3)) : Math.pow(1 - (s - 0.3) / 0.7, 0.8) + 0.02);

// ---- Heads ----

// A strip that leaves the head at the azimuth az. F: the head's frame: `at` the middle of the button, A the way it
// faces, e1 and e2 at right angles to A. rows: [distance out, height, half width, the normal's outward share, color, v].
function strip(b, F, az, rows, [u0, u1], across) {
  const { at, A, e1, e2 } = F, c = Math.cos(az), s = Math.sin(az), first = b.count();
  const ox = e1.x * c + e2.x * s, oy = e1.y * c + e2.y * s, oz = e1.z * c + e2.z * s, sx = e2.x * c - e1.x * s, sy = e2.y * c - e1.y * s, sz = e2.z * c - e1.z * s;
  for (const [r, y, w, no, col, v] of rows) for (let i = 0; i < across; i++) {
    const o = (2 * i) / (across - 1) - 1, q = o * w, h = y - Math.abs(o) * w * 0.25;
    b.vert(at.x + ox * r + A.x * h + sx * q, at.y + oy * r + A.y * h + sy * q, at.z + oz * r + A.z * h + sz * q,
      A.x + ox * no + sx * o * 0.3, A.y + oy * no + sy * o * 0.3 + 0.25, A.z + oz * no + sz * o * 0.3, col, lerp(u0 + INSET, u1 - INSET, i / (across - 1)), v);
  }
  b.rows(first, rows.length, across);
}

// One head at the end of a stem, facing A. look (each 0..1 unless noted):
//   bud     how far the bud has grown
//   open    0 a closed bud, 1 the flowers spread
//   fade    the flowers droop and turn dull; `gone`: the share of flowers that have dropped
//   dry     the button swells into a round, brown seed head
//   old     weathered gray-brown; `bald`: the share of its tubes that have dropped
function head(b, P, S, seed, at, A, look, petal) {
  const { bud, open, fade, gone, dry, old, bald, size } = look, [e1, e2] = perp(A), sz = size * lerp(0.35, 1, ease(bud));
  const R = P.button_radius_in * sz * lerp(1, S.seed_head_size, dry), lift = R * 0.55, F = { at: at.clone().addScaledVector(A, lift), A, e1, e2 };

  // Bracts: they cup the bud, then lie flat like a star, then dry and hang.
  const br = makeRng(seed + 1), turn = br.uniform(0, TAU), bc = mix(mix(rgb(P.young_bract_color), rgb(P.bract_color), Math.max(open, bud * 0.8)), mix(rgb(S.dry_bract_color), rgb(S.old_head_color), old), dry);
  for (let i = 0; i < P.bracts; i++) {
    const az = turn + ((i + br.uniform(-0.2, 0.2)) * TAU) / P.bracts, len = P.bract_length_in * sz * br.uniform(0.8, 1.15) * lerp(1, 0.6, dry), wild = br.uniform(-1, 1), tone = br.uniform(0.86, 1.12), w = P.bract_width_in * 0.5 * sz * lerp(1, 0.6, dry);
    const a = rad(lerp(lerp(lerp(75, 22, bud), -8, open), -45, dry) + wild * lerp(8, 22, dry)), r0 = R * 0.3, y0 = -lift * 0.7, c = scaled(bc, tone), r1 = r0 + Math.cos(a) * len * 0.45, y1 = y0 + Math.sin(a) * len * 0.45, a2 = a - rad(18);
    strip(b, F, az, [[r0, y0, w * 0.6, 0, mix(c, rgb(P.bract_base_color), 0.55 * (1 - dry)), 0.02], [r1, y1, w, 0.2, c, 0.45], [r1 + Math.cos(a2) * len * 0.55, y1 + Math.sin(a2) * len * 0.55, w * 0.1, 0.35, scaled(c, 1.05), 0.98]], BRACT, 2);
  }

  // The button: a flat dome in bloom, a ball when dry. Its tubes are pyramids with 3 sides.
  const cr = makeRng(seed + 2), u = (PLAIN[0] + PLAIN[1]) / 2, spin = cr.uniform(0, TAU), sides = 7, rings = 3, end = lerp(rad(100), rad(150), dry), tall = lerp(P.button_height, 1, dry), core = R * lerp(0.8, 0.86, dry);
  const coreC = mix(mix(rgb(P.button_color), rgb(S.seed_core_color), dry), scaled(rgb(S.old_head_color), 0.6), old), tipC = mix(mix(rgb(P.button_tip_color), rgb(S.seed_tip_color), dry), rgb(S.old_tip_color), old);
  const put = (th, ph, r, c) => {
    const ct = Math.cos(th) * tall, st = Math.sin(th), x = Math.cos(ph) * st, z = Math.sin(ph) * st, nx = e1.x * x + e2.x * z + A.x * ct, ny = e1.y * x + e2.y * z + A.y * ct, nz = e1.z * x + e2.z * z + A.z * ct;
    return b.vert(F.at.x + nx * r, F.at.y + ny * r, F.at.z + nz * r, nx, ny + 0.15, nz, c, u, 0.5);
  };
  const first = put(0, 0, core, coreC);
  for (let j = 1; j <= rings; j++) for (let i = 0; i < sides; i++) put((end * j) / rings, spin + (TAU * i) / sides, core, coreC);
  for (let i = 0; i < sides; i++) b.tri(first, first + 1 + i, first + 1 + ((i + 1) % sides));
  b.rows(first + 1, rings, sides, true);
  const n = Math.round(lerp(P.button_tubes, S.seed_tubes, dry)), cosEnd = Math.cos(end), w = P.tube_width_in * sz;
  for (let k = 0; k < n; k++) {
    const q1 = cr.next(), q2 = cr.uniform(-0.12, 0.12), th = Math.acos(lerp(1, cosEnd, (k + 0.5) / n)) + q2, ph = spin + k * GOLDEN, dt = w / Math.max(0.2, R * Math.sin(th)), dh = w / R;
    if (cr.next() < bald) continue;
    const f = put(th - dh, ph, core * 0.95, coreC), tip = scaled(tipC, lerp(0.85, 1.15, q1));
    put(th + dh * 0.7, ph - dt, core * 0.95, coreC); put(th + dh * 0.7, ph + dt, core * 0.95, coreC); put(th, ph, R * lerp(1.05, lerp(1.3, 1.16, dry), q1), tip);
    b.tri(f, f + 1, f + 3); b.tri(f + 1, f + 2, f + 3); b.tri(f + 2, f, f + 3);
  }

  // The flowers: two rings from the rim of the button. The spotted lower lip arches out and hangs. The narrow upper
  // lip rises, then curls over.
  if (open <= 0.03 || gone >= 1) return;
  const fr = makeRng(seed + 3), swing = fr.uniform(0, TAU), L0 = P.flower_length_in * sz * lerp(0.3, 1, open), dull = rgb(S.faded_flower_color);
  for (let i = 0; i < P.flowers; i++) {
    const q = fr.uniform(-1, 1), q2 = fr.uniform(-1, 1), q3 = fr.uniform(-1, 1), drop = fr.next(), late = fr.next();
    const inner = i % 3 === 2, own = clamp01(open * 1.5 - late * 0.5);
    if (drop < gone || own < 0.1) continue;
    const az = swing + (i * TAU) / P.flowers + q * 0.16, len = L0 * (inner ? 0.86 : 1) * (1 + q2 * 0.14) * lerp(0.5, 1, own), hang = P.flower_hang_deg * (inner ? 0.6 : 1) + q3 * 16 + fade * 25;
    const live = scaled(mix(petal, dull, fade * (0.5 + 0.4 * drop)), 1 + q * 0.06), throat = mix(live, rgb(P.throat_color), 0.45);
    const start = rad(lerp(70, P.flower_rise_deg + (inner ? 22 : 0) + q2 * 8, own)), r0 = R * (inner ? 0.55 : 0.82), y0 = R * (inner ? 0.5 : 0.18);
    const arc = (from, curve, share, width, col, steps) => {
      const rows = [];
      let r = r0, y = y0;
      for (let j = 0; j <= steps; j++) {
        const s = j / steps, a = from + curve * s;
        if (j) { r += (Math.cos(a) * len * share) / steps; y += (Math.sin(a) * len * share) / steps; }
        rows.push([r, y, width * 0.5, -Math.sin(a) * 0.8, mix(throat, col, ramp(0, 0.5, s)), 0.01 + 0.975 * s]);
      }
      return rows;
    };
    strip(b, F, az, arc(start, -rad(hang + 30) * own, 1, P.lip_width_in * sz * lerp(1, 0.6, fade), live, 3), LIP, 2);
    strip(b, F, az + q3 * 0.12, arc(start + rad(P.upper_rise_deg + q * 14) * own, -rad(P.upper_curl_deg + q2 * 35 + fade * 40) * own, 0.95, P.upper_width_in * sz, scaled(live, 1.04), 3), UPPER, 2);
  }
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.3, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winter: 0, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, wear = st.winter || 0;
  looks = looks || sharedLooks(P, seed);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in?.value || P.spread_in, prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lerp(lo, hi, 0.3), lerp(lo, hi, 0.95)), R = bell(prng, spread.min, spread.max) / 2, hue = prng.next(), turned = prng.uniform(0, TAU), tone = prng.next(), redness = prng.uniform(0.3, 1), windward = yawDir(prng.uniform(0, TAU));
  const petal = mix(rgb(P.flower_colors[0]), rgb(P.flower_colors[1]), hue), greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), tone);
  const leaves = builder(3000), stems = builder(1500), bloom = builder(6000), heads = [];
  // The flowers' own clock: -1 the stems start, 0 the plant's bloom starts, 1 it ends, 3 all heads are dry.
  // Each head runs on this clock with its own lag.
  const clock = st.head >= 2 ? st.head - 2 : st.stemGrow - 1;

  // One stem. flowers: it ends in a head; if not, it is a low leafy shoot. bloomYear: the flowering year it is from.
  // old: a dead stem, in December (this year's) or from January on (last year's). Both use the same values, so
  // nothing changes on New Year's night. decay: how far the old stems have gone in spring.
  function stem(i, flowers, size, old, decay) {
    const rng = makeRng(seed * (flowers ? 101 : 811) + i), yaw = turned + i * GOLDEN + rng.uniform(-0.5, 0.5) + (flowers ? 0 : 1.2), place = Math.sqrt((i + (flowers ? 0.35 : 0.9)) / (flowers ? P.stems : P.shoots));
    const wild = rng.next(), lean0 = rng.uniform(...P.stem_lean_deg), bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), wave = rng.uniform(0, TAU), high = rng.next(), falls = rng.next(), when = rng.next(), lag = i || !flowers ? rng.uniform(...P.stem_lag) : P.stem_lag[0];
    if (decay > 0.1 + 0.55 * falls) return; // The old stems break off one by one.
    const x = old ? 9 : clock - lag, up = old ? 1 : clamp01(st.leafGrow * 1.3 - 0.3 * when), g = old ? 1 : flowers ? Math.max(S.shoot_height * ease(up), ease(ramp(-1, 0.05, x))) : ease(up), dry = old ? 1 : st.fall;
    // Stems at the rim are shorter, so the clump is a low dome.
    const full = plantH * (flowers ? lerp(P.stem_height_share, 1, i ? high : 0.9) * lerp(1.04, 0.88, place) : rng.uniform(...P.shoot_height_share)) * size, h = full * g;
    if (h < 0.5 || up <= 0.02) return;
    const lean = rad((lean0 * (0.4 + place) + (wild < P.far_lean_share ? P.far_lean_deg : 0)) + (dry * 0.3 + wear * 0.7) * falls * falls * S.old_stem_lean_deg + 20 * decay * falls), out = yawDir(yaw), side = V(-out.z, 0, out.x);
    const k = P.stem_segments, pts = [out.clone().multiplyScalar(R * P.crown_share * place * lerp(0.5, 1, size))];
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * (1.6 - 1.2 * s) + rad(P.stem_bend_deg) * bend * (s - 0.35);
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (sway * P.stem_sway_in * Math.cos(wave + s * 4) * h) / full / k).addScaledVector(windward, (Math.sin(rad(P.windward_deg)) * s * h) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), wear), cb = mix(rgb(P.stem_color_base), deadC, dry), ct = mix(mix(rgb(P.stem_color_top), rgb(P.stem_red_color), redness * 0.6), deadC, dry), w = (P.stem_width_in / 2) * lerp(0.5, 1, ramp(2, 14, h));
    tube(stems, pts, w * 1.15, w * 0.8, cb, ct, 4);

    // Pairs of broad leaves. Each pair turns a quarter turn from the pair below. The top of a flower stem is bare.
    const nodes = flowers ? P.nodes : P.shoot_nodes, phi0 = rng.uniform(0, Math.PI), top = flowers ? lerp(1, P.leafy_share, ramp(0.35, 0.9, g)) : 1;
    for (let j = 0; j < nodes; j++) {
      const u = (j + 0.6) / nodes, at = along(pts, u * top)[0];
      for (const pair of [0, 1]) {
        const lr = makeRng(seed * 307 + i * 97 + j * 2 + pair + (flowers ? 0 : 50021)), phi = phi0 + (j * Math.PI) / 2 + pair * Math.PI + lr.uniform(-0.35, 0.35);
        const len0 = lr.uniform(...P.leaf_length_in) * lerp(0.75, 1, Math.sin(Math.PI * clamp01(u * 0.85 + 0.12))) * lerp(0.7, 1, size), wide = P.leaf_width_share * lr.uniform(0.88, 1.12), rise0 = lr.uniform(...P.leaf_rise_deg) + u * 18, bend0 = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.5, 0.5), swing = lr.uniform(-0.3, 0.3), shade = lr.uniform(0.82, 1.14), turn0 = lr.next(), keep = lr.next(), curl = lr.uniform(-1, 1), pick = lr.next();
        // Upper pairs open later, while the stem grows.
        const own = old ? 1 : clamp01(up * 1.5 - 0.5 * u) * (flowers ? lerp(0.55, 1, ramp(0.1, 0.8, g)) : 1), red = old ? 1 : ramp(turn0 * 0.5, turn0 * 0.5 + 0.35, dry);
        const kept = lerp(S.dead_leaf_keep, S.worn_leaf_keep, old ? wear : 0) * (1 - decay), wilt = old ? lerp(S.fall_wilt, 1, ramp(0, 0.4, wear)) : S.fall_wilt * ramp(0.55, 1, dry);
        if (own < 0.05 || keep > lerp(1, kept, old ? 1 : ramp(0.7, 1, dry))) continue;
        const live = mix(mix(greenC, rgb(P.leaf_red_color), redness * P.leaf_red_share * (0.3 + u * 0.7) * (0.4 + 0.6 * pick)), rgb(S.young_leaf_color), (1 - own) * 0.8), fallC = mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), pick);
        const c = scaled(mix(mix(live, fallC, red), mix(rgb(S.dead_leaf_color), rgb(S.dead_leaf_color_2), pick), old ? ramp(0.02 + 0.2 * turn0, 0.2 + 0.25 * turn0, wear) : 0), shade), len = len0 * lerp(0.25, 1, own) * lerp(1, 0.78, wilt);
        leaf(leaves, P, P.leaf_segments, OVATE, at, phi, len, len0 * wide * lerp(0.25, 1, own) * lerp(1, 0.68, wilt), lerp(lerp(78, rise0, own), -22 + 25 * curl, wilt), lerp(bend0 * own, 50 * curl + 25, wilt), roll * (1 + 1.5 * wilt), swing * (1 + 2 * wilt), scaled(c, 0.88), scaled(c, 1.12));
      }
    }
    if (!flowers) return;

    const hr = makeRng(seed * 601 + i), size0 = hr.uniform(...P.head_size) * lerp(0.85, 1, size), tilt = Math.sin(rad(P.head_tilt_deg)), jx = hr.uniform(-1, 1), jz = hr.uniform(-1, 1), life = P.flower_life * hr.uniform(0.85, 1.15), bud = ramp(-0.75, -0.08, x);
    if (bud <= 0) return;
    const [end, dir] = along(pts, 1), A = dir.clone().multiplyScalar(0.7).addScaledVector(UP, 0.4).addScaledVector(out, place * P.head_face);
    A.x += jx * tilt; A.z += jz * tilt; A.normalize();
    const look = old ? { bud: 1, open: 1, fade: 1, gone: 1, dry: 1, old: ramp(0, 0.35, wear), bald: S.winter_bald * wear * hr.next() + decay * 0.4 }
      : { bud, open: ramp(-0.08, 0.08, x), fade: ramp(life * 0.7, life + 0.1, x), gone: ramp(life, life + 0.4, x), dry: ramp(life + 0.1, life + 0.75, x), old: 0, bald: 0 };
    look.size = size0;
    head(bloom, P, S, seed * 7919 + i * 97, end, A, look, petal);
    heads.push({ p: end, score: end.z * 0.9 + end.x * 0.5 + look.open * (1 - look.gone) * 30 + A.z * 8 });
  }

  // One year's growth. The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;
  function growth(year, maturity, old, decay) {
    const m = ramp(0.3, 1, maturity), shoots = Math.round(lerp(P.young_shoots, P.shoots, m)), n = stemCount(S.first_bloom_stems, P.stems, year);
    for (let i = 0; i < shoots; i++) stem(i, false, lerp(S.young_size, 1, m), old, decay);
    for (let i = 0; i < n; i++) stem(i, true, year === 1 ? S.first_bloom_height : 1, old, decay);
  }
  if (st.leafGrow > 0) growth(st.blooms ? st.bloomYear : 0, step(st.maturity), !!st.dead, 0);
  else if (st.dead) growth(st.oldBloomYear, step(st.lastMaturity), true, 0);
  if (st.oldLeaves) growth(st.oldBloomYear, step(st.lastMaturity), true, st.oldDecay);

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
