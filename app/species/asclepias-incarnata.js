// Asclepias incarnata (swamp milkweed): an upright, branched clump of smooth stems with narrow, lance-shaped
// leaves in crossed pairs. Each stem ends in a cluster of flat to slightly domed, rose-pink umbels, and the
// branches under it carry more. Slim, smooth pods stand up in groups in September, split, and let out white
// floss, while the leaves turn red-purple. Tan stems with open, papery pods stand through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// The builder, the pods, the floss and the light code come from asclepias-tuberosa.js, which does not export
// them. New here: a flower is one card of 4 triangles with a raised middle and a painted picture, so a plant
// can have fifty umbels. Color comes from vertex colors, so every stage of every plant shares the same
// 3 materials: leaves, stems, and "bloom" (flowers, pods, seeds, floss).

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

// Leaf texture: a pale midrib and side veins. The strip's shape makes the outline.
// Light gray, so the vertex color sets the real color.
function leafTexture() {
  const W = 64, H = 256, c = document.createElement('canvas'), rng = makeRng(37);
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#cdcdcd'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5;
  for (let i = 0; i < 16; i++) {
    const y = H - i * 16;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + s * 18, y - 8, W / 2 + s * 30, y - 22); g.stroke(); }
  }
  for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(255,255,255,${rng.uniform(0.06, 0.25)})`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), 1, rng.uniform(1, 4)); }
  g.fillStyle = '#ffffff'; g.fillRect(W / 2 - 2.5, 0, 5, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The bloom atlas, 1024 x 256, in columns of u:
// * BURST: one seed's floss: a round burst of fine hairs.
// * SILK: a lock of floss: long hairs from v = 0, thin at v = 1.
// * STALK: the thin stalks of an umbel, side by side, from v = 0.
// * FLOWER: one flower from above: five gray petals (the vertex color is their color) and a crown of pale
//   hoods. The hoods are the only paint that is not gray, so they keep their own color.
// * BUD: one round bud.
// * SOLID: plain white (the vertex color is the color). v is a flag here, not a place: see PLAIN_V.
const BURST = [0, 0.25], SILK = [0.25, 0.375], STALK = [0.375, 0.5], FLOWER = [0.5, 0.75], BUD = [0.75, 0.875], SOLID_U = 0.94;
const PETAL_V = 0.1, PLAIN_V = 0.5, POD_V = 0.9; // Petals glow; pods have a pale inner side; plain does neither.
const INSET = 0.004;
function bloomAtlas(P) {
  const W = 1024, H = 256, c = document.createElement('canvas'), rng = makeRng(53);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const gray = (v) => { v = Math.round(v); return `rgb(${v},${v},${v})`; };
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0 + 1, 0, w - 2, H); g.clip(); draw(x0, w); g.restore();
  };
  column(BURST, (x0, w) => {
    const cx = x0 + w / 2, cy = H / 2, k = H / w; // The column is not square; k makes the burst round.
    for (let i = 0; i < 120; i++) {
      const a = rng.uniform(0, TAU), r = (w / 2) * rng.uniform(0.62, 0.97), bend = rng.uniform(-0.25, 0.25);
      g.strokeStyle = `rgba(255,255,255,${rng.uniform(0.35, 0.8)})`; g.lineWidth = rng.uniform(0.7, 1.4);
      g.beginPath(); g.moveTo(cx, cy);
      g.quadraticCurveTo(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5 * k, cx + Math.cos(a + bend) * r, cy + Math.sin(a + bend) * r * k);
      g.stroke();
    }
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(cx, cy, 5, 5 * k, 0, 0, TAU); g.fill();
  });
  column(SILK, (x0, w) => {
    const grad = g.createLinearGradient(0, 0, 0, H);
    for (const [at, a] of [[0, 0.12], [0.35, 0.2], [0.7, 0.07], [1, 0]]) grad.addColorStop(at, `rgba(250,248,242,${a})`);
    g.fillStyle = grad; g.beginPath();
    g.moveTo(x0 + w * 0.3, 0); g.quadraticCurveTo(x0, H * 0.5, x0 + w * 0.2, H); g.lineTo(x0 + w * 0.8, H); g.quadraticCurveTo(x0 + w, H * 0.5, x0 + w * 0.7, 0); g.fill();
    for (let i = 0; i < 80; i++) {
      const x = x0 + w * rng.uniform(0.3, 0.7), e = x0 + w * rng.uniform(0.03, 0.97), len = H * rng.uniform(0.55, 0.99), v = Math.round(rng.uniform(205, 255));
      g.strokeStyle = `rgba(${v},${v},${v},${rng.uniform(0.35, 0.8)})`; g.lineWidth = rng.uniform(0.7, 1.7);
      g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(lerp(x, e, 0.8), len * 0.5, e, len); g.stroke();
    }
  });
  column(STALK, (x0, w) => {
    for (let i = 0; i < 6; i++) { const x = x0 + ((i + 0.5) * w) / 6; g.strokeStyle = gray(rng.uniform(200, 255)); g.lineWidth = 5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + rng.uniform(-4, 4), H); g.stroke(); }
  });
  column(FLOWER, (x0, w) => {
    const cx = x0 + w / 2, cy = H / 2, r = H * 0.49;
    const petal = (a, len, wide, tone) => {
      g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = tone; g.beginPath(); g.moveTo(0, -wide * 0.4);
      g.quadraticCurveTo(len * 0.65, -wide * 1.1, len, 0); g.quadraticCurveTo(len * 0.65, wide * 1.1, 0, wide * 0.4); g.fill(); g.restore();
    };
    for (let i = 0; i < 5; i++) { petal((i * TAU) / 5, r, r * 0.42, gray(i % 2 ? 214 : 232)); petal((i * TAU) / 5, r * 0.94, r * 0.22, gray(255)); }
    g.fillStyle = gray(150); g.beginPath(); g.arc(cx, cy, r * 0.42, 0, TAU); g.fill();
    for (let i = 0; i < 5; i++) { const a = ((i + 0.5) * TAU) / 5; g.fillStyle = P.hood_color; g.beginPath(); g.ellipse(cx + Math.cos(a) * r * 0.29, cy + Math.sin(a) * r * 0.29, r * 0.17, r * 0.12, a, 0, TAU); g.fill(); }
    g.fillStyle = P.hood_color; g.beginPath(); g.arc(cx, cy, r * 0.11, 0, TAU); g.fill();
  });
  column(BUD, (x0, w) => {
    const cx = x0 + w / 2, cy = H / 2, ball = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.5);
    for (const [at, v] of [[0, 255], [0.5, 240], [1, 190]]) ball.addColorStop(at, gray(v));
    g.fillStyle = ball; g.beginPath(); g.ellipse(cx, cy, w * 0.47, H * 0.47, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(120,120,120,0.5)'; g.lineWidth = 3;
    for (let i = 0; i < 5; i++) { const a = (i * TAU) / 5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * w * 0.34, cy + Math.sin(a) * H * 0.34); g.stroke(); }
  });
  g.fillStyle = '#fff'; g.fillRect(BUD[1] * W, 0, W, H);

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

// Leaves: opaque strips. The normals lean up (see builder), so both faces of a leaf use the same one.
// The underside is a little paler.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.06, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  m.customProgramCacheKey = () => `asclepias-incarnata-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  return m;
}

