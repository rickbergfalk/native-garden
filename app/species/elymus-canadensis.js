// Elymus canadensis (Canada wild rye): a loose, leafy bunch grass. Its broad, blue-green, floppy leaves sit
// all the way up the stems. Each stem arches over at its top and carries one heavy, bristly head, like wheat
// or rye, that nods and hangs. The heads are blue-green in July. Later they turn to straw, and their long awns
// curl out. The heads and stems stand through winter, over a low tuft of leaves that stays partly green.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A plant has 2 meshes: blades with stems (bladeMat, no texture), and heads (headMat). A head is a spiral of
// solid spikelets inside 3 crossed strips. The strips carry the bristles, painted with soft edges, because
// thin geometry disappears at yard distance. The heads are larger than life (artistic).
// The blades come from bouteloua-curtipendula.js; the light code, the mipmaps and the geometry builder come
// from amorpha-canescens.js. Those files do not export them.

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { diedBack, stemCount } from '../season.js';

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

const unit = (x, y, z) => { const l = 1 / (Math.hypot(x, y, z) || 1); return [x * l, y * l, z * l]; };

// ---- Textures ----

// The head atlas, 1024 x 1024, in columns of u. It is data, not color: red = shade of the vertex color,
// green = how much of the pale awn color. v = 0 is the base of the head.
// * STRAIGHT: spikelets with awns that point up and out. * CURLED: the same when dry, with awns that bend out.
// * GRAIN: one spikelet.
const STRAIGHT = [0, 0.42], CURLED = [0.42, 0.84], GRAIN = [0.84, 1];
const INSET = 0.004;
const inCol = ([a, b], t) => lerp(a + INSET, b - INSET, t);
function headAtlas() {
  const W = 1024, H = 1024, c = document.createElement('canvas'), rng = makeRng(47);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const tone = (r, accent = 0) => `rgb(${Math.round(r)},${Math.round(accent)},0)`;
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0 + w / 2, w); g.restore();
  };
  // The strip is about 3 in wide, and the head about 9 in long with its last awns.
  const brush = (curl) => (cx, w) => {
    const nodes = 26, top = H * 0.8;
    for (let i = 0; i < nodes; i++) for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
      const t = (i + rng.next()) / nodes, y = 14 + t * (top - 14), thick = lerp(1, 0.6, Math.pow(t, 3)), a = s * rng.uniform(0.05, 0.5) * (k ? 1 : 0.3);
      // An awn: from the spikelet's tip, up and out. Fresh awns are stiff and straight, with gaps between them. Dry ones bend away from the head.
      if (!curl) {
        const lean = rng.uniform(0.2, 0.68), long = rng.uniform(0.95, 1.45), px = cx + s * w * 0.07 * thick; // The strip is 187 px per inch across, and 116 along.
        g.strokeStyle = tone(rng.uniform(205, 255), rng.uniform(150, 255)); g.lineWidth = rng.uniform(2.4, 3.4);
        g.beginPath(); g.moveTo(px, y); g.lineTo(px + s * Math.sin(lean) * long * 187, y + Math.cos(lean) * long * 116); g.stroke();
        continue;
      }
      const x0 = cx + s * w * 0.09 * thick, x1 = x0 + s * w * (0.12 + Math.abs(a) * 0.36), y1 = y + H * rng.uniform(0.07, 0.1);
      const x2 = curl ? x1 + s * w * rng.uniform(0.06, 0.2) : x1 + s * w * rng.uniform(0.02, 0.1), y2 = y1 + H * (curl ? rng.uniform(-0.03, 0.05) : rng.uniform(0.05, 0.09));
      g.strokeStyle = tone(rng.uniform(200, 255), rng.uniform(120, 230)); g.lineWidth = rng.uniform(2.6, 4);
      g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo(x1, y1, x2, y2); g.stroke();
    }
    for (let i = 0; i < nodes * 5; i++) { // Spikelets: a dense body.
      const t = i / (nodes * 5), s = i % 2 ? 1 : -1, y = 6 + t * (top - 20), len = H * rng.uniform(0.05, 0.075), a = s * rng.uniform(0.1, 0.5);
      g.save(); g.translate(cx + s * w * rng.uniform(0.01, 0.06), y); g.rotate(-a);
      g.fillStyle = tone(rng.uniform(150, 245), rng.uniform(0, 60)); g.beginPath(); g.moveTo(0, -len * 0.05); g.quadraticCurveTo(w * 0.05, len * 0.4, 0, len * 1.1); g.quadraticCurveTo(-w * 0.05, len * 0.4, 0, -len * 0.05); g.fill();
      g.strokeStyle = tone(110); g.lineWidth = 1.5; g.stroke();
      g.restore();
    }
  };
  column(STRAIGHT, brush(false)); column(CURLED, brush(true));
  column(GRAIN, (cx, w) => {
    g.fillStyle = tone(235, 30); g.fillRect(cx - w, 0, w * 2, H);
    for (let i = 0; i < 9; i++) { g.strokeStyle = tone(i % 2 ? 160 : 255, i % 2 ? 0 : 90); g.lineWidth = 7; const x = cx + (i / 8 - 0.5) * w * 0.9; g.beginPath(); g.moveTo(x, 0); g.lineTo(cx, H); g.stroke(); }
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

const BUILDER_NORMAL = '#include <normal_fragment_begin>\n normal = normalize( vNormal );';

// Blades and stems. Both faces use the builder's normal, so a blade seen from below is not dark.
function bladeMaterial(P) {
  const G = P.blade_glow, m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: G.roughness });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', BUILDER_NORMAL)
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, '1.0', f3(G.sky)));
  };
  m.customProgramCacheKey = () => `wild-rye-blade|${f3(G.through)},${f3(G.sky)}`;
  return m;
}

