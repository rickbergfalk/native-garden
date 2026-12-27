// Symphyotrichum novae-angliae (New England aster): a tall clump of stout, hairy stems, crowded with
// lance-shaped leaves that clasp the stem. The lower leaves turn brown and drop by bloom time. In late
// summer the stem tops divide into dense sprays of purple daisy heads with yellow centers. The centers
// redden with age, the rays curl and dry, and the heads turn to fluffy tan balls that stand on brown
// stems through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials: leaves,
// stems, and "bloom" (heads, seed fluff and stem hairs). Each has one builder, so a plant needs no
// merge. The heads get an artistic treatment so they read at yard distance: they are larger than
// life, and sunlight that comes through the rays and the fluff glows (bloomMaterial).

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

// Leaf texture: a pale midrib, faint side veins and fine hairs. The strip's shape makes the outline.
// Light gray, so the vertex color sets the real color.
function leafTexture() {
  const W = 64, H = 256, c = document.createElement('canvas'), rng = makeRng(41);
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) { // Few side veins, which run forward.
    const y = H - i * 28;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + s * 20, y - 22, W / 2 + s * 26, y - 60); g.stroke(); }
  }
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(255,255,255,${rng.uniform(0.06, 0.22)})`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), 1, rng.uniform(1, 4)); }
  g.fillStyle = '#f6f6f6'; g.fillRect(W / 2 - 2, 0, 4, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The bloom atlas, 1024 x 256, in columns of u. Canvas y is v (v = 0 is the top row of the canvas).
// * RAYS: the whole ring of rays, seen from above. Its radius is RAY_PAINT of the half column.
// * BURST: one ball of seed fluff: a round burst of fine hairs.
// * BRACT: the green bracts under a head: base at v = 0, thin spreading tips at v = 1.
// * HAIR: short hairs on both sides of a clear middle, for the stems. It repeats along v.
// * DISK: the packed florets of the center.
// * STRIP: one ray, across: darker edges and a groove, for the modeled rays.
// * SOLID: plain white (the vertex color is the color).
const RAYS = [0, 0.25], BURST = [0.25, 0.5], BRACT = [0.5, 0.625], HAIR = [0.625, 0.6875], DISK = [0.6875, 0.8125], STRIP = [0.8125, 0.875], SOLID_U = 0.95;
const INSET = 0.005; // Keeps the smaller mip levels of one column out of the next.
const RAY_BASE = 0.2; // Where a ray starts, as a share of the head's radius.
const RAY_PAINT = 0.92, RAY_OUT = 1.06; // The ring's flat edges cut its corners, so it reaches past the painted tips.
function bloomAtlas(P) {
  const W = 1024, H = 256, c = document.createElement('canvas'), rng = makeRng(67);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  const gray = (v) => { v = Math.round(Math.min(255, v)); return `rgb(${v},${v},${v})`; };
  column(RAYS, (x0, w) => {
    // Rays of an even width with a rounded tip: a darker row behind, then the full ring.
    const R = (w / 2) * RAY_PAINT, n = P.painted_rays;
    const ray = (turn, len, width, tone) => {
      g.save(); g.translate(x0 + w / 2, H / 2); g.rotate(turn);
      const shape = (k) => {
        const h = (width * R * k) / 2, L = len * R;
        g.beginPath(); g.moveTo(0, -h * 0.7); g.lineTo(L * 0.7, -h); g.quadraticCurveTo(L * 0.96, -h, L, 0); g.quadraticCurveTo(L * 0.96, h, L * 0.7, h); g.lineTo(0, h * 0.7); g.closePath();
      };
      shape(1); g.fillStyle = gray(tone * 0.7); g.fill();
      shape(0.7); g.fillStyle = gray(tone); g.fill();
      g.strokeStyle = gray(tone * 0.86); g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * R * 0.92, 0); g.stroke();
      g.restore();
    };
    for (let i = 0; i < n / 2; i++) ray(((i * 2 + 0.5 + rng.uniform(-0.3, 0.3)) * TAU) / n, rng.uniform(0.84, 0.96), P.ray_width_share, rng.uniform(165, 190));
    for (let i = 0; i < n; i++) ray(((i + rng.uniform(-0.22, 0.22)) * TAU) / n, rng.uniform(0.88, 1), P.ray_width_share * rng.uniform(0.85, 1.1), rng.uniform(205, 255));
  });
  column(BURST, (x0, w) => {
    const cx = x0 + w / 2, cy = H / 2;
    for (let i = 0; i < 210; i++) {
      const a = rng.uniform(0, TAU), r = (w / 2) * rng.uniform(0.7, 0.96), v = rng.uniform(205, 255);
      g.strokeStyle = `rgba(${v},${v},${v},${rng.uniform(0.4, 0.85)})`; g.lineWidth = rng.uniform(1, 2);
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke();
    }
  });
  column(BRACT, (x0, w) => {
    g.fillStyle = gray(175); g.fillRect(x0, 0, w, H * 0.45);
    for (let row = 0; row < 3; row++) for (let i = -1; i < 6; i++) {
      const x = x0 + ((i + (row % 2 ? 0.5 : 0) + 0.25) / 5) * w, y = H * (row * 0.14), l = H * (0.98 - row * 0.14) - y, h = w * 0.085, t = gray(rng.uniform(200, 250) - row * 14), bend = rng.uniform(-9, 9);
      g.fillStyle = t; g.beginPath(); g.moveTo(x - h, y); g.quadraticCurveTo(x - h, y + l * 0.55, x + bend, y + l); g.quadraticCurveTo(x + h, y + l * 0.55, x + h, y); g.fill();
    }
  });
  column(HAIR, (x0, w) => {
    const cx = x0 + w / 2;
    for (let i = 0; i < 270; i++) {
      const y = rng.uniform(0, H), s = i % 2 ? 1 : -1, r = w * rng.uniform(0.3, 0.46);
      g.strokeStyle = `rgba(255,255,255,${rng.uniform(0.35, 0.75)})`; g.lineWidth = 1;
      for (const dy of [0, -H, H]) { g.beginPath(); g.moveTo(cx + s * 6, y + dy); g.lineTo(cx + s * r, y + dy + rng.uniform(-3, 6)); g.stroke(); }
    }
  });
  column(DISK, (x0, w) => {
    g.fillStyle = gray(135); g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 150; i++) { // Florets in a spiral: each a bright dot with a shadow around it.
      const r = Math.sqrt((i + 0.5) / 150) * 0.5, a = i * GOLDEN, x = x0 + w * (0.5 + Math.cos(a) * r), y = H * (0.5 + Math.sin(a) * r);
      g.fillStyle = gray(rng.uniform(205, 255)); g.beginPath(); g.ellipse(x, y, w * 0.033, H * 0.033, 0, 0, TAU); g.fill();
    }
  });
  column(STRIP, (x0, w) => {
    const band = g.createLinearGradient(x0, 0, x0 + w, 0);
    for (const [at, v] of [[0, 180], [0.25, 240], [0.45, 250], [0.5, 212], [0.55, 250], [0.75, 240], [1, 180]]) band.addColorStop(at, gray(v));
    g.fillStyle = band; g.fillRect(x0, 0, w, H);
  });
  g.fillStyle = '#fff'; g.fillRect(STRIP[1] * W, 0, W, H);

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

// Leaves: opaque strips. The normals lean up (see leaf), so both faces of a leaf use the same one.
// The underside is paler, because it is hairier.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.06, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  m.customProgramCacheKey = () => `aster-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  return m;
}

