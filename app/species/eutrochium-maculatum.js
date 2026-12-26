// Eutrochium maculatum (spotted Joe-Pye weed): the giant of the garden. A clump of thick, upright, purple
// stems with whorls of 4 or 5 large, toothed leaves in regular tiers. Each stem ends in a broad, flat to
// slightly domed, fuzzy cluster of dusty mauve-pink flowers, with smaller clusters under it. The flowers
// fade to tan-pink fluff. In winter tall, bare stems stand with forked, flat tops and a few curled leaves.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// A cluster is a set of forked branches with puffs at their ends. A puff is one card of 4 triangles with a
// raised middle and a painted picture: buds, open flowers with pale threads, fluff, or dry cups. One large, darker
// card under each cluster closes its gaps. The leaves, the builder and the light code come from
// echinacea-purpurea.js, which does not export them.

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

// Leaf texture: a pale midrib, side veins that arch toward the tip, and coarse teeth cut out of both edges.
// The strip's shape makes the outline. Light gray, so the vertex color sets the real color. The tip is up.
function leafTexture() {
  const W = 128, H = 256, c = document.createElement('canvas'), rng = makeRng(47);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#c6c6c6'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '90,90,90'},0.07)`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(4, 14), rng.uniform(4, 14)); }
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const y = H * (0.9 - i * 0.14);
    g.strokeStyle = 'rgba(70,70,70,0.4)'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(W / 2, y + 4); g.quadraticCurveTo(W / 2 + s * 42, y - 12, W / 2 + s * 56, y - 56); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + s * 42, y - 16, W / 2 + s * 56, y - 60); g.stroke();
  }
  g.fillStyle = '#f2f2f2'; g.fillRect(W / 2 - 3, 0, 6, H);
  g.globalCompositeOperation = 'destination-out';
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { // Each tooth points to the tip.
    const y = H * (0.68 - i * 0.075), x = W / 2 + s * (W / 2 + 1);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - s * 13, y - 15); g.lineTo(x, y - 17); g.fill();
  }
  return cutTexture(g, W, H, 198);
}

