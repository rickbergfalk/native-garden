// Pycnanthemum tenuifolium (slender mountain mint): a dense, upright, bushy clump of thin, branched stems
// with needle-like leaves. From July to September, flat clusters of small button heads with tiny white, dotted
// flowers make one white, airy layer on top. The buttons turn dark brown in fall, then gray, and stand
// through winter on thin, bare stems.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// The leaves are cards with a painted twig of many needles. A button at every stage is one card of 4 triangles
// with a raised middle and a painted picture: a green bud, a button with white flowers, or a dry button. So
// hundreds of them are cheap. The cards, the light code and the builder come from
// symphyotrichum-oblongifolium.js, which does not export them.
// pycnanthemum-virginianum.js uses this code too. Its look file sets leaf_pairs: real, folded leaves in pairs (a third mesh)
// instead of the needle cards. Its button_ring, button_spread and button_tilt make packed, flat groups of separate buttons.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { leaf, leafMaterial } from '../daisy.js';
import { leafStage } from '../branching.js';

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

// The atlas, 1600 x 256, in columns of u. v = 0 is the first row of the canvas.
// * FLOWER: a button from the front: pale green calyces, and white, dotted flowers around and on it.
// * BUD: the button before its flowers open, and after. * DRY: a dry button: small, open cups with pale rims.
// * FORK: the thin stalks under a cluster of buttons. * TWIG: a stem with needles; it grows from v = 0.
// * BARE: the same stem in winter, with a few dry needles.
const FLOWER = [0, 0.16], BUD = [0.16, 0.32], DRY = [0.32, 0.48], FORK = [0.48, 0.64], TWIG = [0.64, 0.82], BARE = [0.82, 1];
const INSET = 0.003;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function atlas(P) {
  const W = 1600, H = 256, c = document.createElement('canvas'), rng = makeRng(83);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0 + w / 2, w); g.restore();
  };
  const dot = (x, y, r, style) => { g.fillStyle = style; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const R = H * 0.49, cy = H / 2;
  // Rows of calyces in a spiral. draw(x, y, size, how far out, 0..1).
  const button = (cx, r, n, draw) => { for (let i = n - 1; i >= 0; i--) { const q = Math.sqrt((i + 0.5) / n), a = i * GOLDEN; draw(cx + Math.cos(a) * q * r, cy + Math.sin(a) * q * r, (r / Math.sqrt(n)) * 1.15, q); } };
  column(BUD, (cx) => {
    dot(cx, cy, R * 0.9, gray(185));
    button(cx, R * 0.88, 60, (x, y, s, q) => { dot(x, y, s, gray(200)); dot(x, y - s * 0.2, s * 0.65, gray(lerp(255, 235, q))); });
  });
  column(DRY, (cx) => {
    dot(cx, cy, R * 0.9, gray(125));
    button(cx, R * 0.9, 56, (x, y, s, q) => { dot(x, y, s * 0.95, gray(lerp(250, 200, q))); dot(x, y, s * 0.5, gray(110)); });
  });
  column(FLOWER, (cx) => {
    const green = (v) => `rgb(${v * 0.86},${v * 0.93},${v * 0.72})`;
    const ring = P.button_ring; // Flowers only around the rim, so the green middle of each button shows.
    dot(cx, cy, R * 0.66, green(170));
    button(cx, R * 0.64, 40, (x, y, s) => { dot(x, y, s, green(185)); dot(x, y - s * 0.2, s * 0.65, green(250)); });
    // One flower: a notched upper lip and a lower lip with 3 lobes, with a few purple dots.
    const flower = (x, y, a, k) => {
      g.save(); g.translate(x, y); g.rotate(a); g.scale(k, k);
      for (const [b, len, wide, v] of [[Math.PI, 22, 13, 238], [-1.0, 24, 12, 246], [1.0, 24, 12, 246], [0, 31, 14, 255]]) {
        g.save(); g.rotate(b); g.fillStyle = gray(v); g.beginPath(); g.ellipse(0, len * 0.55, wide * 0.55, len * 0.55, 0, 0, TAU); g.fill(); g.restore();
      }
      for (let i = 0; i < 5; i++) dot(rng.uniform(-8, 8), rng.uniform(8, 24), 1.7, 'rgba(150,100,170,0.75)');
      g.restore();
    };
    for (let i = 0; i < P.flowers_painted; i++) { const a = (i * TAU) / P.flowers_painted + rng.uniform(-0.2, 0.2), r = R * (ring ? rng.uniform(0.6, 0.66) : rng.uniform(0.6, 0.74)); flower(cx + Math.cos(a) * r, cy + Math.sin(a) * r, a - Math.PI / 2, rng.uniform(1, 1.2)); }
    for (let i = ring ? 5 : 0; i < 7; i++) { const a = i * GOLDEN + 0.5, r = R * lerp(0.05, 0.45, i / 6); flower(cx + Math.cos(a) * r, cy + Math.sin(a) * r, a - Math.PI / 2, rng.uniform(0.85, 1.05)); }
  });
  column(FORK, (cx, w) => {
    g.strokeStyle = gray(225);
    for (let i = 0; i < 7; i++) { const x = cx + (i / 6 - 0.5) * w * 0.86; g.lineWidth = 3.4; g.beginPath(); g.moveTo(cx, 0); g.quadraticCurveTo(cx + (x - cx) * 0.25, H * 0.45, x, H); g.stroke(); }
  });
  // A stem with pairs of needles that point up and out, and a tuft at each node. keep: the share of needles.
  const twig = (cx, w, keep, dry) => {
    const px = w / 5, py = H / 6.5; // Pixels per inch: the card is about 5 in wide and 6.5 in long.
    // A needle or a side shoot from (x, y), in inches along the angle a (0: straight up the card). Returns its end.
    const stroke = (x, y, a, len, wide, v, curl) => {
      const dx = Math.sin(a) * len * px, dy = Math.cos(a) * len * py;
      g.strokeStyle = gray(v); g.lineWidth = wide; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * 0.5 + curl * 8, y + dy * 0.5 - Math.abs(curl) * 4, x + dx, y + dy); g.stroke();
      return [x + dx, y + dy];
    };
    const wood = dry ? 235 : 185, curl = dry ? 1.6 : 0.7, thin = dry ? 0.8 : 1;
    stroke(cx, 0, 0, 6.3, 4, wood, 0);
    for (let i = 0; i < 12; i++) for (const s of [-1, 1]) {
      const y = ((i + rng.uniform(-0.3, 0.3) + 0.3) / 12) * H * 0.86;
      if (rng.next() < keep * 0.9) stroke(cx, y, s * rng.uniform(0.55, 1.35), rng.uniform(1.1, 2.3) * thin * lerp(1, 0.7, i / 11), 3.6 * thin, rng.uniform(165, 255), rng.uniform(-1, 1) * curl);
      if ((i + (s > 0 ? 1 : 0)) % 3 || i > 9) continue;
      // A side shoot with small needles.
      const a = s * rng.uniform(0.4, 0.75), long = rng.uniform(1.4, 2.4), [x1, y1] = stroke(cx, y, a, long, 2.6, wood, 0);
      for (let q = 0; q < 6; q++) if (rng.next() < keep) { const t = (q + 1) / 6; stroke(lerp(cx, x1, t), lerp(y, y1, t), a + (q % 2 ? 1 : -1) * rng.uniform(0.4, 0.95), rng.uniform(0.5, 1) * thin, 3 * thin, rng.uniform(185, 255), rng.uniform(-0.5, 0.5) * curl); }
    }
  };
  column(TWIG, (cx, w) => twig(cx, w, 1, false));
  column(BARE, (cx, w) => twig(cx, w, 0.3, true));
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

