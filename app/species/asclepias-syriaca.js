// Asclepias syriaca (common milkweed): a small colony of tall, unbranched stems from one root system.
// Broad oval leaves stand in opposite pairs. Drooping round umbels of pink-mauve flowers hang from
// the upper leaf axils. Large, warty, teardrop-shaped pods follow. They dry, split down one side and
// let out brown seeds on silky white floss, while the leaves turn yellow. The dead stems keep the
// empty pods through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials:
// leaves, stems, and "bloom" (flowers, pods, seeds and floss). Each has one builder, so a plant
// needs no merge. The method follows asclepias-tuberosa.js. Flowers, pods and floss get an artistic
// treatment so they read at yard distance: larger than life, with a glow where sun comes through.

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

// Leaf texture, read as data and not as a color: red = shade of the blade, green = veins (a wide
// midrib, side veins that curve forward and join near the margin). The strip's shape makes the outline.
function leafTexture() {
  const W = 128, H = 256, c = document.createElement('canvas'), rng = makeRng(37);
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(205,0,0)'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 500; i++) { // Soft mottling.
    const r = rng.uniform(2, 7);
    g.fillStyle = `rgba(${rng.next() < 0.5 ? 40 : 90},0,0,0.12)`; g.beginPath(); g.ellipse(rng.uniform(0, W), rng.uniform(0, H), r, r * 1.5, 0, 0, TAU); g.fill();
  }
  const veins = 12;
  for (let i = 0; i < veins; i++) {
    const y = H * (1 - (i + 0.3) / veins);
    for (const s of [-1, 1]) {
      const x = (k) => W / 2 + s * k * W * 0.5;
      g.strokeStyle = 'rgba(0,150,0,0.8)'; g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(x(0), y); g.quadraticCurveTo(x(0.6), y - 12, x(0.9), y - 38); g.stroke();
      g.strokeStyle = 'rgba(0,80,0,0.6)'; g.lineWidth = 1;
      for (const k of [0.3, 0.55]) { g.beginPath(); g.moveTo(x(k), y - 10 * k - 4); g.lineTo(x(k + 0.12), y - 20); g.stroke(); }
    }
  }
  const mid = g.createLinearGradient(W / 2 - 6, 0, W / 2 + 6, 0);
  mid.addColorStop(0, 'rgba(0,255,0,0)'); mid.addColorStop(0.35, 'rgba(0,255,0,1)'); mid.addColorStop(0.65, 'rgba(0,255,0,1)'); mid.addColorStop(1, 'rgba(0,255,0,0)');
  g.fillStyle = mid; g.fillRect(W / 2 - 6, 0, 12, H);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

// The bloom atlas, 1024 x 256, in columns of u. v = 0 is the first row of the canvas.
// * BURST: one seed's floss: a round burst of fine hairs.
// * SILK: a lock of floss: long hairs that fan out from one point at v = 0 and end in wisps.
// * FLORET: small star flowers, for the ball inside an umbel.
// * POD: pod skin with rows of soft bumps; u goes around, v from the base to the beak.
// * SEEDS: overlapped brown seeds in rows, then pale silk: the packed inside of a new-split pod.
// * SOLID: plain white (the vertex color is the color). v is a flag here, not a place.
const BURST = [0, 0.25], SILK = [0.265, 0.36], FLORET = [0.39, 0.5], POD = [0.5, 0.6875], SEEDS = [0.6875, 0.875], SOLID_U = 0.94;
const PETAL_V = 0.1, PLAIN_V = 0.5; // Petals glow; plain parts do not.
const INSET = 0.008;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function bloomAtlas() {
  const W = 1024, H = 256, c = document.createElement('canvas'), rng = makeRng(53);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  column(BURST, (x0, w) => {
    const cx = x0 + w / 2, cy = H / 2;
    const halo = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.46);
    halo.addColorStop(0, 'rgba(255,255,255,0.42)'); halo.addColorStop(0.45, 'rgba(255,255,255,0.16)'); halo.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = halo; g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 230; i++) { // Hairs of many lengths, most of them on one side, so a burst is not a neat disc.
      const a = rng.uniform(0, TAU), r = (w / 2) * rng.uniform(0.45, 0.97) * (0.8 + 0.2 * Math.cos(a - 1)), bend = rng.uniform(-0.45, 0.45);
      g.strokeStyle = `rgba(255,255,255,${rng.uniform(0.2, 0.6)})`; g.lineWidth = rng.uniform(0.5, 1.1);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r * rng.uniform(0, 0.25), cy + Math.sin(a) * r * 0.12);
      g.quadraticCurveTo(cx + Math.cos(a - bend * 0.4) * r * 0.55, cy + Math.sin(a - bend * 0.4) * r * 0.55, cx + Math.cos(a + bend) * r, cy + Math.sin(a + bend) * r);
      g.stroke();
    }
  });
  column(SILK, (x0, w) => {
    const cx = x0 + w / 2;
    for (let i = 0; i < 64; i++) {
      const e = rng.gauss() * 0.22, x = cx + w * Math.max(-0.47, Math.min(0.47, e)), len = H * rng.uniform(0.5, 0.99), v = Math.round(rng.uniform(215, 255));
      const fade = g.createLinearGradient(0, 0, 0, len), a = rng.uniform(0.4, 0.85);
      fade.addColorStop(0, `rgba(${v},${v},${v},${a * 0.1})`); fade.addColorStop(0.3, `rgba(${v},${v},${v},${a})`); fade.addColorStop(0.6, `rgba(${v},${v},${v},${a * 0.8})`); fade.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.strokeStyle = fade; g.lineWidth = rng.uniform(0.7, 1.4);
      g.beginPath(); g.moveTo(cx + e * 60, 0); g.bezierCurveTo(cx + e * w * 0.4, len * 0.3, x, len * 0.55, x + rng.uniform(-6, 6), len); g.stroke();
    }
  });
  column([FLORET[0] - 0.012, FLORET[1]], (x0, w) => {
    g.fillStyle = 'rgb(165,150,158)'; g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 60; i++) {
      const x = x0 + rng.uniform(0, w), y = rng.uniform(0, H), r = rng.uniform(16, 22), a0 = rng.uniform(0, TAU);
      for (let k = 0; k < 5; k++) {
        const a = a0 + (k * TAU) / 5, v = Math.round(rng.uniform(205, 255));
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.24, a, 0, TAU); g.fill();
      }
      g.fillStyle = 'rgb(190,150,170)'; g.beginPath(); g.arc(x, y, r * 0.17, 0, TAU); g.fill();
    }
  });
  column(POD, (x0, w) => {
    g.fillStyle = 'rgb(236,236,236)'; g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(120,120,120,0.25)'; g.fillRect(x0 + ((i + 0.5) * w) / 9, 0, 3, H); } // Faint long ridges.
    for (let row = 0; row < 26; row++) for (let i = 0; i < 12; i++) {
      const x = x0 + ((i + (row % 2 ? 0.5 : 0)) * w) / 12 + rng.uniform(-3, 3), y = ((row + 0.5) * H) / 26 + rng.uniform(-2.5, 2.5), r = rng.uniform(2, 3.6);
      g.fillStyle = 'rgba(120,120,120,0.45)'; g.beginPath(); g.arc(x + 1, y - 1.6, r, 0, TAU); g.fill(); // The shade below a bump (v runs up the pod).
      g.fillStyle = 'rgb(255,255,255)'; g.beginPath(); g.arc(x, y + 0.6, r * 0.75, 0, TAU); g.fill();
    }
  });
  column([SEEDS[0], 0.89], (x0, w) => {
    const silk = g.createLinearGradient(0, 0, 0, H);
    silk.addColorStop(0, 'rgb(225,205,165)'); silk.addColorStop(0.7, 'rgb(245,238,215)'); silk.addColorStop(1, 'rgb(255,253,245)');
    g.fillStyle = silk; g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 160; i++) { g.strokeStyle = `rgba(${i % 2 ? '255,255,255' : '190,175,140'},0.35)`; g.lineWidth = 1; const x = x0 + rng.uniform(0, w); g.beginPath(); g.moveTo(x, H * 0.45); g.lineTo(x + rng.uniform(-8, 8), H); g.stroke(); }
    const rows = 16, cols = 15;
    for (let row = rows - 1; row >= 0; row--) for (let i = 0; i < cols; i++) { // Each seed overlaps the one above it, like roof tiles.
      const x = x0 + ((i + 0.5 + (row % 2 ? 0.12 : -0.12)) * w) / cols + rng.uniform(-1, 1), y = row * H * 0.043 + 7 + rng.uniform(-2, 2), k = rng.uniform(0.75, 1.2);
      const drop = (s, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x, y + 13 * s); g.bezierCurveTo(x + 9 * s, y + 4 * s, x + 7 * s, y - 8 * s, x, y - 8 * s); g.bezierCurveTo(x - 7 * s, y - 8 * s, x - 9 * s, y + 4 * s, x, y + 13 * s); g.fill(); };
      drop(0.92, `rgb(${70 * k | 0},${36 * k | 0},${20 * k | 0})`); drop(0.64, `rgb(${128 * k | 0},${78 * k | 0},${50 * k | 0})`);
    }
  });
  g.fillStyle = '#fff'; g.fillRect(0.89 * W, 0, W, H);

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
// night. `amount` and `front` are GLSL; front scales the ordinary sunlight first. sky: extra sky light.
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

