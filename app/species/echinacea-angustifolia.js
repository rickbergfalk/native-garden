// Echinacea angustifolia (narrow-leaved coneflower): a low clump of narrow, hairy, gray-green leaves, and
// slim, hairy, wavy stems with one head each. A head starts as a flat, green, spiny disc. Short, upright,
// greenish rays grow from its rim, turn pink, and droop, while the disc swells into an orange-brown cone.
// The rays wither, and the cone becomes a dark, spiny ball that stands through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials: leaves,
// stems, and "bloom" (heads and stem hairs). Each has one builder, so a plant needs no merge.
//
// To model another coneflower, follow head(): it calls bracts(), cone() and rays(), and all their sizes,
// counts and colors come from the look file. Give the material's cache keys the new species' name.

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
const mix3 = (a, b, c, t) => (t < 0.5 ? mix(a, b, t * 2) : mix(b, c, t * 2 - 1));
const scaled = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const gray = (v) => { v = Math.round(Math.min(255, v)); return `rgb(${v},${v},${v})`; };

// ---- Textures ----

// Leaf texture: a pale midrib, two pale parallel veins, white hairs and a pale hairy edge. The strip's
// shape makes the outline. Light gray, so the vertex color sets the real color.
function leafTexture() {
  const W = 64, H = 256, c = document.createElement('canvas'), rng = makeRng(43);
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#bcbcbc'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(255,255,255,${rng.uniform(0.1, 0.32)})`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), 1, rng.uniform(1, 4)); }
  g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W / 2 + s * 4, H); g.quadraticCurveTo(W / 2 + s * 24, H * 0.5, W / 2 + s * 4, 4); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(0, 0, 3, H); g.fillRect(W - 3, 0, 3, H);
  g.fillStyle = '#f4f4f4'; g.fillRect(W / 2 - 2, 0, 4, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The bloom atlas, 256 x 256, in columns of u. Canvas y is v (v = 0 is the top row of the canvas).
// * RAY: one ray: two grooves, darker edges, and two notches at the tip (v = 1).
// * PLAIN: white, for the cone and its spines. Their color is all in the vertices.
// * BRACT: a green bract with a fringe of hairs: base at v = 0, tip at v = 1.
// * HAIR: hairs on both sides of a clear middle, for the stems. It repeats along v.
const RAY = [0, 0.25], PLAIN = [0.25, 0.5], BRACT = [0.5, 0.75], HAIR = [0.75, 1];
const INSET = 0.012; // Keeps the smaller mip levels of one column out of the next.
function bloomAtlas() {
  const W = 256, H = 256, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  column(RAY, (x0, w) => {
    const band = g.createLinearGradient(x0, 0, x0 + w, 0);
    for (const [at, v] of [[0, 215], [0.12, 240], [0.3, 253], [0.36, 200], [0.42, 250], [0.58, 250], [0.64, 200], [0.7, 253], [0.88, 240], [1, 215]]) band.addColorStop(at, gray(v));
    g.fillStyle = band; g.fillRect(x0, 0, w, H);
    g.globalCompositeOperation = 'destination-out';
    for (const at of [0.35, 0.67]) { g.beginPath(); g.moveTo(x0 + w * (at - 0.1), H); g.lineTo(x0 + w * at, H - 22); g.lineTo(x0 + w * (at + 0.1), H); g.fill(); }
  });
  column(PLAIN, (x0, w) => { g.fillStyle = '#ffffff'; g.fillRect(x0, 0, w, H); });
  column(BRACT, (x0, w) => {
    const cx = x0 + w / 2;
    for (let i = 0; i < 170; i++) {
      const y = rng.uniform(0, H), s = i % 2 ? 1 : -1;
      g.strokeStyle = `rgba(255,255,255,${rng.uniform(0.6, 1)})`; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(cx, y); g.lineTo(cx + s * w * rng.uniform(0.36, 0.48), y + rng.uniform(4, 16)); g.stroke();
    }
    g.fillStyle = gray(212); g.fillRect(cx - w * 0.3, 0, w * 0.6, H);
    g.fillStyle = gray(245); g.fillRect(cx - 1.5, 0, 3, H);
  });
  column(HAIR, (x0, w) => {
    const cx = x0 + w / 2;
    for (let i = 0; i < 230; i++) {
      const y = rng.uniform(0, H), s = i % 2 ? 1 : -1, r = w * rng.uniform(0.28, 0.46);
      g.strokeStyle = `rgba(255,255,255,${rng.uniform(0.4, 0.85)})`; g.lineWidth = 1;
      for (const dy of [0, -H, H]) { g.beginPath(); g.moveTo(cx + s * 5, y + dy); g.lineTo(cx + s * r, y + dy + rng.uniform(-4, 4)); g.stroke(); }
    }
  });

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
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.06, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  const key = `echinacea-angustifolia-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Heads and stem hairs. Artistic license: the rays and the cone get extra light (P.bloom_glow), so the
// pink stays clear and the spines glow on a head that faces away from the sun:
// * ray_through: the sun behind the ray. ray_wrap: the sun from any side. ray_sky, cone_sky: sky light.
// Rays and bracts have a hard edge. Hairs are soft: their alpha is a share of the pixel.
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
  float isRay = 1.0 - step( ${f3(RAY[1])}, u );
  float isCone = step( ${f3(PLAIN[0])}, u ) * ( 1.0 - step( ${f3(PLAIN[1])}, u ) );
  float isHair = step( ${f3(HAIR[0])}, u );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 32 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  if ( isHair < 0.5 ) diffuseColor.a = smoothstep( 0.3, 0.6, diffuseColor.a );
  if ( diffuseColor.a < 0.04 ) discard;`)
      // Both faces use the builder's normals.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isRay * ( ${f3(G.ray_through)} * behind * behind + ${f3(G.ray_wrap)} )`, '1.0', `isRay * ${f3(G.ray_sky)} + isCone * ${f3(G.cone_sky)}`));
  };
  const key = `echinacea-angustifolia-bloom|${[G.ray_through, G.ray_wrap, G.ray_sky, G.cone_sky].map(f3).join(',')}`;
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

