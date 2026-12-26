// Chamaecrista fasciculata (partridge pea): an annual. In May a seedling comes up with a few feather-like
// leaves. By July it is a bushy plant of arching, ferny leaves with open yellow flowers in the leaf axils,
// all along the stems. Flat pods follow from the bottom up. They turn from green to dark brown, split and
// twist. The leaves drop in fall, and bare red-brown stems with dark pods stand through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// It must be cheap, because its garden spacing is about 9 in. So a leaf is one folded strip with its
// leaflets cut out by the texture, a flower is one cupped disc, and a pod is one strip that can twist.
// The light code, the mipmaps and the geometry builder come from amorpha-canescens.js, which does not
// export them.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const TAU = Math.PI * 2, GOLDEN = Math.PI * (3 - Math.sqrt(5));
// Colors as linear [r, g, b] arrays: faster to mix than THREE.Color, once per vertex.
const hexCache = new Map();
const rgb = (hex) => {
  if (!hexCache.has(hex)) { const c = new THREE.Color(hex); hexCache.set(hex, [c.r, c.g, c.b]); }
  return hexCache.get(hex);
};
const mix = (a, b, t) => { t = clamp01(t); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
const scaled = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ---- Textures ----

// The atlas, 1024 x 512, in columns of u. The vertex color sets the main color of each part.
// * LEAF: a feather-like leaf with many narrow leaflets, in grays. v = 0 is its base.
// * FLOWER: a flower from the front: 5 uneven petals in grays, red at the base, with dark stamens.
// * POD: a flat pod with a row of seeds, in grays. * SOLID: plain white, for buds.
const LEAF = [0, 0.36], FLOWER = [0.36, 0.86], POD = [0.86, 0.95], SOLID = [0.95, 1];
const INSET = 0.004;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function atlas(P) {
  const W = 1024, H = 512, c = document.createElement('canvas'), rng = makeRng(29);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const gray = (v) => `rgb(${Math.round(v)},${Math.round(v)},${Math.round(v)})`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0 + w / 2, w); g.restore();
  };
  column(LEAF, (cx, w) => {
    const n = P.leaflet_pairs, half = w * 0.48, y0 = 46, step = (H - y0 - 44) / n;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = (i + 0.5) / n, len = half * Math.min(1, 0.68 + t * 1.3) * (1 - 0.42 * Math.pow(t, 3.5)) * rng.uniform(0.92, 1), v = rng.uniform(178, 226);
      g.save(); g.translate(cx + s * 3, y0 + (i + 0.5) * step); g.rotate(s > 0 ? rng.uniform(0.2, 0.32) : Math.PI - rng.uniform(0.2, 0.32));
      const wide = step * P.leaflet_fill;
      g.fillStyle = gray(v); g.beginPath(); g.ellipse(len / 2, 0, len / 2, wide / 2, 0, 0, TAU); g.fill();
      g.strokeStyle = gray(v + 26); g.lineWidth = 2; g.beginPath(); g.moveTo(4, 0); g.lineTo(len * 0.9, 0); g.stroke();
      g.restore();
    }
    g.strokeStyle = gray(236); g.lineWidth = 6; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H - 34); g.stroke();
  });
  column(FLOWER, (cx) => {
    const cy = H / 2;
    // The angle (0 = down, the big lower petal), length and width of each petal.
    for (const [deg, len, wide, red] of [[205, 170, 150, 1], [150, 176, 156, 1], [262, 196, 150, 1], [98, 198, 150, 1], [0, 236, 226, 0]]) {
      g.save(); g.translate(cx, cy); g.rotate(rad(deg)); // +y is down the canvas and up the disc's v.
      g.beginPath(); g.moveTo(-8, 0); g.bezierCurveTo(-wide * 0.62, len * 0.35, -wide * 0.62, len * 1.02, 0, len); g.bezierCurveTo(wide * 0.62, len * 1.02, wide * 0.62, len * 0.35, 8, 0); g.closePath();
      const f = g.createRadialGradient(0, 0, 8, 0, 0, len);
      f.addColorStop(0, red ? 'rgb(190,70,40)' : gray(200)); f.addColorStop(0.15, red ? 'rgb(225,150,110)' : gray(236)); f.addColorStop(0.24, gray(246)); f.addColorStop(1, gray(255));
      g.fillStyle = f; g.fill();
      g.strokeStyle = gray(212); g.lineWidth = 4; g.stroke(); // A soft edge, so the petals show apart.
      g.restore();
    }
    for (let i = 0; i < 10; i++) { // Stamens: dark red-brown, most of them toward the lower petal.
      const a = rad(rng.uniform(-75, 75)), len = rng.uniform(44, 92);
      g.strokeStyle = i % 4 ? 'rgb(96,26,30)' : 'rgb(150,70,30)'; g.lineWidth = 13;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(a) * len, cy + Math.cos(a) * len); g.stroke();
    }
    g.fillStyle = 'rgb(110,34,30)'; g.beginPath(); g.arc(cx, cy, 20, 0, TAU); g.fill();
  });
  column(POD, (cx, w) => {
    g.fillStyle = gray(250); g.beginPath(); g.moveTo(cx, 0); g.bezierCurveTo(cx - w * 0.6, 50, cx - w * 0.5, H - 60, cx, H); g.bezierCurveTo(cx + w * 0.5, H - 60, cx + w * 0.6, 50, cx, 0); g.fill();
    g.fillStyle = gray(196); g.beginPath(); g.moveTo(cx, 20); g.bezierCurveTo(cx - w * 0.4, 60, cx - w * 0.34, H - 80, cx, H - 24); g.bezierCurveTo(cx + w * 0.34, H - 80, cx + w * 0.4, 60, cx, 20); g.fill();
    for (let i = 0; i < 9; i++) { g.fillStyle = gray(140); g.fillRect(cx - w * 0.24, 62 + i * 46, w * 0.48, 9); }
  });
  column(SOLID, (cx, w) => { g.fillStyle = gray(255); g.fillRect(cx - w, 0, w * 2, H); });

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