// Leaves: opaque strips with a pale midrib and veins. The underside is paler, because it is downy.
// Both faces use the builder's normal, so a leaf seen from below is not black.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', 'vec4 leafTx = texture2D( map, vMapUv );')
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= leafTx.r * 1.2;
  if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.15 + vec3( 0.07, 0.08, 0.06 ), ${f3(G.under_pale)} );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.5 + vec3( 0.17, 0.13, 0.09 ), leafTx.g * ${f3(G.vein)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  m.customProgramCacheKey = () => `syriaca-leaf|${[G.under_pale, G.through, G.sky, G.vein].map(f3).join(',')}`;
  return m;
}

// Flowers, pods, seeds and floss. Artistic license: petals and silk are thin and shine, so they get
// extra light (P.bloom_glow):
// * petal_*: albedo and front hold the pink below the tone mapper's limit in full sun; through = sun
//   behind the flower; wrap = sun from any side; sky = sky light through it.
// * floss_*: the same for the silk. front < 1 cuts the ordinary sunlight, because white silk in full
//   front light is already near white, and a backlight could then add nothing.
// The alpha of the floss is a share of the pixel, so it is soft and the plants behind show through.
// That share grows as the texture shrinks (floss_boost), so floss does not vanish far away.
function bloomMaterial(P) {
  const G = P.bloom_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomAtlas(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.75,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float u = vMapUv.x;
  float isFloss = 1.0 - step( ${f3((SILK[1] + FLORET[0]) / 2)}, u ), isSolid = step( ${f3(SEEDS[1])}, u );
  float isPod = step( ${f3(POD[0])}, u ) * ( 1.0 - step( ${f3(POD[1])}, u ) );
  float isPetal = max( isSolid * ( 1.0 - step( 0.3, vMapUv.y ) ), ( 1.0 - isFloss ) * ( 1.0 - step( ${f3(POD[0])}, u ) ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  if ( isSolid < 0.5 ) diffuseColor *= textureLod( map, vMapUv, min( lod, 4.0 ) );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= mix( 1.0, ${f3(G.petal_albedo)}, isPetal );
  // The inner side of a pod is smooth and pale.
  if ( isPod > 0.5 && ! gl_FrontFacing ) diffuseColor.rgb = mix( vColor.rgb, vec3( ${rgb(P.pod_inner_color).map(f3).join(', ')} ), 0.7 );`)
      .replace('#include <alphatest_fragment>', `
  if ( isFloss > 0.5 ) {
    diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.floss_boost)} * lod ) );
    if ( diffuseColor.a < 0.04 ) discard;
  } else diffuseColor.a = 1.0;`)
      // Petals and floss are shaded with the builder's normals on both faces; a pod's inner side turns.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal ) * ( isPod > 0.5 ? faceDirection : 1.0 );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isPetal * ( ${f3(G.petal_through)} * behind * behind + ${f3(G.petal_wrap)} ) + isFloss * ( ${f3(G.floss_through)} * behind * behind * behind + ${f3(G.floss_wrap)} )`,
        `mix( mix( 1.0, ${f3(G.petal_front)}, isPetal ), ${f3(G.floss_front)}, isFloss )`,
        `isPetal * ${f3(G.petal_sky)} + isFloss * ${f3(G.floss_sky)}`));
  };
  const key = `syriaca-bloom|${[...Object.values(G).filter((x) => typeof x === 'number'), P.floss_boost].map(f3).join(',')}|${P.pod_inner_color}`;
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
function tube(b, pts, radii, colors, sides, u = 0, v = 0) {
  const first = b.count(), d = V(0, 0, 0);
  let e1 = null, e2 = null;
  pts.forEach((p, i) => {
    d.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    if (!e1) [e1, e2] = perp(d);
    else { e1.addScaledVector(d, -e1.dot(d)).normalize(); e2.crossVectors(d, e1); } // Carry the frame along, so the tube does not twist.
    for (let s = 0; s < sides; s++) {
      const a = (TAU * s) / sides, x = Math.cos(a), y = Math.sin(a);
      const nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(p.x + nx * radii[i], p.y + ny * radii[i], p.z + nz * radii[i], nx, ny, nz, colors[i], u, v);
    }
  });
  b.rows(first, pts.length, sides, true);
}