// Leaves and buttons share one material. Artistic license: white flowers get extra light (P.glow). The edges
// are soft: alpha is a share of the pixel, and that share grows as the texture shrinks (alpha_boost), so the
// needles and the flowers stay full far away.
function mintMaterial(P) {
  const G = P.glow;
  const m = new THREE.MeshStandardMaterial({ map: atlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.85,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isFlower = 1.0 - step( ${f3(FLOWER[1])}, vMapUv.x );
  float isLeaf = step( ${f3(TWIG[0])}, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 200 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + mix( ${f3(P.alpha_boost)}, ${f3(P.leaf_alpha_boost)}, isLeaf ) * lod ) );
  if ( diffuseColor.a < 0.1 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `( isFlower * ${f3(G.flower_through)} + isLeaf * ${f3(G.leaf_through)} ) * behind * behind + isFlower * ${f3(G.flower_wrap)}`,
        `isFlower * ${f3(G.flower_sky)} + isLeaf * ${f3(G.leaf_sky)}`));
  };
  const key = `mountain-mint|${[G.flower_through, G.flower_wrap, G.flower_sky, G.leaf_through, G.leaf_sky, P.alpha_boost, P.leaf_alpha_boost].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { mat: mintMaterial(P), leafMat: P.leaf_pairs ? leafMaterial(P) : null };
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

// A card with a painted twig, from o along d. w: across the card. n: the direction that lights it.
// The card bends by `sag` at its tip. rows: 2 or 3 rows of vertices, so 2 or 4 triangles.
function card(b, o, d, w, n, len, wide, sag, col, flip, c0, c1, rows = 3) {
  const first = b.count();
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1), c = mix(c0, c1, t), x = o.x + d.x * len * t, y = o.y + d.y * len * t - sag * len * t * t, z = o.z + d.z * len * t;
    for (const k of [-1, 1]) b.vert(x + (w.x * k * wide) / 2, Math.max(0.05, y + (w.y * k * wide) / 2), z + (w.z * k * wide) / 2, n.x + w.x * k * 0.35, n.y + 0.35 + w.y * k * 0.35, n.z + w.z * k * 0.35, c, inCol(col, (k * flip + 1) / 2), 0.004 + t * 0.99);
  }
  b.rows(first, rows, 2);
}

// One button: a square card around o that faces n, with its middle raised. 4 triangles.
// cMid, cEdge: colors at the middle and the corners.
function button(b, o, n, R, raise, turn, col, cMid, cEdge) {
  const [e1, e2] = perp(n), c = Math.cos(turn) * R, s = Math.sin(turn) * R;
  const m = b.vert(o.x + n.x * raise, o.y + n.y * raise, o.z + n.z * raise, n.x, n.y + 0.5, n.z, cMid, inCol(col, 0.5), 0.5), first = b.count();
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = i * c - j * s, q = i * s + j * c, k = 0.3 / R;
    b.vert(o.x + e1.x * p + e2.x * q, o.y + e1.y * p + e2.y * q, o.z + e1.z * p + e2.z * q, n.x + (e1.x * p + e2.x * q) * k, n.y + 0.5 + (e1.y * p + e2.y * q) * k, n.z + (e1.z * p + e2.z * q) * k, cEdge, inCol(col, (i + 1) / 2), 0.004 + 0.992 * (j + 1) / 2);
  }
  for (let i = 0; i < 4; i++) b.tri(m, first + i, first + ((i + 1) % 4));
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winter: 0, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state, wear = st.winter || 0;
  looks = looks || sharedLooks(P, seed);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in?.value || P.spread_in, prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lerp(lo, hi, P.height_range?.[0] ?? 0.15), lerp(lo, hi, P.height_range?.[1] ?? 0.95)), R = bell(prng, spread.min, lerp(spread.min, spread.max, P.widest_share)) / 2, turned = prng.uniform(0, TAU), tone = prng.next(), windward = yawDir(prng.uniform(0, TAU));
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), tone);
  const stems = builder(4000), mint = builder(9000), blades = builder(P.leaf_pairs ? 6000 : 1), marks = [];
  // The flowers' own clock: -1 the stems start, 0 the plant's bloom starts, 1 it ends, 3 all buttons are dry.
  const clock = st.head >= 2 ? st.head - 2 : st.stemGrow - 1;

  // One flat cluster of buttons at the end of a path. x: the clock less this cluster's lag.
  function cluster(id, end, dir, x, scale, old, decay) {
    const rng = makeRng(seed * 601 + id), n = Math.round(rng.uniform(...P.cluster_buttons) * scale), size = rng.uniform(0.88, 1.12), spin = rng.uniform(0, TAU), bud = old ? 1 : ramp(-0.7, -0.05, x);
    if (bud <= 0.02) return;
    const A = dir.clone().multiplyScalar(0.35).addScaledVector(UP, 0.8).normalize(), [e1, e2] = perp(A), r0 = P.button_in * 0.5 * size, wide = r0 * P.cluster_spacing * Math.sqrt(n) * lerp(0.45, 1, bud), tall = P.cluster_stalk_in * lerp(0.3, 1, bud);
    const woodC = old ? mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), wear) : mix(rgb(P.stem_color_top), rgb(S.dead_stem_color), Math.max(st.fall, 0.5 * ramp(1.2, 2.4, clock)));
    for (const q of [0, 1]) { // The stalks under the cluster: two crossed cards.
      const a = spin + (q * Math.PI) / 2, w = V(0, 0, 0).addScaledVector(e1, Math.cos(a)).addScaledVector(e2, Math.sin(a)), f = mint.count();
      for (const [t, k] of [[0, 0.5], [1, 1]]) for (const s of [-1, 1]) mint.vert(end.x + A.x * tall * t + w.x * s * wide * k, end.y + A.y * tall * t + w.y * s * wide * k, end.z + A.z * tall * t + w.z * s * wide * k, w.x * s, 0.7, w.z * s, woodC, inCol(FORK, 0.5 + s * 0.5 * k), 0.004 + t * 0.99);
      mint.rows(f, 2, 2);
    }
    for (let i = 0; i < n; i++) {
      const hr = makeRng(seed * 503 + id * 41 + i), q = Math.sqrt((i + 0.35) / n), a = spin + i * GOLDEN + hr.uniform(-0.25, 0.25), late = hr.uniform(-0.14, 0.16) * (P.button_spread ?? 1) + q * 0.06, k = hr.uniform(0.82, 1.15), tilt = hr.uniform(-0.3, 0.3) * (P.button_tilt ?? 1), tilt2 = hr.uniform(-0.3, 0.3) * (P.button_tilt ?? 1), t = hr.uniform(0.92, 1.06), lose = hr.next(), life = P.flower_life * hr.uniform(0.8, 1.2), turn = hr.uniform(0, 1.6), drop = hr.uniform(-0.12, 0.12);
      if (old && lose < S.button_loss * wear + decay) continue;
      const y = x - late, px = Math.cos(a) * q * wide, pz = Math.sin(a) * q * wide, up = tall - q * q * wide * P.cluster_dome + drop;
      const at = end.clone().addScaledVector(A, up).addScaledVector(e1, px).addScaledVector(e2, pz), N = A.clone().addScaledVector(e1, (px / wide) * 0.45 + tilt).addScaledVector(e2, (pz / wide) * 0.45 + tilt2).normalize();
      const open = old ? 1 : ramp(-0.08, 0.06, y), spent = old ? 1 : ramp(life, life + 0.15, y), dark = old ? 1 : ramp(1.1 + 0.4 * lose, 1.8 + 0.4 * lose, clock), aged = old ? 1 : ramp(0.45 + 0.3 * lose, 0.7 + 0.3 * lose, st.fall);
      const flowering = open > 0.3 && spent < 0.5, r = r0 * k * (flowering ? lerp(0.85, P.flower_button_size, open) : lerp(lerp(0.4, 0.82, bud), 0.92, dark));
      const c = flowering ? rgb(P.flower_color) : mix(mix(mix(rgb(P.bud_color), rgb(S.spent_color), spent), rgb(S.dark_button_color), dark), mix(rgb(S.gray_button_color), rgb(S.old_button_color), wear), aged), col = flowering ? FLOWER : dark > 0.5 ? DRY : BUD;
      button(mint, at, N, r, r * P.button_raise, turn, col, scaled(c, t * 1.04), scaled(c, t * 0.92));
    }
    marks.push({ p: end.clone().addScaledVector(A, tall), score: end.z + end.x * 0.5 + end.y * 0.5 });
  }

  // Crossed cards of needles along d from o. In fall each pair turns yellow-green, then changes to bare twigs at its own time.
  const e = V(0, 0, 0);
  function needles(lr, o, d, len, wide, u, out, own, old, decay) {
    const spin = lr.uniform(0, Math.PI), shade = lr.uniform(0.84, 1.14) * lerp(0.7, 1.05, u), change = lr.next(), keep = lr.next(), pick = lr.next(), sag = lr.uniform(0, 0.08), flip = lr.next() < 0.5 ? -1 : 1;
    if (old && keep < decay + S.twig_loss * wear) return;
    const turn = old ? 1 : ramp(change * 0.3, change * 0.3 + 0.3, st.fall), bare = old || st.fall > 0.5 + change * 0.45;
    if (bare && keep < S.bare_twig_loss) return;
    const live = mix(mix(greenC, rgb(P.leaf_tip_color), 0.55 * u * pick + 0.2 * pick), rgb(P.young_leaf_color), (1 - own) * 0.8), dryC = mix(rgb(S.dead_leaf_color), rgb(S.dead_leaf_color_2), pick), c = scaled(bare ? dryC : mix(live, mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), pick), turn), shade);
    const [e1, e2] = perp(d);
    for (const q of [0, 1]) {
      const a = spin + (q * Math.PI) / 2, w = e.set(0, 0, 0).addScaledVector(e1, Math.cos(a)).addScaledVector(e2, Math.sin(a)).clone();
      card(mint, o, d, w, V(out.x * 0.6, 0.45, out.z * 0.6), len, wide, sag, bare ? BARE : TWIG, q ? flip : -flip, scaled(c, 0.72), c);
    }
  }

  // A pair of lance-shaped leaves at one node, or a pair of small ones in its axils (small < 1). u: the height on the plant.
  const LANCE = (s) => (s < 0.3 ? lerp(0.5, 1, s / 0.3) : Math.pow(Math.max(0, 1 - (s - 0.3) / 0.7), 0.75) + 0.02);
  function pair(id, at, yaw, u, own, small, old, decay) {
    if (own < 0.05) return;
    for (const s of [0, 1]) {
      const lr = makeRng(seed * 919 + id * 2 + s), t = lr.uniform(0.86, 1.14), pick = lr.next(), k = lr.uniform(0.85, 1.12), rise = lr.uniform(...P.leaf_rise_deg), bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.35, 0.35), swing = lr.uniform(-0.25, 0.25), jig = lr.uniform(-0.25, 0.25), { turn, brown, curl, gone } = leafStage(lr, st, S, { old, decay, wear });
      if (gone) continue;
      const len = P.leaf_length_in * lerp(...P.leaf_size, u) * k * small * lerp(0.3, 1, own) * lerp(1, 0.75, brown), live = mix(mix(greenC, rgb(P.leaf_tip_color), 0.6 * u * pick), rgb(P.young_leaf_color), (1 - own) * 0.8), c = scaled(mix(mix(live, mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), pick), turn), mix(rgb(S.dead_leaf_color), rgb(S.dead_leaf_color_2), pick), brown), t * lerp(0.86, 1.05, u));
      leaf(blades, P, 2, LANCE, at, yaw + s * Math.PI + jig, len, len * P.leaf_width_share * lerp(1, 0.6, brown), lerp(lerp(80, rise, own), -35 - 25 * curl, brown), lerp(bend * own, 40, brown), roll, swing + curl * brown * 0.5, scaled(c, 0.88), scaled(c, 1.08));
    }
  }

  // One stem. flowers: it is branched and ends in flat clusters; if not, it is a low leafy shoot. size: the share of
  // its full size. old: a dead stem, in December (this year's) or from January on (last year's). Both use the
  // same values, so nothing changes on New Year's night. decay: how far the old stems have gone in spring.
  function stem(i, flowers, size, old, decay) {
    const rng = makeRng(seed * (flowers ? 101 : 811) + i), yaw = turned + i * GOLDEN + rng.uniform(-0.4, 0.4) + (flowers ? 0 : 1.3), place = Math.sqrt((i + (flowers ? 0.3 : 0.8)) / (flowers ? P.stems : P.shoots));
    const wild = rng.next(), lean0 = rng.uniform(...P.stem_lean_deg), bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), wave = rng.uniform(0, TAU), high = rng.next(), falls = rng.next(), when = rng.next(), lag = i ? rng.uniform(...P.stem_lag) : 0;
    if (decay > 0.1 + 0.6 * falls) return; // The old stems break off one by one.
    const x = old ? 9 : clock - lag, up = old ? 1 : ease(clamp01(st.leafGrow * 1.3 - 0.3 * when)), g = old ? 1 : flowers ? Math.max(S.shoot_height * up, ease(ramp(-1, -0.05, x))) : up;
    // Stems at the rim are a little shorter.
    const full = plantH * (flowers ? lerp(P.stem_height_share, 1, i ? high : 0.6) * lerp(1.03, 0.84, place * place) : rng.uniform(...P.shoot_height_share)) * size, h = full * g;
    if (h < 0.5 || up < 0.03) return;
    const lean = rad(lean0 * 0.5 + P.fan_deg * place + (wild < P.far_lean_share ? P.far_lean_deg : 0) + (old ? wear * falls * falls * S.old_stem_lean_deg + 20 * decay * falls : 0)), out = yawDir(yaw), side = V(-out.z, 0, out.x), k = P.stem_segments, top = flowers ? h - P.cluster_stalk_in * ramp(0.6, 1, g) : h;
    const pts = [out.clone().multiplyScalar(R * P.crown_share * place * lerp(0.4, 1, size))];
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * (1.3 - 0.6 * s) + rad(P.stem_bend_deg) * bend * (s - 0.35);
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * top) / k).addScaledVector(side, (sway * P.stem_sway_in * Math.cos(wave + s * 4) * top) / full / k).addScaledVector(windward, (Math.sin(rad(P.windward_deg)) * s * top) / k);
      p.y += (Math.cos(a) * top) / k;
      pts.push(p);
    }
    const deadC = mix(rgb(S.dead_stem_color), rgb(S.old_stem_color), wear), dry = old ? 1 : st.fall, cb = mix(rgb(P.stem_color_base), deadC, dry), ct = mix(rgb(P.stem_color_top), deadC, dry), w = (P.stem_width_in / 2) * lerp(0.5, 1, ramp(2, 18, h));
    tube(stems, pts, w * 1.15, w * 0.7, cb, ct, 3);

    if (P.leaf_pairs) { // Pairs of leaves, each pair across the one below. The upper nodes also have small leaves in the axils.
      const n = Math.round(P.leaf_pairs * (flowers ? 1 : 0.6)), spin = rng.uniform(0, TAU);
      for (let j = 0; j < n; j++) {
        const f = lerp(0.05, 0.97, (j + 0.5) / n), [at] = along(pts, f), own = up * (old ? 1 : ramp(0, 0.2, g * 1.2 - f * (flowers ? 1 : 0.5))), a = spin + j * (Math.PI / 2 + 0.12), id = (i + (flowers ? 0 : 400)) * 64 + j;
        pair(id, at, a, f, own, size, old, decay);
        if (flowers && f > P.axil_from) pair(id + 60000, at, a + 0.5, f, own, size * 0.55, old, decay);
      }
    }
    // Needles along the stem, in overlapping steps.
    const steps = P.leaf_pairs ? 0 : flowers ? P.leaf_steps : P.shoot_leaf_steps, len = Math.max(P.twig_length_in * lerp(0.35, 1, up) * lerp(0.7, 1, size), (top / steps) * 1.15);
    for (let j = 0; j < steps; j++) {
      const lr = makeRng(seed * 307 + i * 31 + j + (flowers ? 0 : 70001)), u = j / steps, [at, d] = along(pts, u + 0.01);
      needles(lr, at, d, Math.min(len, (top * (1 - u)) * 1.02 + 0.8), P.twig_width_in * lerp(0.35, 1, up) * lerp(1, 0.85, u), (j + 1) / steps, out, up, old, decay);
    }
    if (!flowers) return;

    cluster(i * 9, pts[k], along(pts, 1)[1], x, 1, old, decay);
    // Branches from the upper half. They turn up and end near the top of the stem, so the clusters make a flat layer.
    const nb = Math.round(rng.uniform(...P.branches) * lerp(0.6, 1, size)), grow = old ? 1 : ease(ramp(-0.65, 0, x));
    if (grow < 0.04) return;
    for (let q = 0; q < nb; q++) {
      const br = makeRng(seed * 701 + i * 11 + q), f = lerp(...P.branch_height, (q + br.uniform(0.1, 0.9)) / nb), [from, d] = along(pts, f), o = yawDir(yaw + 0.8 + q * 2.4 + br.uniform(-0.5, 0.5)), ang = rad(br.uniform(...P.branch_angle_deg)), rise = Math.max(2, (pts[k].y - from.y) * br.uniform(...P.branch_top_share)) * grow;
      const v0 = d.clone().multiplyScalar(Math.cos(ang)).addScaledVector(o, Math.sin(ang)), mid = from.clone().addScaledVector(v0, rise * 0.55), tip = mid.clone().addScaledVector(d, rise * 0.5).addScaledVector(o, rise * 0.14);
      tube(stems, [from, mid, tip], w * 0.6, w * 0.45, ct, ct, 3);
      const bl = tip.distanceTo(from), bd = tip.clone().sub(from).normalize();
      if (P.leaf_pairs) for (let m = 0; m < P.branch_pairs; m++) { const w2 = (m + 1) / P.branch_pairs; pair(90000 + (i * 11 + q) * 8 + m, from.clone().lerp(mid, Math.min(1, w2 * 1.8)).lerp(tip, Math.max(0, w2 * 1.8 - 1) * 0.9), yaw + q * 2.4 + m * 1.7, f, up * ramp(0.1, 0.6, grow), P.branch_leaf_size, old, decay); }
      else needles(makeRng(seed * 823 + i * 11 + q), from, bd, bl * 0.97, P.twig_width_in * lerp(0.4, 0.8, grow), 1, o, up, old, decay);
      cluster(i * 9 + q + 1, tip, tip.clone().sub(mid).normalize(), x - br.uniform(...P.branch_lag), P.branch_cluster_size, old, decay);
    }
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

  // The close view looks at the first cluster: the one nearest the front.
  marks.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), blades.mesh(looks.leafMat), mint.mesh(looks.mat)]) if (mesh) root.add(mesh);
  return { root, heads: marks.map((s) => s.p) };
}
