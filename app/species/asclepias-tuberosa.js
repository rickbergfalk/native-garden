// Asclepias tuberosa (butterfly milkweed): a clump of upright hairy stems, crowded with narrow
// alternate leaves. It comes up late in spring. Each stem ends in a flat group of umbels of bright
// orange flowers: 5 petals bent straight down under 5 upright hoods. After bloom, slender pods
// stand up from the umbels, green and then tan. They split down one side and let out brown seeds
// on silky white floss. The leaves turn gold in fall, and the dead stems keep the empty pods.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials:
// leaves, stems, and "bloom" (flowers, pods, floss and stem hairs). Each has one builder, so a
// plant needs no merge. Flowers, pods and floss get an artistic treatment so they read at yard
// distance: they are larger than life, and sunlight that comes through them glows (bloomMaterial).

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

// Leaf texture: a pale midrib, side veins and fine hairs. The strip's shape makes the outline.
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
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(255,255,255,${rng.uniform(0.06, 0.25)})`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), 1, rng.uniform(1, 4)); }
  g.fillStyle = '#ffffff'; g.fillRect(W / 2 - 2.5, 0, 5, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The bloom atlas, 512 x 256, in columns of u:
// * BURST: one seed's floss: a round burst of fine hairs.
// * SILK: a lock of floss: long hairs from v = 0, thin at v = 1.
// * HAIR: short hairs on both sides of a clear middle, for the stems. It repeats along v.
// * FLORET: petal shapes for the card under an umbel; the outer edge is at v = 1.
// * SOLID: plain white (the vertex color is the color). v is a flag here, not a place: see SOLID_V.
const BURST = [0, 0.375], SILK = [0.375, 0.5625], HAIR = [0.5625, 0.6875], FLORET = [0.6875, 0.90625], SOLID_U = 0.955;
const PETAL_V = 0.1, PLAIN_V = 0.5, POD_V = 0.9; // Petals glow; pods have a pale inner side; plain does neither.
function bloomAtlas() {
  const W = 512, H = 256, c = document.createElement('canvas'), rng = makeRng(53);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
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
  column(HAIR, (x0, w) => {
    const cx = x0 + w / 2;
    for (let i = 0; i < 260; i++) {
      const y = rng.uniform(0, H), s = i % 2 ? 1 : -1, r = w * rng.uniform(0.3, 0.48);
      g.strokeStyle = `rgba(255,255,255,${rng.uniform(0.3, 0.7)})`; g.lineWidth = 1;
      for (const dy of [0, -H, H]) { g.beginPath(); g.moveTo(cx + s * 6, y + dy); g.lineTo(cx + s * r, y + dy + rng.uniform(-3, 6)); g.stroke(); }
    }
  });
  column(FLORET, (x0, w) => {
    g.fillStyle = 'rgb(120,120,120)'; g.fillRect(x0, 0, w, H * 0.72);
    for (let row = 0; row < 5; row++) { // Rows of pointed petals, dark gaps between them.
      for (let i = -1; i < 7; i++) {
        const x = x0 + (i + (row % 2 ? 0.5 : 0) + rng.uniform(-0.12, 0.12)) * (w / 6), y = row * H * 0.165, l = H * rng.uniform(0.28, 0.34), h = w * 0.075, v = Math.round(rng.uniform(205, 255));
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath(); g.moveTo(x - h * 0.6, y); g.quadraticCurveTo(x - h * 1.5, y + l * 0.55, x, y + l); g.quadraticCurveTo(x + h * 1.5, y + l * 0.55, x + h * 0.6, y); g.fill();
      }
    }
  });
  g.fillStyle = '#fff'; g.fillRect(FLORET[1] * W, 0, W, H);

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
  t.wrapT = THREE.RepeatWrapping;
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
// The underside is paler, because it is hairier.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.06, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  m.customProgramCacheKey = () => `asclepias-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  return m;
}