// Hairs along a stem: two crossed strips with pale hairs at their edges.
function stemHairs(b, P, pts, r, color) {
  const w = r + P.stem_hair_in, [e1, e2] = perp(pts[pts.length - 1].clone().sub(pts[0]).normalize());
  let len = 0;
  const vs = pts.map((p, i) => (i ? (len += p.distanceTo(pts[i - 1])) : 0));
  for (const e of [e1, e2]) {
    const n = e === e1 ? e2 : e1, first = b.count();
    pts.forEach((p, i) => { for (const s of [-1, 1]) b.vert(p.x + e.x * w * s, p.y + e.y * w * s, p.z + e.z * w * s, n.x * 0.4, 0.8, n.z * 0.4, color, s < 0 ? HAIR[0] + INSET : HAIR[1] - INSET, vs[i] / 3); });
    b.rows(first, pts.length, 2);
  }
}

// Leaf outlines, as a share of the full width along the length: lances. BASAL has a long stalk and is
// widest past the middle. STEM has almost no stalk.
const BASAL = (s) => (s < 0.25 ? 0.16 + 0.2 * s : s < 0.6 ? lerp(0.21, 1, ease((s - 0.25) / 0.35)) : Math.pow(1 - (s - 0.6) / 0.4, 0.75) + 0.02);
const STEM = (s) => (s < 0.4 ? lerp(0.35, 1, ease(s / 0.4)) : Math.pow(1 - (s - 0.4) / 0.6, 0.8) + 0.02);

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

// ---- Heads ----