// Heads, seed fluff and stem hairs. Artistic license: rays and fluff are thin, so they get extra
// light (P.bloom_glow):
// * ray_through and fluff_through: the sun behind the part.
// * ray_wrap: the sun from any side, so a lit head is brighter than its paint.
// * ray_sky and fluff_sky: sky light through the part, so a head in shade still reads.
// * fluff_front < 1 cuts the ordinary sunlight, so white fluff does not clip.
// Rays have a hard edge. Fluff and hairs are soft: their alpha is a share of the pixel, and that
// share grows as the texture shrinks (fluff_boost), so fluff does not vanish far away.
function bloomMaterial(P) {
  const G = P.bloom_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomAtlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.8,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float u = vMapUv.x;
  float isRay = max( 1.0 - step( ${f3(RAYS[1])}, u ), step( ${f3(STRIP[0])}, u ) * ( 1.0 - step( ${f3(STRIP[1])}, u ) ) );
  float isFluff = step( ${f3(BURST[0])}, u ) * ( 1.0 - step( ${f3(BURST[1])}, u ) );
  float isSoft = max( isFluff, step( ${f3(HAIR[0])}, u ) * ( 1.0 - step( ${f3(HAIR[1])}, u ) ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 128 px wide, so the texture's columns do not blend together.
  if ( u < ${f3(STRIP[1])} ) diffuseColor *= textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  if ( isSoft > 0.5 ) diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + isFluff * ${f3(P.fluff_boost)} * lod ) );
  else diffuseColor.a = smoothstep( 0.3, 0.6, diffuseColor.a );
  if ( diffuseColor.a < 0.04 ) discard;`)
      // Both faces use the builder's normals, so a head is shaded as one soft surface.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isRay * ( ${f3(G.ray_through)} * behind * behind + ${f3(G.ray_wrap)} ) + isFluff * ${f3(G.fluff_through)} * behind * behind * behind`,
        `mix( 1.0, ${f3(G.fluff_front)}, isFluff )`,
        `isRay * ${f3(G.ray_sky)} + isFluff * ${f3(G.fluff_sky)}`));
  };
  const key = `aster-bloom|${[...Object.values(G).filter((x) => typeof x === 'number'), P.fluff_boost].map(f3).join(',')}`;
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

// Hairs along a stem: two crossed strips with short pale hairs at their edges.
function stemHairs(b, P, pts, r, color) {
  const w = r + P.stem_hair_in, [e1, e2] = perp(pts[pts.length - 1].clone().sub(pts[0]).normalize());
  let len = 0;
  const vs = pts.map((p, i) => (i ? (len += p.distanceTo(pts[i - 1])) : 0));
  for (const e of [e1, e2]) {
    const n = e === e1 ? e2 : e1, first = b.count();
    pts.forEach((p, i) => { for (const s of [-1, 1]) b.vert(p.x + e.x * w * s, p.y + e.y * w * s, p.z + e.z * w * s, n.x * 0.4, 0.8, n.z * 0.4, color, s < 0 ? HAIR[0] + INSET : HAIR[1] - INSET, vs[i] / 3.5); });
    b.rows(first, pts.length, 2);
  }
}