// Flowers, pods and floss. Artistic license: petals and silk are thin and shine, so they get extra light
// (P.bloom_glow):
// * petal_*: through = sun behind the flower; wrap = sun from any side; sky = sky light through it.
// * floss_*: the same for the silk. front < 1 cuts the ordinary sunlight, because white silk in full
//   front light is already near white, and a backlight could then add nothing.
// The alpha of the floss and the flowers is a share of the pixel, so their edges are soft. That share grows as
// the texture shrinks (floss_boost, flower_boost), so they do not vanish far away.
function bloomMaterial(P) {
  const G = P.bloom_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomAtlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.75,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float u = vMapUv.x;
  float isFloss = 1.0 - step( ${f3(SILK[1])}, u ), isSolid = step( ${f3(BUD[1])}, u );
  float isPod = isSolid * step( 0.7, vMapUv.y ), isPetal = max( isSolid * ( 1.0 - step( 0.3, vMapUv.y ) ), step( ${f3(FLOWER[0])}, u ) * ( 1.0 - isSolid ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  vec4 paint = isSolid > 0.5 ? vec4( 1.0 ) : textureLod( map, vMapUv, min( lod, 4.0 ) );
  float isHood = isPetal * smoothstep( 0.04, 0.14, paint.r - paint.g );
  diffuseColor.a = paint.a;`)
      .replace('#include <color_fragment>', `
  diffuseColor.rgb = mix( paint.rgb * vColor.rgb, paint.rgb * mix( vec3( 1.0 ), vColor.rgb, 0.25 ), isHood );
  // The inner side of a pod is smooth and pale.
  if ( isPod > 0.5 && ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${rgb(P.pod_inner_color).map(f3).join(', ')} ), 0.65 );`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ( isFloss * ${f3(P.floss_boost)} + ( 1.0 - isFloss ) * ${f3(P.flower_boost)} ) * lod ) );
  if ( diffuseColor.a < 0.05 ) discard;`)
      // Petals and floss are shaded with the builder's normals on both faces; a pod's inner side turns.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal ) * ( isPod > 0.5 ? faceDirection : 1.0 );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isPetal * ( ${f3(G.petal_through)} * behind * behind + ${f3(G.petal_wrap)} ) + isFloss * ( ${f3(G.floss_through)} * behind * behind * behind + ${f3(G.floss_wrap)} )`,
        `mix( mix( 1.0, ${f3(G.petal_front)}, isPetal ), ${f3(G.floss_front)}, isFloss )`,
        `isPetal * ${f3(G.petal_sky)} + isFloss * ${f3(G.floss_sky)}`));
  };
  const key = `asclepias-incarnata-bloom|${[...Object.values(G).filter((x) => typeof x === 'number'), P.floss_boost, P.flower_boost].map(f3).join(',')}|${P.pod_inner_color}`;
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