// A head's own frame: `at` is the end of the stem, A is the way the head faces, e1 and e2 are at right angles
// to it. az: an angle around the head.
function frame(at, A) {
  const [e1, e2] = perp(A);
  return {
    at, A,
    out: (az) => { const x = Math.cos(az), z = Math.sin(az); return [e1.x * x + e2.x * z, e1.y * x + e2.y * z, e1.z * x + e2.z * z]; },
  };
}

// A strip that leaves the head at the azimuth az, for a ray or a bract.
// rows: [distance out, height, half width, the normal's outward share, color, v]. cup: how far the edges fold down.
function strip(b, F, az, rows, [u0, u1], across, cup) {
  const { at, A } = F, [ox, oy, oz] = F.out(az), [sx, sy, sz] = F.out(az + Math.PI / 2), first = b.count();
  for (const [r, y, w, no, c, v] of rows) for (let i = 0; i < across; i++) {
    const o = (2 * i) / (across - 1) - 1, q = o * w, h = y - Math.abs(o) * w * cup;
    b.vert(at.x + ox * r + A.x * h + sx * q, at.y + oy * r + A.y * h + sy * q, at.z + oz * r + A.z * h + sz * q,
      A.x + ox * no + sx * o * 0.3, A.y + oy * no + sy * o * 0.3 + 0.25, A.z + oz * no + sz * o * 0.3, c, lerp(u0 + INSET, u1 - INSET, i / (across - 1)), v);
  }
  b.rows(first, rows.length, across);
}

// Bracts: a green star under the bud, spread under the rays, and dry and ragged under the seed head.
function bracts(b, P, S, rng, F, R, look) {
  const { open, dry, old, size } = look, turn = rng.uniform(0, TAU), green = mix(rgb(P.bract_color), mix(rgb(S.dry_bract_color), rgb(S.old_bract_color), old), dry);
  for (let i = 0; i < P.bracts; i++) {
    const az = turn + ((i + rng.uniform(-0.25, 0.25)) * TAU) / P.bracts, len = P.bract_length_in * size * rng.uniform(0.75, 1.15) * lerp(1, 0.6, dry), wild = rng.uniform(-1, 1);
    const a = rad(lerp(lerp(25, -12, open), -30, dry) + wild * lerp(10, 24, dry)), a2 = a - rad(30), w = P.bract_width_in * 0.5 * size * lerp(1, 0.6, dry), r0 = R * 0.5, y0 = -R * 0.12, c = scaled(green, rng.uniform(0.85, 1.12));
    const r1 = r0 + Math.cos(a) * len * 0.55, y1 = y0 + Math.sin(a) * len * 0.55;
    strip(b, F, az, [[r0, y0, w * 0.8, 0, scaled(c, 0.8), 0.02], [r1, y1, w, 0.2, c, 0.55], [r1 + Math.cos(a2) * len * 0.45, y1 + Math.sin(a2) * len * 0.45, w * 0.12, 0.4, scaled(c, 1.08), 0.98]], BRACT, 2, 0);
  }
}

