// Ratibida pinnata (gray-headed coneflower): a tall, slim, open plant. Low leaves, cut into narrow lobes,
// make a loose green base. Thin stems rise high over it, sway, and fork near the top into long, bare
// stalks with one head each: soft yellow rays that hang straight down like a skirt under a tall, oblong
// cone. The cone is gray-green, and turns brown from the bottom up. In winter gray cones stand on thin
// stems, and wear away to a bare core.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// The builder, the light code and the flowers' clock come from echinacea-purpurea.js, which does not
// export them. Color comes from vertex colors, so every stage of every plant shares the same 3 materials:
// leaves, stems, and "bloom" (heads).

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

// A texture from a canvas whose clear pixels take the color `fill`, so that a cut edge has no dark fringe.
function cutTexture(g, W, H, fill) {
  const { data } = g.getImageData(0, 0, W, H);
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 128) { data[i] = data[i + 1] = data[i + 2] = fill; }
  const t = new THREE.DataTexture(new Uint8Array(data), W, H, THREE.RGBAFormat);
  t.flipY = true;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Lobe texture: a pale midrib, a few side veins, and small teeth cut out of both edges. One strip is one
// lobe of a leaf. Light gray, so the vertex color sets the real color. The tip is up.
function leafTexture() {
  const W = 64, H = 256, c = document.createElement('canvas'), rng = makeRng(29);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#cccccc'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '90,90,90'},0.07)`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(3, 9), rng.uniform(4, 14)); }
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const y = H * (0.94 - i * 0.12);
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + s * 18, y - 14, W / 2 + s * 28, y - 40); g.stroke();
  }
  g.fillStyle = 'rgba(80,80,80,0.35)'; g.fillRect(W / 2 - 4, 0, 8, H);
  g.fillStyle = '#f4f4f4'; g.fillRect(W / 2 - 2, 0, 4, H);
  g.globalCompositeOperation = 'destination-out';
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { // Each tooth points to the tip.
    const y = H * (0.66 - i * 0.13), x = W / 2 + s * (W / 2 + 1);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - s * 8, y - 22); g.lineTo(x, y - 25); g.fill();
  }
  return cutTexture(g, W, H, 204);
}

// The bloom atlas, 256 x 256, in columns of u. Canvas y is v (v = 0 is the top row of the canvas).
// * RAY: one ray: two grooves, darker edges, and two notches at the tip (v = 1).
// * CONE: rows of small pointed scales in a spiral pattern. It goes once around the cone.
// * PLAIN: white, for the bracts.
const RAY = [0, 0.25], CONE = [0.25, 0.75], PLAIN = [0.75, 1];
const INSET = 0.012; // Keeps the smaller mip levels of one column out of the next.
function bloomAtlas() {
  const W = 256, H = 256, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  column(RAY, (x0, w) => {
    const band = g.createLinearGradient(x0, 0, x0 + w, 0);
    for (const [at, v] of [[0, 222], [0.12, 244], [0.3, 254], [0.36, 214], [0.42, 252], [0.58, 252], [0.64, 214], [0.7, 254], [0.88, 244], [1, 222]]) band.addColorStop(at, gray(v));
    g.fillStyle = band; g.fillRect(x0, 0, w, H);
    g.globalCompositeOperation = 'destination-out';
    for (const at of [0.35, 0.67]) { g.beginPath(); g.moveTo(x0 + w * (at - 0.08), H); g.lineTo(x0 + w * at, H - 16); g.lineTo(x0 + w * (at + 0.08), H); g.fill(); }
  });
  column(CONE, (x0, w) => {
    g.fillStyle = gray(165); g.fillRect(x0, 0, w, H);
    const n = 14, dx = w / n, dy = H / 22;
    for (let j = 0; j < 23; j++) for (let i = -1; i <= n; i++) {
      const x = x0 + (i + (j % 2 ? 0.5 : 0)) * dx + dx / 2, y = j * dy, v = rng.uniform(205, 255);
      g.fillStyle = gray(v); g.beginPath(); g.ellipse(x, y, dx * 0.4, dy * 0.42, 0, 0, TAU); g.fill();
      g.fillStyle = gray(v * 0.84); g.beginPath(); g.ellipse(x, y + dy * 0.18, dx * 0.2, dy * 0.16, 0, 0, TAU); g.fill();
    }
  });
  column(PLAIN, (x0, w) => { g.fillStyle = '#ffffff'; g.fillRect(x0, 0, w, H); });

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

// Leaves: opaque strips. The normals lean up (see leaf), so both faces of a leaf use the same one.
// The teeth are cut out by the texture's alpha. The underside is a little paler.
function leafMaterial(P) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: P.leaf_roughness });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.06, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  const key = `ratibida-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Heads. Artistic license: the rays and the cone get extra light (P.bloom_glow), so the
// yellow stays clear on rays that hang down, away from the sun:
// * ray_through: the sun behind the ray. ray_wrap: the sun from any side. ray_sky, cone_sky: sky light.
// Rays and bracts have a hard edge.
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
  float isCone = step( ${f3(CONE[0])}, u ) * ( 1.0 - step( ${f3(CONE[1])}, u ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 32 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = smoothstep( 0.3, 0.6, diffuseColor.a );
  if ( diffuseColor.a < 0.04 ) discard;`)
      // Both faces use the builder's normals.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isRay * ( ${f3(G.ray_through)} * behind * behind + ${f3(G.ray_wrap)} )`, '1.0', `isRay * ${f3(G.ray_sky)} + isCone * ${f3(G.cone_sky)}`));
  };
  const key = `ratibida-bloom|${[G.ray_through, G.ray_wrap, G.ray_sky, G.cone_sky].map(f3).join(',')}`;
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