// A leaf: a narrow strip, 3 vertices across, widest below its middle. It leaves `base` toward the
// yaw phi at riseDeg above level and bends down by bendDeg toward its tip.
function leaf(b, P, base, phi, len, width, riseDeg, bendDeg, roll, wave, c0, c1) {
  const k = P.leaf_segments, first = b.count(), cp = Math.cos(phi), sp = Math.sin(phi);
  let x = base.x, y = base.y, z = base.z;
  for (let j = 0; j <= k; j++) {
    const s = j / k, e = rad(riseDeg - bendDeg * s * s), ce = Math.cos(e), se = Math.sin(e);
    if (j) { x += (cp * ce * len) / k; y = Math.max(0.05, y + (se * len) / k); z += (sp * ce * len) / k; }
    const w = (width / 2) * (j === k ? 0.03 : 1.12 * Math.pow(Math.sin(Math.PI * (0.13 + 0.87 * Math.pow(s, 0.8))), 0.8));
    const cr = Math.cos(roll), sr = Math.sin(roll), c = mix(c0, c1, s);
    // The normal of the blade, leaned toward the sky, so the clump is shaded as one soft surface.
    for (const o of [-1, 0, 1]) {
      const h = o * w * cr, v = o * w * sr + (o ? w * (P.leaf_fold + wave * (j % 2 ? 1 : -1) * o) : 0);
      const nx = -cp * se + sp * o * 0.35, ny = ce + P.leaf_normal_up, nz = -sp * se - cp * o * 0.35, q = 1 / Math.hypot(nx, ny, nz);
      b.vert(x - sp * h - cp * se * v, Math.max(0.03, y + ce * v), z + cp * h - sp * se * v, nx * q, ny * q, nz * q, c, 0.5 + o * 0.48, s);
    }
  }
  b.rows(first, k + 1, 3);
}

// ---- Flowers ----

// One flower or bud: a square card around (x, y, z) that faces n, with its middle moved out by `raise`, so the
// petals slope back. 4 triangles. light: the direction that lights it.
function card(b, x, y, z, n, light, R, raise, turn, col, cMid, cEdge) {
  const [e1, e2] = perp(n), c = Math.cos(turn) * R, s = Math.sin(turn) * R;
  const m = b.vert(x + n.x * raise, y + n.y * raise, z + n.z * raise, light.x, light.y, light.z, cMid, lerp(col[0], col[1], 0.5), 0.5), first = b.count();
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = i * c - j * s, q = i * s + j * c;
    b.vert(x + e1.x * p + e2.x * q, y + e1.y * p + e2.y * q, z + e1.z * p + e2.z * q, light.x, light.y, light.z, cEdge, lerp(col[0] + INSET, col[1] - INSET, (i + 1) / 2), 0.004 + 0.496 * (j + 1));
  }
  for (let i = 0; i < 4; i++) b.tri(m, first + i, first + ((i + 1) % 4));
}

// An umbel at the end of a stalk: a painted cone of thin stalks, a dark dome that closes the gaps, and the
// flowers or buds on it. look: size, bud (0 small and green .. 1 ripe), open, fallen and fade (shares), dry.
function umbel(b, P, S, rng, at, axis, look, hue) {
  const [e1, e2] = perp(axis), R = P.umbel_radius_in * look.size * lerp(P.bud_tightness, 1, look.open), n = P.flowers_per_umbel, high = P.umbel_high * R, dome = P.umbel_dome * R;
  const ripe = hue.bud, g0 = ramp(0.3, 0.95, look.bud), green = g0 < 0.5 ? mix(rgb(P.bud_color), rgb(P.bud_pale_color), g0 * 2) : mix(rgb(P.bud_pale_color), ripe, g0 * 2 - 1), fade = rgb(S.faded_flower_color), stalk = mix(rgb(P.pedicel_color), rgb(S.dead_stem_color), look.dry), left = 1 - look.fallen;
  // The ring of stalks and the dome over it share one rim. The dome shrinks as the flowers fall.
  const segs = 7, start = rng.uniform(0, TAU), first = b.count(), rim = R * lerp(0.45, 0.86, left);
  for (let i = 0; i <= segs; i++) {
    const a = start + (TAU * (i % segs)) / segs, ox = e1.x * Math.cos(a) + e2.x * Math.sin(a), oy = e1.y * Math.cos(a) + e2.y * Math.sin(a), oz = e1.z * Math.cos(a) + e2.z * Math.sin(a), u = i % 2 ? STALK[1] - INSET : STALK[0] + INSET;
    b.vert(at.x, at.y, at.z, ox, 0.5, oz, stalk, u, 0.01);
    b.vert(at.x + ox * rim + axis.x * high * 0.9, at.y + oy * rim + axis.y * high * 0.9, at.z + oz * rim + axis.z * high * 0.9, ox, 0.6, oz, stalk, u, 0.99);
  }
  b.rows(first, segs + 1, 2);
  if (left > 0.3) {
    const deep = scaled(mix(mix(green, hue.deep, look.open), fade, look.fade * 0.7), 0.8), top = b.vert(at.x + axis.x * (high + dome * 0.8), at.y + axis.y * (high + dome * 0.8), at.z + axis.z * (high + dome * 0.8), axis.x, axis.y + 0.3, axis.z, deep, SOLID_U, PETAL_V), ring = b.count();
    for (let i = 0; i < segs; i++) {
      const a = start + (TAU * i) / segs, x = Math.cos(a) * rim * 0.95, y = Math.sin(a) * rim * 0.95, h = high * 0.88;
      b.vert(at.x + e1.x * x + e2.x * y + axis.x * h, at.y + e1.y * x + e2.y * y + axis.y * h, at.z + e1.z * x + e2.z * y + axis.z * h, axis.x + (e1.x * x + e2.x * y) / R, axis.y + (e1.y * x + e2.y * y) / R + 0.3, axis.z + (e1.z * x + e2.z * y) / R, deep, SOLID_U, PETAL_V);
    }
    for (let i = 0; i < segs; i++) b.tri(top, ring + i, ring + ((i + 1) % segs));
  }
  const N = V(0, 0, 0), L = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const q = Math.sqrt((i + 0.5) / n), az = start + i * GOLDEN + rng.uniform(-0.2, 0.2), jr = rng.uniform(0.94, 1.08), jy = rng.uniform(-0.05, 0.07), opens = lerp(0.3 + 0.7 * (1 - q), rng.next(), 0.5), falls = rng.next(), turn = rng.uniform(0, TAU), shade = rng.uniform(0.88, 1.1), sz = rng.uniform(0.9, 1.12);
    if (falls < look.fallen) continue;
    const c = Math.cos(az), s = Math.sin(az), ox = e1.x * c + e2.x * s, oy = e1.y * c + e2.y * s, oz = e1.z * c + e2.z * s, r = R * q * jr, h = high + dome * (1 - q * q) + jy * R;
    N.set(axis.x + ox * q * 0.9, axis.y + oy * q * 0.9, axis.z + oz * q * 0.9).normalize(); L.copy(N); L.y += 0.45; L.normalize();
    const x = at.x + ox * r + axis.x * h, y = at.y + oy * r + axis.y * h, z = at.z + oz * r + axis.z * h;
    if (opens < look.open) {
      const w = P.flower_size_in * 0.5 * sz * look.size, petal = scaled(mix(hue.petal, fade, look.fade * 0.8), shade);
      card(b, x, y, z, N, L, w, w * 0.45, turn, FLOWER, petal, petal);
    } else {
      const w = P.bud_size_in * 0.5 * sz * lerp(0.7, 1, look.bud) * look.size;
      card(b, x, y, z, N, L, w, w * 0.7, turn, BUD, scaled(green, shade * 1.1), green);
    }
  }
}