// A broad oval leaf: a strip 5 vertices across, on a short stalk. It leaves `base` toward the yaw phi
// at riseDeg above level and arches down by bendDeg toward its tip. wave: ripples along the margins.
// fold: how far the two halves fold up along the midrib.
const ACROSS = [-1, -0.55, 0, 0.55, 1];
function leaf(b, P, base, phi, len, width, riseDeg, bendDeg, roll, fold, wave, wavePhase, c0, c1) {
  const k = P.leaf_segments, first = b.count(), cp = Math.cos(phi), sp = Math.sin(phi), cr = Math.cos(roll), sr = Math.sin(roll);
  const stalk = Math.min(P.leaf_stalk_in / len, 0.15);
  let x = base.x, y = base.y, z = base.z, last = 0;
  for (let j = 0; j <= k; j++) {
    // Rows: the stem, the end of the stalk, then the blade. More rows near the two round ends.
    const t = (j - 1) / (k - 1), s = j === 0 ? 0 : stalk + (1 - stalk) * (t - 0.09 * Math.sin(TAU * t));
    const e = rad(riseDeg - bendDeg * s * s), ce = Math.cos(e), se = Math.sin(e), step = (s - last) * len;
    last = s;
    x += cp * ce * step; y = Math.max(0.05, y + se * step); z += sp * ce * step;
    // Half width: a round base, widest just below the middle, a short point.
    const q = j === 0 ? 0 : (s - stalk) / (1 - stalk);
    const w = (width / 2) * (j === 0 ? 0.05 : j === k ? 0.02 : Math.max(0.09, Math.pow(Math.sin(Math.PI * Math.pow(q, 0.86)), 0.62)));
    const c = mix(c0, c1, s);
    // Side vector (S) and blade normal (N), rolled about the leaf's length.
    const Nx = -cp * se * cr + sp * sr, Ny = ce * cr, Nz = -sp * se * cr - cp * sr;
    const Sx = -sp * cr - cp * se * sr, Sy = ce * sr, Sz = cp * cr - sp * se * sr;
    for (const o of ACROSS) {
      const ripple = Math.abs(o) === 1 ? wave * Math.sin(q * 11 + wavePhase + o * 1.3) : 0;
      const v = w * (fold * Math.abs(o) + ripple), h = o * w, tiltN = o ? Math.sign(o) * (fold + ripple * 0.8) : 0;
      let nx = Nx - Sx * tiltN, ny = Ny - Sy * tiltN + 0.25, nz = Nz - Sz * tiltN;
      const l = 1 / Math.hypot(nx, ny, nz);
      b.vert(x + Sx * h + Nx * v, Math.max(0.03, y + Sy * h + Ny * v), z + Sz * h + Nz * v, nx * l, ny * l, nz * l, c, 0.5 + o * 0.49, q);
    }
  }
  b.rows(first, k + 1, 5);
}

// ---- Flowers ----

// One flower and one bud as templates: a list of [x, y, z, nx, ny, nz, color index] and triangles.
// +Y is the flower's axis; units are flower sizes. Color indexes: 0 petal, 1 deep, 2 hood.
const FLOWER = (() => {
  const v = [], t = [];
  for (let i = 0; i < 5; i++) {
    const a = (TAU * i) / 5, c = Math.cos(a), s = Math.sin(a);
    const at = (r, y, side, ci, up) => v.push([c * r - s * side, y, s * r + c * side, c * 0.8, up, s * 0.8, ci]);
    // A petal: out from the middle, then bent back toward the stalk.
    let f = v.length;
    at(0.04, 0, 0, 1, 0.9); at(0.27, -0.04, -0.13, 0, 0.7); at(0.27, -0.04, 0.13, 0, 0.7); at(0.4, -0.34, 0, 0, 0.1);
    t.push(f, f + 1, f + 2, f + 1, f + 3, f + 2);
    // A hood: a pale, blunt lobe that stands up and leans out. The 5 hoods make the star.
    const b = a + Math.PI / 5, cb = Math.cos(b), sb = Math.sin(b);
    const hood = (r, y, side, ci) => v.push([cb * r - sb * side, y, sb * r + cb * side, cb * 0.45, 0.85, sb * 0.45, ci]);
    f = v.length;
    hood(0.03, 0.06, 0, 1); hood(0.3, 0.2, -0.13, 2); hood(0.3, 0.2, 0.13, 2);
    t.push(f, f + 1, f + 2);
  }
  return { v, t };
})();
const BUD = (() => { // A round ball: one ring of 5 and 2 poles, with a deeper tip.
  const v = [[0, -0.5, 0, 0, -1, 0, 1]], t = [];
  for (let i = 0; i < 5; i++) { const a = (TAU * i) / 5; v.push([Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, Math.cos(a), 0.1, Math.sin(a), 0]); }
  v.push([0, 0.5, 0, 0, 1, 0, 2]);
  for (let i = 0; i < 5; i++) { const a = 1 + i, c = 1 + ((i + 1) % 5); t.push(0, a, c, a, 6, c); }
  return { v, t };
})();
function stamp(b, T, p, A, turn, size, colors) {
  const [e1, e2] = perp(A), first = b.count(), ct = Math.cos(turn), st = Math.sin(turn);
  for (const [x0, y, z0, m0, ny, o0, ci] of T.v) {
    const x = x0 * ct - z0 * st, z = x0 * st + z0 * ct, nx = m0 * ct - o0 * st, nz = m0 * st + o0 * ct;
    b.vert(p.x + (e1.x * x + A.x * y + e2.x * z) * size, p.y + (e1.y * x + A.y * y + e2.y * z) * size, p.z + (e1.z * x + A.z * y + e2.z * z) * size,
      e1.x * nx + A.x * ny + e2.x * nz, e1.y * nx + A.y * ny + e2.y * nz + 0.35, e1.z * nx + A.z * ny + e2.z * nz, colors[ci], SOLID_U, PETAL_V);
  }
  for (let i = 0; i < T.t.length; i += 3) b.tri(first + T.t[i], first + T.t[i + 1], first + T.t[i + 2]);
}