// Flowers, pods, floss and stem hairs. Artistic license: orange petals and silk are thin and shine,
// so they get extra light (P.bloom_glow):
// * petal_albedo and petal_front darken petals in plain light. Brighter ones pass the tone mapper's
//   limit, which bleaches the orange to salmon.
// * petal_*: through = sun behind the flower; wrap = sun from any side; sky = sky light through it.
// * floss_*: the same for the silk. front < 1 cuts the ordinary sunlight, because white silk in full
//   front light is already near white, and a backlight could then add nothing.
// The alpha of the floss and hairs is a share of the pixel, so they are soft and the plants behind
// show through. That share grows as the texture shrinks (floss_boost), so floss does not vanish far away.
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
  float isFloss = 1.0 - step( ${f3(SILK[1])}, u ), isHair = 1.0 - step( ${f3(HAIR[1])}, u ), isSolid = step( ${f3(FLORET[1])}, u );
  float isPod = isSolid * step( 0.7, vMapUv.y ), isPetal = max( isSolid * ( 1.0 - step( 0.3, vMapUv.y ) ), 1.0 - max( isHair, isSolid ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 32 px wide, so the texture's columns do not blend together.
  if ( isSolid < 0.5 ) diffuseColor *= textureLod( map, vMapUv, min( lod, 4.0 ) );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= mix( 1.0, ${f3(G.petal_albedo)}, isPetal );
  // The inner side of a pod is smooth and pale.
  if ( isPod > 0.5 && ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${rgb(P.pod_inner_color).map(f3).join(', ')} ), 0.65 );`)
      .replace('#include <alphatest_fragment>', `
  if ( isHair > 0.5 ) {
    diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + isFloss * ${f3(P.floss_boost)} * lod ) );
    if ( diffuseColor.a < 0.04 ) discard;
  } else {
    diffuseColor.a = smoothstep( 0.3, 0.6, diffuseColor.a );
    if ( diffuseColor.a < 0.04 ) discard;
  }`)
      // Petals and floss are shaded with the builder's normals on both faces; a pod's inner side turns.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal ) * ( isPod > 0.5 ? faceDirection : 1.0 );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isPetal * ( ${f3(G.petal_through)} * behind * behind + ${f3(G.petal_wrap)} ) + isFloss * ( ${f3(G.floss_through)} * behind * behind * behind + ${f3(G.floss_wrap)} )`,
        `mix( mix( 1.0, ${f3(G.petal_front)}, isPetal ), ${f3(G.floss_front)}, isFloss )`,
        `isPetal * ${f3(G.petal_sky)} + isFloss * ${f3(G.floss_sky)}`));
  };
  const key = `asclepias-bloom|${[...Object.values(G).filter((x) => typeof x === 'number'), P.floss_boost].map(f3).join(',')}|${P.pod_inner_color}`;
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