// A leaf: a strip, 3 vertices across. Its broad base starts behind the stem's middle (`back` inches),
// so its two lobes clasp the stem. It is widest near the middle and ends in a point. It leaves `base`
// toward the yaw phi at riseDeg above level and bends down by bendDeg toward its tip.
const LEAF_WIDTH = (s) => (s < 0.4 ? lerp(0.5, 1, s / 0.4) : Math.pow(1 - (s - 0.4) / 0.6, 0.75) + 0.02);
function leaf(b, P, k, base, back, phi, len, width, riseDeg, bendDeg, roll, c0, c1) {
  const first = b.count(), cp = Math.cos(phi), sp = Math.sin(phi), cr = Math.cos(roll), sr = Math.sin(roll);
  let x = base.x - cp * back, y = base.y, z = base.z - sp * back;
  for (let j = 0; j <= k; j++) {
    const s = j / k, e = rad(riseDeg - bendDeg * s * s), ce = Math.cos(e), se = Math.sin(e);
    if (j) { x += (cp * ce * len) / k; y = Math.max(0.05, y + (se * len) / k); z += (sp * ce * len) / k; }
    const w = (width / 2) * LEAF_WIDTH(s), c = mix(c0, c1, s);
    // The normal of the blade, leaned toward the sky, so the clump is shaded as one soft surface.
    for (const o of [-1, 0, 1]) {
      const h = o * w * cr, v = o * w * sr + (o ? w * P.leaf_fold : 0);
      const nx = -cp * se + sp * o * 0.35, ny = ce + P.leaf_normal_up, nz = -sp * se - cp * o * 0.35, q = 1 / Math.hypot(nx, ny, nz);
      b.vert(x - sp * h - cp * se * v, Math.max(0.03, y + ce * v), z + cp * h - sp * se * v, nx * q, ny * q, nz * q, c, 0.5 + o * 0.48, s);
    }
  }
  b.rows(first, k + 1, 3);
}

// ---- Heads ----

// A ring surface around the head's axis: `prof` lists [radius, height, color, v] from the inside out.
// Each of the `segs` wedges shows the texture column `col` once (every second one mirrored). For RAYS,
// v is a share of the painted radius, and the texture lies flat, so the rays stay straight. jit(i, j)
// gives a wedge edge i and a ring j a [radius factor, height offset].
function ring(b, H, segs, turn, prof, col, jit = null) {
  const first = b.count(), { p, A, e1, e2 } = H;
  for (let j = 0; j < prof.length; j++) {
    const [r0, y0, c, v] = prof[j];
    for (let i = 0; i <= segs; i++) {
      const a = turn + (TAU * i) / segs, x = Math.cos(a), z = Math.sin(a);
      const [kr, dy] = jit ? jit(i % segs, j) : [1, 0], r = r0 * kr, y = y0 + dy;
      const ox = e1.x * x + e2.x * z, oy = e1.y * x + e2.y * z, oz = e1.z * x + e2.z * z;
      const flat = col === RAYS, tr = v * RAY_PAINT * 0.5;
      b.vert(p.x + ox * r + A.x * y, p.y + oy * r + A.y * y, p.z + oz * r + A.z * y, A.x + ox * 0.35, A.y + oy * 0.35 + 0.35, A.z + oz * 0.35, c,
        flat ? RAYS[0] + (RAYS[1] - RAYS[0]) * (0.5 + x * tr) : i % 2 ? col[1] - INSET : col[0] + INSET, flat ? 0.5 + z * tr : v);
    }
  }
  b.rows(first, prof.length, segs + 1);
}

// A closed dome or ball on the head's axis: `prof` lists [radius, height, color] from the bottom up; the last
// radius is the tip. col: a texture column shown flat from above, or null for a plain color. part: how much
// of the column shows (0.5 is all of it).
function dome(b, H, sides, turn, prof, col = null, part = 0.44) {
  const first = b.count(), { p, A, e1, e2 } = H, rMax = Math.max(...prof.map((q) => q[0])), last = prof.length - 1;
  const uvAt = (x, z) => (col ? [lerp(col[0], col[1], 0.5 + part * x), 0.5 + part * z] : [SOLID_U, 0.5]);
  for (let j = 0; j < last; j++) {
    const [r, y, c] = prof[j], slope = clamp01((prof[j + 1][1] - y) / Math.max(0.01, Math.hypot(prof[j + 1][0] - r, prof[j + 1][1] - y)));
    for (let i = 0; i < sides; i++) {
      const a = turn + (TAU * i) / sides, x = Math.cos(a), z = Math.sin(a), ox = e1.x * x + e2.x * z, oy = e1.y * x + e2.y * z, oz = e1.z * x + e2.z * z;
      const [u, v] = uvAt((x * r) / rMax, (z * r) / rMax), up = 1.1 - slope;
      b.vert(p.x + ox * r + A.x * y, p.y + oy * r + A.y * y, p.z + oz * r + A.z * y, ox * slope + A.x * up, oy * slope + A.y * up + 0.2, oz * slope + A.z * up, c, u, v);
    }
  }
  b.rows(first, last, sides, true);
  const [, yt, ct] = prof[last], [u, v] = uvAt(0, 0), top = b.vert(p.x + A.x * yt, p.y + A.y * yt, p.z + A.z * yt, A.x, A.y + 0.2, A.z, ct, u, v), row = first + (last - 1) * sides;
  for (let i = 0; i < sides; i++) b.tri(row + i, row + ((i + 1) % sides), top);
}