// ---- Pods and floss ----

// A pod's radius along its length: [share of the length, share of the full radius]. Widest below the
// middle, with a long beak (references 94825638 and 400432193).
const POD = [[0, 0.14], [0.08, 0.55], [0.26, 1], [0.44, 0.9], [0.62, 0.56], [0.82, 0.26], [1, 0.03]];

// One lock of silk: a strip of 3 segments from p along dir, bending toward `to`.
function silk(b, p, dir, to, len, width, color, roll) {
  const first = b.count(), q = p.clone(), d = V(0, 0, 0), across = new THREE.Vector3().crossVectors(dir, to);
  if (across.lengthSq() < 1e-4) across.copy(perp(dir)[0]); else across.normalize();
  across.applyAxisAngle(dir, roll);
  for (let j = 0; j <= 3; j++) {
    const s = j / 3, w = (width / 2) * lerp(0.45, 1, s);
    d.copy(dir).lerp(to, s).normalize();
    if (j) q.addScaledVector(d, len / 3);
    b.vert(q.x - across.x * w, q.y - across.y * w, q.z - across.z * w, dir.x, dir.y + 0.6, dir.z, color, SILK[0] + 0.004, s);
    b.vert(q.x + across.x * w, q.y + across.y * w, q.z + across.z * w, dir.x, dir.y + 0.6, dir.z, color, SILK[1] - 0.004, s);
  }
  b.rows(first, 4, 2);
  return q;
}

// A flat brown seed: from p along d.
function seedAt(b, p, d, len, color) {
  const [e] = perp(d), w = len * 0.3, f = b.count();
  b.vert(p.x, p.y, p.z, e.z, 0.6, -e.x, color, SOLID_U, PLAIN_V);
  b.vert(p.x + d.x * len * 0.6 - e.x * w, p.y + d.y * len * 0.6 - e.y * w, p.z + d.z * len * 0.6 - e.z * w, e.z, 0.6, -e.x, color, SOLID_U, PLAIN_V);
  b.vert(p.x + d.x * len * 0.6 + e.x * w, p.y + d.y * len * 0.6 + e.y * w, p.z + d.z * len * 0.6 + e.z * w, e.z, 0.6, -e.x, color, SOLID_U, PLAIN_V);
  b.vert(p.x + d.x * len, p.y + d.y * len, p.z + d.z * len, e.z, 0.6, -e.x, color, SOLID_U, PLAIN_V);
  b.tri(f, f + 1, f + 2); b.tri(f + 1, f + 3, f + 2);
}

// A loose seed on its parachute: 3 crossed cards with a burst of hairs, and the seed below.
function parachute(b, P, rng, c, size, color, seedColor) {
  const a0 = rng.uniform(0, TAU), tilt = rng.uniform(-0.5, 0.5);
  for (let k = 0; k < 3; k++) {
    const a = a0 + (k * Math.PI) / 3, e = yawDir(a), f = V(-Math.sin(a) * tilt, 1, Math.cos(a) * tilt).normalize(), r = size / 2, first = b.count();
    for (const y of [-1, 1]) for (const x of [-1, 1]) {
      b.vert(c.x + (e.x * x + f.x * y) * r, c.y + (e.y * x + f.y * y) * r, c.z + (e.z * x + f.z * y) * r, x * e.x, 0.8 + y * 0.4, x * e.z, color,
        lerp(BURST[0] + 0.003, BURST[1] - 0.003, (x + 1) / 2), lerp(0.01, 0.99, (y + 1) / 2));
    }
    b.rows(first, 2, 2);
  }
  seedAt(b, c, V(Math.cos(a0) * 0.3, -1, Math.sin(a0) * 0.3).normalize(), P.seed_length_in, seedColor);
}