// The cone: a dome set with spines in a spiral. A bud is a flat disc. In bloom it swells into a dome, and
// when dry it closes under itself into a ball with longer spines. R: its radius with the spines.
function cone(b, P, S, rng, F, R, look) {
  const { open, age, dry, old, bald } = look, { at, A } = F, turn = rng.uniform(0, TAU), hot = rng.uniform(0.75, 1.1), tone = rng.uniform(0.88, 1.14);
  const spine = R * lerp(lerp(P.spine_share[0], P.spine_share[1], Math.max(open, age)), P.spine_share[2], dry), core = R - spine * lerp(0.6, 0.95, dry);
  const tall = (P.cone_height_in / (P.cone_diameter_in / 2)) * rng.uniform(0.88, 1.12), h = core * lerp(lerp(lerp(P.young_cone_height[0], P.young_cone_height[1], open), tall, age), 1.05, dry);
  const end = lerp(rad(98), rad(138), dry), lift = core * 0.55 * dry, cosEnd = Math.cos(end);
  // Colors by rank: 0 at the top, 1 at the rim. The orange starts all over the disc, and then stays at the top.
  const green = [rgb(P.bud_cone_color), rgb(P.bud_spine_color)], dryC = [mix(rgb(S.dry_cone_color), rgb(S.old_cone_color), old), scaled(mix(rgb(S.dry_spine_color), rgb(S.old_spine_color), old), tone)];
  const color = (rank, part) => {
    const live = part ? mix(scaled(rgb(P.spine_top_color), hot), rgb(P.spine_rim_color), Math.pow(rank, lerp(2.6, P.spine_fade_power, age))) : mix(rgb(P.cone_top_color), rgb(P.cone_rim_color), Math.pow(rank, 0.7));
    return mix(mix(green[part], live, ramp(0.15, 0.9, open)), dryC[part], dry);
  };
  const u = (PLAIN[0] + PLAIN[1]) / 2, sides = P.cone_sides, rings = P.cone_rings, first = b.count();
  b.vert(at.x + A.x * (lift + h), at.y + A.y * (lift + h), at.z + A.z * (lift + h), A.x, A.y, A.z, color(0, 0), u, 0.5);
  for (let j = 1; j <= rings; j++) {
    const th = (end * j) / rings, r = core * Math.sin(th), y = lift + h * Math.cos(th), c = color(j / rings, 0), ny = Math.cos(th), nr = Math.sin(th);
    for (let i = 0; i < sides; i++) {
      const [ox, oy, oz] = F.out(turn + (TAU * i) / sides);
      b.vert(at.x + ox * r + A.x * y, at.y + oy * r + A.y * y, at.z + oz * r + A.z * y, ox * nr + A.x * ny, oy * nr + A.y * ny, oz * nr + A.z * ny, c, u, 0.5);
    }
  }
  for (let i = 0; i < sides; i++) b.tri(first, first + 1 + i, first + 1 + ((i + 1) % sides));
  b.rows(first + 1, rings, sides, true);

  // Spines: pyramids with 3 sides, dark at the foot and bright at the tip.
  const n = P.spines, w = P.spine_width_in * look.size * lerp(1, 0.85, dry);
  for (let k = 0; k < n; k++) {
    const q1 = rng.next(), q2 = rng.next(), q3 = rng.next(), ct = lerp(1, cosEnd, (k + 0.5) / n), th = Math.acos(ct), rank = th / end, sn = Math.sin(th);
    if (q1 < bald * lerp(1.5, 0.3, rank)) continue;
    const [ox, oy, oz] = F.out(turn + k * GOLDEN), [sx, sy, sz] = F.out(turn + k * GOLDEN + Math.PI / 2);
    // d: the spine's direction. Live spines lean up; dry ones point straight out and a little astray.
    const up = ct * lerp(1.1, 1, dry) + 0.45 * (1 - dry), sd = (q2 - 0.5) * lerp(0.15, 0.5, dry), dl = 1 / Math.hypot(sn, up, sd), dx = (ox * sn + A.x * up + sx * sd) * dl, dy = (oy * sn + A.y * up + sy * sd) * dl, dz = (oz * sn + A.z * up + sz * sd) * dl;
    const r = core * sn * 0.97, y = lift + h * ct * 0.97, px = at.x + ox * r + A.x * y, py = at.y + oy * r + A.y * y, pz = at.z + oz * r + A.z * y, L = spine * lerp(0.8, 1.25, q3);
    // The other cross direction: d x s.
    const tx = dy * sz - dz * sy, ty = dz * sx - dx * sz, tz = dx * sy - dy * sx, tip = scaled(color(rank, 1), lerp(0.85, 1.15, q2)), foot = mix(color(rank, 0), tip, 0.35), f = b.count();
    for (let i = 0; i < 3; i++) {
      const a = (TAU * i) / 3, ca = Math.cos(a), sa = Math.sin(a), nx = sx * ca + tx * sa, ny = sy * ca + ty * sa, nz = sz * ca + tz * sa;
      b.vert(px + nx * w, py + ny * w, pz + nz * w, nx + dx * 0.6, ny + dy * 0.6, nz + dz * 0.6, foot, u, 0.5);
    }
    b.vert(px + dx * L, py + dy * L, pz + dz * L, dx, dy + 0.3, dz, tip, u, 0.5);
    b.tri(f, f + 1, f + 3); b.tri(f + 1, f + 2, f + 3); b.tri(f + 2, f, f + 3);
  }
}