// One head at `at`, facing A. look (each 0..1 unless noted):
//   size    scale of the head
//   bud     how far a closed bud has grown, and `color`: how much purple shows at its tip
//   open    0 closed, 1 rays flat
//   age     the center turns from yellow to red-orange, and the rays droop
//   curl    the rays curl, shrink and dry; `gone`: the share of rays that have dropped
//   dry     green parts turn brown
//   fluff   the seed ball: 0 none, 1 full
//   empty   the seeds have blown away, and the dry bracts spread like a star
//   old     weathered gray-brown
// minor: a side head, which has one ring of rays.
function head(b, P, S, rng, at, A, look, hue, minor) {
  const turn = rng.uniform(0, TAU), sz = rng.uniform(0.88, 1.1), shade = rng.uniform(0.88, 1.1), jr = [], jy = [];
  for (let i = 0; i < 12; i++) { jr.push(rng.uniform(-1, 1)); jy.push(rng.uniform(-1, 1)); }
  const [e1, e2] = perp(A), H = { p: at, A, e1, e2 }, R = (P.head_width_in / 2) * sz * look.size;
  const brown = mix(rgb(S.dry_head_color), rgb(S.old_head_color), look.old);
  const green = mix(rgb(P.bract_color), brown, look.dry), tipC = mix(rgb(P.bract_tip_color), brown, look.dry);
  const cup = R * lerp(0.46, 0.36, look.open) * lerp(0.6, 1, Math.max(look.bud, look.open)); // The bracts make a bell under the head.
  const closed = look.open < 0.05 && look.curl <= 0;

  // Bracts: a green bell with thin tips that spread and turn down.
  const spread = closed ? 0.9 : lerp(1.45, 1.9, look.empty), yb = -cup * 1.15;
  const bell3 = [[cup * 0.25, yb, green, 0], [cup * 0.8, yb * 0.42, green, 0.45], [cup * spread, closed ? cup * 0.5 : -cup * lerp(0.2, -0.25, look.empty), tipC, 0.98]];
  ring(b, H, closed ? 6 : 5, turn, look.open > 0.5 && look.curl < 0.5 ? [bell3[0], bell3[2]] : bell3, BRACT);

  if (closed && look.fluff <= 0 && look.empty <= 0) { // A bud: a brush of rolled purple rays in the cup.
    // The purple shows at the tip first, and the brush pushes out of the cup as it ripens.
    const purple = rgb(P.bud_ray_color), k = look.color;
    dome(b, H, 6, turn, [[cup * 0.7, yb * 0.3, green], [cup * lerp(0.62, 0.72, k), cup * lerp(0.3, 0.75, k), mix(mix(green, purple, k * 1.6 - 0.3), brown, look.dry)],
      [0, cup * lerp(0.75, 1.55, k), mix(scaled(mix(green, purple, k * 4), 1.2), brown, look.dry)]], RAYS, 0.24);
    return;
  }

  // The center: a dome of florets. The seeds take its place later.
  const rd = R * P.disk_share, young = rgb(P.disk_color), late = rgb(P.disk_old_color);
  if (look.fluff < 0.3) {
    const rim = mix(mix(young, late, look.age * 0.6), brown, look.dry), mid = mix(mix(rgb(P.disk_center_color), late, look.age), brown, look.dry), h = lerp(1, 0.5, look.empty);
    dome(b, H, 6, turn, [[rd, 0, rim], [rd * 0.72, rd * 0.38 * h, rim], [0, rd * 0.5 * h, mid]], DISK);
  }

  // Rays: two rings of painted rays, and modeled rays on top.
  if (look.gone < 1) {
    const fade = mix(rgb(S.faded_ray_color), brown, 0.35 * ramp(0.7, 1, look.curl)), f = ramp(0, 0.8, look.curl) * 0.7;
    const inner = mix(scaled(mix(hue.deep, hue.ray, 0.3), shade), fade, f), outer = mix(scaled(hue.ray, shade), fade, f), tip = mix(scaled(hue.tip, shade), fade, f);
    const reach = lerp(1, 0.6, look.curl), wild = lerp(0.05, 0.45, look.curl);
    const lift = (deg) => rad(lerp(82, deg - 22 * look.age, look.open));
    const r0 = R * RAY_BASE;
    const layer = (deg, len, t, rings) => {
      const a = lift(deg), L = (R * len * RAY_OUT - r0) * reach, prof = [[r0, 0, inner, RAY_BASE]];
      if (rings) prof.push([r0 + Math.cos(a) * L * 0.55, Math.sin(a) * L * 0.55, outer, lerp(RAY_BASE, RAY_OUT, 0.55)]);
      prof.push([r0 + Math.cos(a - 0.3) * L, Math.sin(a - 0.3) * L * (rings ? 1 : 0.9), tip, RAY_OUT]);
      ring(b, H, P.ring_segments, t, prof, RAYS, (i, j) => (j ? [1 + jr[(i + rings * 5) % 12] * 0.04 * (1 + look.curl * 5), jy[(i * 3 + rings) % 12] * wild * R * (j / prof.length)] : [1, 0]));
    };
    if (look.curl < 0.7) layer(8, 1, turn, look.curl < 0.35 ? 1 : 0);
    if (look.curl < 0.35 && !minor) layer(-4, 1.04, turn + Math.PI / P.ring_segments, 0);
    const n = look.curl < 0.35 ? P.modeled_rays : P.curled_rays; // Curled rays stand apart, so more of them are modeled.
    for (let i = 0; i < n; i++) {
      const q = jr[i % 12], q2 = jy[(i * 5 + 2) % 12];
      if ((i + 0.5) / n < look.gone) continue;
      const az = turn + ((((i * 5) % n) + 0.5 + q * 0.25) * TAU) / n, x = Math.cos(az), z = Math.sin(az), a = lift(16 + q2 * 8) + look.curl * q * 1.3, L = (R * (0.98 + q * 0.06) - r0) * reach;
      const ox = e1.x * x + e2.x * z, oy = e1.y * x + e2.y * z, oz = e1.z * x + e2.z * z, sx = -e1.x * z + e2.x * x, sy = -e1.y * z + e2.y * x, sz2 = -e1.z * z + e2.z * x;
      const first = b.count(), w = R * P.ray_width_share * 0.5, a2 = a - 0.35 + look.curl * (q2 * 2.4 + 0.3);
      const put = (r, y, s, c, u) => b.vert(at.x + ox * r + A.x * y + sx * s, at.y + oy * r + A.y * y + sy * s, at.z + oz * r + A.z * y + sz2 * s, A.x + ox * 0.3, A.y + oy * 0.3 + 0.4, A.z + oz * 0.3, c, u, 0.5);
      const r1 = r0 + Math.cos(a) * L * 0.62, y1 = Math.sin(a) * L * 0.62 + 0.015, r2 = r1 + Math.cos(a2) * L * 0.38, y2 = y1 + Math.sin(a2) * L * 0.38, k = lerp(1, 0.6, look.curl), sl = STRIP[0] + INSET, sr = STRIP[1] - INSET;
      put(r0, 0.015, -w * 0.7, inner, sl); put(r0, 0.015, w * 0.7, inner, sr);
      put(r1, y1, -w * k, outer, sl); put(r1, y1, w * k, outer, sr);
      put(r2, y2, 0, tip, (sl + sr) / 2);
      b.tri(first, first + 1, first + 2); b.tri(first + 1, first + 3, first + 2); b.tri(first + 2, first + 3, first + 4);
    }
  }

  // Seed fluff: a ball of pale hairs: 3 crossed cards with a burst of hairs, a shell of hairs, and a tan core.
  if (look.fluff > 0) {
    const r = (P.fluff_width_in / 2) * sz * look.size * lerp(0.45, 1, look.fluff), cy = r * 0.42;
    const pale = scaled(mix(mix(rgb(S.dry_head_color), rgb(P.fluff_color), 0.35 + 0.65 * look.fluff), rgb(S.old_fluff_color), look.old), shade), core = mix(pale, rgb(P.fluff_core_color), 0.45);
    dome(b, H, 6, turn, [[r * 0.34, cy - r * 0.3, core], [r * 0.38, cy + r * 0.15, core], [0, cy + r * 0.42, core]], DISK);
    dome(b, H, 6, turn + 0.5, [[r * 0.7, cy - r * 0.3, pale], [r * 0.66, cy + r * 0.38, pale], [0, cy + r * 0.74, pale]], BURST);
    const c = at.clone().addScaledVector(A, cy);
    const m1 = e1.clone().multiplyScalar(Math.cos(turn)).addScaledVector(e2, Math.sin(turn)), m2 = new THREE.Vector3().crossVectors(A, m1);
    for (const [f, g] of [[m1, A], [m2, A], [m1, m2]]) {
      const first = b.count();
      for (const y of [-1, 1]) for (const x of [-1, 1]) {
        const dx = f.x * x + g.x * y, dy = f.y * x + g.y * y, dz = f.z * x + g.z * y;
        b.vert(c.x + dx * r, c.y + dy * r, c.z + dz * r, dx * 0.6, dy * 0.6 + 0.6, dz * 0.6, pale, x < 0 ? BURST[0] + 0.002 : BURST[1] - 0.002, y < 0 ? 0.01 : 0.99);
      }
      b.rows(first, 2, 2);
    }
  }
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.45, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lo, hi), R = bell(prng, lerp(spread.min, spread.max, P.clump_from), spread.max) / 2;
  const turned = prng.uniform(0, TAU), windward = yawDir(prng.uniform(0, TAU));
  // How much the outer stems flop out under the flowers: little in most plants, a lot in some.
  const flop = P.flop_deg * lerp(0.25, 1, makeRng(seed * 13 + 6).next());
  // Each plant has its own purple: most are violet, some lean to pink or to blue-violet (bloom_colors).
  const h = bell(prng, -1, 1), toward = rgb(h > 0 ? P.ray_pink_color : P.ray_blue_color), am = Math.abs(h) ** 1.5;
  const ray = mix(rgb(P.ray_color), toward, am);
  const hue = { ray, deep: mix(ray, rgb(P.ray_deep_color), 0.6), tip: mix(ray, rgb(P.ray_tip_color), 0.45) };
  const leaves = builder(6000), stems = builder(3000), bloom = builder(16000), spots = [];

  const lg = st.leafGrow;
  let phase = st.head;
  if (st.blooms && phase >= 1 && st.dead) phase = Math.max(phase, S.frost_stage); // Hard frost ends the last flowers.

  // How far a head has come at the plant's head stage `ph`. lag: this head opens later than the first.
  // keep: 0..1, heads with a high value lose their seeds first.
  function headLook(ph, lag, keep, decay) {
    const p = ph - 2 - lag, seed0 = 4 + lag * 0.5;
    const fluffed = ramp(seed0, seed0 + 0.45, ph), lost = keep < S.winter_fluff_keep * (1 - decay) ? 0 : ramp(4.6, 5, ph);
    return {
      size: 1, bud: ph < 2 ? ramp(0.7, 1, st.stemGrow) : 1, color: ph < 2 ? 0.75 * ramp(0.85, 1, st.stemGrow) * (1 - lag) : ramp(-0.6, -0.1, p),
      open: ph < 2 ? 0 : ramp(-0.12, 0.06, p), age: ramp(0.3, 0.85, p), curl: ramp(0.75, 1.45, p), gone: ramp(1.35, 1.95, p),
      dry: ramp(1.1, 1.9, p), fluff: fluffed * (1 - lost), empty: lost, old: 0.5 * ramp(4.5, 5, ph) + 0.5 * decay,
    };
  }

  // One stem with its leaves, branches and heads.
  // kind: 'flower', 'young' (a plant that has not bloomed) or 'shoot' (a low leafy shoot at the foot of the
  // clump). year: the flowering year it is from. grown: the plant's maturity in that year.
  // last: it is last year's stem, from January until it rots away. A dead stem in December uses the same
  // values, so nothing changes on New Year's night.
  function stem(i, kind, year, grown, last = false, decay = 0) {
    const flowering = kind === 'flower', low0 = kind === 'shoot';
    const rng = makeRng(seed * 101 + i + (low0 ? 5000 : 0)), dead = last || st.dead ? 1 : 0, autumn = dead ? 1 : st.fall;
    const r = R * P.crown_share * (low0 ? 1.1 : 1) * Math.sqrt((i + rng.uniform(0.1, 0.9)) / (low0 ? P.shoots : P.stems)), yaw = turned + i * GOLDEN + rng.uniform(-0.5, 0.5) + (low0 ? 1 : 0);
    const full0 = THREE.MathUtils.clamp(plantH * (i ? rng.uniform(...P.stem_height_vary) : 1), lo * 0.85, hi), lean0 = rng.uniform(...P.stem_lean_deg) + (low0 ? 0 : (Math.atan((r / P.crown_share) * (P.top_share - P.crown_share) / full0) * 180) / Math.PI), sway = rng.uniform(-1, 1), falls = rng.next(), red = rng.next();
    const wild = rng.next(), bend = rng.uniform(-1, 1), wave = rng.uniform(0, TAU), astray = rng.uniform(-1, 1), tall = rng.uniform(...P.shoot_height_in), splay = rng.uniform(...P.shoot_lean_deg);
    if (decay > 0.2 + 0.6 * falls) return; // The old stems break off one by one in spring.
    const firstTime = flowering && year === 1, size = low0 ? tall / full0 : !flowering ? lerp(S.seedling_height, S.young_height, ramp(0.36, 0.75, grown)) : firstTime ? S.first_bloom_height : 1;
    // Nodes stay where they form, and the tip grows up past them.
    const g = dead ? 1 : flowering ? Math.max(S.shoot_height * lg, 1 - Math.pow(1 - st.stemGrow, 1.25)) : lg;
    const full = full0 * size, hNow = full * g;
    if (hNow < 0.3) return;
    // Stems lean out low down and turn up, then bend in or out. Most lean to one side; a few lean far out.
    const lean = rad(low0 ? splay : lean0 + (wild < P.far_lean_share ? P.far_lean_deg : 0) + (flowering ? flop * (r / (R * P.crown_share)) ** 2 * lerp(0.4, 1, falls) * ramp(0.6, 1, dead ? 1 : st.stemGrow) : 0) + (flowering ? autumn * falls * falls * S.old_stem_lean_deg : 0) + 10 * decay * falls);
    const out = yawDir(yaw + astray * P.lean_astray), side = V(-out.z, 0, out.x), k = low0 ? 4 : P.stem_segments, pts = [yawDir(yaw).multiplyScalar(r)];
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * (1.8 - 1.4 * s) + rad(P.stem_bend_deg) * bend * (s - 0.35), v = (sway * P.stem_sway_in * Math.cos(wave + s * 5)) / full0;
      pts.push(pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * hNow) / k).addScaledVector(side, (v * hNow) / k)
        .addScaledVector(windward, (Math.sin(rad(P.windward_deg)) * s * hNow) / k).addScaledVector(UP, (Math.cos(a) * hNow) / k));
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), 0.4 + 0.6 * decay), redNow = clamp01(red * 0.5 + st.fall * 0.7);
    const cb = mix(mix(rgb(P.stem_color_base), rgb(P.stem_red_color), redNow), deadC, ramp(0.5, 1, autumn)), ct = mix(mix(rgb(P.stem_color_top), rgb(P.stem_red_color), redNow * 0.7), deadC, ramp(0.5, 1, autumn));
    const w = (P.stem_width_in / 2) * lerp(0.4, 1, clamp01(hNow / 36)) * (low0 ? 0.8 : 1);
    tube(stems, pts, pts.map((_, j) => w * lerp(1.15, 0.6, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), 5);
    if (!dead && !low0) stemHairs(bloom, P, pts, w * 0.85, rgb(P.stem_hair_color));

    // Leaves: one per node, in a spiral, crowded.
    const lrng = makeRng(seed * 211 + i + (low0 ? 5000 : 0)), n = Math.round(THREE.MathUtils.clamp(full * P.leaves_per_in, 9, P.max_leaves_per_stem));
    const phi0 = lrng.uniform(0, TAU), sizeK = low0 ? 0.85 : lerp(0.55, 1, clamp01(full / 30)), formed = g + 0.12 * (1 - g);
    const greenC = rgb(P.leaf_color), youngC = rgb(P.young_leaf_color), deadL = mix(rgb(S.dead_leaf_color), rgb(S.old_stem_color), 0.35);
    // Low leaves go brown from the base up before and during bloom. low: how far up the stem this has come.
    const low = flowering && !dead ? S.low_leaf_brown_to * (0.55 * ramp(0.65, 1, st.stemGrow) + 0.45 * ramp(2, 3, phase)) : 0;
    const keep = S.dead_leaf_keep * (1 - ramp(0, 0.7, decay));
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) / n, phi = phi0 + j * GOLDEN + lrng.uniform(-0.25, 0.25), len0 = lrng.uniform(...P.leaf_length_in), rise0 = lrng.uniform(...P.leaf_rise_deg), bend0 = P.leaf_bend_deg * lrng.uniform(0.6, 1.4);
      const roll = lrng.uniform(-0.3, 0.3), shade = lrng.uniform(0.82, 1.14), dropR = lrng.next(), turnR = lrng.next(), curl = lrng.uniform(0.6, 1.3);
      if (u > formed) continue;
      const age = dead ? 1 : lerp(0.25, 1, ramp(0, 0.16, formed - u + (g >= 1 ? 0.16 : 0)));
      const wilt = dead ? 1 : ramp(0, 0.07, low - u + (turnR - 0.5) * 0.12);
      if (dropR > lerp(1.01, keep * lerp(0.55, 1.2, u), ramp(0.55, 1, autumn)) || !dead && wilt > 0.6 && dropR < S.low_leaf_drop) continue;
      const prof = lerp(low0 ? 1 : 0.8, 1, ramp(0, 0.25, u)) * lerp(1, 0.55, ramp(0.55, 1, u)), len = len0 * prof * sizeK * lerp(0.35, 1, age) * lerp(1, 0.72, wilt);
      const [at] = along(pts, Math.min(1, u / formed));
      let c = scaled(mix(youngC, greenC, age * 1.15 - 0.3 * u * u), shade), tipC = mix(c, youngC, 0.2), dry = wilt;
      if (!dead && st.fall > 0) { // Yellow from the bottom up, then brown from the tips.
        const from = u * 0.45 + turnR * 0.3, t = ramp(from, from + 0.22, st.fall), gold = scaled(mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), dropR), shade);
        c = mix(c, gold, t); tipC = mix(tipC, gold, t * 1.3);
        dry = Math.max(dry, ramp(from + 0.2, from + 0.45, st.fall));
      }
      const gone = scaled(deadL, shade); c = mix(c, gone, dry); tipC = mix(tipC, gone, dry * 1.4);
      const rise = lerp(80, rise0 + (u - 0.4) * 15, age), hang = Math.max(wilt, dry * 0.8);
      leaf(leaves, P, wilt > 0.5 || low0 || u > 0.6 ? 2 : P.leaf_segments, at, w * 1.1, phi, len, len * P.leaf_width_share * lerp(0.7, 1, age) * lerp(1, 0.75, hang), lerp(rise, -20 - 40 * curl, hang), lerp(bend0 * age, 50 * curl - 70, hang), roll * (1 + 2 * hang), c, tipC);
    }

    if (!flowering) return;
    const reach = dead ? 1 : ramp(0.55, 0.97, st.stemGrow);
    if (reach <= 0) return;

    // The spray: branches from the upper part of the stem, longer below, that end in a domed top. Each
    // branch ends in a small group of heads.
    const nb = Math.round(P.branches * (firstTime ? 0.75 : 1) * lerp(0.75, 1, clamp01(full / 55))), zone = Math.min(P.spray_share, P.spray_in / full);
    const bw = w * 0.5, brown = mix(rgb(S.dead_leaf_color), deadL, 0.5), stemC = mix(ct, rgb(P.stem_color_top), 0.4 * (1 - dead));
    for (let q = 0; q <= nb; q++) {
      const brng = makeRng(seed * 503 + i * 29 + q), rank = q / nb; // q = 0 is the stem's own tip.
      const f = q ? 1 - zone * (0.12 + 0.88 * rank) - brng.uniform(0, 0.02) : 0.985, phi = phi0 + q * GOLDEN + brng.uniform(-0.3, 0.3), ang = rad(brng.uniform(...P.branch_angle_deg));
      const [from, dir] = along(pts, f), L = q ? lerp(P.branch_length_in[0], P.branch_length_in[1], rank) * brng.uniform(0.8, 1.15) * reach * (firstTime ? 0.85 : 1) : 1.2 * reach, o = yawDir(phi);
      const d0 = dir.clone().multiplyScalar(Math.cos(ang)).addScaledVector(o, Math.sin(ang)).normalize(), d1 = q ? d0.clone().addScaledVector(UP, 0.45).normalize() : dir;
      const mid = from.clone().addScaledVector(d0, L * 0.5), end = mid.clone().addScaledVector(d1, L * 0.5), bp = [from, mid, end];
      if (q) tube(stems, bp, [bw, bw * 0.8, bw * 0.6], [stemC, stemC, stemC], 3);
      // Small leaves on the branch.
      const nl = q ? P.branch_leaves : 0;
      for (let j = 0; j < nl; j++) {
        const s = (j + 0.8) / (nl + 0.4), a = phi + j * GOLDEN + brng.uniform(-0.4, 0.4), len = P.branch_leaf_in * brng.uniform(0.75, 1.25) * lerp(1.15, 0.75, s) * lerp(0.4, 1, reach), sh = brng.uniform(0.85, 1.12), t0 = brng.next(), rise = brng.uniform(15, 55), dropR = brng.next();
        if (dead && dropR > keep) continue;
        const t = dead ? 1 : ramp(0.35 + 0.3 * t0, 0.6 + 0.3 * t0, st.fall), c = scaled(mix(mix(mix(greenC, youngC, 0.25), rgb(S.fall_leaf_color), t * 2), brown, dead ? 1 : t * 1.6 - 0.6), sh);
        leaf(leaves, P, 2, along(bp, s)[0], bw, a, len, len * P.leaf_width_share * 1.05 * lerp(1, 0.6, dead), dead ? -30 * t0 : rise, dead ? 60 : 25, dead ? 0.8 : 0, c, c);
      }
      // Heads: one on the end, and others on short stalks around it.
      const nh = 1 + Math.round(brng.uniform(...P.side_heads) * (firstTime ? 0.85 : 1)), a0 = brng.uniform(0, TAU);
      for (let m = 0; m < nh; m++) {
        const hr = makeRng(seed * 601 + i * 233 + q * 11 + m), az = a0 + m * 2.4 + hr.uniform(-0.4, 0.4), sl = hr.uniform(...P.side_stalk_in) * lerp(0.5, 1, reach), lag = P.head_lag * Math.pow(hr.next(), 1.5), face = hr.uniform(...P.head_face), jx = hr.uniform(-0.3, 0.3), jz = hr.uniform(-0.3, 0.3), kept = hr.next();
        const s0 = m ? along(bp, lerp(0.95, 0.6, m / nh))[0] : end, o2 = yawDir(az), p = m ? s0.clone().addScaledVector(d1, sl * 0.75).addScaledVector(o2, sl * 0.75) : end.clone().addScaledVector(d1, 0.3);
        if (m) tube(stems, [s0, p], [bw * 0.55, bw * 0.45], [stemC, stemC], 3);
        // Heads face up and out of the spray (from the middle of the clump).
        const A = V(p.x, 0, p.z).normalize().multiplyScalar(face).addScaledVector(o2, m ? 0.35 : 0).addScaledVector(UP, 0.75);
        A.x += jx; A.z += jz; A.normalize();
        const look = headLook(last ? 5 : phase, lag, kept, decay);
        if (phase < 1 && !last) look.bud = 0.1; // Tiny green buds at the tips before the bud stage.
        look.size = lerp(0.55, 1, look.bud) * (m > 2 ? 0.9 : 1);
        head(bloom, P, S, hr, p, A, look, hue, m > 0);
        spots.push({ p, score: p.x * 0.45 + p.y * 0.1 + p.z * 0.85 + 5 * (A.x * 0.45 + A.z * 0.85) });
      }
    }
  }

  // One year's growth. year: its flowering year (0: the plant has not bloomed yet). grown: its maturity.
  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;
  function growth(year, grown, last, decay) {
    for (let i = 0, n = year ? stemCount(S.first_bloom_stems, P.stems, year) : P.young_stems; i < n; i++) stem(i, year ? 'flower' : 'young', year, grown, last, decay);
    for (let i = 0, n = Math.round(P.shoots * ramp(0.3, 1, grown)); i < n; i++) stem(i, 'shoot', year, grown, last, decay);
  }
  if (lg > 0) growth(st.blooms ? st.bloomYear : 0, step(st.maturity), false, 0);
  else if (st.dead) growth(st.oldBloomYear, step(st.lastMaturity), true, 0);
  if (st.oldLeaves) growth(st.oldBloomYear, step(st.lastMaturity), true, st.oldDecay);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  // The close view looks at the first head: put the one that best faces its camera first.
  const best = spots.reduce((m, s, i) => (s.score > spots[m].score ? i : m), 0);
  if (best) [spots[0], spots[best]] = [spots[best], spots[0]];
  return { root, heads: spots.map((s) => s.p) };
}