// Leaves, flowers and pods share one material. The edges are soft: alpha is a share of the pixel, and it
// grows as the texture shrinks (alpha_boost), so leaves and flowers stay full far away.
function cardMaterial(P) {
  const G = P.glow;
  const m = new THREE.MeshStandardMaterial({ map: atlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.85,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float u = vMapUv.x;
  float isLeaf = 1.0 - step( ${f3(LEAF[1])}, u ), isFlower = ( 1.0 - isLeaf ) * ( 1.0 - step( ${f3(FLOWER[1])}, u ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  vec4 paint = textureLod( map, vMapUv, min( lod, 4.0 ) );
  diffuseColor.a = paint.a;`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = paint.rgb * vColor.rgb;')
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );
  if ( diffuseColor.a < 0.1 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `( isLeaf * ${f3(G.leaf_through)} + isFlower * ${f3(G.flower_through)} ) * behind * behind + isFlower * ${f3(G.flower_wrap)}`,
        '1.0', `isLeaf * ${f3(G.leaf_sky)} + isFlower * ${f3(G.flower_sky)}`));
  };
  const key = `partridge-pea|${[...Object.values(G), P.alpha_boost].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { mat: cardMaterial(P) };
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

// A round tube through the points. radii and colors: one per point.
function tube(b, pts, radii, colors, sides) {
  const first = b.count(), d = V(0, 0, 0), e1 = V(1, 0, 0), e2 = V(0, 0, 1);
  pts.forEach((p, i) => {
    d.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    e1.addScaledVector(d, -e1.dot(d)).normalize(); e2.crossVectors(d, e1); // Carry the frame along, so the tube does not twist.
    for (let s = 0; s < sides; s++) {
      const a = (TAU * s) / sides, x = Math.cos(a), y = Math.sin(a), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(p.x + nx * radii[i], p.y + ny * radii[i], p.z + nz * radii[i], nx, ny, nz, colors[i], 0.98, 0.5);
    }
  });
  b.rows(first, pts.length, sides, { wrap: true });
}

// A leaf: a strip, 3 vertices across, that arches over from `rise` by `arch`. fold: how far its two halves
// lift (0 = flat, 1 = closed, as the real leaf closes at night and when it dries).
const LEAF_ROWS = 4;
function leaf(b, p, yaw, rise, arch, len, width, fold, roll, c0, c1) {
  const first = b.count(), hx = Math.cos(yaw), hz = Math.sin(yaw), up = Math.sin(fold * 1.35), out = Math.cos(fold * 1.35);
  let x = p.x, y = p.y, z = p.z;
  for (let j = 0; j < LEAF_ROWS; j++) {
    const s = j / (LEAF_ROWS - 1), a = rise - arch * s, ca = Math.cos(a), sa = Math.sin(a);
    if (j) { const st = len / (LEAF_ROWS - 1); x += ca * hx * st; y = Math.max(0.12, y + sa * st); z += ca * hz * st; }
    const nx = -sa * hx, ny = ca, nz = -sa * hz, c = mix(c0, c1, s);
    for (const o of [-1, 0, 1]) {
      const w = (o * width) / 2, h = Math.abs(w) * up + w * roll;
      b.vert(x - hz * w * out + nx * h, Math.max(0.08, y + ny * h), z + hx * w * out + nz * h, nx * 0.6 + hz * o * 0.35 + hx * 0.2, ny * 0.6 + 0.45, nz * 0.6 - hx * o * 0.35 + hz * 0.2, c, inCol(LEAF, 0.5 + o * 0.5), 0.002 + s * 0.996);
    }
  }
  b.rows(first, LEAF_ROWS, 3);
}

// An open flower: one cupped disc that faces `f`, with its big petal toward the ground. open: 0 to 1.
const RIM = 8, REACH = 1 / Math.cos(Math.PI / RIM);
function flower(b, p, f, size, open, turn, c, deep) {
  const r = V(-f.z, 0, f.x).normalize(), u = V(0, 0, 0).crossVectors(r, f), first = b.count(); // u points down.
  if (u.y > 0) { u.negate(); r.negate(); }
  const R = size * 0.5 * lerp(0.45, 1, open), n = [f.x * 0.75, f.y * 0.75 + 0.5, f.z * 0.75];
  b.vert(p.x, p.y, p.z, n[0], n[1], n[2], deep, inCol(FLOWER, 0.5), 0.5);
  for (let i = 0; i < RIM; i++) {
    const a = (TAU * (i + 0.5)) / RIM + 0, ca = Math.cos(a), sa = Math.sin(a), k = REACH * 0.98, lift = R * (lerp(1.5, 0.42, open) + (i % 2 ? 0.16 : -0.1));
    const X = (r.x * sa + u.x * ca), Y = (r.y * sa + u.y * ca), Z = (r.z * sa + u.z * ca), q = R * k;
    b.vert(p.x + X * q + f.x * lift, p.y + Y * q + f.y * lift, p.z + Z * q + f.z * lift, n[0] + X * 0.35, n[1] + Y * 0.35, n[2] + Z * 0.35, c,
      inCol(FLOWER, 0.5 + 0.5 * Math.max(-1, Math.min(1, sa * k))), 0.5 + 0.496 * Math.max(-1, Math.min(1, ca * k)));
  }
  for (let i = 0; i < RIM; i++) b.tri(first, first + 1 + i, first + 1 + ((i + 1) % RIM));
}

// A pod (or a bud, with the SOLID column): a strip from p along d. twist: how far it has turned along its
// length, in radians. bow: how far it curves.
function pod(b, p, d, side, len, width, twist, bow, c, c2, col, rows) {
  const first = b.count(), e = V(0, 0, 0).crossVectors(d, side).normalize(), s1 = V(0, 0, 0).crossVectors(e, d);
  for (let j = 0; j < rows; j++) {
    const s = j / (rows - 1), a = twist * (s - 0.2), ca = Math.cos(a), sa = Math.sin(a), w = width / 2, off = bow * Math.sin(Math.PI * s) * len;
    const ax = s1.x * ca + e.x * sa, ay = s1.y * ca + e.y * sa, az = s1.z * ca + e.z * sa, nx = e.x * ca - s1.x * sa, ny = e.y * ca - s1.y * sa, nz = e.z * ca - s1.z * sa;
    const cc = mix(c, c2, 0.5 + 0.5 * Math.sin(a * 2)), wd = col === SOLID ? w * Math.max(0.06, Math.sin(Math.PI * Math.pow(s, 0.8))) : w, sg = ny < 0 ? -1 : 1;
    for (const o of [-1, 1]) b.vert(p.x + d.x * len * s + e.x * off + ax * wd * o, Math.max(0.05, p.y + d.y * len * s + e.y * off + ay * wd * o), p.z + d.z * len * s + e.z * off + az * wd * o,
      nx * sg, ny * sg + 0.4, nz * sg, cc, inCol(col, 0.5 + o * 0.5), 0.004 + s * 0.992);
  }
  b.rows(first, rows, 2);
}

// ---- The plant ----

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, oldLeaves: false, oldDecay: 0, winter: 0, maturity: 1, lastMaturity: 1, bloomYear: 1, oldBloomYear: 1, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
// It is an annual (see `annual` in season.js), so each year's plant is new and has its full size. The dead
// plant of December and last year's plant of January are the same drawing.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const { min: lo, max: hi } = plant.height_in.value, W = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 17 + 9);
  const H = bell(prng, lo, hi), tall = (H - lo) / (hi - lo);
  // An estimate: a taller plant is also wider, so the width follows the height in part.
  const R = (lerp(bell(prng, W.min, W.max), lerp(W.min, W.max, tall), 0.5) / 2) * P.reach;
  const turned = prng.uniform(0, TAU), windward = prng.uniform(0, TAU), lean = prng.uniform(...P.lean) * H, plantTone = prng.uniform(0.92, 1.08), plantHue = prng.next();
  const stems = builder(1024), cards = builder(6000), marks = [];

  // One year's plant. old: last year's, which goes in spring.
  function annual(old) {
    const dead = old || st.dead, fall = dead ? 1 : st.fall, worn = dead ? st.winter : 0, gone = old ? st.oldDecay : 0;
    const phase = dead ? 5 : st.head;
    // The flowers' own clock. The first ones open while the last part of the stems still grows, before the plant's bloom starts.
    const flowering = !dead && phase >= 1 && phase < 2 ? 2 - (1 - st.stemGrow) * 2 : phase;
    const g = dead ? 1 : Math.max(P.seedling_height * lerp(0.35, 1, st.leafGrow), st.stemGrow);
    if (g <= 0.02) return;
    const fallen = gone * 0.75 + worn * 0.1, cf = Math.cos(fallen), sf = Math.sin(fallen), lx = Math.cos(windward), lz = Math.sin(windward);
    // Leans the whole dead plant over, toward the wind side.
    const settle = (v) => { const a = v.x * lx + v.z * lz, k = a * cf + v.y * sf - a; v.y = Math.max(0.05, v.y * cf - a * sf * 0.5); v.x += lx * k; v.z += lz * k; return v; };

    // Stem color: green, then yellow in fall, then red-brown, then gray-brown in late winter.
    const stemC = (low) => mix(mix(mix(mix(rgb(P.stem_color), rgb(P.stem_color_2), low), rgb(S.fall_stem_color), ramp(0.1, 0.55, fall)), rgb(S.dead_stem_color), ramp(0.6, 1, fall)), rgb(S.worn_color), worn * 0.7);

    // One axis: the main stem, or a branch. path(q) is its full-grown line, gr how much of it has grown.
    function axis(id, path, gr, len, radius, isMain) {
      const n = Math.max(5, Math.min(P.max_nodes, Math.round(len / P.node_spacing_in))), rows = isMain ? 7 : 5, pts = [], radii = [], cols = [];
      for (let j = 0; j < rows; j++) { const s = j / (rows - 1); pts.push(settle(path(gr * s))); radii.push(radius * lerp(0.6, 1, gr) * lerp(1, 0.42, s)); cols.push(scaled(stemC(1 - s), plantTone)); }
      tube(stems, pts, radii, cols, 3);
      const zero = isMain ? 0.04 : 0.1, side0 = makeRng(seed * 41 + id).uniform(0, TAU);
      for (let i = 0; i < n; i++) {
        const rng = makeRng(seed * 211 + id * 53 + i), f = lerp(zero, 1, (i + rng.uniform(0, 0.4)) / (n - 0.6)), big = rng.uniform(0.82, 1.15), jy = rng.uniform(-0.5, 0.5), rise = rad(rng.uniform(...P.leaf_rise_deg)), arch = rad(rng.uniform(...P.leaf_arch_deg)), pick = rng.next(), keep = rng.next(), roll = rng.uniform(-0.5, 0.5), shade = rng.uniform(0.84, 1.12), early = rng.next();
        const age = gr - f + (gr >= 1 ? 0.12 : 0.05); // How long ago the stem's tip passed this node.
        if (age <= 0) continue;
        const wide = ramp(0, 0.2, age), at = path(Math.min(f, gr)), ahead = path(Math.min(1, f + 0.05)), behind = path(Math.max(0, f - 0.05)), dir = ahead.clone().sub(behind).normalize();
        const p = settle(at.clone());
        // Leaves stand on two sides of the stem, turned a little toward the outside of the plant.
        const yaw = isMain ? side0 + i * 2.6 + jy : Math.atan2(dir.z, dir.x) + (i % 2 ? 1 : -1) * rng.uniform(0.7, 1.35) + jy * 0.4;

        // The leaf. It drops in fall, from the bottom up; a few dry, folded ones stay.
        const drop = ramp(0.1, 0.85, fall) * 1.25 - 0.25 * f, stay = keep > drop || (keep < S.dead_leaf_keep && !(old && keep < gone * S.dead_leaf_keep * 1.2));
        if (stay && !(dead && keep >= S.dead_leaf_keep)) {
          const dry = ramp(0.55, 0.95, fall), young = ramp(0.5, 0.05, age) * (phase < 3 ? 1 : 0.4), end = isMain ? 1 : 0.92;
          const green = mix(mix(rgb(P.leaf_color), rgb(P.leaf_color_2), pick * 0.6 + plantHue * 0.4), rgb(P.leaf_young_color), young);
          const turn = mix(green, mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), pick), clamp01(fall * 2.4 - early * 0.5)), c = scaled(mix(mix(turn, rgb(S.dead_leaf_color), dry), rgb(S.worn_color), worn * 0.5), shade * plantTone);
          const L = lerp(...P.leaf_length_in, rng.next()) * big * end * lerp(0.3, 1, wide) * lerp(1, 0.72, ramp(0.75, 1, f)) * lerp(0.75, 1, ramp(0, 0.3, f)) * lerp(1, 0.75, dry);
          leaf(cards, p, yaw, lerp(rise + (1 - wide) * 0.7, -0.9, dry), lerp(arch, 0.5, dry), L, L * P.leaf_width_share * lerp(0.6, 1, wide), lerp(P.leaf_fold, 0.85, Math.max(dry, (1 - wide) * 0.8)), roll, scaled(c, 0.82), c);
          // Short side shoots in the leaf axils: a second, smaller leaf fills the plant.
          if (!dry && rng.next() < P.axil_leaf_share) leaf(cards, p, yaw + (i % 2 ? 1.3 : -1.3) + jy, rise * 0.7 + 0.5, arch * 1.2, L * 0.72, L * 0.72 * P.leaf_width_share, P.leaf_fold, -roll, scaled(c, 0.78), scaled(c, 0.96));
        }

        // Flowers and pods, in the leaf axils of the upper part of each stem.
        if (phase < 1 || f < P.flower_zone || gr < 0.9) continue;
        const h = ramp(P.flower_zone, 1, f);
        for (let k = 0; k < P.flowers_per_node; k++) {
          const fr = makeRng(seed * 409 + id * 97 + i * 7 + k), start = 2 - S.flower_lead + (h * 0.4 + k * 0.62 / P.flowers_per_node + fr.uniform(-0.16, 0.2)) * S.bloom_spread, stop = start + S.flower_lasts, has = fr.next(), fy = yaw + (k % 2 ? 1 : -1) * fr.uniform(0.5, 1.3) + 0.4, face = fr.uniform(0, 0.95), out = fr.uniform(0.35, 0.8), sz = P.flower_size_in * fr.uniform(0.82, 1.12), sets = fr.next(), lift = fr.uniform(-0.2, 0.7);
          if (has > P.flower_share) continue;
          const q = V(p.x + Math.cos(fy) * out, p.y + lift, p.z + Math.sin(fy) * out);
          if (flowering < start) { // A pointed yellow-green bud.
            const near = ramp(start - 0.9, start, flowering) * ramp(0.9, 1, gr);
            if (near > 0.15) pod(cards, p, V(Math.cos(fy) * 0.7, 0.7, Math.sin(fy) * 0.7).normalize(), V(-Math.sin(fy), 0.1, Math.cos(fy)), P.bud_length_in * near, P.bud_length_in * 0.5 * near, 0.5, 0.1, mix(rgb(P.bud_color), rgb(P.flower_color), near * near), mix(rgb(P.bud_color), rgb(P.flower_color), near), SOLID, 3);
          } else if (flowering < stop) {
            const open = ramp(start - 0.02, start + 0.1, flowering) * lerp(1, 0.55, ramp(stop - 0.12, stop, flowering));
            const F = V(Math.cos(fy), face, Math.sin(fy)).normalize(), c = scaled(mix(rgb(P.flower_color), rgb(P.flower_color_2), fr.next()), fr.uniform(0.94, 1.05));
            flower(cards, q, F, sz, open, 0, c, c);
            marks.push(q.clone());
          } else if (sets < P.pod_share) {
            const grow = dead ? 1 : ramp(stop, stop + 0.5, flowering), ripe = dead ? 1 : clamp01(ramp(stop + 0.55, stop + 1.15, flowering) + ramp(3.7, 4.1, flowering));
            const splitAt = fr.uniform(0.1, 1), split = dead ? ramp(splitAt * 0.5 - 0.1, splitAt * 0.5 + 0.12, worn + 0.12) : ripe * ramp(3.85, 4.1, flowering) * (splitAt < 0.3 ? 0.6 : 0), hold = fr.next(), turnDir = fr.next() < 0.5 ? -1 : 1, up = fr.uniform(...P.pod_rise), bow = fr.uniform(-0.12, 0.12), len = lerp(...P.pod_length_in, fr.next()) * lerp(0.35, 1, grow), hue = fr.next();
            if (dead && hold < worn * (1 - S.pod_keep) || (old && hold < gone)) continue;
            const ripeC = mix(rgb(S.pod_ripe_color), rgb(S.pod_ripe_color_2), hue), c = mix(mix(mix(rgb(P.pod_color), rgb(S.pod_turn_color), ramp(0.05, 0.5, ripe)), ripeC, ramp(0.4, 1, ripe)), rgb(S.worn_color), worn * 0.4), inner = mix(c, rgb(S.pod_inner_color), split * 0.75);
            pod(cards, p, V(Math.cos(fy), up, Math.sin(fy)).normalize(), V(-Math.sin(fy) * 0.35, 1, Math.cos(fy) * 0.35), len, P.pod_width_in * lerp(0.4, 1, grow), split * turnDir * fr.uniform(2.2, 4.4), bow * (1 + split), scaled(c, plantTone), scaled(inner, plantTone), POD, split > 0.05 ? 6 : 3);
            if (flowering > 3.4) marks.push(q.clone());
          }
        }
      }
    }

    const wob = makeRng(seed * 23 + 3), s1 = wob.uniform(-1, 1) * P.stem_sway * H, s2 = wob.uniform(-1, 1) * P.stem_sway * H, mainH = Math.sqrt(Math.max(1, H * H - lean * lean)) - P.top_leaf_in;
    const main = (q) => V(lx * lean * q * q - lz * Math.sin(Math.PI * q) * s1, mainH * q, lz * lean * q * q + lx * Math.sin(Math.PI * 1.5 * q) * s2);
    axis(0, main, g, mainH, P.stem_width_in / 2, true);
    const nB = Math.round(lerp(...P.branches, clamp01(tall * 0.7 + 0.3 * prng.next())));
    for (let i = 0; i < nB; i++) {
      const br = makeRng(seed * 131 + i), f0 = lerp(P.branch_zone[0], P.branch_zone[1], (i + br.uniform(0, 0.7)) / nB), gr = clamp01((g - f0 * 0.8) / (1 - f0 * 0.8)), yaw = turned + i * GOLDEN + br.uniform(-0.4, 0.4);
      if (gr < 0.06) continue;
      // Low branches reach far out and turn up; high ones are shorter and steeper.
      const reach = R * lerp(1, 0.5, ramp(P.branch_zone[0], P.branch_zone[1], f0)) * br.uniform(0.68, 1.02), top = mainH * lerp(P.branch_top[0], P.branch_top[1], br.next()), base = main(f0), rises = Math.max(1.5, top - base.y), curve = br.uniform(...P.branch_curve), sway = br.uniform(-1, 1) * 0.12 * reach;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const path = (q) => { const o = reach * ((1 + curve) * q - curve * q * q), s = Math.sin(Math.PI * q) * sway; return V(base.x + cy * o - sy * s, base.y + rises * (q * (1 - curve * 0.6) + curve * 0.6 * q * q), base.z + sy * o + cy * s); };
      axis(i + 1, path, gr, Math.hypot(reach, rises), P.stem_width_in * 0.36, false);
    }
  }
  if (st.leafGrow > 0) annual(false);
  if (((st.dead && !st.leafGrow) || st.oldLeaves || st.oldStems) && st.lastMaturity > 0) annual(true);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), cards.mesh(looks.mat)]) if (mesh) root.add(mesh);
  // The first head is the one nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.z - a.z) };
}