// ---- Leaves ----

// A lobe: widest above its foot, with a long point.
const LOBE = (s) => (s < 0.4 ? lerp(0.3, 1, ease(s / 0.4)) : Math.pow(1 - (s - 0.4) / 0.6, 0.8) + 0.03);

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

// A deeply cut leaf: a stalk with pairs of narrow lobes, and one lobe at the tip. Each lobe is a folded
// strip that droops in its own way, so the leaf shows from the side. pairs: how many pairs of lobes.
// stalk: the share of the length before the first pair. L: { len, width, rise, bend, roll, swing } (degrees, radians).
function cutLeaf(b, P, rng, base, phi, pairs, stalk, L, c0, c1, k) {
  const n = 4, pts = [base.clone()], first = b.count(), axis = L.len * (1 - P.lobe_tip_share), w = P.leaf_stalk_in / 2;
  const at = (s) => [rad(L.rise - L.bend * 0.55 * s * s), phi + L.swing * s];
  for (let j = 0; j <= n; j++) {
    const s = j / n, [e, yaw] = at(s), p = pts[j], sp = Math.sin(yaw), cp = Math.cos(yaw), c = mix(c0, c1, s);
    for (const o of [-1, 1]) b.vert(p.x - sp * o * w, Math.max(0.05, p.y), p.z + cp * o * w, -cp * Math.sin(e), 1, -sp * Math.sin(e), scaled(c, 1.1), 0.5, 0.2 + 0.1 * s);
    if (j < n) pts.push(V(p.x + (Math.cos(e) * cp * axis) / n, Math.max(0.1, p.y + (Math.sin(e) * axis) / n), p.z + (Math.cos(e) * sp * axis) / n));
  }
  b.rows(first, n + 1, 2);
  for (let i = 0; i < pairs; i++) {
    const s = lerp(stalk, 0.93, pairs > 1 ? i / (pairs - 1) : 0.6), [p] = along(pts, s), [e, yaw] = at(s), big = Math.sin(Math.PI * lerp(0.32, 0.72, pairs > 1 ? i / (pairs - 1) : 0.5));
    for (const side of [-1, 1]) {
      const q = rng.uniform(-1, 1), a = rad(lerp(P.lobe_angle_deg[1], P.lobe_angle_deg[0], s) + q * 9);
      leaf(b, P, k, LOBE, p, yaw + side * a, L.len * P.lobe_share * big * (1 + 0.15 * q), L.width, (e * 180) / Math.PI * 0.75 + 8 + q * 8, L.bend * 0.75, L.roll + side * 0.25, side * -0.25, scaled(c0, 0.92 + 0.08 * q), c1);
    }
  }
  const [tip] = along(pts, 1), [e, yaw] = at(1);
  leaf(b, P, k, LOBE, tip.clone().lerp(pts[n - 1], 0.25), yaw, L.len * (P.lobe_tip_share + 0.08), L.width * 1.15, (e * 180) / Math.PI, L.bend * 0.7, L.roll, 0, c0, c1);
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

// Bracts: short green points under the head, which bend down. They dry to a ragged collar.
function bracts(b, P, S, rng, F, R, look) {
  const turn = rng.uniform(0, TAU), green = mix(rgb(P.bract_color), rgb(S.dry_cone_color), look.dry);
  for (let i = 0; i < P.bracts; i++) {
    const az = turn + (i * TAU) / P.bracts, len = P.bract_length_in * look.size * rng.uniform(0.7, 1.2) * lerp(1, 0.6, look.dry), a = rad(lerp(35, -45, look.open) + rng.uniform(-14, 14)), c = scaled(green, rng.uniform(0.85, 1.12)), r0 = R * 0.35;
    strip(b, F, az, [[r0, 0.02, 0.055 * look.size, 0, c, 0.1], [r0 + Math.cos(a) * len, Math.sin(a) * len, 0.02, 0.4, c, 0.9]], PLAIN, 2, 0);
  }
}

// The cone: a tall oval with painted scales. A bud is a small green button. The dark, open florets climb from the
// foot to the top (look.age), and a dry cone is all brown. worn: the scales fall, first at the top or on one side,
// until a thin core is left.
function cone(b, P, S, rng, F, R, look) {
  const { open, age, dry, old, worn } = look, { at, A } = F, turn = rng.uniform(0, TAU), tone = rng.uniform(0.88, 1.12), tan = rng.next(), lop = rng.uniform(-0.6, 0.6), sides = P.cone_sides, rings = P.cone_rings, first = b.count();
  const H = P.cone_height_in * look.size * lerp(lerp(P.young_cone_height, 0.85, open), 1, Math.max(age, dry)) * rng.uniform(0.88, 1.14), end = rad(158);
  const top = mix(mix(rgb(P.bud_cone_color), rgb(P.cone_color), open), rgb(P.cone_color_2), ramp(0.35, 0.9, age) * (0.4 + 0.6 * tan)), ripe = rgb(P.cone_ripe_color), dead = mix(rgb(S.dry_cone_color), rgb(S.old_cone_color), old), core = rgb(S.core_color);
  const front = 1.12 - 1.25 * age;
  for (let j = 0; j <= rings; j++) {
    const f = j / rings, th = lerp(0.02, end, f), y = (H * (1 - Math.cos(th))) / (1 - Math.cos(end)), rank = y / H, ct = Math.cos(th), base = R * Math.pow(Math.max(0, Math.sin(th)), 0.75);
    for (let i = 0; i <= sides; i++) {
      const az = turn + (TAU * (i % sides)) / sides, [ox, oy, oz] = F.out(az);
      const gone = ramp(rank * 0.75, rank * 0.75 + 0.2, worn * 1.25 + (worn > 0.02 ? lop * 0.35 * Math.cos((TAU * i) / sides) : 0)), r = lerp(base, Math.min(base, R * 0.3), gone), h = H - y;
      const c = scaled(mix(mix(mix(top, ripe, ramp(front - 0.1, front + 0.1, rank)), dead, dry), core, gone), tone * lerp(1, 0.8, rank * 0.6)), n = Math.sin(th);
      b.vert(at.x + ox * r + A.x * h, at.y + oy * r + A.y * h, at.z + oz * r + A.z * h, ox * n + A.x * ct, oy * n + A.y * ct + 0.15, oz * n + A.z * ct, c, lerp(CONE[0] + INSET, CONE[1] - INSET, i / sides), 0.02 + 0.96 * f);
    }
  }
  b.rows(first, rings + 1, sides + 1);
}

// Rays: soft strips from the foot of the cone. They start short, green and level, then grow, turn yellow and
// hang straight down around the stem, like a skirt.
function rays(b, P, S, rng, F, R, look, tint) {
  const { open, wither, gone, size } = look, turn = rng.uniform(0, TAU), n = Math.round(rng.uniform(...P.rays)), headLen = rng.uniform(0.86, 1.12), flare = rng.uniform(...P.ray_hang_deg), k = P.ray_segments;
  if (open <= 0.03 || gone >= 1) return;
  const unripe = rgb(P.young_ray_color), spent = rgb(S.faded_ray_color), hang = ease(ramp(0.45, 1, open));
  for (let i = 0; i < n; i++) {
    const q = rng.uniform(-1, 1), q2 = rng.uniform(-1, 1), q3 = rng.uniform(-1, 1), drop = rng.next(), stray = rng.next() < P.ray_stray_share ? 28 : 0;
    if (drop < gone) continue;
    const az = turn + ((i + q * 0.22) * TAU) / n, len = P.ray_length_in * size * headLen * (1 + q2 * P.ray_length_vary) * lerp(0.2, 1, Math.pow(open, 1.5)) * lerp(1, 0.75, wither), width = P.ray_width_in * size * (1 + q3 * 0.12) * lerp(0.4, 1, open) * lerp(1, 0.5, wither);
    const a0 = lerp(lerp(60, 8, ramp(0, 0.4, open)), -28, hang) + q3 * 8, a1 = lerp(-6, flare + stray * (1 - wither), hang) + q2 * 7;
    const shade = 1 + q * 0.06, tone = (c) => scaled(mix(mix(unripe, c, ramp(0.35, 0.8, open)), spent, wither * (0.8 + 0.2 * q2)), shade), cBase = tone(tint.base), cMid = tone(tint.ray), cTip = tone(tint.tip), rows = [];
    let r = R * 0.6, y = R * 0.1;
    for (let j = 0; j <= k; j++) {
      const s = j / k, a = rad(lerp(a0, a1, ease(Math.min(1, s / 0.6))) - wither * 6);
      if (j) { r = Math.max(R * 0.25, r + (Math.cos(a) * len) / k); y += (Math.sin(a) * len) / k; }
      const wide = s < 0.5 ? lerp(P.ray_base_width, 1, ease(s / 0.5)) : lerp(1, P.ray_tip_width, Math.pow((s - 0.5) / 0.5, 2));
      rows.push([r, y, (width * wide) / 2, 0.75, s < 0.5 ? mix(cBase, cMid, s * 2) : mix(cMid, cTip, s * 2 - 1), 0.01 + 0.98 * s]);
    }
    strip(b, F, az, rows, RAY, 3, P.ray_cup);
  }
}

// One head at `at`, facing A. look (each 0..1 unless noted):
//   size    scale of the head
//   open    0 a closed bud, 0.5 short green rays spread level, 1 long rays hang down
//   age     the dark florets climb the cone
//   wither  the rays shrink and dry; `gone`: the share of rays that have dropped
//   dry     the cone is brown; `old`: gray and weathered; `worn`: the scales have fallen
function head(b, P, S, seed, at, A, look, tint) {
  const F = frame(at, A), R = (P.cone_diameter_in / 2) * look.size * lerp(0.8, 1, Math.max(look.open, look.dry));
  bracts(b, P, S, makeRng(seed + 1), F, R, look);
  cone(b, P, S, makeRng(seed + 2), F, R, look);
  rays(b, P, S, makeRng(seed + 3), F, R, look, tint);
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winter: 0, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max], spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5), plantH = bell(prng, lo, hi), R = bell(prng, spread.min, spread.max) / 2, hue = prng.next(), turned = prng.uniform(0, TAU), lush = prng.next(), windward = prng.uniform(0, TAU), blow = prng.uniform(...P.windward_deg);
  const ray = mix(rgb(P.ray_colors[0]), rgb(P.ray_colors[1]), hue), tint = { ray, base: mix(ray, rgb(P.ray_base_color), 0.4), tip: mix(ray, rgb(P.ray_tip_color), 0.4) };
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), deadL = rgb(S.dead_color), grayL = rgb(S.old_leaf_color), curledL = rgb(S.dead_stem_leaf_color), fallC = [rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), rgb(S.fall_leaf_color_3)], fallStem = rgb(S.fall_stem_leaf_color);
  const leaves = builder(6000), stems = builder(2500), bloom = builder(9000), heads = [];

  const lg = st.leafGrow;
  // The flowers' own clock: -1 the stems start, 0 the first flower opens, 1 the last ones open, 2 the last rays
  // drop, 3 all heads are dry. Each stem runs on this clock with its own lag.
  const clock = st.dead ? 9 : st.head >= 2 ? st.head - 2 : st.stemGrow - 1;

  // ---- Basal leaves ----
  // old: last year's dead leaves, curled on the ground. decay: how far they have gone in spring.
  function basal(maturity, growth, turn, old, decay = 0) {
    const m = ramp(0.25, 1, maturity), n = Math.round(lerp(S.seedling_leaves, P.leaf_count, m)), size = lerp(S.young_leaf_size, 1, m) * lerp(0.9, 1.08, ramp(spread.min / 2, spread.max / 2, R));
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), rank = (i * 0.618034 + 0.31) % 1; // 0 in the middle, 1 at the edge.
      const phi = turned + i * GOLDEN + rng.uniform(-0.4, 0.4), r = R * P.crown_share * Math.sqrt(rank) * lerp(0.4, 1, m), len0 = rng.uniform(...P.leaf_length_in), wide = P.lobe_width_in * rng.uniform(0.8, 1.2) * Math.sqrt(size);
      const rise0 = lerp(P.leaf_rise_deg[1], P.leaf_rise_deg[0], rank) + rng.uniform(-10, 10), bend0 = rng.uniform(...P.leaf_bend_deg), roll = rng.uniform(-0.4, 0.4), swing = rng.uniform(-0.45, 0.45), shade = rng.uniform(0.82, 1.14), when = rng.next(), keep = rng.next(), pick = rng.next(), curl = rng.uniform(-1, 1);
      if (keep > S.dead_leaf_keep * (1 - decay) && (old || turn > 0.75 + 0.2 * when)) continue;
      const own = old ? 1 : clamp01(ease(growth) * 1.35 - 0.35 * when);
      if (own <= 0.02) continue;
      const color = old ? 1 : ramp(when * 0.45, when * 0.45 + 0.3, turn), wilt = old ? 1 : ramp(0.35 + when * 0.35, 0.65 + when * 0.35, turn);
      const live = mix(greenC, youngC, (1 - own) * 0.9 + 0.25 * when), tone = (k) => scaled(mix(mix(live, fallC[pick < 0.45 ? 0 : pick < 0.75 ? 1 : 2], color * k * 0.85), mix(deadL, grayL, pick), wilt), shade);
      cutLeaf(leaves, P, rng, V(Math.cos(phi) * r, 0.1, Math.sin(phi) * r), phi, m < 0.4 ? 1 : rank < 0.35 ? 3 : 2, 0.52, {
        len: len0 * size * lerp(0.3, 1, own) * lerp(1, S.dead_leaf_size, wilt), width: wide * lerp(0.35, 1, own) * lerp(1, 0.55, wilt),
        rise: lerp(lerp(86, rise0, own), 14 + 12 * curl, wilt), bend: lerp(bend0 * own, 40 + 60 * curl, wilt), roll: roll * (1 + 2 * wilt), swing: swing * (1 + 2 * wilt) }, tone(0.85), tone(1.15), wilt > 0.6 ? 2 : P.lobe_segments);
    }
  }

  // One head at the end of a stem or a branch. x: the clock less this head's lag. scale: its share of full size.
  function headAt(id, end, dir, x, scale, old, decay, wear) {
    const hr = makeRng(seed * 601 + id), size0 = hr.uniform(...P.head_size) * scale, tilt = rad(P.head_tilt_deg), jx = hr.uniform(-1, 1), jz = hr.uniform(-1, 1), life = P.flower_life * hr.uniform(0.85, 1.15), kept = hr.next(), frail = hr.next(), bud = ramp(-0.85, -0.2, x);
    if (bud <= 0 || kept < decay * 0.6) return;
    const A = dir.clone().multiplyScalar(0.6).addScaledVector(UP, 0.5);
    A.x += jx * Math.sin(tilt); A.z += jz * Math.sin(tilt); A.normalize();
    const look = old ? { open: 1, age: 1, wither: 1, gone: 1, dry: 1, old: 1, worn: clamp01(S.winter_wear_cone * wear * (0.3 + 1.1 * frail) + decay * 0.5) }
      : { open: ramp(-0.3, 0.1, x), age: ramp(-0.02, life, x), wither: ramp(life - 0.08, life + 0.15, x), gone: ramp(life, life + 0.35, x), dry: ramp(life + 0.05, life + 0.5, x), old: st.fall, worn: 0 };
    look.size = size0 * lerp(0.4, 1, ease(bud));
    head(bloom, P, S, seed * 7919 + id * 97, end, A, look, tint);
    heads.push({ p: end.clone(), score: end.z * 0.9 + end.x * 0.5 + look.open * (1 - look.wither) * 30 + end.y * 0.2 });
  }

  // ---- Flowering stems ----
  // old: a dead stem, in December (this year's) or from January on (last year's). Both use the same values, so
  // nothing jumps on New Year's night. bloomYear: the flowering year that the stem is from. wear: st.winter.
  function stem(i, bloomYear, old, decay = 0) {
    const rng = makeRng(seed * 101 + i), wear = old ? st.winter : 0, yaw0 = rng.uniform(-0.5, 0.5), wild = rng.next(), lean0 = rng.uniform(...P.stem_lean_deg), bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), wave = rng.uniform(0, TAU), high = Math.sqrt(rng.next()), falls = rng.next(), shade = rng.uniform(0.88, 1.12);
    if (decay > 0.15 + 0.6 * falls) return; // The old stems break off one by one.
    // The first stem opens first and stands tall.
    const lag = i ? rng.uniform(...P.stem_lag) : 0, x = old ? 9 : clock - lag, g = old ? 1 : ease(ramp(-1, 0.15, x)), dry = old ? 1 : st.fall;
    const full = Math.max(lo * 0.8, plantH * lerp(P.stem_height_share, 1, i ? high : 0.95)) * (bloomYear === 1 ? S.first_bloom_height : 1) - P.cone_height_in, h = full * g;
    if (h < 0.8) return;
    // Most stems lean a little to the plant's windward side. About one in five leans far out.
    const far = wild < P.far_lean_share ? P.far_lean_deg : 0, lean = rad(lean0 + far + (dry * 0.4 + wear * 0.6) * falls * falls * S.old_stem_lean_deg + 15 * decay * falls), yaw = turned + i * GOLDEN + yaw0, out = yawDir(yaw), side = V(-out.z, 0, out.x);
    const r = R * P.crown_share * Math.sqrt((i + 0.4) / P.stems), k = P.stem_segments, pts = [V(out.x * r, 0, out.z * r)], drift = rad(blow);
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * (1.4 - 0.8 * s) + rad(P.stem_bend_deg) * bend * (s - 0.4), v = (sway * P.stem_sway_in * Math.cos(wave + s * 5)) / full; // Stems lean out low down, then bend in or out.
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (v * h) / k).addScaledVector(yawDir(windward), (Math.sin(drift) * s * h) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), falls), cb = scaled(mix(rgb(P.stem_color_base), deadC, dry), shade), ct = scaled(mix(rgb(P.stem_color_top), deadC, dry), shade), w = (P.stem_width_in / 2) * lerp(0.6, 1, ramp(4, 14, h));
    tube(stems, pts, pts.map((_, j) => w * lerp(1.2, 0.62, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), P.stem_sides);

    // One leaf at `at`. u: 0 for the lowest leaves, 1 for the top ones. They get smaller, with fewer lobes.
    const leafAt = (lr, at, phi, u, grown) => {
      const len0 = lr.uniform(...P.stem_leaf_length_in) * lerp(...P.stem_leaf_size, u), rise0 = lr.uniform(...P.stem_leaf_rise_deg), bend0 = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.4, 0.4), swing = lr.uniform(-0.35, 0.35), shadeL = lr.uniform(0.82, 1.14), when = lr.next(), keep = lr.next(), curl = lr.uniform(0.5, 1.2);
      const own = old ? 1 : grown, turn = old ? 1 : ramp(when * 0.4, when * 0.4 + 0.3, st.fall), brown = old ? 1 : ramp(0.25 + when * 0.35, 0.6 + when * 0.35, st.fall);
      if (own < 0.04 || (keep > S.dead_leaf_keep * (1 - 0.6 * wear) * (1 - decay) && brown > 0.95)) return;
      const c = scaled(mix(mix(mix(greenC, youngC, 0.3 * u + 0.6 * (1 - own)), fallStem, turn * (0.5 + 0.4 * when)), curledL, brown), shadeL);
      const L = { len: len0 * lerp(0.15, 1, own) * lerp(1, 0.65, brown), width: P.lobe_width_in * lerp(0.95, 0.75, u) * lerp(0.25, 1, own) * lerp(1, 0.45, brown), rise: lerp(lerp(82, rise0, own), -20 - 40 * curl, brown), bend: lerp(bend0 * own, 70 * curl - 90, brown), roll: roll * (1 + 2 * brown), swing: swing + curl * brown };
      const c0 = scaled(c, 0.9), c1 = scaled(c, 1.1);
      if (u > 0.82) leaf(leaves, P, P.lobe_segments, LOBE, at, phi, L.len * 0.8, L.width, L.rise, L.bend, L.roll, L.swing, c0, c1);
      else cutLeaf(leaves, P, lr, at, phi, u < 0.45 ? 2 : 1, 0.35, L, c0, c1, 2);
    };
    for (let j = 0; j < P.stem_leaves; j++) {
      const lr = makeRng(seed * 307 + i * 31 + j), u = (j + lr.uniform(0.2, 0.8)) / P.stem_leaves;
      leafAt(lr, along(pts, lerp(...P.stem_leaf_height, u))[0], yaw + j * GOLDEN + lr.uniform(-0.4, 0.4), u, clamp01(0.3 + g * 1.2 - 0.5 * u));
    }
    const [end, dir] = along(pts, 1);
    headAt(i * 8, end, dir, x, 1, old, decay, wear);

    // Branches: long, bare stalks from the upper leaf nodes. Each carries one head, and they end at different heights.
    const nb = Math.min(bloomYear + 1, Math.round(rng.uniform(...P.branches)));
    for (let q = 0; q < nb; q++) {
      const br = makeRng(seed * 701 + i * 11 + q), f = lerp(...P.branch_height, (q + br.next()) / nb), phi = yaw + 1.4 + q * 2.4 + br.uniform(-0.6, 0.6), y = x - br.uniform(...P.branch_lag) * (1 - lag), goal = full * br.uniform(...P.branch_top_share), ang = rad(br.uniform(...P.branch_angle_deg)), scale = br.uniform(...P.branch_head_size), arc = br.uniform(-1, 1);
      const grow = old ? 1 : ease(ramp(-0.75, 0.1, y));
      if (grow <= 0.02) continue;
      const [from, d] = along(pts, f), L = Math.max(5, goal - full * f) * lerp(0.06, 1, grow), o = yawDir(phi), bp = [from], kb = P.branch_segments;
      for (let j = 1; j <= kb; j++) {
        const s = (j - 0.5) / kb, a = ang * lerp(1.5, 0.35, s) + 0.18 * arc * s, v = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(o, Math.sin(a));
        bp.push(bp[j - 1].clone().addScaledVector(v, L / kb));
      }
      tube(stems, bp, bp.map((_, j) => w * lerp(0.75, 0.55, j / kb)), bp.map((_, j) => mix(mix(cb, ct, f), ct, j / kb)), 3);
      leafAt(makeRng(seed * 811 + i * 11 + q), from, phi, 0.9, clamp01(0.3 + g));
      const [tip, tipDir] = along(bp, 1);
      headAt(i * 8 + q + 1, tip, tipDir, y, scale, old, decay, wear);
    }
  }

  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20, last = step(st.lastMaturity);
  const count = (year) => stemCount(S.first_bloom_stems, P.stems, year);
  if (lg > 0) {
    basal(step(st.maturity), lg, ramp(S.basal_fall_start, 1, st.fall), !!st.dead); // The low leaves stay green after the stems turn brown.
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