// Rays: grooved strips from the rim. They start short, upright and green, then lengthen, color and droop.
// tint: { base, ray, tip }, the plant's own colors.
function rays(b, P, S, rng, F, R, look, tint) {
  const { open, age, wither, gone, size } = look, turn = rng.uniform(0, TAU), n = Math.round(rng.uniform(...P.rays));
  const headDroop = rng.uniform(...P.ray_droop_deg), headCurl = rng.uniform(...P.ray_curl_deg), headLen = rng.uniform(0.88, 1.1), hue = rng.uniform(-1, 1), k = P.ray_segments;
  if (open <= 0.03 || gone >= 1) return;
  const unripe = rgb(P.young_ray_color), opening = rgb(P.opening_ray_color), spent = rgb(S.faded_ray_color), own = (c) => mix(c, rgb(hue < 0 ? P.ray_colors[0] : P.ray_colors[2]), Math.abs(hue) * P.ray_head_vary);
  const colors = [tint.base, tint.ray, tint.tip].map(own), grown = lerp(0.12, 1, Math.pow(open, 1.8));
  for (let i = 0; i < n; i++) {
    const q = rng.uniform(-1, 1), q2 = rng.uniform(-1, 1), q3 = rng.uniform(-1, 1), drop = rng.next();
    if (drop < gone) continue;
    const az = turn + ((i + q * 0.25) * TAU) / n, len = P.ray_length_in * size * headLen * (1 + q2 * P.ray_length_vary) * grown * lerp(1, 0.75, wither), width = P.ray_width_in * size * (1 + q3 * 0.12) * lerp(0.5, 1, open) * lerp(1, 0.45, wither);
    const start = lerp(78, 12, ease(open)) - headDroop * ease(ramp(0.5, 1, open)) * lerp(0.55, 1, age) + q3 * P.ray_droop_vary - wither * (30 + 15 * q), curl = lerp(-10, headCurl * (1 + 0.4 * q2), ramp(0.4, 1, open)) + wither * 25;
    const shade = 1 + q * 0.07, tone = (c) => scaled(mix(mix(mix(unripe, opening, ramp(0.35, 0.7, open)), c, ramp(0.6, 1, open)), spent, wither * (0.8 + 0.2 * q2)), shade), rows = [];
    const [cBase, cMid, cTip] = colors.map(tone);
    let r = R * 0.72, y = -R * 0.03;
    for (let j = 0; j <= k; j++) {
      const s = j / k, a = Math.max(rad(-93), rad(start - curl * s));
      if (j) { r += (Math.cos(a) * len) / k; y += (Math.sin(a) * len) / k; }
      const wide = s < 0.55 ? lerp(P.ray_base_width, 1, ease(s / 0.55)) : lerp(1, P.ray_tip_width, Math.pow((s - 0.55) / 0.45, 2));
      rows.push([r, y, (width * wide) / 2, -Math.sin(a) * 0.9, s < 0.5 ? mix(cBase, cMid, s * 2) : mix(cMid, cTip, s * 2 - 1), 0.01 + 0.98 * s]);
    }
    strip(b, F, az, rows, RAY, 3, P.ray_cup);
  }
}