// The atlas, 1024 x 256: four square pictures, side by side. All paint is gray, and the vertex color sets the color.
// * BUD: round groups of small buds. * OPEN: dark flower tubes with long, pale threads that stick out.
// * FLUFF: a soft tuft of seed hairs. * DRY: thin forked stalks with small, empty cups.
const BUD = [0, 0.25], OPEN = [0.25, 0.5], FLUFF = [0.5, 0.75], DRY = [0.75, 1];
const INSET = 0.004;
function bloomAtlas() {
  const W = 1024, H = 256, c = document.createElement('canvas'), rng = makeRng(71), R = H * 0.49;
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const square = ([u0], draw) => { g.save(); g.beginPath(); g.rect(u0 * W, 0, H, H); g.clip(); draw(u0 * W + H / 2, H / 2); g.restore(); };
  const line = (x0, y0, x1, y1, w, tone, bend = 0) => { g.strokeStyle = tone; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2 - bend, x1, y1); g.stroke(); };
  square(BUD, (cx, cy) => {
    for (let k = 0; k < 7; k++) { // Seven groups of oval buds.
      const a = k * GOLDEN, r = k ? R * 0.6 : 0, gx = cx + Math.cos(a) * r, gy = cy + Math.sin(a) * r;
      g.fillStyle = gray(150); g.beginPath(); g.arc(gx, gy, R * 0.3, 0, TAU); g.fill();
      for (let i = 0; i < 16; i++) {
        const q = Math.sqrt((i + 0.5) / 16) * R * 0.36, b = i * GOLDEN + k, v = rng.uniform(185, 255);
        g.fillStyle = gray(v); g.beginPath(); g.ellipse(gx + Math.cos(b) * q, gy + Math.sin(b) * q, R * 0.085, R * 0.06, b, 0, TAU); g.fill();
      }
    }
  });
  square(OPEN, (cx, cy) => {
    const heads = [];
    for (let k = 0; k < 34; k++) { const a = k * GOLDEN + 0.4, r = Math.sqrt((k + 0.3) / 34) * R * 0.78; heads.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    for (const [x, y] of heads) { g.fillStyle = gray(rng.uniform(135, 200)); g.beginPath(); g.arc(x, y, R * 0.13, 0, TAU); g.fill(); }
    for (const [x, y] of heads) for (let i = 0; i < 30; i++) {
      const a = rng.uniform(0, TAU), r = R * rng.uniform(0.1, 0.24), s = R * 0.09;
      line(x + rng.uniform(-s, s), y + rng.uniform(-s, s), x + Math.cos(a) * r, y + Math.sin(a) * r, rng.uniform(1.1, 2.1), gray(rng.uniform(165, 255)), rng.uniform(-5, 5));
    }
  });
  square(FLUFF, (cx, cy) => {
    const base = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.8);
    base.addColorStop(0, 'rgba(185,185,185,1)'); base.addColorStop(0.55, 'rgba(205,205,205,0.9)'); base.addColorStop(1, 'rgba(230,230,230,0)');
    g.fillStyle = base; g.beginPath(); g.arc(cx, cy, R * 0.8, 0, TAU); g.fill();
    for (let i = 0; i < 260; i++) {
      const b = rng.uniform(0, TAU), q = Math.sqrt(rng.next()) * R * 0.55, x = cx + Math.cos(b) * q, y = cy + Math.sin(b) * q, a = b + rng.uniform(-1.2, 1.2), r = R * rng.uniform(0.2, 0.42);
      line(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, rng.uniform(1.2, 2.6), gray(rng.uniform(165, 255)), rng.uniform(-6, 6));
    }
  });
  square(DRY, (cx, cy) => {
    for (let i = 0; i < 11; i++) {
      const a = i * GOLDEN + rng.uniform(-0.2, 0.2), r = R * rng.uniform(0.5, 0.85), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      line(cx, cy, x, y, 6, gray(200), rng.uniform(-10, 10));
      for (let j = 0; j < 7; j++) { const b = a + rng.uniform(-1.4, 1.4), l = R * rng.uniform(0.09, 0.19); g.save(); g.translate(x + Math.cos(b) * l * 0.6, y + Math.sin(b) * l * 0.6); g.rotate(b); g.fillStyle = gray(rng.uniform(170, 255)); g.beginPath(); g.ellipse(0, 0, l * 0.7, R * 0.045, 0, 0, TAU); g.fill(); g.restore(); }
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
  const key = `eutrochium-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Flowers and fluff. Artistic license: the threads and the hairs are thin, so they get extra light
// (P.bloom_glow): through = the sun behind them, wrap = the sun from any side, sky = sky light. The edges are
// soft: alpha is a share of the pixel, and that share grows as the texture shrinks (alpha_boost), so the
// clusters stay full from the street.
function bloomMaterial(P) {
  const G = P.bloom_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomAtlas(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.9,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isDry = step( ${f3(DRY[0])}, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 4.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * ( 1.0 - 0.6 * isDry ) * lod ) );
  if ( diffuseColor.a < 0.08 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`( 1.0 - isDry ) * ( ${f3(G.through)} * behind * behind + ${f3(G.wrap)} )`, '1.0', `( 1.0 - isDry ) * ${f3(G.sky)}`));
  };
  const key = `eutrochium-bloom|${[G.through, G.wrap, G.sky, P.alpha_boost].map(f3).join(',')}`;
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

// The leaf outline, as a share of the full width along the length: a short stalk, widest below the middle, a long point.
const BLADE = (s) => (s < 0.42 ? lerp(0.12, 1, ease(s / 0.42)) : Math.pow(Math.max(0, 1 - (s - 0.42) / 0.58), 0.85) + 0.02);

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

// ---- Flowers ----

// One puff: a square card around p that faces n, with its middle moved out by `raise`. 4 triangles.
// light: the direction that lights it. cMid, cEdge: colors at the middle and the corners.
function puff(b, p, n, light, R, raise, turn, col, cMid, cEdge) {
  const [e1, e2] = perp(n), c = Math.cos(turn) * R, s = Math.sin(turn) * R;
  const m = b.vert(p.x + n.x * raise, p.y + n.y * raise, p.z + n.z * raise, light.x, light.y, light.z, cMid, lerp(col[0], col[1], 0.5), 0.5), first = b.count();
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = i * c - j * s, y = i * s + j * c, k = 0.4 / R;
    b.vert(p.x + e1.x * x + e2.x * y, p.y + e1.y * x + e2.y * y, p.z + e1.z * x + e2.z * y, light.x + (e1.x * x + e2.x * y) * k, light.y + (e1.y * x + e2.y * y) * k, light.z + (e1.z * x + e2.z * y) * k, cEdge, lerp(col[0] + INSET, col[1] - INSET, (i + 1) / 2), 0.004 + 0.496 * (j + 1));
  }
  for (let i = 0; i < 4; i++) b.tri(m, first + i, first + ((i + 1) % 4));
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.6, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winter: 0, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max], spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5), plantH = bell(prng, lo, hi), R = bell(prng, spread.min, spread.max) / 2, turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU), hue = prng.next(), lush = prng.next(), purple = prng.uniform(...P.stem_purple);
  // Each plant has its own mauve, from dusty pink to a cooler purple-pink.
  const own = (k) => mix(rgb(P[k][0]), rgb(P[k][1]), hue), budC = own('bud_colors'), openC = own('flower_colors'), deepC = own('flower_deep_colors');
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), youngC = rgb(P.young_leaf_color), fallC = [rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2)], deadL = rgb(S.dead_leaf_color);
  const leaves = builder(9000), stems = builder(5000), bloom = builder(6000), heads = [];
  // The flowers' own clock: -1 the stems start, 0 the first flower opens, 1 the last ones open, 2 the last ones have faded, 3 the seed is gone.
  const clock = st.dead ? 9 : st.head >= 2 ? st.head - 2 : st.stemGrow - 1;
  // The shoots come up fast with their leaves, and then the stems keep rising until the flowers open.
  const rise = S.shoot_share * ease(st.leafGrow) + (1 - S.shoot_share) * ramp(0, 0.85, st.stemGrow);

  // One stem. old: a dead stem, in December (this year's) or from January on (last year's). Both use the same
  // values, so nothing jumps on New Year's night. year: the flowering year that the stem is from.
  function stem(i, year, old, decay = 0) {
    const rng = makeRng(seed * 101 + i), wear = old ? st.winter : 0, yaw = turned + i * GOLDEN + rng.uniform(-0.35, 0.35), high = Math.sqrt(rng.next()), lean0 = rng.uniform(...P.stem_lean_deg), far = rng.next() < P.far_lean_share ? P.far_lean_deg : 0, bend = rng.uniform(-1, 1), falls = rng.next(), shade = rng.uniform(0.9, 1.1), lag = i ? rng.uniform(...P.stem_lag) : 0, late = rng.uniform(0, 0.2), yellow = rng.uniform(0, 0.34);
    if (decay > 0.2 + 0.7 * falls || (i && falls < S.winter_stem_loss * wear)) return; // Some stems break in winter; the rest go one by one in spring.
    const place = Math.sqrt((i + 0.4) / P.stems), r = R * P.crown_share * place, grown = lerp(S.first_bloom_height, 1, Math.min(1, (year - 1) / 3)); // The stems grow taller for four years.
    const full = Math.max(lo * 0.6, plantH * (i ? lerp(P.stem_height_share, 1.02, high) * (1 - P.edge_drop * place * place) : 0.97)) * grown, g = old ? 1 : clamp01(rise * (1 + late) - late), h = (full - P.cluster_height_in * 0.7) * g;
    if (h < 0.5) return;
    const lean = rad(lean0 + far + place * P.edge_lean_deg + (wear * 0.7 + decay) * falls * S.old_stem_lean_deg), out = yawDir(yaw), side = V(-out.z, 0, out.x), drift = yawDir(windward), k = P.stem_segments, pts = [V(out.x * r, 0, out.z * r)], dry = old ? 1 : st.fall;
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * lerp(0.75, 1.25, s) + rad(P.stem_bend_deg) * bend * (s - 0.5); // The clump opens toward the top, like a vase.
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(drift, (P.one_way * s * h) / k).addScaledVector(side, (bend * P.stem_sway_in * Math.cos(s * 4) * g) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), clamp01(wear * 0.7 + 0.4 * falls)), live = mix(rgb(P.stem_green), rgb(P.stem_color), purple), brown = old ? 1 : ramp(0.45, 1, dry), cb = scaled(mix(live, deadC, brown), shade), ct = scaled(mix(mix(live, rgb(P.stem_color_top), 0.5), deadC, brown), shade);
    const w = (P.stem_width_in / 2) * lerp(0.5, 1, ramp(10, 60, full)) * lerp(0.5, 1, g);
    tube(stems, pts, pts.map((_, j) => w * lerp(1.15, 0.68, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), P.stem_sides);

    // Whorls: tiers of 4 or 5 leaves, each turned from the one below. The largest are in the middle.
    const tiers = Math.max(3, Math.round(lerp(P.tiers[0], P.tiers[1], ramp(20, 90, full)))), turn0 = rng.uniform(0, TAU);
    for (let t = 0; t < tiers; t++) {
      const wr = makeRng(seed * 211 + i * 37 + t), u = (t + 0.5) / tiers, f = lerp(0.03, 0.95, Math.pow(u, 0.92)), n = wr.next() < 0.45 ? 5 : 4, [at] = along(pts, f), size = lerp(0.62, 1, Math.sin(Math.PI * clamp01(0.14 + 0.72 * u))) * lerp(0.62, 1, ramp(20, 60, full)) * (u > 0.85 ? 0.75 : 1), when = wr.next(), tilt = wr.uniform(-10, 10), tierSize = wr.uniform(0.8, 1.14);
      const age = old ? 1 : ramp(u * 0.4, u * 0.4 + 0.5, g * 1.02);
      if (age <= 0.03) continue;
      // In fall the leaves turn yellow from the bottom of the stem up, each stem at its own time, and then dark
      // brown. Some drop. The others hang from the stem through winter.
      const from = yellow + u * 0.32 + when * 0.06, turn = old ? 1 : ramp(from, from + 0.2, st.fall), wilt = old ? 1 : ramp(from + 0.17, from + 0.28, st.fall);
      for (let q = 0; q < n; q++) {
        const lr = makeRng(seed * 307 + i * 911 + t * 17 + q), len0 = lr.uniform(...P.leaf_length_in), wide = lr.uniform(0.88, 1.12), rise0 = lerp(P.leaf_rise_deg[0], P.leaf_rise_deg[1], u) + lr.uniform(-9, 9) + tilt, bend0 = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.35, 0.35), swing = lr.uniform(-0.25, 0.25), shadeL = lr.uniform(0.86, 1.13), keep = lr.next(), pick = lr.next(), curl = lr.uniform(0.6, 1.2);
        if (wilt > 0.85 && keep > S.dead_leaf_keep * (1 - 0.65 * wear) * (1 - decay)) continue;
        const len = len0 * size * tierSize * lerp(0.2, 1, age) * lerp(1, 0.72, wilt), c = scaled(mix(mix(mix(youngC, greenC, clamp01(age * 1.2 - 0.25 * u)), fallC[pick < 0.6 ? 0 : 1], turn * 0.9), deadL, wilt), shadeL);
        const foot = mix(c, mix(rgb(P.stem_color), deadL, wilt), 0.45 * (1 - 0.6 * age)); // Young leaves are purple at the foot.
        leaf(leaves, P, P.leaf_segments, BLADE, at, turn0 + t * 0.7 + ((q + lr.uniform(-0.12, 0.12)) * TAU) / n, len, len * P.leaf_width_share * wide * lerp(0.7, 1, age) * lerp(1, 0.45, wilt), lerp(lerp(84, rise0, age), -38 - 30 * curl, wilt), lerp(bend0 * age, 40 * curl, wilt), roll * (1 + 2 * wilt), swing + curl * 0.8 * wilt, scaled(foot, 0.95), scaled(c, 1.08));
      }
    }

    // The flower clusters: the main one at the top, and smaller ones from the nodes under it.
    const x = old ? 9 : clock - lag, show = old ? 1 : ease(ramp(-0.62, -0.05, x));
    if (show <= 0.02) return;
    const vigor = lerp(S.first_cluster_size, 1, Math.min(1, (year - 1) / 3)) * rng.uniform(0.86, 1.12), sides = Math.min(year, Math.round(rng.uniform(...P.side_clusters)));
    for (let c = 0; c <= sides; c++) {
      const cr = makeRng(seed * 503 + i * 61 + c), [at, dir] = along(pts, c ? 1 - c * P.cluster_gap * cr.uniform(0.8, 1.2) : 1), small = c ? lerp(0.8, 0.6, (c - 1) / 2) : 1, wideR = P.cluster_radius_in * vigor * (c ? P.side_radius : 1) * cr.uniform(0.9, 1.1), tall = P.cluster_height_in * vigor * (c ? P.side_height : 1), nb = Math.round((c ? P.side_branches : P.cluster_branches) ), spin = cr.uniform(0, TAU), y = x - (c ? cr.uniform(0.06, 0.2) : 0), axis = dir.clone().lerp(UP, 0.4).normalize(), [e1, e2] = perp(axis);
      const spot = (q, az, lift) => at.clone().addScaledVector(e1, Math.cos(az) * q * wideR * show).addScaledVector(e2, Math.sin(az) * q * wideR * show).addScaledVector(axis, tall * (1 - P.cluster_dome * q * q) * show + lift);
      const ends = [], stalkC = mix(mix(rgb(P.branch_color), live, 0.2), deadC, brown);
      for (let j = 0; j < nb; j++) {
        // In the main cluster the branches fill a disc. In a side cluster they form a ring around the stem.
        const br = makeRng(seed * 601 + i * 131 + c * 17 + j), q = c ? br.uniform(0.75, 1.05) : Math.sqrt((j + 0.35) / nb) * 0.86, az = spin + (c ? (j * TAU) / nb : j * GOLDEN) + br.uniform(-0.2, 0.2), end = spot(q, az, br.uniform(-0.05, 0.08) * tall), snap = br.next();
        if (snap < S.winter_branch_loss * wear) continue;
        const mid = at.clone().lerp(end, 0.55).addScaledVector(axis, -tall * 0.1 * q).addScaledVector(end.clone().sub(at).projectOnPlane(axis), 0.12);
        tube(stems, [at, mid, end], [w * 0.5, w * 0.36, w * 0.26], [ct, stalkC, stalkC], 3);
        ends.push([end, q, az]);
      }
      const fade = old ? 1 : ramp(P.flower_life, P.flower_life + 0.35, y), fluffy = old ? 1 : ramp(P.flower_life + 0.2, P.flower_life + 0.75, y), mass = old ? 0 : ramp(-0.35, 0.15, y) * (1 - ramp(1.7, 2.4, y));
      // One darker, ragged card under the puffs closes the cluster.
      if (mass > 0.1 && !c) {
        const col = fluffy > 0.5 ? FLUFF : y > 0.05 ? OPEN : BUD, tone = scaled(mix(mix(y > 0.05 ? deepC : budC, rgb(S.faded_flower_color), fade * 0.8), rgb(S.fluff_color), fluffy), 0.92);
        puff(bloom, spot(0, 0, -tall * 0.34), axis, UP, wideR * 0.85 * lerp(0.6, 1, mass) * show, tall * 0.3, spin, col, tone, tone);
      }
      ends.forEach(([end, q, az], j) => {
        const m = Math.round((c ? P.side_puffs : P.branch_puffs) * lerp(0.85, 1, vigor));
        for (let e = 0; e < m; e++) {
          const pr = makeRng(seed * 701 + i * 977 + c * 211 + j * 13 + e), a = az + e * GOLDEN + pr.uniform(-0.3, 0.3), rr = P.puff_spread_in * small * Math.sqrt((e + 0.15) / m) * lerp(0.6, 1, vigor) * show, own1 = pr.uniform(-0.12, 0.12) + 0.1 * q, size = pr.uniform(0.85, 1.15) * small * lerp(0.75, 1, vigor), t = pr.uniform(0.88, 1.1), lose = pr.next(), turnP = pr.uniform(0, 1.6), z = y - own1;
          const p = end.clone().addScaledVector(e1, Math.cos(a) * rr).addScaledVector(e2, Math.sin(a) * rr).addScaledVector(axis, pr.uniform(-0.3, 0.45) - (rr * rr) * 0.12);
          const n = axis.clone().addScaledVector(e1, Math.cos(az) * q * 0.55 + Math.cos(a) * 0.45 + pr.uniform(-0.2, 0.2)).addScaledVector(e2, Math.sin(az) * q * 0.55 + Math.sin(a) * 0.45 + pr.uniform(-0.2, 0.2)).normalize(), light = n.clone().addScaledVector(UP, 0.7).normalize();
          const opened = old ? 1 : ramp(-0.08, 0.1, z), f = old ? 1 : ramp(P.flower_life, P.flower_life + 0.3, z), fl = old ? 1 : ramp(P.flower_life + 0.28, P.flower_life + 0.6, z), blown = old ? 1 : ramp(1.7 + 0.9 * lose, 1.9 + 0.9 * lose, z);
          if (blown > 0.5) { // Empty cups on thin stalks. They break off through the winter.
            if (lose < (1 - S.dry_puff_keep) + S.dry_puff_keep * 0.6 * wear + decay * 0.5) continue;
            const cd = scaled(mix(rgb(S.dry_cup_color), rgb(S.old_cup_color), wear), t);
            puff(bloom, p, n, light, P.puff_size_in * 0.55 * size, 0.35, turnP, DRY, cd, cd);
          } else if (fl > 0.4) {
            const cf = scaled(mix(rgb(S.faded_flower_color), rgb(S.fluff_color), fl), t);
            puff(bloom, p, n, light, P.puff_size_in * 0.56 * size * lerp(0.85, 1, fl), 0.6 * size, turnP, FLUFF, scaled(cf, 0.86), cf);
          } else if (opened > 0.5) {
            const co = scaled(mix(openC, rgb(S.faded_flower_color), f * 0.75), t), cm = scaled(mix(deepC, rgb(S.faded_flower_color), f * 0.6), t);
            puff(bloom, p, n, light, P.puff_size_in * 0.5 * size * lerp(0.85, 1, opened) * lerp(1, 0.9, f), 0.65 * size, turnP, OPEN, mix(co, cm, 0.4), co);
          } else {
            const ripe = ramp(-0.6, -0.1, z), pale = rgb(P.bud_pale_color), cb1 = scaled(ripe < 0.5 ? mix(rgb(P.bud_green), pale, ripe * 2) : mix(pale, budC, ripe * 2 - 1), t);
            puff(bloom, p, n, light, P.puff_size_in * 0.44 * size * lerp(0.4, 1, ripe), 0.4 * size, turnP, BUD, cb1, scaled(cb1, 0.92));
          }
        }
      });
      if (!c) heads.push(at.clone().addScaledVector(axis, tall * 0.8));
    }
  }

  // Low shoots without flowers fill the foot of the clump.
  function shoot(i) {
    const rng = makeRng(seed * 809 + i), yaw = turned + (i + 0.5) * GOLDEN + rng.uniform(-0.4, 0.4), h0 = rng.uniform(...P.low_shoot_in), lean = rad(rng.uniform(10, 26)), r = R * P.crown_share * rng.uniform(0.5, 1.15), yellow = rng.uniform(0, 0.25), g = clamp01(st.leafGrow * 1.2 - rng.uniform(0, 0.2)), out = yawDir(yaw);
    const wilt = ramp(yellow + 0.3, yellow + 0.5, st.fall), h = h0 * ease(g);
    if (h < 1 || wilt >= 1) return;
    const pts = [0, 0.5, 1].map((s) => V(out.x * (r + Math.sin(lean) * h * s * s), Math.cos(lean) * h * s, out.z * (r + Math.sin(lean) * h * s * s))), sc = mix(rgb(P.stem_green), rgb(P.stem_color), 0.3 * purple);
    tube(stems, pts, [0.16, 0.13, 0.08], [sc, sc, sc], 3);
    for (let t = 0; t < 3; t++) for (let q = 0; q < 4; q++) {
      const [at] = along(pts, [0.35, 0.7, 1][t]), len = rng.uniform(0.55, 0.85) * P.leaf_length_in[0] * lerp(0.35, 1, g) * (t === 2 ? 0.75 : 1), turn = ramp(yellow, yellow + 0.25, st.fall), c = scaled(mix(mix(mix(youngC, greenC, clamp01(g * 1.2 - 0.12 * t)), fallC[q % 2], turn * 0.9), deadL, wilt), rng.uniform(0.84, 1.1));
      leaf(leaves, P, 3, BLADE, at, yaw + t * 0.8 + ((q + rng.uniform(-0.15, 0.15)) * TAU) / 4, len, len * P.leaf_width_share * 1.1 * lerp(1, 0.4, wilt), lerp(rng.uniform(0, 30) + 14 * t, -40, wilt), rng.uniform(45, 85), rng.uniform(-0.35, 0.35), rng.uniform(-0.25, 0.25), scaled(c, 0.92), c);
    }
  }

  const count = (year) => stemCount(S.first_bloom_stems, P.stems, year, 5);
  if (st.leafGrow > 0) for (let i = 0; i < count(Math.max(1, st.bloomYear)); i++) stem(i, Math.max(1, st.bloomYear), !!st.dead);
  if (st.leafGrow > 0 && !st.dead) for (let i = 0; i < Math.round(P.low_shoots * lerp(0.4, 1, st.maturity)); i++) shoot(i);
  if (st.oldStems || st.oldLeaves || (st.dead && st.leafGrow === 0)) for (let i = 0; i < count(st.oldBloomYear); i++) stem(i, st.oldBloomYear, true, st.oldDecay);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  // The close view looks at the first head: the one nearest the front.
  return { root, heads: heads.sort((a, b) => b.z - a.z) };
}
