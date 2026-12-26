// Quercus macrocarpa (bur oak), as a sapling. The data file describes a full-grown tree, 60 to 100 ft tall. The
// simulator shows about the first eight years, so this is a slender young tree with one crooked trunk, short,
// thick, corky, gray branches, and large leaves with deep, rounded lobes. It has no flowers and no acorns.
// The leaves turn yellow-brown in the fall, and a few stay on the bare twigs in winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The tree is a function of one number, its age T in years, which goes from last year's age to this year's with
// leafGrow. The trunk and each branch are fixed lines, and age only shows more of them. So a branch stays where it
// started, and each year adds wood at the tips, as in life. The heights by year are estimates in the look file.

import * as THREE from 'three';
import { makeRng, lerp } from '../parts.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const frac = (x) => x - Math.floor(x);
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

// The atlas, 1280 x 400, in columns of u. v = 0 is the first row of the canvas, and each leaf grows from there.
// * LEAF_A, LEAF_B: two leaves with deep lobes, narrow in the middle and broad toward the tip, in grays.
// * SEEDLING: a leaf of the first years, with shallow lobes. * BARK: gray, corky ridges.
const LEAF_A = [0, 0.25], LEAF_B = [0.25, 0.5], SEEDLING = [0.5, 0.75], BARK = [0.75, 1];
const INSET = 0.005;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
// Half of a leaf's outline: [half width as a share of the column, height].
const OUTLINES = {
  a: [[0.02, 0.04], [0.05, 0.09], [0.13, 0.12], [0.17, 0.155], [0.14, 0.19], [0.07, 0.21], [0.1, 0.25], [0.24, 0.29], [0.3, 0.33], [0.26, 0.37], [0.12, 0.39], [0.065, 0.44], [0.08, 0.49], [0.26, 0.52], [0.44, 0.56], [0.49, 0.62], [0.45, 0.67], [0.34, 0.69], [0.4, 0.73], [0.44, 0.78], [0.39, 0.83], [0.29, 0.84], [0.32, 0.89], [0.26, 0.94], [0.15, 0.93], [0.1, 0.98], [0, 0.99]],
  b: [[0.02, 0.04], [0.06, 0.1], [0.17, 0.14], [0.22, 0.18], [0.18, 0.22], [0.09, 0.24], [0.12, 0.29], [0.3, 0.33], [0.36, 0.38], [0.3, 0.42], [0.15, 0.44], [0.12, 0.49], [0.2, 0.54], [0.4, 0.57], [0.48, 0.62], [0.43, 0.67], [0.31, 0.69], [0.35, 0.74], [0.4, 0.79], [0.33, 0.85], [0.23, 0.86], [0.22, 0.92], [0.12, 0.97], [0, 0.98]],
  s: [[0.02, 0.04], [0.06, 0.12], [0.14, 0.22], [0.2, 0.28], [0.2, 0.32], [0.3, 0.39], [0.29, 0.43], [0.38, 0.5], [0.37, 0.55], [0.44, 0.62], [0.41, 0.67], [0.43, 0.75], [0.36, 0.79], [0.34, 0.87], [0.24, 0.89], [0.18, 0.96], [0, 0.98]],
};
function atlas(P) {
  const W = 1280, H = 400, c = document.createElement('canvas'), rng = makeRng(29);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round'; g.lineJoin = 'round';
  const gray = (v, a = 1) => `rgba(${Math.round(v)},${Math.round(v)},${Math.round(v)},${a})`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0 + w / 2, w); g.restore();
  };
  const leafPicture = (side, veins) => (cx, w) => {
    const pts = [...side.map(([x, t]) => [cx + x * w, t * H]), ...side.slice(0, -1).reverse().map(([x, t]) => [cx - x * w * 0.97, Math.min(0.98, t + 0.022) * H])]; // The two sides are not equal.
    g.fillStyle = gray(180); g.beginPath();
    pts.forEach(([x, y], i) => { const n = pts[(i + 1) % pts.length], m = [(x + n[0]) / 2, (y + n[1]) / 2]; if (i) g.quadraticCurveTo(x, y, ...m); else g.moveTo(...m); });
    g.closePath(); g.fill();
    g.save(); g.clip();
    for (const [t, x, up] of veins) for (const s of [-1, 1]) {
      const y = (t + (s < 0 ? 0.022 : 0)) * H;
      g.strokeStyle = gray(150, 0.4); g.lineWidth = 16; g.beginPath(); g.moveTo(cx, y - 14); g.quadraticCurveTo(cx + s * x * w * 0.6, y + up * H * 0.5 - 14, cx + s * x * w, y + up * H - 14); g.stroke();
      g.strokeStyle = gray(226, 0.8); g.lineWidth = 3.6; g.beginPath(); g.moveTo(cx, y); g.quadraticCurveTo(cx + s * x * w * 0.6, y + up * H * 0.5, cx + s * x * w, y + up * H); g.stroke();
    }
    g.restore();
    g.strokeStyle = gray(245); g.lineWidth = 7; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H * 0.7); g.stroke(); g.lineWidth = 4; g.lineTo(cx, H * 0.95); g.stroke();
  };
  column(LEAF_A, leafPicture(OUTLINES.a, [[0.09, 0.16, 0.05], [0.24, 0.28, 0.08], [0.45, 0.47, 0.15], [0.6, 0.42, 0.17], [0.76, 0.28, 0.15]]));
  column(LEAF_B, leafPicture(OUTLINES.b, [[0.1, 0.2, 0.06], [0.27, 0.34, 0.09], [0.46, 0.46, 0.14], [0.62, 0.38, 0.15], [0.77, 0.24, 0.14]]));
  column(SEEDLING, leafPicture(OUTLINES.s, [[0.12, 0.2, 0.14], [0.24, 0.3, 0.15], [0.36, 0.38, 0.15], [0.48, 0.44, 0.15], [0.6, 0.42, 0.15], [0.72, 0.34, 0.14]]));
  column(BARK, (cx, w) => {
    g.fillStyle = gray(178); g.fillRect(cx - w / 2, 0, w, H);
    for (let i = 0; i < 150; i++) { // Long ridges, light on one side and dark on the other.
      const x = cx + rng.uniform(-0.5, 0.5) * w, y = rng.uniform(-60, H), long = rng.uniform(50, 150), wide = rng.uniform(5, 13), bend = rng.uniform(-14, 14);
      for (const [dx, v, a, k] of [[wide * 0.7, 92, 0.7, 0.7], [0, rng.uniform(185, 250), 0.9, 1]]) { g.strokeStyle = gray(v, a); g.lineWidth = wide * k; g.beginPath(); g.moveTo(x + dx, y); g.quadraticCurveTo(x + dx + bend, y + long / 2, x + dx, y + long); g.stroke(); }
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
// night. `amount`, `front` and `sky` are GLSL; front scales the ordinary sunlight first.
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

// Leaves and wood share one material. The leaves have a soft shine, and their lower side is pale. The edges are
// soft: alpha is a share of the pixel, and it grows as the texture shrinks (alpha_boost).
function oakMaterial(P) {
  const G = P.glow;
  const m = new THREE.MeshStandardMaterial({ map: atlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: P.leaf_roughness,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isLeaf = 1.0 - step( ${f3(BARK[0])}, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 80 px wide, so the texture's columns do not blend together.
  vec4 paint = textureLod( map, vMapUv, min( lod, 4.0 ) );
  diffuseColor.a = paint.a;`)
      .replace('#include <color_fragment>', `
  diffuseColor.rgb = paint.rgb * vColor.rgb;
  if ( isLeaf > 0.5 && ! gl_FrontFacing ) {
    float gray = dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.9, 1.1, 0.88 ) * gray, 0.5 ) * ${f3(P.underside)};
  }`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );
  if ( diffuseColor.a < 0.1 ) discard;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( 0.95, roughnessFactor, isLeaf );')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`isLeaf * ${f3(G.leaf_through)} * behind * behind`, '1.0', `isLeaf * ${f3(G.leaf_sky)}`));
  };
  const key = `bur-oak|${[...Object.values(G), P.alpha_boost, P.underside].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { mat: oakMaterial(P) };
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
    // point0, point1: the first or the last row is a single point, so it needs half the triangles.
    rows(first, rowCount, across, { wrap = false, point0 = false, point1 = false } = {}) {
      for (let j = 0; j < rowCount - 1; j++) for (let i = 0; i < across - (wrap ? 0 : 1); i++) {
        const a = first + j * across + i, a1 = first + j * across + ((i + 1) % across);
        if (!(point0 && j === 0)) this.tri(a, a1, a + across);
        if (!(point1 && j === rowCount - 2)) this.tri(a1, a1 + across, a + across);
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

// Wood through the points, with a radius for each point. The ridges make it uneven. The bark picture is mirrored
// from ring to ring, so it has no seam.
function wood(b, pts, radii, sides, rough, c0, c1) {
  const first = b.count(), d = V(0, 0, 0), e1 = V(1, 0, 0), e2 = V(0, 0, 1), last = pts.length - 1;
  if (Math.abs(pts[last].x - pts[0].x) > Math.abs(pts[last].y - pts[0].y)) e1.set(0, 1, 0);
  pts.forEach((p, i) => {
    d.subVectors(pts[Math.min(i + 1, last)], pts[Math.max(i - 1, 0)]).normalize();
    e1.addScaledVector(d, -e1.dot(d)).normalize(); e2.crossVectors(d, e1);
    const c = mix(c0, c1, i / last);
    for (let s = 0; s < sides; s++) {
      const a = (TAU * s) / sides, x = Math.cos(a), y = Math.sin(a), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      const r = radii[i] * (1 + rough * (frac(Math.sin(i * 12.9 + s * 78.2) * 437.5) - 0.5));
      b.vert(p.x + nx * r, Math.max(0, p.y + ny * r), p.z + nz * r, nx, ny, nz, c, inCol(BARK, s % 2 ? 0.95 : 0.05), i % 2 ? 0.98 : 0.02);
    }
  });
  b.rows(first, pts.length, sides, { wrap: true });
}

// A bud: a small, blunt, four-sided cone. 4 triangles.
function bud(b, p, d, long, wide, c) {
  const e1 = Math.abs(d.y) > 0.8 ? V(1, 0, 0) : V(0, 1, 0); e1.addScaledVector(d, -e1.dot(d)).normalize();
  const e2 = V(0, 0, 0).crossVectors(d, e1), u = inCol(BARK, 0.5), tip = b.vert(p.x + d.x * long, p.y + d.y * long, p.z + d.z * long, d.x, d.y, d.z, c, u, 0.5), at = [];
  for (let s = 0; s < 4; s++) { const x = Math.cos(s * TAU / 4), y = Math.sin(s * TAU / 4), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y; at.push(b.vert(p.x + nx * wide / 2, p.y + ny * wide / 2, p.z + nz * wide / 2, nx, ny, nz, c, u + 0.01 * s, 0.4)); }
  for (let s = 0; s < 4; s++) b.tri(at[s], at[(s + 1) % 4], tip);
}

// A leaf from o along d. n: the way its upper side faces. It folds along its middle, and its tip droops or, when it
// is dry, curls. 12 triangles.
const lw = V(0, 0, 0);
function leaf(b, o, d, n, col, len, wide, droop, fold, c) {
  const first = b.count(), half = wide / 2, w = lw.crossVectors(d, n).normalize();
  for (let j = 0; j < 4; j++) {
    const t = j / 3, sag = droop * len * t * t, along = len * t * (1 - 0.18 * droop * t), cc = scaled(c, lerp(0.86, 1.04, t));
    for (const k of [-1, 0, 1]) {
      const up = k ? fold * half * (0.4 + 0.6 * t) : 0;
      b.vert(o.x + d.x * along + w.x * k * half + n.x * up, Math.max(0.05, o.y + d.y * along + w.y * k * half + n.y * up - sag), o.z + d.z * along + w.z * k * half + n.z * up,
        n.x - w.x * k * 0.35 + d.x * droop * t * 0.5, n.y + 0.2, n.z - w.z * k * 0.35 + d.z * droop * t * 0.5, cc, inCol(col, (k + 1) / 2), 0.004 + t * 0.99);
    }
  }
  b.rows(first, 4, 3);
}

// ---- The plant ----

// The look in summer of year 8, for callers that pass no stage. This plant has no bloom.
const SUMMER = { age: 8, leafGrow: 1, fall: 0, dead: 0, oldLeaves: false, oldDecay: 0 };

// Builds one plant. state is from plantState() in season.js; omit it for a sapling in summer.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = SUMMER) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group(), prng = makeRng(seed * 17 + 3), age = st.age;
  const T = Math.min(P.height_by_year_in.length, age - 1 + st.leafGrow); // Before leaf-out, the tree has last year's size.
  if (T <= 0.02) return { root, heads: [] };

  const vigor = prng.uniform(...P.vigor), turned = prng.uniform(0, TAU), dark = prng.next(), bend = [0, 1, 2, 3].map(() => prng.uniform(0, TAU)), lean = [prng.uniform(-1, 1) * P.lean, prng.uniform(-1, 1) * P.lean];
  const years = [0, ...P.height_by_year_in], heightAt = (t) => { const i = Math.min(years.length - 2, Math.floor(t)); return lerp(years[i], years[i + 1], t - i) * vigor; };
  const H = heightAt(T), b = builder(8192), marks = [], tips = [];
  // The trunk is a fixed, slightly crooked line. Its place at a height never changes.
  const trunk = (h, out) => out.set(lean[0] * h + P.crook * (Math.sin(h / 7 + bend[0]) - Math.sin(bend[0]) + 0.6 * (Math.sin(h / 3.1 + bend[1]) - Math.sin(bend[1]))) * Math.min(1, h / 12), h, lean[1] * h + P.crook * (Math.sin(h / 8 + bend[2]) - Math.sin(bend[2]) + 0.6 * (Math.sin(h / 3.6 + bend[3]) - Math.sin(bend[3]))) * Math.min(1, h / 12));
  const baseR = lerp(P.seedling_width_in, P.trunk_width_in, Math.pow(clamp01((T - 1) / 7), 1.25)) / 2, minR = Math.min(P.twig_width_in / 2, baseR * 0.8), trunkR = (h) => lerp(minR, baseR, Math.pow(clamp01(1 - h / H), 0.8));

  const barkC = rgb(P.bark_color), twigC = mix(rgb(P.young_stem_color), rgb(P.twig_color), ramp(0, 0.4, T - 1)), oldC = mix(twigC, barkC, ramp(1.5, 4, T));
  { // The trunk, with a ring every few inches.
    const n = Math.max(3, Math.min(20, Math.round(H / 3.2))), pts = [], radii = [];
    for (let i = 0; i <= n; i++) { const h = H * i / n; pts.push(trunk(h, V(0, 0, 0))); radii.push(trunkR(h) * (i ? 1 : 1.15)); }
    wood(b, pts, radii, 5, P.ridges * ramp(2, 5, T), oldC, twigC);
    tips.push({ p: pts[n], d: pts[n].clone().sub(pts[n - 1]).normalize(), id: 1, shoot: (heightAt(T) - heightAt(Math.floor(T - 1e-6))), n: 1, leader: true });
  }

  // A crooked line from p that starts along d and turns up a little. The steps are fixed, so growth only adds to it.
  const STEP = 2.4;
  const crooked = (rng, p, d, length, up, kink) => {
    const pts = [p.clone()], dir = d.clone();
    for (let s = 0; s < length - 1e-3; s += STEP) {
      dir.x += rng.uniform(-kink, kink); dir.y += rng.uniform(-kink, kink) * 0.8 + up; dir.z += rng.uniform(-kink, kink); dir.normalize();
      pts.push(pts[pts.length - 1].clone().addScaledVector(dir, Math.min(STEP, length - s)));
    }
    return { pts, dir };
  };
  const along = (pts, s, out) => { const i = Math.min(pts.length - 2, Math.floor(s / STEP)); return out.copy(pts[i]).addScaledVector(q2.subVectors(pts[i + 1], pts[i]).normalize(), s - i * STEP); };
  const q = V(0, 0, 0), q2 = V(0, 0, 0), side = V(0, 0, 0);

  // The branches. Each year's part of the trunk gets its branches in the next year.
  let id = 0;
  for (let y = 1; y < P.branches_by_year.length + 1; y++) for (let k = 0; k < P.branches_by_year[y - 1]; k++) {
    const i = id++, rng = makeRng(seed * 307 + i * 31 + 7), h0 = lerp(years[y - 1], years[y], clamp01(0.35 + 0.6 * (k + rng.uniform(0.1, 0.9)) / P.branches_by_year[y - 1])) * vigor;
    const born = y + rng.uniform(0, 0.15), old = T - born, az = turned + i * 2.4 + rng.uniform(-0.5, 0.5), rise = rng.uniform(...P.branch_rise), power = rng.uniform(...P.branch_vigor), most = Math.min(P.longest_branch_in, 3 + h0 * P.low_branch_share), spur = rng.next() < P.spurs;
    if (old <= 0.03) continue;
    const length = Math.min(most * power, (spur ? 1.6 : P.branch_growth_in) * power * Math.pow(old, 1.05)), d = V(Math.cos(az), Math.tan(rise), Math.sin(az)).normalize(), r0 = Math.min(trunkR(h0) * 0.62, minR * (1 + length * 0.07)), last = (spur ? 1.6 : P.branch_growth_in) * power;
    const { pts, dir } = crooked(rng, trunk(h0, V(0, 0, 0)), d, length, P.turn_up, P.kinks);
    wood(b, pts, pts.map((_, j) => lerp(r0, minR * 0.9, j / (pts.length - 1))), 4, P.ridges * ramp(1, 3, old), mix(twigC, barkC, ramp(1, 4, old)), twigC);
    tips.push({ p: pts[pts.length - 1], d: dir, id: 10 + i * 40, shoot: Math.min(last * 0.8, length), n: clamp01(old * 2) });
    // Short, thick twigs along the branch, first on one side, then on the other.
    for (let j = 0, s = rng.uniform(1.8, 3.4); s < length - 0.6; j++) {
      const r = makeRng(seed * 911 + i * 131 + j * 7), free = length - s, long = Math.min(r.uniform(2, 6.5), P.twig_growth * Math.pow(free, 0.8));
      along(pts, s, q);
      side.crossVectors(d, UP).normalize().multiplyScalar(j % 2 ? 1 : -1);
      const td = d.clone().multiplyScalar(r.uniform(0.25, 0.8)).addScaledVector(side, r.uniform(0.5, 1)).addScaledVector(UP, r.uniform(-0.1, 0.8)).normalize();
      const t = crooked(r, q, td, long, 0.05, P.kinks * 1.3);
      wood(b, t.pts, t.pts.map((_, e) => minR * lerp(0.95, 0.75, e / (t.pts.length - 1))), 3, P.ridges * 0.8, mix(twigC, barkC, 0.35 * ramp(1, 3, old)), twigC);
      tips.push({ p: t.pts[t.pts.length - 1], d: t.dir, id: 11 + i * 40 + j, shoot: Math.min(long, 1.8), n: clamp01(free / 2), small: true });
      s += r.uniform(...P.twig_gap_in);
    }
  }

  // The leaves: a group at each tip, on this year's shoot. Buds stand at the tips when the leaves are gone.
  const dead = !!st.dead, living = !dead && st.leafGrow > 0, decay = st.oldDecay || 0, grown = ramp(1, 4, T);
  const young = rgb(P.young_leaf_color), leafC = mix(rgb(P.leaf_colors[0]), rgb(P.leaf_colors[1]), dark), falls = S.fall_leaf_colors.map(rgb), clingC = rgb(S.clinging_leaf_color), budC = rgb(P.bud_color);
  const inner = Math.max(6, H * 0.22);
  for (const tip of tips) {
    const trng = makeRng(seed * 503 + tip.id * 97), nLeaves = Math.max(1, Math.round((tip.leader ? lerp(P.seedling_leaves, P.leader_leaves, grown) : tip.small ? trng.uniform(...P.twig_leaves) : trng.uniform(...P.tip_leaves)) * lerp(0.4, 1, tip.n)));
    const spin = trng.uniform(0, TAU), wakes = trng.uniform(0, 0.25), turnsAt = trng.uniform(0, 0.35), clings = trng.next() < S.clinging_tips, budSize = trng.uniform(0.85, 1.2);
    if (dead || st.fall > 0.6 || st.leafGrow < 0.15) { bud(b, tip.p, tip.d, P.bud_length_in * budSize, P.bud_length_in * 0.75 * budSize, budC); if (!tip.small && T > 1.5) bud(b, tip.p, side.copy(tip.d).addScaledVector(q2.set(Math.cos(spin), 0.3, Math.sin(spin)), 0.8).normalize().clone(), P.bud_length_in * 0.8, P.bud_length_in * 0.6, budC); }
    const depth = Math.hypot(tip.p.x - lean[0] * tip.p.y, tip.p.z - lean[1] * tip.p.y), light = lerp(P.inner_shade, 1, Math.max(ramp(1, inner, depth), ramp(0.7, 1, tip.p.y / H)));
    // e1, e2: the directions around the tip.
    const e1 = Math.abs(tip.d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0); e1.addScaledVector(tip.d, -e1.dot(tip.d)).normalize();
    const e2 = V(0, 0, 0).crossVectors(tip.d, e1);
    for (let j = 0; j < nLeaves; j++) {
      const r = makeRng(seed * 1301 + tip.id * 61 + j * 7), late = wakes + 0.2 * r.next(), drop = r.next(), tone = r.uniform(0.86, 1.14), big = r.uniform(0.7, 1.15), a = spin + j * 2.4 + r.uniform(-0.4, 0.4), open = r.uniform(0.3, 1.15), hue = r.next(), droop = r.uniform(0.1, 0.55), fold = r.uniform(0.1, 0.5), roll = r.uniform(-0.4, 0.4), shape = r.next(), sits = r.uniform(0.1, 0.9) * Math.pow(j / nLeaves, tip.leader ? 1.7 : 1), stays = clings && j < 2;
      const gone = !stays && drop < ramp(0.35, 1, st.fall) * 1.02, old = stays && (dead || st.fall > 0.95 || st.oldLeaves && decay < 0.5), fresh = living && !gone && !old;
      if (!fresh && !old) continue;
      const unfold = old ? 1 : ramp(late, late + 0.55, st.leafGrow);
      if (unfold <= 0.04) continue;
      const o = tip.p.clone().addScaledVector(tip.d, -sits * tip.shoot);
      // The leaves spread out around the tip. The lower ones stand wider. Gravity turns them toward level.
      const dir = tip.d.clone().multiplyScalar(lerp(1.4, open, unfold) * (1 - sits * 0.7)).addScaledVector(e1, Math.cos(a)).addScaledVector(e2, Math.sin(a)); dir.y = dir.y * 0.75 + 0.05; dir.normalize();
      const face = UP.clone().multiplyScalar(1).addScaledVector(q2.set(tip.p.x, 0, tip.p.z).normalize(), 0.75); q2.crossVectors(dir, UP).normalize(); face.addScaledVector(q2, roll).addScaledVector(dir, -face.dot(dir)).normalize();
      const len = lerp(P.seedling_leaf_length_in, P.leaf_length_in, grown) * big * (tip.small ? 0.88 : 1) * lerp(0.25, 1, unfold) * (old ? 0.8 : 1), col = T < 1.6 + shape * 1.6 ? SEEDLING : shape < 0.55 ? LEAF_A : LEAF_B;
      const turnC = ramp(turnsAt, turnsAt + 0.45, st.fall), fallC = hue < 0.5 ? mix(falls[0], falls[1], hue * 2) : mix(falls[1], falls[2], hue * 2 - 1);
      const c = old ? scaled(clingC, tone) : scaled(mix(mix(leafC, young, 1 - unfold), mix(fallC, falls[2], ramp(0.6, 1, st.fall) * 0.6), turnC), tone * light);
      leaf(b, o, dir, face, col, len, len * P.leaf_width_share * lerp(0.4, 1, unfold) * (old ? 0.7 : 1), droop + (old ? 0.35 : 0), old ? 0.9 : fold + (1 - unfold) * 0.6, c);
    }
    if (tip.p.y > H * 0.45 && !tip.small || tip.leader) marks.push(tip.p.clone());
  }

  const mesh = b.mesh(looks.mat);
  if (mesh) root.add(mesh);
  // The first head is a branch tip near the front, for the close camera of plant.html.
  return { root, heads: marks.sort((p, r) => r.z - p.z) };
}
