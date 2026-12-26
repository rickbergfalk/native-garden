// Amorpha canescens (leadplant): a low, open, woody shrub. Silver-gray, feather-like leaves make a soft gray
// mass, and groups of slim violet spikes with orange anthers stand at the tips of the shoots.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The woody frame: every part of the plant is a function of one number, its size (see sizeOf). A plant starts
// the year at last year's size and grows to this year's size while the leaves grow. So the same frame stands
// before and after New Year, and through leaf-out. A branch has old wood (its first part) and one year's
// shoot (the rest). Last year's shoots stand as bare twigs with dry spikes. In May new leaves come out on the
// old wood, new shoots grow, and the old twigs break off one by one.
// The light code, the mipmaps and the geometry builder come from symphyotrichum-oblongifolium.js.

import * as THREE from 'three';
import { makeRng, bell, stemMaterial, lerp } from '../parts.js';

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

// The atlas, 1600 x 512, in columns of u. v = 0 is the first row of the canvas, and each part grows from there.
// * LEAF: a feather-like leaf with many leaflets, in grays. The vertex color sets its green.
// * BUD: a spike of woolly buds, in grays. * SEED: a loose spike of small pods, in grays.
// * OPEN: a spike of violet flowers with orange anthers, in its own colors.
const LEAF = [0, 0.28], BUD = [0.28, 0.52], OPEN = [0.52, 0.76], SEED = [0.76, 1];
const INSET = 0.004;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function atlas(P) {
  const W = 1600, H = 512, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const gray = (v) => `rgb(${Math.round(v)},${Math.round(v)},${Math.round(v)})`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0 + w / 2, w); g.restore();
  };
  const oval = (x, y, a, len, wide, tone) => { // From x, y along the angle a.
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = tone; g.beginPath(); g.ellipse(len / 2, 0, len / 2, wide / 2, 0, 0, TAU); g.fill();
    g.restore();
  };
  column(LEAF, (cx, w) => {
    const n = P.leaflet_pairs, half = w * 0.47;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = (i + 0.5) / n, y = 26 + t * (H - 60), len = half * Math.min(1, 0.62 + t * 2.2) * (1 - 0.5 * Math.pow(t, 5)) * rng.uniform(0.9, 1), a = (s > 0 ? 0 : Math.PI) + s * rng.uniform(0.14, 0.3), wide = ((H - 60) / n) * rng.uniform(0.8, 0.96), v = rng.uniform(165, 205);
      oval(cx, y, a, len, wide, gray(v + 40)); // A pale, woolly edge.
      oval(cx + s * 5, y, a, len - 10, wide * 0.62, gray(v));
    }
    oval(cx, H - 48, Math.PI / 2, 44, 24, gray(225));
    g.strokeStyle = gray(245); g.lineWidth = 6; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H - 24); g.stroke();
  });
  // The spikes are long and slim, but their columns are not, so everything in them is drawn too wide.
  const WIDE = 3.6, floret = (x, y, a, len, wide, tone) => { g.save(); g.translate(x, y); g.scale(WIDE, 1); oval(0, 0, a, len, wide, tone); g.restore(); };
  // A spike: a thin stalk, then a slim body to a blunt tip. body(t): half the width at the height t.
  const body = (t) => Math.sqrt(clamp01(t / 0.1)) * Math.pow(clamp01((1 - t) / 0.75), 0.42);
  const stalk = (cx, v) => { g.strokeStyle = gray(v); g.lineWidth = 26; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H * 0.2); g.stroke(); };
  column(BUD, (cx, w) => {
    stalk(cx, 190);
    for (let i = 0; i < 420; i++) {
      const t = 0.06 + 0.92 * (i / 420), r = body(t) * w * 0.36, x = rng.uniform(-1, 1), v = lerp(250, 175, x * x) * rng.uniform(0.78, 1.04);
      floret(cx + x * r, t * H - 6, Math.PI / 2 - x * 0.9, 15, 9, gray(Math.min(255, v)));
    }
  });
  column(OPEN, (cx, w) => {
    stalk(cx, 120);
    for (let i = 0; i < 360; i++) {
      const t = 0.05 + 0.92 * (i / 360), r = body(t) * w * 0.3, x = rng.uniform(-1, 1), k = 1 - 0.3 * x * x, hue = rng.next(), calyx = rng.next() < 0.16;
      floret(cx + x * r, t * H - 8, Math.PI / 2 - x * 1.2 + rng.uniform(-0.3, 0.3), 23, 10, rgbCss(calyx ? P.calyx_colors : P.floret_colors, hue, k * rng.uniform(0.7, 1.2)));
    }
    for (let i = 0; i < P.anthers; i++) { // Anthers, most of them at the outline.
      const t = 0.05 + 0.92 * rng.next(), sgn = rng.next() < 0.5 ? -1 : 1, r = body(t) * w * 0.44 * sgn * Math.sqrt(rng.next());
      floret(cx + r, t * H, 0, 6.5, 6.5, rgbCss(P.anther_colors, rng.next(), 1));
    }
  });
  column(SEED, (cx, w) => {
    g.strokeStyle = gray(150); g.lineWidth = 20; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H * 0.95); g.stroke();
    for (let i = 0; i < 125; i++) {
      const t = 0.08 + 0.9 * (i / 125), r = body(t) * w * 0.24, x = rng.uniform(-1, 1), v = rng.uniform(105, 255) * (1 - 0.3 * x * x);
      floret(cx + x * r, t * H - 6, Math.PI / 2 - x * 1.1 + rng.uniform(-0.4, 0.4), 19, 10, gray(v));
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

const rgbCss = ([a, b], t, k) => {
  const c = new THREE.Color(a).lerp(new THREE.Color(b), t).multiplyScalar(k);
  return `#${c.getHexString()}`;
};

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

// Leaves and spikes share one material. Woolly leaves scatter light, so they get extra light from the sky.
// The edges are soft: alpha is a share of the pixel, and it grows as the texture shrinks (alpha_boost).
function cardMaterial(P) {
  const G = P.glow;
  const m = new THREE.MeshStandardMaterial({ map: atlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.95,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float u = vMapUv.x;
  float isLeaf = 1.0 - step( ${f3(LEAF[1])}, u );
  float isOpen = step( ${f3(OPEN[0])}, u ) * ( 1.0 - step( ${f3(OPEN[1])}, u ) );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 100 px wide, so the texture's columns do not blend together.
  vec4 paint = textureLod( map, vMapUv, min( lod, 4.0 ) );
  diffuseColor.a = paint.a;`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = paint.rgb * vColor.rgb;')
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );
  if ( diffuseColor.a < 0.1 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `( isLeaf * ${f3(G.leaf_through)} + isOpen * ${f3(G.flower_through)} ) * behind * behind`,
        '1.0',
        `isLeaf * ${f3(G.leaf_sky)} + isOpen * ${f3(G.flower_sky)}`));
  };
  const key = `leadplant|${[...Object.values(G), P.alpha_boost].map(f3).join(',')}`;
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
const UP = V(0, 1, 0);

// A thin round stem through the points, 3 sides.
function tube(b, pts, r0, r1, c0, c1) {
  const first = b.count(), d = V(0, 0, 0), e1 = V(1, 0, 0), e2 = V(0, 0, 1), last = pts.length - 1;
  pts.forEach((p, i) => {
    d.subVectors(pts[Math.min(i + 1, last)], pts[Math.max(i - 1, 0)]).normalize();
    e1.addScaledVector(d, -e1.dot(d)).normalize(); e2.crossVectors(d, e1);
    const r = lerp(r0, r1, i / last), c = mix(c0, c1, i / last);
    for (let s = 0; s < 3; s++) {
      const a = (TAU * s) / 3, x = Math.cos(a), y = Math.sin(a), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, c, 0.2, 0.5);
    }
  });
  b.rows(first, pts.length, 3, { wrap: true });
}

// A point on a branch: a quadratic curve from a to c, with b as its control point.
const onCurve = (s, t, out) => out.set(0, 0, 0).addScaledVector(s.a, (1 - t) * (1 - t)).addScaledVector(s.b, 2 * t * (1 - t)).addScaledVector(s.c, t * t);

// A leaf from o along d (level and up), with its sides along w. It folds along its middle and droops. 8 triangles.
function leaf(b, o, d, w, light, len, wide, droop, fold, c0, c1) {
  const first = b.count();
  for (let j = 0; j < 3; j++) {
    const t = j / 2, c = mix(c0, c1, t), x = o.x + d.x * len * t, y = o.y + d.y * len * t - droop * len * t * t, z = o.z + d.z * len * t, half = wide / 2;
    for (const k of [-1, 0, 1]) b.vert(x + w.x * k * half, Math.max(0.05, y + w.y * k * half + (k ? fold * half : 0)), z + w.z * k * half, light.x - w.x * k * 0.3, light.y, light.z - w.z * k * 0.3, c, inCol(LEAF, (k + 1) / 2), 0.004 + t * 0.99);
  }
  b.rows(first, 3, 3);
}

// A spike from o along d, bent up a little: cards that cross along its axis. look(t) gives the picture
// and the color at the height t, so the flowers can climb.
function spike(b, o, d, len, wide, turn, cards, segs, look) {
  const e1 = Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0); e1.addScaledVector(d, -e1.dot(d)).normalize();
  const e2 = V(0, 0, 0).crossVectors(d, e1), lift = 0.22 * (1 - Math.abs(d.y));
  for (let i = 0; i < cards; i++) {
    const a = turn + (Math.PI * i) / cards, cx = Math.cos(a), cy = Math.sin(a), wx = e1.x * cx + e2.x * cy, wy = e1.y * cx + e2.y * cy, wz = e1.z * cx + e2.z * cy;
    for (let j = 0; j < segs; j++) {
      const first = b.count(), { col, c } = look((j + 0.5) / segs);
      for (const t of [j / segs, (j + 1) / segs]) {
        const x = o.x + d.x * len * t, y = o.y + d.y * len * t + lift * len * t * t, z = o.z + d.z * len * t;
        for (const k of [-1, 1]) b.vert(x + (wx * k * wide) / 2, Math.max(0.05, y + (wy * k * wide) / 2), z + (wz * k * wide) / 2, wx * k * 0.8 + d.x * 0.2, wy * k * 0.5 + 0.6, wz * k * 0.8 + d.z * 0.2, c, inCol(col, (k + 1) / 2), 0.004 + t * 0.992);
      }
      b.rows(first, 2, 2);
    }
  }
}

// ---- The plant ----

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5 };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group(), prng = makeRng(seed * 17 + 3), spread = plant.spread_in.value;
  const fullH = bell(prng, plant.height_in.value.min, plant.height_in.value.max) * P.height_share;
  const fullR = (bell(prng, spread.min, spread.max) / 2) * P.width_share;
  const turned = prng.uniform(0, TAU), tint = prng.next(), silver = prng.next(), lump = [prng.uniform(0, TAU), prng.uniform(0, TAU)];
  const tipX = prng.uniform(-1, 1) * P.lopsided, tipZ = prng.uniform(-1, 1) * P.lopsided;

  // The size at the end of a year, 0 to 1. The whole frame follows from it.
  const round = (x) => Math.round(x * 20) / 20; // The yard rounds st.maturity to 0.05.
  const sizeOf = (bloomYear, maturity) => bloomYear > 0 ? lerp(S.first_bloom_size, 1, Math.min(1, (bloomYear - 1) / (P.frame_years - 1))) : S.young_size * round(maturity);
  const size0 = sizeOf(st.oldBloomYear, st.lastMaturity), size1 = sizeOf(st.blooms ? st.bloomYear : 0, st.maturity);
  // The frame grows with the leaves: 0 before leaf-out, 1 from midsummer until the next spring.
  const size = lerp(size0, size1, st.leafGrow);
  if (size <= 0) return { root, heads: [] };

  const stems = builder(2048), cards = builder(16384), marks = [];
  const R = fullR * lerp(0.2, 1, size), H = fullH * lerp(0.3, 1, size), count = Math.max(3, P.branches * Math.pow(size, 1.3));
  // A place on the outline: direction ph, height h (0 to 1), out from the middle by k.
  const place = (ph, h, k) => {
    const r = R * k * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(h - P.widest_at) / (h > P.widest_at ? 1.06 - P.widest_at : 1.3 * P.widest_at), 2))) * (1 + P.lumps * (Math.sin(ph * 2 + lump[0]) + Math.sin(ph * 3 + lump[1])));
    return V(Math.cos(ph) * r + tipX * h * R, h * H * lerp(1, k, 0.7), Math.sin(ph) * r + tipZ * h * R);
  };

  // This year's state. dry: how far the leaves and the shoots have died.
  const dead = !!st.dead, living = !dead && st.leafGrow > 0, decay = st.oldDecay || 0;
  const oldTwigs = st.oldLeaves && decay < 1; // Last year's shoots, while they break off in spring.
  const fallen = dead ? 1 : st.fall, blooming = dead ? (st.leafGrow > 0 ? st.bloomYear : st.oldBloomYear) > 0 : st.blooms;
  // A shoot grows a part of its length with its leaves, and the rest until the bloom.
  const rise = dead ? 1 : st.blooms ? lerp(st.leafGrow, st.stemGrow, 0.5) : st.leafGrow;
  // The clock of the flowers: it runs on the growth of the stems until the bloom starts (head jumps from 1 to 2).
  const clock = dead ? 5 : st.head < 2 ? 2 - (1 - st.stemGrow) * 2 : st.head;

  const wood0 = rgb(P.wood_color), wood1 = rgb(P.twig_color), shootC = rgb(P.shoot_color), dryC = rgb(S.dead_stem_color);
  const young = rgb(P.young_leaf_color), leafC = mix(rgb(P.leaf_colors[0]), rgb(P.leaf_colors[1]), silver), fallC = rgb(S.fall_leaf_color);
  const petal = mix(rgb(P.flower_tints[0]), rgb(P.flower_tints[1]), tint);

  // The main stems: from the crown, out and up. Each branch belongs to the main stem nearest to its direction.
  const mains = [];
  for (let m = 0; m < P.main_stems; m++) {
    const rng = makeRng(seed * 211 + m * 17), ph = turned + ((m + rng.uniform(-0.3, 0.3)) * TAU) / P.main_stems, h = rng.uniform(...P.main_height), k = rng.uniform(0.3, 0.55);
    const a = V(Math.cos(ph), 0, Math.sin(ph)).multiplyScalar(R * rng.uniform(0.03, 0.14)), c = place(ph + rng.uniform(-0.3, 0.3), h, k); c.y = h * H;
    const b = a.clone().lerp(c, 0.55); b.y = c.y * rng.uniform(0.2, 0.4); b.x += rng.uniform(-1, 1) * R * 0.16; b.z += rng.uniform(-1, 1) * R * 0.16;
    mains.push({ ph, a, b, c, used: 0 });
  }
  const q = V(0, 0, 0), d = V(0, 0, 0), w = V(0, 0, 0), light = V(0, 0, 0), path = (s, t0, t1, n) => Array.from({ length: n + 1 }, (_, i) => onCurve(s, lerp(t0, t1, i / n), V(0, 0, 0)));

  for (let i = 0; i < Math.ceil(count); i++) {
    const rng = makeRng(seed * 307 + i * 31 + 7), grown = Math.min(1, count - i); // The newest branch is still short.
    const h = lerp(P.lowest, 1, Math.pow(frac(i * 0.7548777 + 0.45), 0.85)), ph = turned + frac(i * 0.5698403) * TAU, reach = rng.uniform(...P.reach) * (rng.next() < 0.1 ? 1.12 : 1);
    let main = mains[0], best = 9;
    for (const m of mains) { const D = Math.abs(frac((ph - m.ph) / TAU + 0.5) - 0.5); if (D < best) { best = D; main = m; } }
    const from = clamp01(lerp(0.12, 0.95, h) + rng.uniform(-0.12, 0.08)), tip = place(ph, h, reach), a = onCurve(main, from, V(0, 0, 0));
    main.used = Math.max(main.used, from * grown);
    tip.lerpVectors(a, tip, grown);
    const b = V(lerp(a.x, tip.x, rng.uniform(0.5, 0.75)), lerp(a.y, tip.y, rng.uniform(0.15, 0.4)), lerp(a.z, tip.z, rng.uniform(0.5, 0.75)));
    const s = { a, b, c: tip }, thick = P.branch_width_in / 2 * lerp(0.6, 1, size), wood = P.wood_share, length = a.distanceTo(tip), out = V(Math.cos(ph), 0.55, Math.sin(ph)).normalize();
    const flowers = rng.next() > P.no_flower_share, nSpikes = Math.round(rng.uniform(...P.spikes) * lerp(0.6, 1, size)), lag = rng.uniform(...S.shoot_lag), breaks = rng.uniform(0.25, 0.95), shade = rng.uniform(0.92, 1.08) * lerp(0.82, 1, h);

    // The old wood: the same in every season.
    tube(stems, path(s, 0, wood, 3), thick, thick * 0.65, wood0, wood1);

    // One year's shoot, with its spikes. up: how much of its length it has. old: last year's.
    const shoot = (up, old, c, tick) => {
      const end = lerp(wood, 1, up);
      if (up > 0.03) tube(stems, path(s, wood, end, 3), thick * 0.65, thick * 0.35, mix(c, wood1, old ? 0 : 0.35), c);
      if (!flowers || !blooming && !old || old && !(st.oldBloomYear > 0)) return;
      const swell = old || dead ? 1 : ramp(0.55, 1, st.stemGrow);
      if (swell < 0.05) return;
      onCurve(s, Math.max(0, end - 0.08), q); onCurve(s, end, d); const top = d.clone(); d.sub(q).normalize(); const axis = d.clone().addScaledVector(UP, 0.35).normalize();
      for (let j = 0; j < nSpikes; j++) {
        const r = makeRng(seed * 503 + i * 97 + j * 7), az = ph + j * 2.4 + r.uniform(-0.4, 0.4), len = P.spike_length_in * (j ? r.uniform(0.42, 0.85) : r.uniform(0.85, 1.2)) * lerp(0.35, 1, swell) * lerp(0.75, 1, grown), late = lag + (j ? S.side_lag * r.next() : 0), turn = r.uniform(0, 1), t = r.uniform(0.88, 1.12), keep = r.next(), lean = r.uniform(0.45, 1.05);
        if (keep < S.spike_loss * (old ? 1 : fallen) || (old && keep < S.spike_loss + decay)) continue; // Some break off in the fall.
        // The first spike continues the shoot. The others stand around it and lean out.
        const dir = axis.clone(); if (j) dir.addScaledVector(V(Math.cos(az), 0.1, Math.sin(az)), lean).normalize();
        const base = j ? onCurve(s, end - r.uniform(0.01, 0.09), V(0, 0, 0)) : top.clone();
        if (tick >= S.dry_spike_at) { // Dry spikes need fewer triangles.
          const k = ramp(S.dry_spike_at, S.dry_spike_at + 0.6, tick), cc = scaled(mix(rgb(S.spent_spike_color), rgb(S.dry_spike_color), k), t);
          spike(cards, base, dir, len * 0.95, P.spike_width_in * 0.85, turn, 2, 2, () => ({ col: SEED, c: cc }));
          continue;
        }
        // The flowers open from the base to the tip, and fade in the same order.
        const front = ramp(1.96 + late, 1.96 + late + S.climb, tick) * 1.15, back = ramp(1.96 + late + S.open_for, 1.96 + late + S.open_for + S.climb, tick) * 1.15;
        spike(cards, base, dir, len, P.spike_width_in * lerp(0.7, 1, swell), turn, 3, 4, (u) => {
          if (u < back) return { col: BUD, c: scaled(rgb(S.spent_spike_color), t) };
          if (u < front) return { col: OPEN, c: scaled(petal, t * 1.05) };
          return { col: BUD, c: scaled(mix(rgb(P.bud_color), rgb(P.bud_ripe_color), ramp(1.6, 2.1, tick)), t) };
        });
        if (j === 0 && h > 0.3 && h < 0.85) marks.push(base.clone().addScaledVector(dir, len * 0.4));
      }
    };
    if (oldTwigs && decay < breaks) shoot(lerp(1, 0.4, decay), true, dryC, 5);
    if (living || dead) shoot(rise, false, mix(shootC, dryC, dead ? 1 : ramp(0.1, 1, st.fall)), clock);

    // The leaves: on the old wood and along the shoot. They come out one after the other, and drop one by one.
    if (!living) continue;
    const nLeaves = Math.round(P.leaves * clamp01(length / (H * 0.55)) * lerp(0.7, 1, grown));
    for (let j = 0; j < nLeaves; j++) {
      const r = makeRng(seed * 911 + i * 131 + j * 7), t0 = lerp(P.first_leaf, 1, (j + r.uniform(0, 0.8)) / nLeaves), late = 0.45 * r.next(), drop = r.next(), tone = r.uniform(0.86, 1.14), side = r.uniform(-0.5, 0.5), rise1 = r.uniform(0.05, 0.75), k = r.uniform(0.78, 1.12), turnC = r.next(), fold = r.uniform(0.15, 0.5), droop = r.uniform(0.15, 0.6);
      const t = t0 < wood ? t0 : lerp(wood, t0, rise), unfold = ramp(late, late + 0.5, st.leafGrow);
      if (unfold <= 0 || drop < ramp(0.35, 1, st.fall) * 1.02) continue;
      onCurve(s, t, q); onCurve(s, Math.min(1, t + 0.05), d).sub(q).normalize();
      const az = ph + j * 2.4 + side, tipward = ramp(0.75, 1, t0);
      // Leaves stand out from the shoot. Low ones reach out and droop, top ones stand up.
      light.set(Math.cos(az), 0, Math.sin(az)).addScaledVector(d, -0.5 * (Math.cos(az) * d.x + Math.sin(az) * d.z)).addScaledVector(d, rise1 * 0.7 + tipward * 0.5);
      const dir = light.clone(); dir.y += 0.1 + (1 - unfold) * 0.8; dir.normalize();
      w.crossVectors(dir, UP).normalize().addScaledVector(UP, side * 0.7).normalize();
      light.copy(dir).multiplyScalar(0.25).addScaledVector(out, 0.35).addScaledVector(UP, 0.8).normalize();
      const len = P.leaf_length_in * k * lerp(0.3, 1, unfold) * lerp(1, 0.62, tipward) * lerp(0.7, 1, size), inner = lerp(P.inner_shade, 1, ramp(0.1, 0.8, t0));
      const c = scaled(mix(mix(leafC, young, Math.max(1 - unfold, tipward * lerp(0.85, 0.35, rise))), fallC, ramp(0.1, 0.5, st.fall) * (0.35 + 0.65 * turnC)), tone * shade * inner);
      leaf(cards, q, dir, w, light, len, len * P.leaf_width_share * lerp(0.55, 1, unfold), droop * lerp(0.3, 1, unfold), fold, scaled(c, 0.85), c);
    }
  }
  for (const m of mains) if (m.used > 0) tube(stems, path(m, 0, m.used, 4), P.main_width_in / 2 * lerp(0.35, 1, size), P.branch_width_in * 0.5, wood0, wood1);

  for (const mesh of [stems.mesh(stemMaterial), cards.mesh(looks.mat)]) if (mesh) root.add(mesh);
  // The first head is the one nearest the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.z - a.z) };
}