// One head at `at`, facing A. look (each 0..1 unless noted):
//   size    scale of the head
//   open    0 a closed bud, 1 rays spread
//   age     the rays droop further, and the disc swells into a dome
//   wither  the rays hang, shrink and dry; `gone`: the share of rays that have dropped
//   dry     the dome turns into a dark ball with long spines
//   old     weathered, almost black; `bald`: the share of spines that have dropped
function head(b, P, S, seed, at, A, look, tint) {
  const F = frame(at, A), R = (P.cone_diameter_in / 2) * look.size * lerp(lerp(0.72, 0.92, look.open), 1, Math.max(look.age, look.dry));
  bracts(b, P, S, makeRng(seed + 1), F, R, look);
  cone(b, P, S, makeRng(seed + 2), F, R, look);
  rays(b, P, S, makeRng(seed + 3), F, R, look, tint);
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lerp(lo, hi, 0.35), hi), R = bell(prng, spread.min, spread.max) / 2, hue = prng.next(), turned = prng.uniform(0, TAU), lush = prng.next(), purple = prng.next(), windward = prng.uniform(0, TAU);
  // Each plant has its own pink, from pale pink to rose-purple (ray_colors), and its own green.
  const ray = mix3(...P.ray_colors.map(rgb), hue), tint = { ray, base: mix(ray, rgb(P.ray_base_color), 0.3), tip: mix(ray, rgb(P.ray_tip_color), 0.4) };
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), deadL = rgb(S.dead_color), grayL = rgb(S.old_leaf_color), fallC = [rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2)];
  const leaves = builder(2500), stems = builder(2500), bloom = builder(12000), heads = [];

  const lg = st.leafGrow;
  // The flowers' own clock: -1 the stems start, 0 the first flower opens, 1 the last ones open, 2 the last rays
  // drop, 3 all heads are dry. Each stem runs on this clock with its own lag.
  const clock = st.dead ? 9 : st.head >= 2 ? st.head - 2 : st.stemGrow - 1;

  // ---- Basal leaves ----
  // old: last year's dead leaves, curled on the ground. decay: how far they have gone in spring.
  function basal(maturity, growth, turn, old, decay = 0) {
    const m = ramp(0.25, 1, maturity), n = Math.round(lerp(S.seedling_leaves, P.leaf_count, m)), size = lerp(S.young_leaf_size, 1, m) * lerp(0.85, 1.1, ramp(spread.min / 2, spread.max / 2, R));
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), rank = (i * 0.618034 + 0.31) % 1; // 0 in the middle, 1 at the edge.
      const phi = turned + i * GOLDEN + rng.uniform(-0.4, 0.4), r = R * P.crown_share * Math.sqrt(rank) * lerp(0.4, 1, m), len0 = rng.uniform(...P.leaf_length_in), wide = P.leaf_width_in * rng.uniform(0.8, 1.2) * Math.sqrt(size);
      const rise0 = lerp(P.leaf_rise_deg[1], P.leaf_rise_deg[0], rank) + rng.uniform(-10, 10), bend0 = rng.uniform(...P.leaf_bend_deg), roll = rng.uniform(-0.55, 0.55), swing = rng.uniform(-0.45, 0.45), shade = rng.uniform(0.82, 1.14), when = rng.next(), keep = rng.next(), pick = rng.next(), curl = rng.uniform(-1, 1);
      if (keep > S.dead_leaf_keep * (1 - decay) && (old || turn > 0.75 + 0.2 * when)) continue;
      const own = old ? 1 : clamp01(ease(growth) * 1.35 - 0.35 * when);
      if (own <= 0.02) continue;
      const color = old ? 1 : ramp(when * 0.45, when * 0.45 + 0.3, turn), wilt = old ? 1 : ramp(0.35 + when * 0.35, 0.65 + when * 0.35, turn);
      const live = mix(greenC, youngC, (1 - own) * 0.9 + 0.25 * when), tone = (k) => scaled(mix(mix(live, fallC[pick < 0.55 ? 0 : 1], color * k), mix(deadL, grayL, pick), wilt), shade);
      const len = len0 * size * lerp(0.3, 1, own) * lerp(1, S.dead_leaf_size, wilt);
      leaf(leaves, P, P.leaf_segments, BASAL, V(Math.cos(phi) * r, 0.1, Math.sin(phi) * r), phi, len, wide * lerp(0.35, 1, own) * lerp(1, 0.6, wilt),
        lerp(lerp(84, rise0, own), 28 + 24 * curl, wilt), lerp(bend0 * own, 60 + 90 * curl, wilt), roll * (1 + 2 * wilt), swing * (1 + 2.5 * wilt), tone(0.8), tone(1.2));
    }
  }

  // ---- Flowering stems ----
  // old: a dead stem, in December (this year's) or from January on (last year's). Both use the same values, so
  // nothing jumps on New Year's night. bloomYear: the flowering year that the stem is from.
  function stem(i, bloomYear, old, decay = 0) {
    const rng = makeRng(seed * 101 + i), yaw0 = rng.uniform(0, TAU), wild = rng.next(), lean0 = rng.uniform(...P.stem_lean_deg), bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), wave = rng.uniform(0, TAU), high = Math.sqrt(rng.next()), falls = rng.next(), shade = rng.uniform(0.88, 1.12);
    if (decay > 0.15 + 0.6 * falls) return; // The old stems break off one by one.
    // The first stem opens first and stands tall.
    const lag = i ? rng.uniform(...P.head_lag) : 0, x = old ? 9 : clock - lag, g = old ? 1 : ease(ramp(-1, 0.25, x)), dry = old ? 1 : st.fall;
    const full = Math.max(lo * 0.8, plantH * lerp(P.stem_height_share, 1, i ? high : 0.9)) * (bloomYear === 1 ? S.first_bloom_height : 1), h = full * 0.95 * g;
    if (h < 0.8) return;
    // Most stems lean a little to the plant's windward side. About one in five leans far out.
    const far = wild < P.far_lean_share ? P.far_lean_deg : 0, lean = rad(lean0 + far + dry * falls * falls * S.old_stem_lean_deg + 30 * decay * falls), yaw = i * GOLDEN + yaw0 * 0.3 + seed, out = yawDir(yaw), side = V(-out.z, 0, out.x);
    const r = R * P.crown_share * 0.7 * Math.sqrt((i + 0.4) / P.stems), k = P.stem_segments, pts = [V(out.x * r, 0, out.z * r)], drift = rad(P.windward_deg);
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * (1.5 - s) + rad(P.stem_bend_deg) * bend * (s - 0.35), v = (sway * P.stem_sway_in * Math.cos(wave + s * 5)) / full; // Stems lean out low down, then bend in or out.
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (v * h) / k).addScaledVector(yawDir(windward), (Math.sin(drift) * s * h) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    const live = mix(rgb(P.stem_color_top), rgb(P.stem_color_top_2), purple), deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), falls), cb = scaled(mix(rgb(P.stem_color_base), deadC, dry), shade), ct = scaled(mix(live, deadC, dry), shade), w = (P.stem_width_in / 2) * lerp(0.6, 1, ramp(4, 14, h));
    // The stem is a little thicker under the head.
    tube(stems, pts, pts.map((_, j) => w * (j === k ? 1.35 : lerp(1.15, 0.85, j / k))), pts.map((_, j) => mix(cb, ct, j / k)), P.stem_sides);
    stemHairs(bloom, P, pts, w * 0.85, mix(rgb(P.stem_hair_color), ct, 0.65 * dry));

    // A few leaves on the lower part of the stem. They get smaller toward the top.
    for (let j = 0; j < P.stem_leaves; j++) {
      const lr = makeRng(seed * 307 + i * 31 + j), u = (j + lr.uniform(0.2, 0.8)) / P.stem_leaves, f = lerp(...P.stem_leaf_height, u), phi = yaw + j * 2.4 + lr.uniform(-0.5, 0.5);
      const len0 = lr.uniform(...P.leaf_length_in) * lerp(P.stem_leaf_size[0], P.stem_leaf_size[1], u), rise0 = lr.uniform(40, 72), bend0 = lr.uniform(...P.leaf_bend_deg) * 0.7, roll = lr.uniform(-0.4, 0.4), shadeL = lr.uniform(0.84, 1.12), when = lr.next(), keep = lr.next(), curl = lr.uniform(0.5, 1.2);
      const own = old ? 1 : clamp01(0.35 + g * 1.1 - 0.4 * u), turn = old ? 1 : ramp(when * 0.4, when * 0.4 + 0.25, st.fall), brown = old ? 1 : ramp(0.3 + when * 0.3, 0.6 + when * 0.3, st.fall);
      if (keep > S.dead_leaf_keep * (1 - decay) && brown > 0.95) continue;
      const c = scaled(mix(mix(mix(greenC, youngC, 0.2 + 0.3 * u), fallC[when < 0.5 ? 0 : 1], turn), grayL, brown), shadeL);
      leaf(leaves, P, P.stem_leaf_segments, STEM, along(pts, f)[0], phi, len0 * own * lerp(1, 0.65, brown), P.leaf_width_in * 0.8 * lerp(1, 0.65, u) * lerp(0.4, 1, own) * lerp(1, 0.55, brown), lerp(lerp(82, rise0, own), -20 - 40 * curl, brown), lerp(bend0 * own, 80 * curl - 110, brown), roll * (1 + 2 * brown), curl * brown, c, mix(c, old ? grayL : youngC, 0.15));
    }

    // The head. It follows the stem's end, with its own tilt.
    const hr = makeRng(seed * 601 + i), size0 = hr.uniform(...P.head_size), tilt = rad(P.head_tilt_deg), jx = hr.uniform(-1, 1), jz = hr.uniform(-1, 1), life = P.flower_life * hr.uniform(0.85, 1.15), kept = hr.next(), bud = ramp(-0.85, -0.2, x);
    if (bud <= 0 || kept < decay * 0.6) return;
    const [end, dir] = along(pts, 1), A = dir.clone().multiplyScalar(0.75).addScaledVector(UP, 0.35);
    A.x += jx * Math.sin(tilt); A.z += jz * Math.sin(tilt); A.normalize();
    const look = old ? { open: 1, age: 1, wither: 1, gone: 1, dry: 1, old: 1, bald: decay * 0.7 }
      : { open: ramp(-0.22, 0.16, x), age: ramp(0.1, life, x), wither: ramp(life - 0.12, life + 0.15, x), gone: ramp(life, life + 0.35, x), dry: ramp(life + 0.05, life + 0.7, x), old: st.fall, bald: 0 };
    look.size = size0 * lerp(0.4, 1, ease(bud));
    head(bloom, P, S, seed * 7919 + i * 97, end, A, look, tint);
    heads.push({ p: end.clone().addScaledVector(A, P.cone_height_in * 0.3), score: end.z * 0.9 + end.x * 0.5 + look.open * (1 - look.wither) * 30 + A.z * 8 });
  }

  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20, last = step(st.lastMaturity);
  const count = (year) => stemCount(S.first_bloom_stems, P.stems, year);
  if (lg > 0) {
    basal(step(st.maturity), lg, st.fall, !!st.dead);
    if (st.blooms) for (let i = 0; i < count(st.bloomYear); i++) stem(i, st.bloomYear, !!st.dead);
  } else if (st.dead) basal(last, 1, 1, true);
  if (st.oldLeaves) basal(last, 1, 1, true, st.oldDecay);
  if (st.oldStems) for (let i = 0; i < count(st.oldBloomYear); i++) stem(i, st.oldBloomYear, true, st.oldDecay);

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