// Hairs along a stem: two crossed strips with short pale hairs at their edges.
function stemHairs(b, P, pts, r, color) {
  const w = r + P.stem_hair_in, [e1, e2] = perp(pts[pts.length - 1].clone().sub(pts[0]).normalize());
  let len = 0;
  const vs = pts.map((p, i) => (i ? (len += p.distanceTo(pts[i - 1])) : 0));
  for (const e of [e1, e2]) {
    const n = e === e1 ? e2 : e1, first = b.count();
    pts.forEach((p, i) => { for (const s of [-1, 1]) b.vert(p.x + e.x * w * s, p.y + e.y * w * s, p.z + e.z * w * s, n.x * 0.4, 0.8, n.z * 0.4, color, s < 0 ? HAIR[0] + 0.003 : HAIR[1] - 0.003, vs[i] / 3.5); });
    b.rows(first, pts.length, 2);
  }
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

// One flower and one bud as templates: a list of [x, y, z, nx, ny, nz, color index] and triangles.
// +Y is the flower's axis; units are flower sizes. Color indexes: see umbel().
const FLOWER = (() => {
  const v = [], t = [];
  for (let i = 0; i < 5; i++) {
    const a = (TAU * i) / 5, c = Math.cos(a), s = Math.sin(a);
    const at = (r, y, side, ci, up) => v.push([c * r - s * side, y, s * r + c * side, c * 0.8, up, s * 0.8, ci]);
    // A petal: out from the middle, then bent straight down.
    let f = v.length;
    at(0.05, 0.02, 0, 1, 0.8); at(0.24, -0.12, -0.13, 0, 0.6); at(0.24, -0.12, 0.13, 0, 0.6); at(0.3, -0.6, 0, 1, 0.1);
    t.push(f, f + 1, f + 2, f + 1, f + 3, f + 2);
    // A hood: stands up between the petals and leans out a little.
    const b = a + Math.PI / 5, cb = Math.cos(b), sb = Math.sin(b);
    const hood = (r, y, side, ci) => v.push([cb * r - sb * side, y, sb * r + cb * side, cb * 0.5, 0.8, sb * 0.5, ci]);
    f = v.length;
    hood(0.08, 0, -0.1, 1); hood(0.08, 0, 0.1, 1); hood(0.24, 0.48, 0, 2);
    t.push(f, f + 1, f + 2);
  }
  return { v, t };
})();
const BUD = (() => {
  const v = [[0, -0.3, 0, 0, -1, 0, 1]], t = [];
  for (let i = 0; i < 5; i++) { const a = (TAU * i) / 5; v.push([Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19, Math.cos(a), 0.3, Math.sin(a), 0]); }
  v.push([0, 0.3, 0, 0, 1, 0, 2]);
  for (let i = 0; i < 5; i++) { const a = 1 + i, c = 1 + ((i + 1) % 5); t.push(0, a, c, a, 6, c); }
  return { v, t };
})();
function stamp(b, T, p, A, turn, size, colors) {
  const [e1, e2] = perp(A), first = b.count(), ct = Math.cos(turn), st = Math.sin(turn);
  for (const [x0, y, z0, m0, ny, o0, ci] of T.v) {
    const x = x0 * ct - z0 * st, z = x0 * st + z0 * ct, nx = m0 * ct - o0 * st, nz = m0 * st + o0 * ct;
    b.vert(p.x + (e1.x * x + A.x * y + e2.x * z) * size, p.y + (e1.y * x + A.y * y + e2.y * z) * size, p.z + (e1.z * x + A.z * y + e2.z * z) * size,
      e1.x * nx + A.x * ny + e2.x * nz, e1.y * nx + A.y * ny + e2.y * nz + 0.4, e1.z * nx + A.z * ny + e2.z * nz, colors[ci], SOLID_U, PETAL_V);
  }
  for (let i = 0; i < T.t.length; i += 3) b.tri(first + T.t[i], first + T.t[i + 1], first + T.t[i + 2]);
}

// An umbel at the end of a branch: many small stalks from one point, each with a bud or a flower.
// look: size, bud (0 small and green .. 1 ripe), open and fallen (shares of the flowers), stubs.
function umbel(b, P, S, rng, at, axis, look, hue) {
  const n = P.flowers_per_umbel, [e1, e2] = perp(axis), R = P.umbel_radius_in * look.size * lerp(P.bud_tightness, 1, look.open);
  const green = rgb(P.bud_color), ripe = rgb(P.bud_ripe_color);
  const bud = mix(green, ripe, ramp(0.7, 1.3, look.bud)), tip = mix(rgb(P.bud_tip_color), ripe, look.bud - 0.4);
  const stalk = mix(rgb(P.pedicel_color), rgb(S.dead_stem_color), look.dry);
  const fade = rgb(S.faded_flower_color), fl = V(0, 0, 0), o = V(0, 0, 0), side = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const q = Math.sqrt((i + 0.5) / n), az = i * GOLDEN + rng.uniform(-0.25, 0.25), jr = rng.uniform(0.92, 1.08), jy = rng.uniform(-0.08, 0.08);
    const opens = rng.next(), falls = rng.next(), turn = rng.uniform(0, TAU), shade = rng.uniform(0.86, 1.08), sz = rng.uniform(0.9, 1.1);
    const gone = falls < look.fallen;
    if (gone && falls > S.stub_keep) continue;
    o.copy(e1).multiplyScalar(Math.cos(az)).addScaledVector(e2, Math.sin(az));
    // A low dome: the outer flowers are lower and lean out.
    const k = gone ? 0.6 : 1;
    fl.copy(at).addScaledVector(o, R * q * jr * k).addScaledVector(axis, R * (P.umbel_dome * (1 - q * q) + 0.42 + jy) * k);
    side.crossVectors(axis, o).multiplyScalar(0.022);
    const f = b.count();
    b.vert(at.x - side.x, at.y - side.y, at.z - side.z, o.x, 0.6, o.z, stalk, SOLID_U, PLAIN_V);
    b.vert(at.x + side.x, at.y + side.y, at.z + side.z, o.x, 0.6, o.z, stalk, SOLID_U, PLAIN_V);
    b.vert(fl.x, fl.y, fl.z, o.x, 0.6, o.z, stalk, SOLID_U, PLAIN_V);
    b.tri(f, f + 1, f + 2);
    if (gone) continue;
    o.multiplyScalar(0.75 * q).addScaledVector(axis, 1).normalize();
    if (opens < look.open) {
      const w = look.fade;
      stamp(b, FLOWER, fl, o, turn, P.flower_size_in * sz * look.size, [mix(scaled(hue.petal, shade), fade, w), mix(scaled(hue.deep, shade), fade, w), mix(scaled(hue.hood, shade), fade, w)]);
    } else stamp(b, BUD, fl, o, turn, P.flower_size_in * lerp(P.bud_size, 1, look.bud - 0.3) * sz * lerp(0.7, 1, look.bud) * look.size, [bud, green, tip]);
  }
  // The card under the flowers (artistic license): a ring of painted petals. Close up it reads as
  // more flowers; far away, where a petal is thinner than a pixel, it keeps the umbel solid orange.
  const full = look.open * (1 - look.fallen * 1.6);
  if (full < 0.3) return;
  const segs = 8, first = b.count(), start = rng.uniform(0, TAU), r1 = R * 0.96 * lerp(0.6, 1, full);
  for (let i = 0; i <= segs; i++) {
    const a = start + (TAU * (i % segs)) / segs, uu = i % 2 ? FLORET[1] - 0.006 : FLORET[0] + 0.006;
    o.copy(e1).multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
    [[0.02, P.umbel_dome + 0.3, 0.02], [0.6, P.umbel_dome * 0.6 + 0.27, 0.5], [1, 0.2, 0.96]].forEach(([r, y, v], j) => {
      const c = mix(j === 1 ? hue.petal : hue.deep, fade, look.fade);
      b.vert(at.x + o.x * r1 * r + axis.x * R * y, at.y + o.y * r1 * r + axis.y * R * y, at.z + o.z * r1 * r + axis.z * R * y,
        axis.x + o.x * r * 0.8, axis.y + o.y * r * 0.8, axis.z + o.z * r * 0.8, c, uu, v);
    });
  }
  b.rows(first, segs + 1, 3);
}