// A pod that stands on `base`. look: grow, ripe (green to tan), split (0..1), floss (how much silk is
// out), old (0..1, weathered gray).
function pod(b, P, S, rng, base, axis, faceYaw, look, wind) {
  const len0 = rng.uniform(...P.pod_length_in), rad0 = rng.uniform(...P.pod_radius_in), curve = rng.uniform(-1, 1) * P.pod_curve, blush = rng.uniform(0.2, 1);
  const len = len0 * lerp(0.12, 1, look.grow), R = rad0 * lerp(0.2, 1, Math.pow(look.grow, 1.3)), split = look.split;
  // Frame: A is the pod's axis, F the side that splits, B across.
  const A = axis, F = yawDir(faceYaw); F.addScaledVector(A, -F.dot(A)).normalize();
  const B = new THREE.Vector3().crossVectors(A, F);
  const green = mix(rgb(P.pod_young_color), rgb(P.pod_color), look.grow), tan = rgb(P.pod_ripe_color), gray = rgb(S.old_pod_color);
  const body = mix(mix(mix(green, rgb(P.pod_foot_color), look.blush * blush * 0.12), tan, look.ripe), gray, look.old);
  const sides = P.pod_sides, first = b.count(), center = (s) => base.clone().addScaledVector(A, len * s).addScaledVector(F, -curve * len * s * s);
  for (const [s, r] of POD) {
    const c = center(s), belly = Math.sin(Math.PI * Math.min(1, s * 1.05));
    // The split opens a gap on the F side, widest at the belly, and the two edges spread apart.
    const gap = split * belly * rad(P.pod_open_deg), rr = R * r * (1 + 0.3 * split * belly), flat = 1 - 0.2 * split;
    for (let i = 0; i <= sides; i++) {
      const a = gap + ((TAU - 2 * gap) * i) / sides, x = Math.cos(a), y = Math.sin(a), ridge = i % 3 === 0 ? 0.82 : i % 3 === 1 ? 1.06 : 0.96;
      const fx = x * rr * flat, by = y * rr * (1 + 0.15 * split * belly);
      const edge = (i === 0 || i === sides) && look.ripe > 0 ? 0.35 * look.ripe : 0;
      b.vert(c.x + F.x * fx + B.x * by, c.y + F.y * fx + B.y * by, c.z + F.z * fx + B.z * by, F.x * x + B.x * y, F.y * x + B.y * y + 0.15, F.z * x + B.z * y,
        scaled(mix(mix(body, rgb(P.pod_foot_color), Math.pow(1 - s, 2) * 0.8 * look.blush * (1 - look.ripe)), rgb(P.pod_inner_color), edge), ridge), SOLID_U, POD_V);
    }
  }
  b.rows(first, POD.length, sides + 1);
  const mid = center(0.45);
  if (split < 0.15) return mid;

  // The silk: a pale satin core inside, locks that spill out of the split with seeds on their ends,
  // and loose parachutes around the pod.
  const white = mix(rgb(P.floss_color), rgb(S.old_floss_color), look.old), brown = rgb(P.seed_color), out = look.floss;
  if (out > 0.35) {
    const k = ramp(0.35, 0.8, out);
    tube(b, [0.08, 0.2, 0.36, 0.54, 0.72].map((s) => center(s).addScaledVector(F, R * 0.12)), [0.1, 0.6, 0.78, 0.5, 0.06].map((r) => R * r * k), Array(5).fill(mix(white, rgb(P.pod_inner_color), 0.35)), 6, SOLID_U, PLAIN_V);
  }
  const n = P.floss_locks;
  for (let i = 0; i < n; i++) {
    const roll = rng.uniform(-1.5, 1.5), s = lerp(0.2, 0.55, (i + rng.next()) / n), sideways = rng.uniform(-0.9, 0.9), up = rng.uniform(-0.25, 1.5), l = P.floss_length_in * rng.uniform(0.6, 1.15), stays = rng.next(), hasSeed = rng.next() < 0.75, w = rng.uniform(0.7, 1.2);
    if (stays > out * 1.15) continue;
    const dir = F.clone().addScaledVector(B, sideways).addScaledVector(A, up * 0.5).normalize();
    const to = F.clone().multiplyScalar(0.7).addScaledVector(B, sideways * 1.4).addScaledVector(A, up).addScaledVector(wind, 0.7).normalize();
    const p = center(s).addScaledVector(F, R * 0.1), end = silk(b, p, dir, to, l * lerp(0.35, 1, split) * lerp(0.6, 1, out), P.floss_width_in * w, white, roll);
    if (hasSeed) seedAt(b, end.lerp(p, 0.25), to, P.seed_length_in, brown);
  }
  for (let i = 0; i < P.parachutes_per_pod; i++) {
    const s = rng.uniform(0.1, 1.05), a = rng.uniform(-1.3, 1.3), r = rng.uniform(0.4, 1.5), size = P.parachute_size_in * rng.uniform(0.75, 1.15), stays = rng.next(), dy = rng.uniform(-0.5, 0.7);
    const c = center(s).addScaledVector(F, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r).addScaledVector(wind, r * 0.5);
    c.y += dy;
    if (stays < out * split) parachute(b, P, rng, c, size, white, brown);
  }
  return mid;
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max], spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5), plantH = bell(prng, lerp(lo, hi, 0.25), hi), R = bell(prng, spread.min, spread.max) / 2, pink = prng.next(), spin = prng.uniform(0, TAU), leanYaw = prng.uniform(0, TAU), tone = prng.next(), purple = prng.next();
  // Each plant has its own pink, from soft pink to magenta-rose.
  const hue = Object.fromEntries(['petal', 'deep', 'bud'].map((k) => [k, mix(rgb(P[`${k}_colors`][0]), rgb(P[`${k}_colors`][1]), pink)]));
  // The wind blows about the same way in the whole yard.
  const windYaw = rad(P.wind_yaw_deg) + prng.uniform(-0.3, 0.3), wind = V(Math.cos(windYaw), 0.1, Math.sin(windYaw)).normalize();
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), tone), youngC = rgb(P.young_leaf_color), fallC = [rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), rgb(S.fall_leaf_color_3)];
  const leaves = builder(6000), stems = builder(2500), bloom = builder(12000), podSpots = [], umbelSpots = [];

  // Growth follows leafGrow (40 days from the shoots), not stemGrow, because the calendar can put a plant's
  // first flowers before its shoots (emergence runs to June 30, bloom starts June 1). The flower stage waits
  // for the stems in that case.
  const lg = st.leafGrow, grow = lg * lg * (3 - 2 * lg), cap = lg >= 1 ? 9 : lg < 0.45 ? 0 : 1 + ((lg - 0.45) / 0.55) * 1.6;
  // Cold ends a late bloom: as the leaves turn, the flower stage moves on to ripe pods.
  let phaseNow = Math.min(st.head, cap);
  if (st.blooms && phaseNow >= 1 && (st.fall > 0 || st.dead)) phaseNow = Math.max(phaseNow, lerp(phaseNow, S.frost_stage, st.dead ? 1 : st.fall));
  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;

  // One stem with its leaves, branches, umbels and pods.
  // year: the flowering year that the stem is from (0: a plant that does not bloom yet). m: that year's
  // maturity. old: last year's stem, from January until it rots away. A dead stem in December and an old
  // one in January use the same values, so nothing jumps on New Year's night.
  function stem(i, year, m, old) {
    const rng = makeRng(seed * 101 + i), decay = old ? st.oldDecay : 0, flowering = year > 0, firstTime = year === 1, phase = old ? 5 : phaseNow, dead = old || st.dead ? 1 : 0;
    const winter = old ? 1 : st.dead ? (flowering ? ramp(4.6, 5, st.head) : 1) : 0, wear = dead * st.winter; // winter: how far the pods have dried.
    const yaw = spin + i * GOLDEN + rng.uniform(-0.4, 0.4), r = R * P.crown_share * Math.sqrt((i + 0.4) / P.stems), high = rng.next(), lean0 = rng.uniform(...P.stem_lean_deg), bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), falls = rng.next(), red = rng.next(), far = rng.next() < P.far_lean_share ? P.far_lean_deg : 0, late = rng.uniform(0, P.stem_lag);
    if (decay > 0.2 + 0.7 * falls || (i && falls < S.winter_stem_loss * wear)) return; // Some stems break in winter; the rest rot away one by one.
    const size = flowering ? (firstTime ? S.first_bloom_height : 1) : lerp(S.seedling_height, S.young_height, ramp(0.25, 0.67, m));
    const full = Math.max(lo, plantH * (i ? lerp(P.stem_height_share, 1, high) : 0.97)) * size - (flowering ? 2.5 : 0), h = full * (dead ? 1 : lerp(S.shoot_height * Math.min(1, lg * 6), 1, clamp01(grow * 1.15 - 0.15 * high)));
    if (h < 0.3) return;
    const lean = rad(lean0 + far + (r / R) * P.edge_lean_deg + wear * falls * S.old_stem_lean_deg + 20 * decay), k = P.stem_segments, out = yawDir(yaw), drift = yawDir(leanYaw), pts = [V(out.x * r, 0, out.z * r)], side = V(-out.z, 0, out.x);
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * lerp(1.4, 0.5, s) + rad(P.stem_bend_deg) * bend * (s - 0.35); // Stems lean out at the base and turn up.
      pts.push(pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (sway * P.stem_sway_in * Math.cos(s * 4)) / k).addScaledVector(drift, (P.one_way * s * h) / k).addScaledVector(UP, (Math.cos(a) * h) / k));
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), 0.5 * wear + 0.5 * decay), brown = dead || st.fall * 0.6, redC = rgb(P.stem_red_color);
    const cb = mix(mix(rgb(P.stem_color_base), redC, red * 0.5), deadC, brown), ct = mix(mix(rgb(P.stem_color_top), redC, Math.max(purple * 0.5, ramp(2.8, 4, phase) * 0.7)), deadC, brown), w = (P.stem_width_in / 2) * lerp(0.45, 1, clamp01(h / 16));
    tube(stems, pts, pts.map((_, j) => w * lerp(1.1, 0.7, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), 5);

    // One pair of leaves. u: 0 at the foot, 1 at the tip. size: its share of the full length. nodeYaw: pairs cross.
    const pair = (lr, at, nodeYaw, u, size, age) => {
      const len0 = lr.uniform(...P.leaf_length_in) * size, rise0 = lerp(P.leaf_rise_deg[0], P.leaf_rise_deg[1], u) + lr.uniform(-10, 10), turnR = lr.next(), pick = lr.next();
      for (const sideOf of [0, 1]) {
        const jit = lr.uniform(-0.25, 0.25), k1 = lr.uniform(0.86, 1.12), bend0 = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.45, 0.45), shade = lr.uniform(0.84, 1.14), drop = lr.next(), curl = lr.uniform(0.6, 1.3), wave = lr.uniform(0, P.leaf_wave);
        if (age <= 0.03 || (dead ? drop > S.dead_leaf_keep * (1 - decay) * (1 - 0.6 * wear) : drop < Math.max(ramp(3, 4.4, phase) * S.summer_leaf_drop * (1 - u), ramp(0.7, 1, st.fall) * (1 - S.dead_leaf_keep)))) continue;
        let c = scaled(mix(youngC, greenC, age * 1.1 - 0.3 * u * u), shade), tip = mix(c, youngC, 0.15);
        if (dead) { c = scaled(rgb(S.dead_leaf_color), shade); tip = c; } else if (st.fall > 0) { // Purple-red from the tip and the top leaves first, then brown.
          const t = ramp(turnR * 0.4, turnR * 0.4 + 0.3, st.fall + 0.1 * u), f = scaled(pick > 0.9 ? fallC[2] : mix(fallC[0], fallC[1], pick * 0.7 + purple * 0.4), shade);
          c = mix(c, f, t * 0.9); tip = mix(mix(tip, f, t * 1.6), rgb(S.dead_leaf_color), ramp(0.65, 1, st.fall) * 0.8);
        }
        const hang = dead ? 1 : ramp(0.55, 1, st.fall) * turnR, len = len0 * k1 * lerp(0.25, 1, age) * (dead ? 0.8 : 1);
        leaf(leaves, P, at, nodeYaw + sideOf * Math.PI + jit, len, len * P.leaf_width_share * lerp(0.75, 1, age) * lerp(1, 0.5, hang), lerp(lerp(84, rise0, age), -35 * curl, hang), lerp(bend0 * age, 45 * curl, hang), roll * (1 + 2 * hang), wave, c, tip);
      }
    };
    const n = Math.max(2, Math.round(full / P.node_gap_in)), node0 = rng.uniform(0, TAU), reach = dead ? 1 : clamp01(lg * 1.05);
    for (let j = 0; j < n; j++) {
      const u = (j + 0.6) / n, prof = 0.7 + 0.42 * Math.sin(Math.PI * clamp01(0.12 + u * 0.8));
      pair(makeRng(seed * 211 + i * 37 + j), along(pts, lerp(0.02, flowering ? 0.93 : 0.99, u))[0], node0 + (j * Math.PI) / 2, u, prof * (flowering ? 1 : S.young_leaf_size), dead ? 1 : ramp(u * 0.6, u * 0.6 + 0.4, reach));
    }
    if (!flowering || phase < 1) return;

    // Umbels: a group on thin stalks at the end of a stem or a branch. id numbers the group. lag0: its lag.
    const group = (id, tip, dir, count, lag0, girth) => {
      const gr = makeRng(seed * 503 + i * 61 + id * 7), yaw0 = gr.uniform(0, TAU), up = dead ? 1 : Math.max(ramp(0.4, 1, st.stemGrow), ramp(1, 1.7, phase));
      for (let q = 0; q < count; q++) {
        const ur = makeRng(seed * 601 + i * 131 + id * 17 + q), a = yaw0 + (q * TAU) / Math.max(1, count - 1) + ur.uniform(-0.3, 0.3), o = yawDir(a), lag = lag0 + (q ? ur.uniform(0.06, P.umbel_lag) : 0), vig = ur.uniform(0.84, 1.1) * (q ? 0.95 : 1.05), long = ur.uniform(...P.peduncle_in) * (q ? 1 : 1.15), out = q ? rad(ur.uniform(...P.peduncle_angle_deg)) : 0.1;
        o.addScaledVector(dir, -o.dot(dir)).normalize();
        const axis = dir.clone().multiplyScalar(Math.cos(out)).addScaledVector(o, Math.sin(out)), end = tip.clone().addScaledVector(axis, long * up), p = phase - 2 - lag;
        axis.addScaledVector(UP, 0.8).normalize();
        tube(stems, [tip, end], [girth * 0.6, girth * 0.5], [ct, ct], 3);
        const look = { size: vig * (firstTime ? 0.92 : 1) * lerp(0.45, 1, ramp(-1, 0, p)), bud: ramp(-0.9, -0.1, p), open: ramp(-0.25, 0.12, p), fallen: ramp(P.umbel_life, P.umbel_life + 0.45, p), fade: ramp(P.umbel_life - 0.15, P.umbel_life + 0.25, p), dry: ramp(3.4, 4.2, phase) };
        umbelSpots.push(end.clone().addScaledVector(axis, 0.8));
        // Pods: some umbels make 1 to 3. They stand up in a group on short, bent stalks.
        const pr = makeRng(seed * 701 + i * 131 + id * 17 + q), pods = pr.next() < P.pod_chance ? 1 + Math.floor(pr.next() * P.pods_most) : 0, stays = pr.next() < S.bare_umbel_keep; // Most empty umbels drop off.
        if (!dead && phase < 4.6 && !(look.fallen >= 1 && (pods || !stays))) umbel(bloom, P, S, ur, end, axis, look, hue);
        for (let j = 0; j < pods; j++) {
          const drng = makeRng(seed * 811 + i * 977 + id * 53 + q * 7 + j), aw = yaw0 + q * 2.1 + (j * TAU) / pods + drng.uniform(-0.4, 0.4), tilt = drng.uniform(...P.pod_lean_deg), early = drng.uniform(-0.1, 0.2), when2 = drng.next(), lost = drng.next();
          const grow1 = ramp(2.75 + lag * 0.5 + early, 3.7 + early, phase);
          if (grow1 <= 0 || lost < S.pod_loss * wear + decay * 0.6) continue;
          const po = yawDir(aw), base = end.clone().addScaledVector(po, 0.5).addScaledVector(axis, 0.35), sc = mix(ct, rgb(P.stem_red_color), 0.4 * (1 - dead));
          tube(stems, [end, end.clone().addScaledVector(po, 0.42).addScaledVector(axis, 0.02), base], [0.05, 0.05, 0.06], [sc, sc, sc], 3);
          const splitAt = lerp(S.pod_split[0], S.pod_split[1], when2), split = ramp(splitAt, splitAt + 0.15, phase), left = lerp(S.floss_end[0], S.floss_end[1], drng.next());
          const floss = Math.min(split, lerp(1, S.old_floss, ramp(left - 0.3, left, phase))) * (1 - decay);
          const A = axis.clone().multiplyScalar(0.3).addScaledVector(UP, 0.8).normalize().addScaledVector(po, Math.tan(rad(tilt))).normalize();
          podSpots.push(pod(bloom, P, S, drng, base, A, aw + drng.uniform(-0.7, 0.7), { grow: grow1 * lerp(1, 0.94, winter), blush: ramp(3, 3.6, phase), ripe: ramp(splitAt - 0.14, splitAt, phase), split, floss, old: ramp(4.7, 5, phase) * lerp(0.5, 1, wear) }, wind));
        }
      }
    };
    const [tip, tipDir] = along(pts, 1);
    group(0, tip, tipDir, firstTime ? 3 : Math.round(rng.uniform(...P.top_umbels)), late, w);

    // Branches leave the upper nodes, turn up, and end under the top. Each has leaves and its own umbels.
    const nb = Math.min(year + 1, Math.round(rng.uniform(...P.branches)));
    for (let q = 0; q < nb; q++) {
      const br = makeRng(seed * 409 + i * 11 + q), node = Math.round(lerp(...P.branch_height, (q + br.next()) / nb) * n) / n, f = lerp(0.02, 0.93, clamp01(node)), phi = node0 + Math.round(node * n) * (Math.PI / 2) + (q % 2) * Math.PI + br.uniform(-0.3, 0.3), ang = rad(br.uniform(...P.branch_angle_deg)), share = br.uniform(...P.branch_top_share), lag = late + br.uniform(...P.branch_lag), nu = Math.round(br.uniform(...P.branch_umbels));
      const [from, d] = along(pts, f), L = Math.max(3, full * (share - f)) * (dead ? 1 : ease(ramp(0.45, 1, lg))), o = yawDir(phi), bp = [from], kb = 3;
      if (L < 0.5) continue;
      for (let j = 1; j <= kb; j++) { const a = ang * lerp(1.35, 0.5, (j - 0.5) / kb); bp.push(bp[j - 1].clone().addScaledVector(d, (Math.cos(a) * L) / kb).addScaledVector(o, (Math.sin(a) * L) / kb)); }
      tube(stems, bp, bp.map((_, j) => w * lerp(0.75, 0.55, j / kb)), bp.map((_, j) => mix(mix(cb, ct, f), ct, j / kb)), 4);
      for (let j = 0; j < P.branch_pairs; j++) { const u = (j + 0.7) / P.branch_pairs; pair(makeRng(seed * 311 + i * 41 + q * 7 + j), along(bp, u * 0.95)[0], phi + Math.PI / 2 + (j * Math.PI) / 2, lerp(0.6, 1, u), lerp(0.85, 0.62, u), dead ? 1 : ramp(0.5 + u * 0.2, 0.85 + u * 0.15, lg)); }
      const [bt, bd] = along(bp, 1);
      group(q + 1, bt, bd, nu, lag, w * 0.8);
    }
  }

  const count = (year, m) => (year ? stemCount(S.first_bloom_stems, P.stems, year) : m < 0.4 ? 1 : 2);
  const all = (year, m, old) => { for (let i = 0; i < count(year, m); i++) stem(i, year, m, old); };
  if (lg > 0) all(st.blooms ? st.bloomYear : 0, step(st.maturity), false);
  if (st.oldStems || st.oldLeaves || (st.dead && lg === 0)) all(st.oldBloomYear, step(st.lastMaturity), true);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  // The close view looks at the first head: the one nearest the front, a pod when there is one.
  const spots = podSpots.length && (phaseNow > 3 || phaseNow < 1) ? podSpots : umbelSpots;
  return { root, heads: spots.sort((a, b) => b.z + b.y * 0.6 - a.z - a.y * 0.6) };
}