// An umbel at the end of its stalk: a ball of small stalks from one point, each with a bud or a flower.
// look: size, bud (0 small and green .. 1 ripe and pink), open and fallen (shares), fade.
function umbel(b, P, S, rng, at, axis, look, hue) {
  const n = P.flowers_per_umbel, [e1, e2] = perp(axis), R = P.umbel_radius_in * look.size * lerp(0.7, 1, look.open);
  const green = rgb(P.bud_color), ripe = rgb(P.bud_ripe_color), stalk = mix(rgb(P.pedicel_color), hue.deep, 0.25 * look.open), fade = rgb(S.faded_flower_color);
  const cosMax = Math.cos(rad(P.umbel_polar_deg)), fl = V(0, 0, 0), o = V(0, 0, 0), side = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const cosT = 1 - ((i + 0.5) / n) * (1 - cosMax), sinT = Math.sqrt(1 - cosT * cosT), az = i * GOLDEN + rng.uniform(-0.2, 0.2), jr = rng.uniform(0.9, 1.08);
    const opens = rng.next(), falls = rng.next(), turn = rng.uniform(0, TAU), shade = rng.uniform(0.86, 1.08), sz = rng.uniform(0.9, 1.1), blush = rng.uniform(-0.35, 0.25);
    if (falls < look.fallen) continue;
    o.copy(axis).multiplyScalar(cosT).addScaledVector(e1, Math.cos(az) * sinT).addScaledVector(e2, Math.sin(az) * sinT);
    fl.copy(at).addScaledVector(o, R * jr);
    fl.y -= R * (0.1 + 0.25 * look.fade) * sinT; // The stalks bend under the flowers.
    side.crossVectors(axis, o).normalize().multiplyScalar(0.025);
    const f = b.count();
    b.vert(at.x - side.x, at.y - side.y, at.z - side.z, o.x, 0.6, o.z, stalk, SOLID_U, PLAIN_V);
    b.vert(at.x + side.x, at.y + side.y, at.z + side.z, o.x, 0.6, o.z, stalk, SOLID_U, PLAIN_V);
    b.vert(fl.x, fl.y, fl.z, o.x, 0.6, o.z, stalk, SOLID_U, PLAIN_V);
    b.tri(f, f + 1, f + 2);
    if (opens < look.open) stamp(b, FLOWER, fl, o, turn, P.flower_size_in * sz * lerp(0.9, 1, look.open), [mix(scaled(hue.petal, shade), fade, look.fade), mix(scaled(hue.deep, shade), fade, look.fade), mix(scaled(hue.hood, shade), fade, look.fade)]);
    else {
      const c = scaled(mix(green, ripe, look.bud + (look.bud > 0.1 ? blush : 0)), shade);
      stamp(b, BUD, fl, o, turn, P.bud_size_in * sz * lerp(0.7, 1, look.bud) * look.size, [c, mix(c, green, 0.5), mix(c, ripe, look.bud * 0.5)]);
    }
  }
  // A ball of painted flowers inside the real ones (artistic license): it closes the gaps, and far
  // away, where a petal is thinner than a pixel, it keeps the umbel a solid pink ball.
  const full = look.open * (1 - look.fallen * 1.5);
  if (full < 0.35) return;
  const r = R * 0.7 * lerp(0.7, 1, full), first = b.count(), segs = 8, inner = mix(mix(hue.petal, hue.deep, 0.15), fade, look.fade);
  for (let j = 0; j <= 5; j++) {
    const th = (Math.PI * j) / 5 * 0.86, c = Math.cos(th), s = Math.sin(th);
    for (let i = 0; i <= segs; i++) {
      const a = (TAU * i) / segs, x = e1.x * Math.cos(a) * s + e2.x * Math.sin(a) * s + axis.x * c, y = e1.y * Math.cos(a) * s + e2.y * Math.sin(a) * s + axis.y * c, z = e1.z * Math.cos(a) * s + e2.z * Math.sin(a) * s + axis.z * c;
      b.vert(at.x + x * r, at.y + y * r - R * 0.08 * s, at.z + z * r, x, y + 0.3, z, inner, inCol(FLORET, i % 2), j / 5); // Each segment shows the whole column, mirrored in turn.
    }
  }
  b.rows(first, 6, segs + 1);
}

// ---- Pods and floss ----

// A pod's radius along its length: [share of the length, share of the full radius]. A teardrop: widest
// below the middle, with a long beak (references 177408810 and 311821277).
const SHELL = [[0, 0.12], [0.05, 0.52], [0.16, 0.9], [0.31, 1], [0.48, 0.83], [0.66, 0.53], [0.84, 0.25], [1, 0.03]];
const shellR = (s) => {
  let i = 0;
  while (i < SHELL.length - 2 && SHELL[i + 1][0] < s) i++;
  const [s0, r0] = SHELL[i], [s1, r1] = SHELL[i + 1];
  return lerp(r0, r1, clamp01((s - s0) / (s1 - s0)));
};

// One lock of silk: a strip of 3 segments from p along dir, bending toward `to`. Returns its end.
function silk(b, p, dir, to, len, width, color, roll) {
  const first = b.count(), q = p.clone(), d = V(0, 0, 0), across = new THREE.Vector3().crossVectors(dir, to);
  if (across.lengthSq() < 1e-4) across.copy(perp(dir)[0]); else across.normalize();
  across.applyAxisAngle(dir, roll);
  for (let j = 0; j <= 3; j++) {
    const s = j / 3, w = (width / 2) * lerp(0.6, 1, s);
    d.copy(dir).lerp(to, s).normalize();
    if (j) q.addScaledVector(d, len / 3);
    b.vert(q.x - across.x * w, q.y - across.y * w, q.z - across.z * w, dir.x, dir.y + 0.6, dir.z, color, inCol(SILK, 0), s);
    b.vert(q.x + across.x * w, q.y + across.y * w, q.z + across.z * w, dir.x, dir.y + 0.6, dir.z, color, inCol(SILK, 1), s);
  }
  b.rows(first, 4, 2);
  return q;
}

// A flat brown seed: a teardrop from p along d.
function seedAt(b, p, d, len, color) {
  const [e] = perp(d), w = len * 0.32, f = b.count();
  for (const [l, s] of [[0, 0], [0.62, -1], [0.62, 1], [1, 0]]) b.vert(p.x + d.x * len * l + e.x * w * s, p.y + d.y * len * l + e.y * w * s, p.z + d.z * len * l + e.z * w * s, e.z, 0.6, -e.x, color, SOLID_U, PLAIN_V);
  b.tri(f, f + 1, f + 2); b.tri(f + 1, f + 3, f + 2);
}

// A round burst of hairs: 3 crossed cards at c. Normals point out from `from`, so a cloud of bursts
// is lit as one round mass.
function burst(b, rng, c, size, color, from) {
  const a0 = rng.uniform(0, TAU), tilt = rng.uniform(-0.6, 0.6), n = c.clone().sub(from).normalize();
  for (let k = 0; k < 3; k++) {
    const a = a0 + (k * Math.PI) / 3, e = yawDir(a), f = V(-Math.sin(a) * tilt, 1, Math.cos(a) * tilt).normalize(), r = size / 2, first = b.count(), m = k % 2 ? 1 : -1;
    for (const y of [-1, 1]) for (const x of [-1, 1]) {
      b.vert(c.x + (e.x * x + f.x * y) * r, c.y + (e.y * x + f.y * y) * r, c.z + (e.z * x + f.z * y) * r, n.x + x * e.x * 0.6, n.y + 0.7 + y * 0.3, n.z + x * e.z * 0.6, color,
        inCol(BURST, (x * m + 1) / 2), lerp(0.01, 0.99, (y + 1) / 2));
    }
    b.rows(first, 2, 2);
  }
  return a0;
}