// Heads. The bristles have soft edges: alpha is a share of the pixel, and it grows as the texture shrinks
// (alpha_boost), so a head stays bristly far away.
function headMaterial(P) {
  const G = P.head_glow;
  const m = new THREE.MeshStandardMaterial({ map: headAtlas(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.75,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  vec4 paint = textureLod( map, vMapUv, min( lod, 4.0 ) );
  diffuseColor.a = paint.a;`)
      .replace('#include <color_fragment>', `
  vec3 awn = mix( vColor.rgb, vec3( ${rgb(P.awn_color).map(f3).join(', ')} ), ${f3(P.awn_pale)} );
  diffuseColor.rgb = mix( vColor.rgb, awn, paint.g ) * paint.r;`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.alpha_boost)} * lod ) );
  if ( diffuseColor.a < 0.1 ) discard;`)
      .replace('#include <normal_fragment_begin>', BUILDER_NORMAL)
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind + ${f3(G.wrap)}`, '1.0', f3(G.sky)));
  };
  const key = `wild-rye-head|${[...Object.values(G), P.alpha_boost, P.awn_pale].map(f3).join(',')}|${P.awn_color}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P) {
  return { bladeMat: bladeMaterial(P), headMat: headMaterial(P) };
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

// A blade from (x, y, z), 2 vertices across. It leaves the ground (or the stem) at `tilt` from
// vertical toward `yaw`, and bends over by `bend` more. colorAt(s) gives its color, s from 0 to 1.
function blade(b, x, y, z, o, colorAt) {
  const { len, width, yaw, tilt, bend, curl, twist, segs, floor } = o;
  const first = b.count(), step = len / segs;
  for (let j = 0; j <= segs; j++) {
    const s = j / segs, a = Math.min(tilt + bend * Math.pow(s, 1.4), 3.6), yw = yaw + curl * s * s;
    const ca = Math.cos(a), sa = Math.sin(a), hx = Math.cos(yw), hz = Math.sin(yw);
    if (j) { x += sa * hx * step; y = Math.max(y + ca * step, floor); z += sa * hz * step; }
    // Across the blade: level, then turned around the blade by the twist.
    const r = twist * (0.3 + 0.7 * s), cr = Math.cos(r), sr = Math.sin(r);
    const nx = -ca * hx, ny = sa, nz = -ca * hz; // The blade's upper face.
    const ax = -hz * cr + nx * sr, ay = ny * sr, az = hx * cr + nz * sr;
    const mx = nx * cr + hz * sr, my = ny * cr, mz = nz * cr - hx * sr;
    const w = (width * lerp(0.6, 1, ramp(0, 0.22, s)) * Math.max(0.07, Math.pow(1 - s, 0.62))) / 2, c = colorAt(s);
    // The two edges have different normals, so the blade looks folded along its middle.
    b.vert(x - ax * w, y - ay * w, z - az * w, mx - ax * 0.5, my - ay * 0.5 + 0.25, mz - az * 0.5, c, 0, s);
    b.vert(x + ax * w, y + ay * w, z + az * w, mx + ax * 0.5, my + ay * 0.5 + 0.25, mz + az * 0.5, c, 1, s);
  }
  b.rows(first, segs + 1, 2);
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in bloom.
// Each part draws from its own random sequence, so a plant keeps its shape at every stage.
// The dead plant of December and last year's plant of January are the same drawing, so nothing jumps on
// January 1. st.winter wears the dead plant down from dormancy to spring.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const green = builder(6000), bristle = builder(3000), marks = [];
  const { min: lo, max: hi } = plant.height_in.value, W = plant.spread_in.value;
  const height = bell(makeRng(seed * 97 + 1), lo, hi), spread = bell(makeRng(seed * 97 + 2), W.min, W.max), size = height / ((lo + hi) / 2);
  const own = makeRng(seed * 97 + 4), windYaw = own.uniform(0, TAU), plantTone = own.uniform(0.93, 1.07), blue = own.next();
  const baseR = (spread / 2) * P.base_share;
  const C = {};
  for (const src of [P, S]) for (const k of Object.keys(src)) if (/_color(_\d)?$/.test(k) && typeof src[k] === 'string') C[k] = rgb(src[k]);
  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;

  // One year's growth. old: last year's, which goes in spring.
  function clump(old) {
    const dead = old || !!st.dead, m = step(old ? st.lastMaturity : st.maturity), bloomYear = old ? st.oldBloomYear : st.bloomYear;
    if (m <= 0) return;
    const fall = dead ? 1 : st.fall, worn = dead ? st.winter : 0, gone = old ? st.oldDecay : 0, phase = dead ? 5 : st.head;

    // The color of a blade. up: 0 low, 1 high. Fall color starts low and at the tips.
    const leafColor = (hue, early, up, ever) => {
      const live = mix(mix(C.leaf_color, C.leaf_color_2, clamp01(hue * 0.6 + blue * 0.4)), C.leaf_low_color, (1 - up) * 0.4);
      const tan = mix(mix(C.dead_color, C.dead_color_2, hue), C.weathered_color, 0.6 * worn + 0.3 * gone);
      const winterGreen = mix(mix(C.evergreen_color, C.evergreen_color_2, hue), tan, diedBack(st));
      return (s) => {
        const k = plantTone * lerp(P.base_shade, 1, ramp(0, 0.4, s + up));
        const c = ever ? mix(live, winterGreen, ramp(0.3, 1, fall)) : mix(live, tan, clamp01(fall * 2 - (1 - s) * 0.4 - up * 0.35 + early));
        return ever && s > 0.75 ? scaled(mix(c, tan, fall * 0.7), k) : scaled(c, k);
      };
    };

    // ---- The low tuft. Some of its leaves stay green all winter. ----
    const nLow = Math.max(S.min_leaves, Math.round(P.low_leaves * Math.pow(m, 1.3)));
    for (let i = 0; i < nLow; i++) {
      const rng = makeRng(seed * 401 + i), share = Math.sqrt((i + 0.5) / P.low_leaves), at = i * GOLDEN + rng.uniform(-0.5, 0.5), r = baseR * share * rng.uniform(0.8, 1.15), yaw = at + rng.gauss() * 0.6;
      let len = lerp(...P.low_leaf_length_in, rng.next()) * lerp(0.75, 1.05, clamp01(size - 0.4)) * lerp(S.young_size, 1, m), tilt = rad(lerp(4, 42, share * 0.6 + rng.next() * 0.4)), bend = rad(rng.uniform(...P.leaf_bend_deg)), width = P.leaf_width_in * rng.uniform(0.6, 0.95) * lerp(0.6, 1, m);
      const hue = rng.next(), early = rng.uniform(-0.2, 0.2), keep = rng.next(), late = rng.uniform(0, 0.3), twist = rng.uniform(-0.8, 0.8), curl = rng.uniform(-0.6, 0.6), floor = rng.uniform(0.1, 0.8), ever = i % 3 === 0, tone = rng.uniform(0.86, 1.14);
      if (!dead) { const g = clamp01(st.leafGrow * 1.3 - late); if (g <= 0.02) continue; len *= g; bend *= Math.pow(g, 0.7); tilt *= lerp(0.5, 1, g); width *= lerp(0.6, 1, g); }
      const dry = ramp(0.5, 1, fall);
      if (keep > lerp(1, lerp(S.dead_leaf_keep, S.late_leaf_keep, worn), dry) && !ever) continue;
      if (old && keep < Math.pow(gone, 1.3)) continue;
      if (dry > 0) { len *= lerp(1, ever ? 0.6 : 0.8, dry); tilt = lerp(tilt, 1.3, (ever ? 0.35 : 0.3 + 0.4 * worn) * dry); bend *= lerp(1, ever ? 1 : 1.5, dry); width *= lerp(1, 0.8, dry); }
      const color = leafColor(hue, early, 0.15, ever);
      blade(green, Math.cos(at) * r, 0, Math.sin(at) * r, { len, width, yaw, tilt, bend, curl, twist, segs: 5, floor }, (s) => scaled(color(s), tone));
    }

    // ---- Stems ----
    if (bloomYear <= 0 || (!dead && !st.blooms)) return;
    const n = stemCount(S.first_bloom_stems, P.stems, bloomYear);
    for (let i = 0; i < n; i++) stem(i);

    function stem(i) {
      const rng = makeRng(seed * 101 + i), share = Math.sqrt((i + 0.5) / P.stems), a = i * GOLDEN + 1 + rng.uniform(-0.5, 0.5), r = share * baseR * 0.85;
      const hs = rng.uniform(...P.stem_height_share), stand = rng.next(), sag = rng.uniform(0.3, 1), hue = rng.next(), tone = rng.uniform(0.9, 1.1), shift = rng.uniform(-1, 1) * S.stem_shift, pace = rng.uniform(0.8, 1.3), nodA = rng.uniform(...P.nod_deg), lenH = lerp(...P.head_length_in, rng.next()) * lerp(0.75, 1.08, clamp01(size - 0.4)), leanA = rng.next(), mine = rng.uniform(0, TAU), bendA = rng.uniform(...P.stem_arch_deg);
      // Dead stems break one by one through the winter, and the rest go in spring.
      if (dead && stand > lerp(1, S.stem_keep, worn) * (1 - gone)) return;
      const grow = dead ? 1 : Math.pow(Math.max(st.stemGrow, 0.001), P.stem_grow_power * pace);
      if (grow < 0.06) return;
      const stage = dead ? 5 : Math.max(0, st.head + (st.head >= 2 && st.head < 4.2 ? shift * ramp(2, 2.2, st.head) * ramp(4.2, 3.6, st.head) : 0));
      const filled = ramp(0.8, 1, grow) * lerp(0.55, 1, ramp(1.9, 2.5, stage)); // Heads nod more as they fill.
      const lean = rad(lerp(...P.stem_lean_deg, share * 0.5 + leanA * 0.5)) + rad(S.old_lean_deg * sag * (worn + 2 * gone)), arch = rad(bendA) * filled, nod = rad(nodA) * filled;
      const yaw = Math.atan2(Math.sin(a) * 0.7 * share + Math.sin(windYaw) * P.wind + Math.sin(mine) * 0.35, Math.cos(a) * 0.7 * share + Math.cos(windYaw) * P.wind + Math.cos(mine) * 0.35), cy = Math.cos(yaw), sy = Math.sin(yaw);

      // The path: the angle from vertical grows toward the tip. The full-grown living stem sets the length once.
      const N = P.stem_rows, p = P.stem_arch_power, X = [0], Y = [0], lean0 = rad(lerp(...P.stem_lean_deg, share * 0.5 + leanA * 0.5));
      let y0 = 0;
      for (let j = 1; j <= N; j++) { const q = (j - 0.5) / N, w = lean + arch * Math.pow(q, p); X.push(X[j - 1] + Math.sin(w) / N); Y.push(Y[j - 1] + Math.cos(w) / N); y0 += Math.cos(lean0 + rad(bendA) * Math.pow(q, p)) / N; }
      const L = (height * hs * (bloomYear === 1 ? S.first_bloom_height : 1) * grow) / Math.max(0.6, y0), ox = Math.cos(a) * r, oz = Math.sin(a) * r;
      const at = (s) => { const v = s * N, j = Math.min(N - 1, Math.floor(v)), f = v - j, x = lerp(X[j], X[j + 1], f) * L; return [ox + cy * x, lerp(Y[j], Y[j + 1], f) * L, oz + sy * x]; };

      const f = dead ? 1 : clamp01(st.fall * 1.6), deadC = mix(mix(C.dead_stem_color, C.dead_stem_color_2, hue), C.weathered_color, 0.6 * worn), first = green.count();
      for (let j = 0; j <= N; j++) {
        const s = j / N, q = at(s), w = (P.stem_width_in * lerp(1, 0.5, s)) / 2, an = lean + arch * Math.pow(s, p), ca = Math.cos(an), sa = Math.sin(an), c = scaled(mix(mix(C.stem_color, C.stem_color_2, s), deadC, f), tone * lerp(P.base_shade, 1, ramp(0, 0.35, s)));
        for (let e = 0; e < 3; e++) { const b = (e / 3) * TAU, cu = Math.cos(b), cv = Math.sin(b), nx = cy * ca * cu - sy * cv, ny = -sa * cu, nz = sy * ca * cu + cy * cv; green.vert(q[0] + nx * w, q[1] + ny * w, q[2] + nz * w, nx, ny + 0.2, nz, c, 0, s); }
      }
      green.rows(first, N + 1, 3, { wrap: true });

      // Broad leaves, all the way up. They rise, then flop over.
      for (let j = 0; j < P.stem_leaves; j++) {
        const lr = makeRng(seed * 503 + i * 17 + j), up = (j + lr.uniform(0.2, 0.9)) / P.stem_leaves, s = lerp(...P.stem_leaf_zone, up), side = a + j * Math.PI + lr.uniform(-0.8, 0.8), len0 = lerp(...P.leaf_length_in, lr.next()) * lerp(0.75, 1.05, clamp01(size - 0.4)) * lerp(0.85, 1, Math.sin(Math.PI * up)), tilt = rad(lr.uniform(22, 52)), bend = rad(lr.uniform(...P.leaf_bend_deg)), curl = lr.uniform(-0.6, 0.6), twist = lr.uniform(-0.9, 0.9), hold = lr.next(), lh = lr.next(), early = lr.uniform(-0.2, 0.25), lt = lr.uniform(0.88, 1.12), wv = lr.uniform(0.8, 1.15);
        const dry = ramp(0.4, 1, fall);
        if (hold > lerp(1, lerp(S.dead_leaf_keep, S.late_leaf_keep, worn) * (1 - gone), dry)) continue;
        const out = ramp(up * 0.55, up * 0.55 + 0.3, grow);
        if (out <= 0.03) continue;
        const color = leafColor(lh, early, up, false), q = at(s);
        blade(green, q[0], q[1], q[2], { len: len0 * out * lerp(1, 0.85, dry), width: P.leaf_width_in * wv * lerp(1, 0.7, dry), yaw: side, tilt: lerp(tilt * lerp(0.4, 1, out), tilt + 0.5, dry), bend: bend * lerp(0.4, 1, out) * lerp(1, 1.6, dry), curl: curl * lerp(1, 2, dry), twist: twist * lerp(1, 2.2, dry), segs: P.stem_leaf_segments, floor: 0.2 }, (t) => scaled(color(t), lt));
      }

      if (stage < 1 || grow < 0.55) return;
      head(at(1), lean + arch, nod, cy, sy, lenH * lerp(0.45, 1, ramp(0.55, 1, grow)), stage, makeRng(seed * 907 + i), tone, grow, hue);
    }

    // One nodding head. a0: the stem's angle at its base. nod: how much more the head bends over.
    function head(base, a0, nod, cy, sy, len, stage, rng, tone, grow, hue) {
      const ripe = ramp(2.7, 3.7, stage), dry = ramp(3.6, 4.2, stage), curl = ramp(2.9, 3.9, stage), body = lerp(0.6, 1, ramp(0.75, 1, grow)) * lerp(1, 0.86, worn);
      const c0 = mix(mix(mix(mix(C.head_color, C.head_color_2, hue), C.head_ripe_color, ripe), C.head_dry_color, dry), C.weathered_color, 0.75 * worn + 0.2 * gone);
      const c = scaled(c0, tone), low = scaled(c0, tone * 0.8), M = 7, path = [], full = len * 1.18, turn = rng.uniform(0, TAU), roll = rng.uniform(-0.25, 0.25);
      let x = base[0], y = base[1], z = base[2];
      const angle = (s) => Math.min(a0 + nod * (1 - Math.pow(1 - s, P.nod_power)), 3.0);
      for (let j = 0; j <= M; j++) {
        const s = j / M, an = angle(s), ca = Math.cos(an), sa = Math.sin(an), k = roll * s;
        if (j) { x += (sa * cy - sy * k) * (full / M); y = Math.max(0.4, y + ca * (full / M)); z += (sa * sy + cy * k) * (full / M); }
        // e1 across the bend (level), e2 in the plane of the bend.
        path.push({ x, y, z, d: [sa * cy, ca, sa * sy], e1: [-sy, 0, cy], e2: [-ca * cy, sa, -ca * sy] });
      }
      const half = P.bristle_width_in * 0.5 * body * lerp(0.86, 1.06, curl);
      // Three crossed strips of bristles.
      for (let q = 0; q < 3; q++) {
        const b0 = turn + (q * Math.PI) / 3, col = curl > 0.5 ? CURLED : STRAIGHT, first = bristle.count();
        path.forEach((t, j) => {
          const ca = Math.cos(b0), sa = Math.sin(b0), ax = t.e1[0] * ca + t.e2[0] * sa, ay = t.e1[1] * ca + t.e2[1] * sa, az = t.e1[2] * ca + t.e2[2] * sa;
          for (const o of [-1, 0, 1]) bristle.vert(t.x + ax * half * o, t.y + ay * half * o, t.z + az * half * o, ax * o * 0.8 + t.e2[0] * 0.3, ay * o * 0.8 + 0.55, az * o * 0.8 + t.e2[2] * 0.3, j < 1 ? low : c, inCol(col, 0.5 + o * 0.5), 0.003 + (j / M) * 0.994);
        });
        bristle.rows(first, M + 1, 3);
      }
      // Spikelets: solid slivers in a spiral. Some drop in winter.
      const nS = P.spikelets, keep = lerp(1, S.spikelet_keep, clamp01(dry * 0.3 + worn));
      for (let k = 0; k < nS; k++) {
        const s = (k / nS) * 0.8, v = s * M, j = Math.min(M - 1, Math.floor(v)), f = v - j, A = path[j], B = path[j + 1], sr = makeRng(seed * 13 + k * 31 + Math.round(turn * 1000)), kt = sr.uniform(0.86, 1.14);
        if (sr.next() > keep) continue;
        const ph = k * GOLDEN + turn, cp = Math.cos(ph), sp = Math.sin(ph), o = [0, 1, 2].map((h) => A.e1[h] * cp + A.e2[h] * sp), wide = [0, 1, 2].map((h) => A.e2[h] * cp - A.e1[h] * sp), L = P.spikelet_length_in * body * sr.uniform(0.85, 1.15), w = P.spikelet_width_in * body * 0.5, out = lerp(0.24, 0.42, curl);
        const d = unit(A.d[0] + o[0] * out, A.d[1] + o[1] * out, A.d[2] + o[2] * out), px = lerp(A.x, B.x, f), py = lerp(A.y, B.y, f), pz = lerp(A.z, B.z, f), b0 = bristle.count(), cc = scaled(c, kt), nx = o[0], ny = o[1] + 0.3, nz = o[2], h = L * 0.45;
        bristle.vert(px, py, pz, nx, ny, nz, low, inCol(GRAIN, 0.5), 0.02);
        for (const e of [-1, 1]) bristle.vert(px + d[0] * h + wide[0] * w * e, py + d[1] * h + wide[1] * w * e, pz + d[2] * h + wide[2] * w * e, nx + wide[0] * e * 0.7, ny + wide[1] * e * 0.7, nz + wide[2] * e * 0.7, cc, inCol(GRAIN, 0.5 + e * 0.45), 0.5);
        bristle.vert(px + d[0] * L, py + d[1] * L, pz + d[2] * L, nx, ny, nz, cc, inCol(GRAIN, 0.5), 0.98);
        bristle.tri(b0, b0 + 1, b0 + 2); bristle.tri(b0 + 1, b0 + 3, b0 + 2);
      }
      const mid = path[3];
      marks.push(Object.assign(new THREE.Vector3(mid.x, mid.y, mid.z), { sideOn: Math.abs(sy * 0.49 - cy * 0.87) }));
    }
  }

  if (st.leafGrow > 0) clump(false);
  if ((st.dead && !st.leafGrow) || st.oldLeaves || st.oldStems) clump(true);

  const root = new THREE.Group();
  for (const mesh of [green.mesh(looks.bladeMat), bristle.mesh(looks.headMat)]) if (mesh) root.add(mesh);
  // The first head is for the close-up camera of plant.html: near it, and seen from the side.
  const rank = (h) => h.x * 0.49 + h.z * 0.87 + h.sideOn * 9;
  return { root, heads: marks.sort((p, q) => rank(q) - rank(p)) };
}