// ---- Pods and floss ----

// A pod's radius along its length: [share of the length, share of the full radius]. Widest below the
// middle, with a long beak (references 131971214 and 56619339).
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
  const body = mix(mix(mix(green, rgb(P.pod_blush_color), look.blush * blush), tan, look.ripe), gray, look.old);
  const sides = 7, first = b.count(), center = (s) => base.clone().addScaledVector(A, len * s).addScaledVector(F, -curve * len * s * s);
  for (const [s, r] of POD) {
    const c = center(s), belly = Math.sin(Math.PI * Math.min(1, s * 1.05));
    // The split opens a gap on the F side, widest at the belly, and the two edges spread apart.
    const gap = split * belly * rad(P.pod_open_deg), rr = R * r * (1 + 0.3 * split * belly), flat = 1 - 0.2 * split;
    for (let i = 0; i <= sides; i++) {
      const a = gap + ((TAU - 2 * gap) * i) / sides, x = Math.cos(a), y = Math.sin(a), ridge = i % 3 === 0 ? 0.82 : i % 3 === 1 ? 1.06 : 0.96;
      const fx = x * rr * flat, by = y * rr * (1 + 0.15 * split * belly);
      const edge = (i === 0 || i === sides) && look.ripe > 0 ? 0.35 * look.ripe : 0;
      b.vert(c.x + F.x * fx + B.x * by, c.y + F.y * fx + B.y * by, c.z + F.z * fx + B.z * by, F.x * x + B.x * y, F.y * x + B.y * y + 0.15, F.z * x + B.z * y,
        scaled(mix(mix(body, rgb(P.pod_tip_color), s * s * 0.5 * (1 - look.old)), rgb(P.pod_inner_color), edge), ridge), SOLID_U, POD_V);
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
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lo, hi), R = bell(prng, spread.min, spread.max) / 2;
  // Each plant has its own orange: mostly orange, some toward yellow or red (bloom_colors).
  const h = bell(prng, -1, 1), toward = rgb(h < 0 ? P.flower_yellow_color : P.flower_red_color), am = Math.abs(h);
  const hue = { petal: mix(rgb(P.flower_color), toward, am), deep: mix(rgb(P.flower_deep_color), toward, am * 0.6), hood: mix(rgb(P.hood_color), toward, am * 0.7) };
  // The wind blows about the same way in the whole yard.
  const windYaw = rad(P.wind_yaw_deg) + prng.uniform(-0.3, 0.3), wind = V(Math.cos(windYaw), 0.1, Math.sin(windYaw)).normalize();
  const leaves = builder(6000), stems = builder(1500), bloom = builder(16000), podSpots = [], umbelSpots = [];

  // Each plant has its own green, its own turn, and a side that most stems lean to.
  const tone = prng.uniform(-1, 1), spin = prng.uniform(0, TAU), leanYaw = prng.uniform(0, TAU);
  const greenC = mix(rgb(P.leaf_color), rgb(tone > 0 ? P.leaf_color_light : P.leaf_color_dark), Math.abs(tone));

  // Growth follows leafGrow (40 days from the shoots), not stemGrow, because the calendar can put a
  // plant's first flowers before its shoots (emergence runs to June 30, bloom starts June 1).
  // The flower stage waits for the stems in that case.
  const lg = st.leafGrow, grow = lg * lg * (3 - 2 * lg);
  const cap = lg >= 1 ? 9 : lg < 0.45 ? 0 : 1 + ((lg - 0.45) / 0.55) * 1.6;
  // Cold ends a late bloom: as the leaves turn, the flower stage moves on to ripe pods.
  let phaseNow = Math.min(st.head, cap);
  if (st.blooms && phaseNow >= 1 && (st.fall > 0 || st.dead)) phaseNow = Math.max(phaseNow, lerp(phaseNow, S.frost_stage, st.dead ? 1 : st.fall));

  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;
  const youngCount = (m) => (m < 0.4 ? 1 : P.young_stems), count = (year) => stemCount(S.first_bloom_stems, P.stems, year);

  // One stem with its leaves, umbels and pods.
  // year: the flowering year that the stem is from (0: a plant that does not bloom yet). m: that year's
  // maturity. old: last year's stem, from January until it rots away. A dead stem in December and an old
  // one in January use the same values, so nothing jumps on New Year's night.
  function stem(i, year, m, old) {
    const rng = makeRng(seed * 101 + i), decay = old ? st.oldDecay : 0, flowering = year > 0, young = !flowering, firstTime = year === 1;
    const phase = old ? 5 : phaseNow, dead = old || st.dead ? 1 : 0;
    // winter: how far the pods and stems have dried, from 0 when the pods open to 1 before December.
    // fallen: how far wind and snow have bent the stems, from 0 at dormancy to 1 when the shoots come up.
    const winter = old ? 1 : st.dead ? (young ? 1 : ramp(4.6, 5, st.head)) : 0, fallen = dead * st.winter;
    const r = R * P.crown_share * Math.sqrt((i + rng.uniform(0.1, 0.9)) / P.stems), yaw = spin + i * GOLDEN + rng.uniform(-0.5, 0.5);
    const full0 = THREE.MathUtils.clamp(plantH * rng.uniform(...P.stem_height_share), lo * 0.8, hi), lean0 = rng.uniform(1, P.stem_lean_deg), sway = rng.uniform(-1, 1), falls = rng.next(), red = rng.next();
    if (i && falls > lerp(1, S.old_stem_share, fallen) || decay > 0.35 + 0.6 * falls) return; // Some stems break off in winter; the rest rot away one by one.
    const size = young ? lerp(S.seedling_height, S.young_height, ramp(0.25, 0.67, m)) : firstTime ? S.first_bloom_height : 1;
    const g = dead ? 1 : lerp(S.shoot_height * Math.min(1, lg * 6), 1, grow);
    const full = full0 * size, h = full * g * lerp(1, 0.75, decay);
    if (h < 0.3) return;
    // The dead stems stand at first and go down through the winter. Most lie almost flat in spring, and all of them as the new shoots come up.
    const down = fallen * (young ? 10 : lerp(S.old_stem_lean_deg[0], S.old_stem_lean_deg[1], clamp01(falls / S.old_stem_share))), flat = ramp(0, 0.2, decay);
    const aside = fallen * (red - 0.5) * 1.6; // They do not all fall straight out.
    const lean = rad(lerp(Math.min(84, lean0 + (r / R) * P.edge_lean_deg * (young ? 0.3 : 1) + down), 86, flat));
    const yl = Math.atan2(Math.sin(yaw) + P.one_way * Math.sin(leanYaw), Math.cos(yaw) + P.one_way * Math.cos(leanYaw));
    const out = yawDir(yl + aside), side = V(-out.z, 0, out.x), k = P.stem_segments, pts = [V(Math.cos(yaw) * r, 0, Math.sin(yaw) * r)];
    for (let j = 1; j <= k; j++) {
      const s = j / k, a = Math.min(rad(88), lean * lerp(lerp(1.35, 0.6, s), 1, winter)); // Stems lean out at the base and turn up.
      pts.push(pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (sway * P.stem_sway_in * Math.cos(Math.PI * s)) / k).addScaledVector(UP, (Math.cos(a) * h) / k));
      pts[j].y = Math.max(pts[j].y, 0.12);
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), 0.4 * winter + 0.6 * decay), brown = dead || st.fall * 0.7;
    const cb = mix(mix(rgb(P.stem_color_base), rgb(P.stem_red_color), red * 0.7), deadC, brown), ct = mix(rgb(P.stem_color_top), deadC, brown);
    const w = (P.stem_width_in / 2) * lerp(0.45, 1, clamp01(h / 14));
    tube(stems, pts, pts.map((_, j) => w * lerp(1.1, 0.75, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), 5);
    if (!dead) stemHairs(bloom, P, pts, w, mix(rgb(P.stem_hair_color), deadC, dead * 0.6));

    // Leaves: one per node, in a spiral, crowded. While the stem grows, the tip holds small upright ones.
    const lrng = makeRng(seed * 211 + i), n = Math.round(P.leaves_per_stem * lerp(0.35, 1, clamp01(full / 15)));
    const phi0 = lrng.uniform(0, TAU), sizeK = (young ? S.young_leaf_size : 1) * lerp(0.7, 1, clamp01(full / 14));
    const keep = young ? S.dead_leaf_keep * (1 - decay) : lerp(S.dead_leaf_keep, S.old_leaf_keep, winter) * (1 - ramp(0, 0.6, decay));
    const youngC = rgb(P.young_leaf_color);
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) / n, phi = phi0 + j * GOLDEN + lrng.uniform(-0.3, 0.3), len0 = lrng.uniform(...P.leaf_length_in), rise0 = lrng.uniform(...P.leaf_rise_deg), bend0 = P.leaf_bend_deg * lrng.uniform(0.5, 1.5);
      const roll = lrng.uniform(-0.35, 0.35), shade = lrng.uniform(0.8, 1.15), dropR = lrng.next(), turnR = lrng.next(), wave = lrng.uniform(0, P.leaf_wave), curl = lrng.uniform(0.6, 1.3);
      // Lower leaves drop first: some after bloom, most once the stem is dead.
      const drop = Math.max(ramp(3, 4.6, phase) * S.summer_leaf_drop * (1.6 - 1.4 * u), ramp(0.75, 1, st.fall) * (1 - S.dead_leaf_keep));
      if (dead ? dropR > keep : dropR < drop) continue;
      const age = dead ? 1 : ramp(u * 0.55, u * 0.55 + 0.45, lerp(lg, 1, 0.12)); // 0 a leaf in the tip, 1 full size.
      if (age <= 0.02) continue;
      const prof = 0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.95)), len = len0 * prof * sizeK * lerp(0.22, 1, age) * (dead ? 0.75 : 1);
      const [at] = along(pts, lerp(0.015, flowering ? 0.95 : 1, u));
      let c = scaled(mix(youngC, greenC, age * 1.1 - 0.35 * Math.pow(u, 3)), shade), tipC = mix(c, youngC, 0.25);
      if (dead) { c = scaled(mix(rgb(S.dead_leaf_color), rgb(S.old_pod_color), lerp(0.15, 0.6, winter)), shade); tipC = c; }
      else if (st.fall > 0) { // Gold from the bottom up, then brown from the tips.
        const t = ramp(turnR * 0.3 + u * 0.25, turnR * 0.3 + u * 0.25 + 0.3, st.fall), gold = scaled(mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), turnR), lerp(0.9, 1.05, shade));
        c = mix(c, gold, t); tipC = mix(mix(tipC, gold, t * 1.3), rgb(S.dead_leaf_color), ramp(0.55, 1, st.fall) * (0.4 + 0.6 * turnR));
      }
      leaf(leaves, P, at, phi, len, len * P.leaf_width_share * lerp(0.8, 1, age) * (dead ? 0.55 : 1), dead ? rise0 - 45 * curl : lerp(82, rise0 + (u - 0.5) * 16, age), dead ? 50 * curl : bend0 * age, dead ? roll * 3 : roll, wave, c, tipC);
    }

    if (!flowering || phase < 1) return;
    // The top divides into short branches that end at about the same height: a flat top.
    const reach = dead ? 1 : Math.max(ramp(0.3, 1, st.stemGrow), ramp(1, 1.6, phase));
    const branches = firstTime ? 1 : P.branches[0] + Math.floor(makeRng(seed * 409 + i).next() * (P.branches[1] - P.branches[0] + 1));
    const [tip, tipDir] = along(pts, 1), brYaw = makeRng(seed * 419 + i).uniform(0, TAU);
    for (let q = 0; q <= branches; q++) {
      const brng = makeRng(seed * 503 + i * 11 + q), f = 1 - 0.05 * (q + 1) - brng.uniform(0, 0.03), a = brYaw + (q * TAU) / Math.max(2, branches) + brng.uniform(-0.35, 0.35);
      const far = brng.uniform(...P.branch_out_in) * (firstTime ? 0.8 : 1), lower = brng.uniform(0, 0.8), lag = q ? brng.uniform(0.05, P.umbel_lag) : brng.uniform(0, 0.1), leafR = brng.uniform(0, TAU);
      const vig = brng.uniform(0.85, 1.08) * (q ? 0.94 : 1.04);
      let end = tip, axis = tipDir.clone().lerp(UP, 0.5 * (1 - winter)).normalize();
      if (q) {
        const [from] = along(pts, f), o = yawDir(a);
        o.addScaledVector(tipDir, -o.dot(tipDir)).normalize();
        const rise = Math.max(0.6, tip.distanceTo(from) - lower + 0.5);
        const at = (s) => from.clone().addScaledVector(o, far * reach * Math.sin((s * Math.PI) / 2)).addScaledVector(tipDir, rise * reach * (1 - Math.cos((s * Math.PI) / 2)) * 0.6 + rise * reach * s * 0.4);
        const bp = [from, at(0.35), at(0.7), at(1)];
        for (const p of bp) p.y = Math.max(p.y, 0.1);
        tube(stems, bp, [w * 0.7, w * 0.62, w * 0.58, w * 0.55], [ct, ct, ct, ct], 4);
        end = bp[3]; axis = tipDir.clone().addScaledVector(o, 0.35).normalize();
        if (!dead) for (let j = 0; j < P.branch_leaves; j++) {
          const p = bp[1 + (j % 2)], c = mix(scaled(mix(greenC, youngC, 0.3), brng.uniform(0.85, 1.1)), rgb(S.fall_leaf_color), ramp(0.35, 0.75, st.fall)), len = P.leaf_length_in[0] * brng.uniform(0.6, 0.9) * lerp(0.4, 1, reach);
          if (st.fall < 0.85) leaf(leaves, P, p, a + (j - 1) * 1.7 + brng.uniform(-0.3, 0.3), len, len * P.leaf_width_share, brng.uniform(15, 45), P.leaf_bend_deg, 0, 0, c, c);
        }
      }
      // Umbels open one after the other.
      const p = phase - 2 - lag;
      const look = {
        size: vig * (phase < 2 && !dead ? lerp(0.45, 0.8, ramp(0.4, 1, st.stemGrow)) : phase > 3 ? 1 : lerp(0.82, 1, ramp(-0.3, 0.15, p))) * (firstTime ? 0.9 : 1),
        bud: phase < 2 ? ramp(0.4, 1, st.stemGrow) * 0.75 : ramp(-0.9, -0.1, p) * 1.3,
        open: phase < 2 ? 0 : ramp(-0.3, 0.12, p), fallen: ramp(0.72, 1.25, p + lag * 0.6), fade: ramp(0.6, 1.2, p), dry: ramp(3.4, 4.4, phase),
      };
      umbel(bloom, P, S, makeRng(seed * 601 + i * 11 + q), end, axis, look, hue);
      umbelSpots.push(end.clone().addScaledVector(axis, 0.8));

      // Pods: most umbels make none, some make 1 or 2. The first ones grow while other umbels bloom.
      const prob = q ? P.pod_chance : P.pod_chance_top;
      for (let m = 0; m < 2; m++) {
        const drng = makeRng(seed * 701 + i * 23 + q * 2 + m), yes = drng.next() < prob * (m ? 0.4 : 1), aw = brYaw + q * 2.1 + m * 2.6 + drng.uniform(-0.5, 0.5), tilt = drng.uniform(...P.pod_lean_deg), early = drng.uniform(-0.12, 0.25), when2 = drng.next();
        const grow1 = ramp(2.6 + lag * 0.6 + early, 3.5 + early, phase);
        if (!yes || grow1 <= 0) continue;
        const o = yawDir(aw), base = end.clone().addScaledVector(o, 0.42).addScaledVector(axis, 0.1);
        // The pod's small stalk goes out and down, then up into the pod.
        const sc = mix(ct, rgb(P.pod_color), 0.3 * (1 - dead));
        tube(stems, [end, end.clone().addScaledVector(o, 0.28).addScaledVector(axis, 0.02), base], [0.05, 0.055, 0.07], [sc, sc, sc], 4);
        const splitAt = lerp(S.pod_split[0], S.pod_split[1], when2);
        const split = ramp(splitAt, splitAt + 0.15, phase), left = lerp(S.floss_end[0], S.floss_end[1], drng.next());
        const floss = Math.min(split, lerp(1, S.old_floss, ramp(left - 0.35, left, phase))) * (1 - decay);
        const A = axis.clone().multiplyScalar(lerp(0.3, 1, winter)).addScaledVector(UP, 0.8 * (1 - winter)).normalize().addScaledVector(o, Math.tan(rad(tilt))).normalize();
        podSpots.push(pod(bloom, P, S, drng, base, A, aw + drng.uniform(-0.7, 0.7), {
          grow: lerp(grow1, P.old_pod_scale, winter), blush: ramp(3.7, 4.1, phase), ripe: ramp(splitAt - 0.3, splitAt, phase), split, floss,
          old: ramp(4.7, 5, phase) * lerp(0.75, 1, decay),
        }, wind));
      }
    }
  }

  const stems0 = (year, mat, old) => { for (let i = 0; i < (year ? count(year) : youngCount(mat)); i++) stem(i, year, mat, old); };
  if (lg > 0) stems0(st.blooms ? st.bloomYear : 0, step(st.maturity), false);
  if (st.oldStems || st.oldLeaves || (st.dead && lg === 0)) stems0(st.oldBloomYear, step(st.lastMaturity), true);

  // A few loose seeds that drift downwind and catch in the leaves while the pods are open (artistic license).
  const drift = st.blooms && !st.dead ? ramp(S.pod_split[0] + 0.1, S.pod_split[1] + 0.1, phaseNow) : 0;
  if (drift > 0 && podSpots.length) {
    for (let i = 0; i < P.drifting_seeds; i++) {
      const rng = makeRng(seed * 907 + i), from = podSpots[Math.floor(rng.next() * podSpots.length)], d = rng.uniform(1.5, P.drift_in), c = from.clone().addScaledVector(wind, d);
      c.x += rng.uniform(-2.5, 2.5); c.z += rng.uniform(-2.5, 2.5); c.y = Math.max(0.7, c.y + rng.uniform(-0.6, 0.25) * d);
      if (rng.next() < drift) parachute(bloom, P, rng, c, P.parachute_size_in * rng.uniform(0.8, 1.1), rgb(P.floss_color), rgb(P.seed_color));
    }
  }

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  // The close view looks at the first head: a pod when there is one.
  return { root, heads: podSpots.length && (phaseNow > 3 || phaseNow < 1) ? podSpots : umbelSpots };
}