// A loose seed on its parachute.
function parachute(b, P, rng, c, size, color, seedColor, from) {
  const a0 = burst(b, rng, c, size, color, from);
  seedAt(b, c, V(Math.cos(a0) * 0.4, -1, Math.sin(a0) * 0.4).normalize(), P.seed_length_in, seedColor);
}

// A pod that stands on `base` along A. look: grow, ripe (green to tan), split (0..1), release (0 the
// silk is packed, 1 it has blown away), old (0..1, weathered gray).
function pod(b, P, S, rng, base, A, faceYaw, look, wind) {
  const len0 = rng.uniform(...P.pod_length_in), rad0 = rng.uniform(...P.pod_radius_in), curve = rng.uniform(0.3, 1) * P.pod_curve, tone = rng.uniform(0.9, 1.08);
  const len = len0 * lerp(0.15, 1, look.grow), R = rad0 * lerp(0.16, 1, Math.pow(look.grow, 1.3)), split = look.split;
  // Frame: A is the pod's axis, F the side that splits, B across.
  const F = yawDir(faceYaw); F.addScaledVector(A, -F.dot(A)).normalize();
  const B = new THREE.Vector3().crossVectors(A, F);
  const dry = (c) => mix(mix(c, rgb(P.pod_ripe_color), look.ripe), rgb(S.old_pod_color), look.old);
  const body = scaled(dry(mix(rgb(P.pod_young_color), rgb(P.pod_color), look.grow)), tone), wart = dry(rgb(P.pod_wart_color)), inner = mix(rgb(P.pod_inner_color), rgb(S.old_pod_color), look.old * 0.4);
  const center = (s) => base.clone().addScaledVector(A, len * s).addScaledVector(F, curve * len * s * s);
  // A point on the shell: s along it, f (0..1) around it from one edge of the split to the other. The
  // split opens a gap on the F side, widest at the belly, and the shell flattens into a boat.
  const at = (s, f, c, out) => {
    const belly = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + s * 0.94)), 0.7), gap = split * belly * rad(P.pod_open_deg), a = gap + (TAU - 2 * gap) * f, rr = R * shellR(s);
    const x = Math.cos(a), y = Math.sin(a), fx = x * rr * (1 - 0.12 * split), by = y * rr * (1 + 0.3 * split * belly);
    out.p.set(c.x + F.x * fx + B.x * by, c.y + F.y * fx + B.y * by, c.z + F.z * fx + B.z * by);
    out.n.set(F.x * x + B.x * y, F.y * x + B.y * y, F.z * x + B.z * y);
    return out;
  };
  const sides = 9, first = b.count(), tmp = { p: V(0, 0, 0), n: V(0, 0, 0) };
  SHELL.forEach(([s], j) => {
    const c = center(s), s0 = SHELL[Math.max(0, j - 1)], s1 = SHELL[Math.min(SHELL.length - 1, j + 1)], slope = (-(s1[1] - s0[1]) * R) / ((s1[0] - s0[0]) * len);
    for (let i = 0; i <= sides; i++) {
      at(s, i / sides, c, tmp);
      const edge = i === 0 || i === sides ? Math.max(0.12, look.ripe * 0.5) : 0, n = tmp.n;
      b.vert(tmp.p.x, tmp.p.y, tmp.p.z, n.x + A.x * slope, n.y + A.y * slope, n.z + A.z * slope, mix(body, inner, edge), inCol(POD, i / sides), s);
    }
  });
  b.rows(first, SHELL.length, sides + 1);
  // Warts: soft 3-sided cones in a spiral over the shell. They show on the outline.
  if (look.grow > 0.3) {
    const h = P.pod_wart_in * look.grow * lerp(1, 0.75, look.old), e = V(0, 0, 0), q = V(0, 0, 0), root = mix(body, wart, 0.25);
    for (let i = 0; i < P.pod_warts; i++) {
      const s = lerp(0.05, 0.86, Math.pow((i + rng.next()) / P.pod_warts, 1.15)), f = lerp(0.04, 0.96, (i * 0.618034) % 1), hh = h * rng.uniform(0.6, 1.25), w = h * 0.42;
      at(s, f, center(s), tmp);
      const n = tmp.n;
      e.crossVectors(A, n).normalize();
      const v0 = b.count();
      for (const [u, v] of [[-1, -0.6], [1, -0.6], [0, 1]]) {
        q.copy(tmp.p).addScaledVector(e, u * w).addScaledVector(A, v * w).addScaledVector(n, -0.03 * R);
        b.vert(q.x, q.y, q.z, n.x + e.x * u * 0.7, n.y + e.y * u * 0.7 + v * 0.5, n.z + e.z * u * 0.7, root, SOLID_U, PLAIN_V);
      }
      q.copy(tmp.p).addScaledVector(n, hh).addScaledVector(A, hh * 0.45); // The points lean toward the beak.
      b.vert(q.x, q.y, q.z, n.x, n.y + 0.4, n.z, wart, SOLID_U, PLAIN_V);
      for (let k = 0; k < 3; k++) b.tri(v0 + k, v0 + ((k + 1) % 3), v0 + 3);
    }
  }
  const mid = center(0.42);
  if (split < 0.08) return mid;

  const white = mix(rgb(P.floss_color), rgb(S.old_floss_color), look.old), brown = rgb(P.seed_color);
  // The packed seeds: rows of brown seeds like roof tiles, with pale silk above (reference 410196820).
  const packed = 1 - ramp(0.2, 0.75, look.release);
  if (packed > 0.05) {
    const c0 = b.count(), rows = 5, across = 7;
    for (let j = 0; j <= rows; j++) {
      const s = lerp(0.05, 0.78, j / rows), c = center(s).addScaledVector(F, R * 0.22 * split * packed), r = R * 0.8 * packed * shellR(s) * (j === rows ? 0.1 : 1);
      for (let i = 0; i <= across; i++) {
        const a = -Math.PI + (TAU * i) / across, x = Math.cos(a), y = Math.sin(a);
        b.vert(c.x + (F.x * x + B.x * y) * r, c.y + (F.y * x + B.y * y) * r, c.z + (F.z * x + B.z * y) * r, F.x * x + B.x * y, F.y * x + B.y * y + 0.2, F.z * x + B.z * y, [1, 1, 1], inCol(SEEDS, i / across), j / rows);
      }
    }
    b.rows(c0, rows + 1, across + 1);
  }
  // The floss: large soft puffs that overlap into one cloud at the mouth, locks that spill out of the
  // split with seeds on them, and a few seeds on parachutes at the edge. It swells out, then the wind takes it.
  const out = split * lerp(0.35, 1, ramp(0, 0.22, look.release)) * lerp(1, S.old_floss, ramp(0.45, 1, look.release));
  const from = center(0.4).addScaledVector(F, -R);
  for (let i = 0; i < P.floss_locks; i++) {
    const roll = rng.uniform(-1.5, 1.5), s = lerp(0.18, 0.72, (i + rng.next()) / P.floss_locks), sideways = rng.uniform(-1, 1), up = rng.uniform(-0.7, 1.4), l = P.floss_length_in * rng.uniform(0.6, 1.2), stays = rng.next(), hasSeed = rng.next() < 0.7, w = rng.uniform(0.7, 1.25);
    if (stays > out * 1.1) continue;
    const dir = F.clone().addScaledVector(B, sideways * 0.8).addScaledVector(A, up * 0.5).normalize();
    const to = F.clone().multiplyScalar(0.5).addScaledVector(B, sideways * 1.3).addScaledVector(A, up).addScaledVector(wind, 0.7).normalize();
    const p = center(s).addScaledVector(F, R * 0.35), end = silk(b, p, dir, to, l * lerp(0.4, 1, out), P.floss_width_in * w, white, roll);
    if (hasSeed) seedAt(b, end.lerp(p, 0.45), dir, P.seed_length_in, brown);
  }
  for (let i = 0; i < P.floss_puffs + P.parachutes_per_pod; i++) {
    const puff = i < P.floss_puffs, s = rng.uniform(0.15, 0.95), a = rng.uniform(-1.4, 1.4), r = puff ? rng.uniform(0.5, 1.5) : rng.uniform(1.2, 2.6), size = (puff ? P.floss_puff_in : P.parachute_size_in) * rng.uniform(0.6, 1.25), stays = rng.next(), dy = rng.uniform(-0.5, 0.8);
    if (stays > out || (!puff && look.old > 0.6)) continue; // In winter only the silk caught in the pod is left.
    const far = look.old > 0.6 ? 0.25 : 1, c = center(s * lerp(0.6, 1, far)).addScaledVector(F, Math.cos(a) * r * far).addScaledVector(B, Math.sin(a) * r * far).addScaledVector(wind, r * 0.5 * far);
    c.y += dy * far;
    if (puff) burst(b, rng, c, size * lerp(0.5, 1, out) * lerp(0.7, 1, far), white, from);
    else parachute(b, P, rng, c, size, white, brown, from);
  }
  return mid.addScaledVector(F, R * 0.5);
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.35, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max], spread = plant.spread_in.value;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lo, hi), reach = (bell(prng, spread.min, spread.max) / 2) * P.leaf_reach_share; // spread_in is one stem with its leaves.
  // Each plant has its own pink: most are mauve-pink, some pale, some deep mauve (bloom_colors).
  const h = bell(prng, -1, 1), toward = rgb(h < 0 ? P.flower_pale_color : P.flower_mauve_color), am = Math.abs(h);
  const hue = { petal: mix(rgb(P.flower_color), toward, am), deep: mix(rgb(P.flower_deep_color), toward, am * 0.5), hood: mix(rgb(P.hood_color), toward, h > 0 ? am * 0.3 : 0) };
  // The wind blows about the same way in the whole yard.
  const windYaw = rad(P.wind_yaw_deg) + prng.uniform(-0.3, 0.3), wind = V(Math.cos(windYaw), 0.1, Math.sin(windYaw)).normalize();
  const leaves = builder(6000), stems = builder(1500), bloom = builder(16000), podSpots = [], umbelSpots = [];

  // Growth follows leafGrow (40 days from the shoots) and then stemGrow, because the calendar can put
  // a plant's first flowers soon after its shoots. The flower stage waits for the stems in that case.
  // A plant with no flowers yet has no stemGrow, so it follows leafGrow alone.
  const lg = st.leafGrow, grow = !st.blooms ? lg : Math.min(0.28 * lg + 0.72 * st.stemGrow, 0.15 + 0.85 * lg);
  const cap = lg >= 1 ? 9 : lg < 0.5 ? 0 : 1 + ((lg - 0.5) / 0.5) * 1.2;
  // Cold ends a late bloom: as the leaves turn, the flower stage moves on to full pods.
  let phase = Math.min(st.head, cap);
  if (st.blooms && phase >= 1 && (st.fall > 0 || st.dead)) phase = Math.max(phase, lerp(phase, S.frost_stage, st.dead ? 1 : st.fall));

  // Each plant has its own green.
  const tone = prng.uniform(-1, 1), greenC = mix(rgb(P.leaf_color), rgb(tone > 0 ? P.leaf_color_light : P.leaf_color_dark), Math.abs(tone));

  // One stem with its leaves, umbels and pods. i fixes its place and shape for life.
  // kind: 'flower' a flowering stem; 'side' a side shoot from a rhizome, with no flowers;
  // 'seedling' the one stem of the first year. old: last year's, from January until it rots away. A dead stem
  // in December and an old one in January use the same values, so nothing jumps on New Year's night.
  function stem(i, kind, { old = false, first = false } = {}) {
    const rng = makeRng(seed * 101 + i), decay = old ? st.oldDecay : 0, late = old ? 5 : phase, dead = old || st.dead ? 1 : 0;
    // How far wind and snow have bent and grayed the dead stem: 1 before December.
    const winter = old ? 1 : st.dead ? (kind === 'seedling' ? 1 : ramp(4.6, 5, st.head)) : 0;
    // Stem 0 is near the middle; later stems come up farther out, along the rhizomes.
    const r = i ? P.colony_radius_in * Math.sqrt((i + rng.uniform(-0.35, 0.35)) / (P.stems + P.side_shoots - 1)) : rng.uniform(0, 1.5), yaw = seed + i * GOLDEN + rng.uniform(-0.55, 0.55);
    const full0 = THREE.MathUtils.clamp(plantH * rng.uniform(...P.stem_height_share), lo, hi), lean0 = rng.uniform(0.5, P.stem_lean_deg), sway = rng.uniform(-1, 1), falls = rng.next(), red = rng.next(), side0 = rng.uniform(...S.side_shoot_height);
    if (old && decay > 0.25 + 0.65 * falls) return; // The old stems rot away one by one.
    const flowering = kind === 'flower', full = full0 * (kind === 'seedling' ? S.seedling_height : kind === 'side' ? side0 : first ? S.first_bloom_height : 1);
    const g = dead ? 1 : kind === 'side' ? Math.max(0, grow * 1.25 - 0.25) : lerp(S.shoot_height * Math.min(1, lg * 8), 1, grow); // Side shoots come up later.
    const h = full * g;
    if (h < 0.4) return;
    // Each stem leans its own way, not out from the middle: the stems come from rhizomes. One in five leans far.
    const lrng0 = makeRng(seed * 733 + i), leanYaw = lrng0.uniform(0, TAU), far = lrng0.next() < 0.2 ? P.far_lean_deg : 0;
    const lean = rad(lean0 + far + winter * lerp(...S.old_stem_lean_deg, falls) * lerp(0.5, 1.6, Math.min(1, decay * 2)));
    const place = yawDir(yaw), out = yawDir(leanYaw), across = V(-out.z, 0, out.x), k = P.stem_segments, pts = [V(place.x * r, 0, place.z * r)];
    for (let j = 1; j <= k; j++) {
      const a = lean * lerp(1.4, 0.6, j / k);
      pts.push(pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(across, (sway * P.stem_sway_in * Math.cos((Math.PI * j) / k) * (h / 40)) / k).addScaledVector(UP, (Math.cos(a) * h) / k));
    }
    // Stems turn red-brown with the leaves, then tan, then gray.
    const brown = mix(rgb(S.fall_stem_color), mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), winter), dead);
    const cb = mix(mix(rgb(P.stem_color_base), rgb(P.stem_red_color), red * 0.6), brown, dead || st.fall * 0.9), ct = mix(rgb(P.stem_color_top), brown, dead || st.fall * 0.8);
    const w = (P.stem_width_in / 2) * lerp(0.4, 1, clamp01(h / 28)) * (kind === 'seedling' ? 0.6 : 1);

    // Leaves in opposite pairs; each pair turns a quarter turn from the pair below. While the stem
    // grows, the tip holds small upright leaves that wrap each other (reference 281578920).
    const lrng = makeRng(seed * 211 + i), n = Math.round(lerp(P.nodes[0], P.nodes[1], clamp01((full - 24) / 32)) * (flowering ? 1 : kind === 'side' ? 0.65 : 0.6));
    const phi0 = lrng.uniform(0, TAU), sizeK = kind === 'seedling' ? S.seedling_leaf_size : kind === 'side' ? S.side_shoot_leaf_size : first ? 0.9 : 1;
    const youngC = rgb(P.young_leaf_color), nodeF = (j) => lerp(0.1, 1, Math.pow((j + 0.4) / n, 0.95));
    // The stem ends at its last open pair of leaves, so no bare tip stands above them.
    const ages = lerp(grow, 1, 0.16), lastNode = dead ? n - 1 : Math.max(0, Math.min(n - 1, Math.floor(((ages - 0.01) / 0.6) * n - 0.5))), endF = Math.min(1, nodeF(lastNode) + 0.015);
    const shown = pts.map((_, j) => along(pts, (endF * j) / k)[0]);
    tube(stems, shown, pts.map((_, j) => w * lerp(1.15, 0.6, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), 6);
    // Umbels: one at each upper node, between its two leaves. The lowest opens first.
    const count = !flowering ? 0 : first ? P.umbels[0] : Math.round(lerp(P.umbels[0] - 0.49, P.umbels[1] + 0.49, makeRng(seed * 409 + i).next()));
    const umbelYaw = Array.from({ length: count }, (_, q) => phi0 + ((n - 1 - count + q) * Math.PI) / 2 + Math.PI / 2 + (q % 2 ? Math.PI : 0) + makeRng(seed * 503 + i * 11 + q).uniform(-0.25, 0.25));
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) / n, at = along(pts, nodeF(j))[0];
      for (let m = 0; m < 2; m++) {
        let phi = phi0 + (j * Math.PI) / 2 + m * Math.PI + lrng.uniform(-0.22, 0.22), len0 = reach * lrng.uniform(1.05, 1.3), rise0 = lrng.uniform(...P.leaf_rise_deg), bend0 = P.leaf_bend_deg * lrng.uniform(0.5, 1.5);
        const roll = lrng.uniform(-0.3, 0.3), shade = lrng.uniform(0.86, 1.12), dropR = lrng.next(), turnR = lrng.next(), wave = P.leaf_wave * lrng.uniform(0.3, 1.4), waveP = lrng.uniform(0, TAU), curl = lrng.uniform(0.6, 1.3);
        // Keep the leaves out of the umbels: a leaf just below or above one turns aside, and droops or stands up.
        let clear = 0;
        for (const dj of [-1, 1]) {
          const q = j + dj - (n - 1 - count);
          if (q < 0 || q >= count) continue;
          const d = Math.atan2(Math.sin(phi - umbelYaw[q]), Math.cos(phi - umbelYaw[q]));
          if (Math.abs(d) < 0.9) { clear = dj; phi = umbelYaw[q] + (d < 0 ? -1 : 1) * Math.max(Math.abs(d), P.leaf_clear_rad); }
        }
        // Lower leaves drop first: a few in late summer, most as the stem dies.
        const drop = Math.max(ramp(3, 4.6, phase) * S.summer_leaf_drop * (2 - 2 * u), ramp(0.6, 1, st.fall) * (1 - S.dead_leaf_keep));
        if (dead ? dropR < 1 - S.dead_leaf_keep * (1 - ramp(0, 0.5, decay)) : dropR < drop) continue;
        const age = dead ? 1 : ramp(u * 0.6, u * 0.6 + 0.4, ages); // 0 a leaf in the tip, 1 full size.
        if (age <= 0.02) continue;
        // Middle leaves are the largest; the ones above the flowers are small.
        const prof = u < 0.45 ? lerp(0.68, 1, u / 0.45) : lerp(1, 0.48, Math.pow((u - 0.45) / 0.55, 1.8)), len = len0 * prof * sizeK * lerp(0.25, 1, age) * (dead ? 0.7 : 1);
        let c = scaled(mix(youngC, greenC, age * 1.15 - 0.35 * u * u), shade), tipC = mix(c, youngC, 0.15);
        if (dead) { c = scaled(mix(rgb(S.dead_leaf_color), rgb(S.old_pod_color), lerp(0.1, 0.5, winter)), shade); tipC = c; }
        else if (st.fall > 0) { // Clear yellow, leaf by leaf, then brown from the tips.
          const t = ramp(turnR * 0.35, turnR * 0.35 + 0.3, st.fall), gold = scaled(mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), turnR), lerp(0.95, 1.05, shade));
          c = mix(c, gold, t); tipC = mix(mix(tipC, gold, t * 1.3), rgb(S.dead_leaf_color), ramp(0.65, 1, st.fall) * turnR);
        }
        const rise = dead ? -20 - 45 * curl : lerp(84, clear > 0 ? P.leaf_below_umbel_deg : Math.max(rise0 + P.leaf_top_rise_deg * u * u, clear < 0 ? 48 : 0), age);
        leaf(leaves, P, at.clone().addScaledVector(yawDir(phi), w * 0.6), phi, len, len * P.leaf_width_share * lerp(0.7, 1, age) * (dead ? 0.45 : 1), rise, dead ? 30 * curl : lerp(-12, bend0 * (1 - 0.6 * u * u), age), dead ? roll * 3 : roll,
          dead ? 0.9 : lerp(0.7, P.leaf_fold, age), dead ? wave * 3 : wave, waveP, c, tipC);
      }
    }

    if (!flowering || late < 1) return;
    const budSize = dead ? 1 : ramp(0.35, 1, st.stemGrow);
    for (let q = 0; q < count; q++) {
      const urng = makeRng(seed * 503 + i * 11 + q), j = n - 1 - count + q, [node, dir] = along(pts, nodeF(j) + 0.01);
      urng.next();
      const o = yawDir(umbelYaw[q]), lag = q * P.umbel_lag, L = urng.uniform(...P.peduncle_in) * lerp(1, 0.75, q / count), vig = urng.uniform(0.92, 1.08) * lerp(1.04, 0.86, q / count) * (first ? 0.92 : 1);
      const p = late - 2 - lag, open = late < 2 ? 0.25 * ramp(0.94, 1, st.stemGrow) * (q === 0) : ramp(-0.22, 0.12, p), hang = Math.max(open, dead);
      // Which umbels set pods, and how many. Umbels with no pods drop off after bloom.
      const drng = makeRng(seed * 701 + i * 23 + q), sets = drng.next() < P.pod_umbel_chance, podCount = sets ? Math.round(lerp(P.pods_per_umbel[0] - 0.49, P.pods_per_umbel[1] + 0.49, Math.pow(drng.next(), 1.3))) : 0;
      if (!podCount && late > 3.6 + lag) continue;
      // The stalk rises out of the leaf axil, then nods under the weight of the open umbel.
      const reachU = lerp(0.35, 1, dead ? 1 : lerp(budSize, 1, open)), up = lerp(1.1, 0.45, hang), l = L * reachU;
      const mid = node.clone().addScaledVector(o, l * 0.55).addScaledVector(UP, l * up * 0.6), end = node.clone().addScaledVector(o, l * 0.95).addScaledVector(UP, l * up * 0.55 + l * 0.1 * (1 - hang));
      const sc = mix(ct, rgb(P.pedicel_color), 0.3 * (1 - dead)), pw = w * (podCount && late > 3 ? 0.55 : 0.42);
      tube(stems, [node, mid, end], [pw, pw * 0.9, pw * 0.85], [ct, sc, sc], 5);
      const axis = o.clone().multiplyScalar(0.75).addScaledVector(UP, lerp(0.9, -P.umbel_droop, hang)).normalize();
      const look = { size: vig * (late < 2 ? lerp(0.32, 0.85, budSize) * lerp(1, 0.7, q / count) : lerp(0.75, 1, open)), bud: late < 2 ? ramp(0.55, 1, budSize) * lerp(0.8, 0, q / count) : ramp(-0.7, -0.1, p), open, fallen: ramp(0.75, 1.15, p + lag * 0.4), fade: ramp(0.55, 1.1, p) };
      if (look.fallen < 1) {
        umbel(bloom, P, S, makeRng(seed * 601 + i * 11 + q), end, axis, look, hue);
        umbelSpots.push(end.clone());
      }

      const turn = drng.uniform(-0.5, 0.5);
      for (let m = 0; m < podCount; m++) {
        const srng = makeRng(seed * 809 + i * 97 + q * 7 + m), early = srng.uniform(-0.1, 0.3), tilt = srng.uniform(...P.pod_tilt_deg), face = srng.uniform(-0.8, 0.8), when = srng.next(), gate = lerp(...S.pod_split_fall, srng.next()), left = lerp(...S.floss_end, srng.next()), keep = srng.next();
        const g1 = ramp(S.pod_grow[0] + lag * 0.6 + early, S.pod_grow[1] + early * 0.3, late);
        if (g1 <= 0 || (keep > S.old_pod_keep && late > 4.9)) continue;
        // The pod's own stalk bends down and out, then turns up into the pod.
        const po = o.clone().applyAxisAngle(UP, turn + (m - (podCount - 1) / 2) * 1.75), base = end.clone().addScaledVector(po, 0.3 + 0.42 * g1).addScaledVector(UP, -0.12);
        tube(stems, [end, end.clone().addScaledVector(po, 0.32).addScaledVector(UP, -0.24), base], [pw * 0.85, pw * 0.85, pw * 1.1], [sc, sc, sc], 4);
        const pa = UP.clone().lerp(dir, 0.7).addScaledVector(po, Math.tan(rad(tilt))).normalize();
        // A pod splits when it is ripe and the fall is far enough along; then the silk comes out and blows away.
        const cold = dead ? 1 : ramp(gate, gate + 0.2, st.fall), splitAt = lerp(...S.pod_split, when), split = ramp(splitAt, splitAt + 0.1, late) * cold;
        podSpots.push(pod(bloom, P, S, srng, base, pa, Math.atan2(po.z, po.x) + face, {
          grow: g1, ripe: ramp(splitAt - 0.15, splitAt + 0.02, late) * (dead ? 1 : ramp(gate - 0.25, gate, st.fall)), split,
          release: Math.min(cold, ramp(splitAt + 0.05, left, late)), old: ramp(4.65, 5, late),
        }, wind));
      }
    }
  }

  // The colony in one flowering year: more stems each year, and side shoots where next year's stems will stand.
  const colony = (year, old) => {
    if (!year) return stem(0, 'seedling', { old });
    const count = stemCount(S.first_bloom_stems, P.stems, year), side = Math.min(P.side_shoots, count);
    for (let i = 0; i < count; i++) stem(i, 'flower', { old, first: year === 1 });
    for (let i = 0; i < side; i++) stem(count + i, 'side', { old });
  };
  if (lg > 0) colony(st.blooms ? st.bloomYear : 0, false);
  if (st.oldStems || st.oldLeaves || (st.dead && lg === 0)) colony(st.oldBloomYear, true);

  // Loose seeds that drift downwind while the pods are open (artistic license).
  const drift = st.blooms && lg > 0 && podSpots.length ? ramp(S.pod_split[0] + 0.1, S.pod_split[1], phase) * (st.dead ? 1 : ramp(S.pod_split_fall[0], S.pod_split_fall[1], st.fall)) * (1 - ramp(S.floss_end[0], S.floss_end[1], phase)) : 0;
  for (let i = 0; drift > 0 && i < P.drifting_seeds; i++) {
    const rng = makeRng(seed * 907 + i), from = podSpots[Math.floor(rng.next() * podSpots.length)], d = rng.uniform(2.5, P.drift_in), c = from.clone().addScaledVector(wind, d);
    c.x += rng.uniform(-3, 3); c.z += rng.uniform(-3, 3); c.y = Math.max(0.8, c.y + rng.uniform(-0.5, 0.3) * d);
    if (rng.next() < drift) parachute(bloom, P, rng, c, P.parachute_size_in * rng.uniform(0.7, 1), rgb(P.floss_color), rgb(P.seed_color), from);
  }

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  // The close view looks at the first head: a pod when there is one, and the one nearest to that camera.
  const heads = podSpots.length && (phase > 3 || phase < 1) ? podSpots : umbelSpots, near = (p) => p.x * 5 + p.z * 9;
  return { root, heads: heads.sort((a, b) => near(b) - near(a)) };
}
