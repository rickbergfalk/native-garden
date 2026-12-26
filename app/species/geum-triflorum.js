// Geum triflorum (prairie smoke): a low mat of fern-like, divided basal leaves. In spring, reddish
// stalks carry nodding pink urn flowers, usually in threes. After bloom the stalks turn upright and
// each flower becomes a plume of long feathery pink styles (the "smoke"). The leaves turn red and
// purple in fall, and the rosette stays through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials:
// leaves, stems, and "smoke" (flowers and plumes). Each has one builder, so a plant needs no merge.
// The plumes get an artistic treatment so they read at yard distance: they are larger than life,
// a shell of painted hairs fills the space between the modeled styles, and sunlight that comes
// through them glows (see smokeMaterial).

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

// Generic helper: a texture from a canvas, with its own mipmaps. Colors are averaged by alpha, so
// clear pixels make no dark fringe. keepCover: scale each level's alpha so the same share of
// pixels passes an alpha test of 0.5, so thin shapes do not vanish far away.
// Canvas y is v: the top of the canvas is v = 0.
function cutoutTexture(canvas, keepCover) {
  const W = canvas.width, H = canvas.height;
  const px = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const cover = (d, k) => { let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] * k >= 128; return n / (d.length / 4); };
  const target = cover(px, 1), levels = [{ data: new Uint8Array(px), width: W, height: H }];
  // The colors for the next level come from unscaled alpha.
  let prev = { d: px, w: W, h: H };
  while (prev.w > 1 || prev.h > 1) {
    const w = Math.max(1, prev.w >> 1), h = Math.max(1, prev.h >> 1), d = new Uint8Array(w * h * 4);
    const sx = prev.w > 1 ? 1 : 0, sy = prev.h > 1 ? 1 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, wt = 0;
      for (const [dx, dy] of [[0, 0], [sx, 0], [0, sy], [sx, sy]]) {
        const j = ((y * (1 + sy) + dy) * prev.w + x * (1 + sx) + dx) * 4, k = prev.d[j + 3] + 0.01;
        r += prev.d[j] * k; g += prev.d[j + 1] * k; b += prev.d[j + 2] * k; a += prev.d[j + 3]; wt += k;
      }
      const o = (y * w + x) * 4;
      d[o] = r / wt; d[o + 1] = g / wt; d[o + 2] = b / wt; d[o + 3] = a / 4;
    }
    let out = d;
    if (keepCover) {
      let lo = 1, hi = 8;
      for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (cover(d, m) < target) lo = m; else hi = m; }
      out = new Uint8Array(d);
      for (let i = 3; i < out.length; i += 4) out[i] = Math.min(255, out[i] * hi);
    }
    levels.push({ data: out, width: w, height: h });
    prev = { d, w, h };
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

// Leaf texture: two leaves side by side (u 0..0.5 and 0.5..1), base at v = 0. Each leaf is a midrib
// with pairs of wedge-shaped leaflets that get larger toward the tip, and each leaflet is cut into
// narrow lobes (reference 198063290). Leaf 2 has a barer stalk with small, separate lower leaflets
// (reference 237727101). Light gray, so the vertex color sets the real color.
function leafTexture(P) {
  const W = 256, H = 512, c = document.createElement('canvas');
  c.width = W * 2; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const gray = (v) => `rgb(${v},${v},${v})`;
  for (const k of [0, 1]) {
    const rng = makeRng(41 + k), cx = W * (k + 0.5);
    // One lobe: a narrow blade from (x, y) toward angle a (0 = toward the tip, + = to the right).
    const lobe = (x, y, a, len, w, shade) => {
      const dx = Math.sin(a), dy = Math.cos(a), at = (s, o) => [x + dx * len * s + dy * o, y + dy * len * s - dx * o];
      g.beginPath();
      g.moveTo(...at(0, -w * 0.3));
      g.bezierCurveTo(...at(0.35, -w * 0.55), ...at(0.8, -w * 0.62), ...at(1, 0));
      g.bezierCurveTo(...at(0.8, w * 0.62), ...at(0.35, w * 0.55), ...at(0, w * 0.3));
      g.closePath();
      g.fillStyle = gray(shade);
      g.fill();
      g.strokeStyle = gray(Math.min(255, shade + 32)); g.lineWidth = 1.6; // The lobe's vein.
      g.beginPath(); g.moveTo(x, y); g.lineTo(...at(0.85, 0)); g.stroke();
    };
    // One leaflet: a long middle lobe from the midrib, with side lobes that split off partway out.
    // Dark gaps between the leaflets matter more than their count: they make the leaf read as cut.
    const leaflet = (y, side, len, forward, splits) => {
      const w = Math.max(9, len * P.leaflet_lobe_width), x = cx + side * 2, shade = Math.round(rng.uniform(180, 206));
      for (const [at, turnBy, l] of splits) {
        const a = side * forward, r = len * at;
        lobe(x + Math.sin(a) * r, y + Math.cos(a) * r, a + side * turnBy * P.leaflet_fan_rad, len * l * rng.uniform(0.9, 1.08), w * (at ? 0.85 : 1), shade - (at ? 8 : 0));
      }
    };
    const PLAIN = [[0, 0, 1]], CUT = [[0.34, 1, 0.5], [0.42, -1, 0.5], [0, 0, 1]];
    const from = k ? 0.3 : 0.2, pairs = P.leaf_pairs;
    if (k) for (const v of [0.14, 0.2, 0.25]) for (const s of [-1, 1]) leaflet(H * (v + s * 0.008), s, 26, 0.95, PLAIN);
    for (let i = 0; i < pairs; i++) {
      const s = i / (pairs - 1), v = lerp(from, 0.76, Math.pow(s, 0.92));
      // Leaflets grow toward the tip; the widest part is at about 3/4 of the leaf.
      const len = Math.min(W * 0.5 * 0.97 / Math.sin(0.86), W * lerp(0.17, 0.61, Math.pow(s, 0.8)));
      for (const side of [-1, 1]) leaflet(H * v + side * 5, side, len * rng.uniform(0.94, 1), lerp(1.0, 0.55, s), i < 1 ? PLAIN : CUT);
    }
    for (const a of [-0.4, 0.4, 0]) lobe(cx, H * (a ? 0.79 : 0.75), a, H * (a ? 0.15 : 0.235), 20, 200); // The end leaflet.
    g.strokeStyle = gray(236); g.lineWidth = 7; // The stalk and midrib.
    g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H * 0.6); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(cx, H * 0.6); g.lineTo(cx, H * 0.93); g.stroke();
    g.globalCompositeOperation = 'source-atop'; // Fine hairs, only on the leaf.
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(255,255,255,${rng.uniform(0.08, 0.3)})`;
      g.fillRect(W * k + rng.uniform(0, W), rng.uniform(0, H), 1, rng.uniform(2, 5));
    }
    g.globalCompositeOperation = 'source-over';
  }
  return cutoutTexture(c, true);
}

// The smoke texture, 256 px square, in three columns (u):
// * 0..FEATHER_U: one style: a darker thread with fine pale hairs on both sides.
// * FEATHER_U..HAZE_U: a sheet of many soft hairs for the shell inside the plume. Its alpha is low
//   and fades toward the tip, so it draws as a haze.
// * WHITE_U: plain white, for the flower parts (the vertex color is the color).
const FEATHER_U = 0.375, HAZE_U = 0.875, WHITE_U = 0.945;
function smokeTexture(P) {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true }), rng = makeRng(23);
  g.lineCap = 'round';
  const clip = (u0, u1, draw) => { g.save(); g.beginPath(); g.rect(u0 * S, 0, (u1 - u0) * S, S); g.clip(); draw(); g.restore(); };
  clip(0, FEATHER_U, () => {
    const cx = (FEATHER_U * S) / 2;
    for (let i = 0; i < 190; i++) { // Hairs lean toward the tip; the last part of a style is bare.
      const y = Math.pow(rng.next(), 1.15) * S * 0.84, side = i % 2 ? 1 : -1, reach = cx * rng.uniform(0.5, 0.95) * (1 - 0.45 * (y / S));
      g.strokeStyle = `rgba(255,250,250,${rng.uniform(0.3, 0.6)})`; g.lineWidth = rng.uniform(1, 2);
      g.beginPath(); g.moveTo(cx, y);
      g.quadraticCurveTo(cx + side * reach * 0.6, y + reach * 0.35, cx + side * reach, y + reach * rng.uniform(0.7, 1.3));
      g.stroke();
    }
    g.strokeStyle = P.thread_tint; g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, S); g.stroke();
  });
  clip(FEATHER_U, HAZE_U, () => {
    const x0 = FEATHER_U * S, w = (HAZE_U - FEATHER_U) * S;
    const grad = g.createLinearGradient(0, 0, 0, S);
    for (const [at, a] of [[0, 0.5], [0.35, 0.34], [0.75, 0.13], [1, 0]]) grad.addColorStop(at, `rgba(255,250,250,${a})`);
    g.fillStyle = grad; g.fillRect(x0, 0, w, S);
    for (let i = 0; i < 90; i++) {
      const x = x0 + rng.uniform(0, w), len = S * rng.uniform(0.45, 0.98), v = Math.round(rng.uniform(190, 255));
      g.strokeStyle = `rgba(255,${v},${v},${rng.uniform(0.25, 0.6)})`; g.lineWidth = rng.uniform(0.8, 1.8);
      g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + rng.uniform(-6, 6), len * 0.5, x + rng.uniform(-14, 14), len); g.stroke();
    }
  });
  g.fillStyle = '#fff'; g.fillRect(HAZE_U * S, 0, S, S);
  return cutoutTexture(c, false);
}

// ---- Materials ----

// Alpha-to-coverage without holes in the canvas. The canvas has an alpha channel, so a part-covered
// pixel would let the page show through. This blend writes the color and keeps the canvas alpha.
const KEEP_CANVAS_ALPHA = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

const f3 = (x) => Number(x).toFixed(3);

// Sunlight that comes through a thin part toward the camera: 0 with the sun behind the camera, full
// with the sun behind the part. It uses the sun's light after its shadow. `amount` and `tint` are GLSL.
// `front` scales the ordinary sunlight on the part first.
const throughGlsl = (amount, tint, front = '1.0') => `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    reflectedLight.directDiffuse *= ${front};
    // directLight is the last directional light (the sun), with its shadow applied.
    float behind = 0.5 - 0.5 * dot( geometryViewDir, directLight.direction );
    reflectedLight.directDiffuse += directLight.color * ( ${tint} ) * ( ${amount} );
  }
#endif`;

function leafMaterial(P) {
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.85, emissive: 0xffffff, emissiveIntensity: P.leaf_glow, ...KEEP_CANVAS_ALPHA });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      // The leaf normals lean up (see mesh() in meshBuilder), so both faces of a leaf use the same one.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;')
      .replace('#include <lights_fragment_begin>', throughGlsl(`${f3(P.leaf_translucency)} * behind * behind`, 'material.diffuseColor'));
  };
  m.customProgramCacheKey = () => `geum-leaf|${f3(P.leaf_translucency)}`;
  return m;
}

// The material of the flowers and plumes. Artistic license: real styles are covered in fine hairs
// that scatter light, so a plume looks soft and lights up when the sun is behind it.
// * Haze: the alpha is a share of the pixel, not a sharp edge, so the hairs are soft and the plants
//   behind show through. The share grows as the texture shrinks, so a plume keeps its body far away.
// * No face flip: the builder's normals point out of the head on both sides of each strip, so a
//   plume is shaded as one soft ball and not as many flat strips.
// * The glow (P.smoke_glow): front = the share of ordinary sunlight a plume shows. It is below 1,
//   because a pale plume in full front light is already near white, and a backlight could then
//   add nothing. through = sun behind the plume; wrap = sun from any side, spread
//   around the plume by its hairs; sky = sky light through it; flower = the share the urns get.
function smokeMaterial(P) {
  const G = P.smoke_glow;
  const m = new THREE.MeshStandardMaterial({ map: smokeTexture(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: P.flower_glow, ...KEEP_CANVAS_ALPHA });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isPlume = 1.0 - step( ${f3(HAZE_U)}, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 16 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 4.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + ${f3(P.haze_boost)} * lod ) );
  if ( diffuseColor.a < 0.02 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb * ( 1.0 - isPlume );')
      .replace('#include <lights_fragment_begin>', throughGlsl(
        `mix( ${f3(G.flower)}, 1.0, isPlume ) * ( ${f3(G.through)} * behind * behind * behind + ${f3(G.wrap)} * isPlume )`,
        // Light that passes through is filtered twice: a deeper color.
        `material.diffuseColor * mix( vec3( 1.0 ), material.diffuseColor / max( max( material.diffuseColor.r, max( material.diffuseColor.g, material.diffuseColor.b ) ), 1e-3 ), ${f3(G.saturate)} )`,
        `mix( 1.0, ${f3(G.front)}, isPlume )`)
        + `
#if NUM_HEMI_LIGHTS > 0
  irradiance += ${f3(G.sky)} * isPlume * hemisphereLights[ 0 ].skyColor;
#endif`);
  };
  const key = `geum-smoke|${[G.front, G.through, G.wrap, G.sky, G.saturate, G.flower, P.haze_boost].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  return { leafMat: leafMaterial(P), smokeMat: smokeMaterial(P) };
}

// ---- Geometry ----

// Collects triangles for one mesh, with a normal, a color and a uv per vertex.
function meshBuilder() {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  const b = {
    count: () => pos.length / 3,
    vert(x, y, z, nx, ny, nz, c, u, v) { pos.push(x, y, z); nor.push(nx, ny, nz); col.push(c[0], c[1], c[2]); uv.push(u, v); },
    // Join rows of `across` vertices, added in order from vertex `first`. wrap: close each row.
    rows(first, rowCount, across, wrap = false) {
      for (let j = 0; j < rowCount - 1; j++) {
        for (let i = 0; i < across - (wrap ? 0 : 1); i++) {
          const a = first + j * across + i, a1 = first + j * across + ((i + 1) % across), c = a + across, c1 = a1 + across;
          idx.push(a, a1, c, a1, c1, c);
        }
      }
    },
    mesh(mat, leanUp = null) {
      if (!idx.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      if (leanUp != null) {
        // Lean the leaf normals toward the sky, so a mat of leaves is shaded as one soft surface.
        g.computeVertexNormals();
        const n = g.attributes.normal;
        for (let i = 0; i < n.count; i++) {
          const x = n.getX(i), y = n.getY(i) + leanUp, z = n.getZ(i), k = 1 / (Math.hypot(x, y, z) || 1);
          n.setXYZ(i, x * k, y * k, z * k);
        }
      }
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true;
      return mesh;
    },
  };
  return b;
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
// Two unit vectors at right angles to d, with e1 × e2 = d.
function perp(d) {
  const e1 = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize();
  return [e1, new THREE.Vector3().crossVectors(d, e1)];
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
      b.vert(p.x + nx * radii[i], p.y + ny * radii[i], p.z + nz * radii[i], nx, ny, nz, colors[i], s / sides, i / (pts.length - 1));
    }
  });
  b.rows(first, pts.length, sides, true);
}

// A leaf: a strip, 3 vertices across. It leaves `base` toward the yaw phi at riseDeg above level and
// bends down by bendDeg toward its tip, but it does not go below the ground.
// which: the leaf in the texture (0 or 1). mid, edge: the colors of the midrib and the margins.
function leaf(b, P, base, phi, len, width, riseDeg, bendDeg, roll, which, mid, edge, ripple) {
  const k = P.leaf_segments, first = b.count(), cp = Math.cos(phi), sp = Math.sin(phi);
  let x = base.x, y = base.y, z = base.z;
  for (let j = 0; j <= k; j++) {
    const s = j / k, e = rad(riseDeg - bendDeg * s * s), ce = Math.cos(e), se = Math.sin(e);
    if (j) { x += (cp * ce * len) / k; y = Math.max(base.y + 0.02 * j, y + (se * len) / k); z += (sp * ce * len) / k; }
    const w = width / 2, cr = Math.cos(roll * s), sr = Math.sin(roll * s);
    // The margins stand above the midrib (a shallow V), with a ripple between leaflets.
    const lift = w * (P.leaf_fold + ripple * (j % 2 ? 1 : -1));
    for (const o of [-1, 0, 1]) {
      const h = o * w * cr, v = o ? lift + o * w * sr : 0;
      b.vert(x - sp * h - cp * se * v, Math.max(0.05, y + ce * v), z + cp * h - sp * se * v, 0, 1, 0,
        o ? edge : mid, (which + 0.5 + o * 0.5) / 2, s);
    }
  }
  b.rows(first, k + 1, 3);
}

// A thin tapered strip for bractlets, sepals and bracts: from p along dir, bending toward `to`.
function blade(b, p, dir, to, len, width, c0, c1, segs = 2) {
  const first = b.count(), q = p.clone(), d = V(0, 0, 0);
  const across = new THREE.Vector3().crossVectors(dir, to);
  if (across.lengthSq() < 1e-4) across.copy(perp(dir)[0]); else across.normalize();
  const n = new THREE.Vector3();
  for (let j = 0; j <= segs; j++) {
    const s = j / segs;
    d.copy(dir).lerp(to, s).normalize();
    if (j) q.addScaledVector(d, len / segs);
    n.crossVectors(across, d);
    const w = (width / 2) * (s < 0.5 ? lerp(0.8, 1, s * 2) : lerp(1, 0.08, s * 2 - 1)), c = mix(c0, c1, s);
    b.vert(q.x - across.x * w, q.y - across.y * w, q.z - across.z * w, n.x, n.y, n.z, c, WHITE_U, 0.5);
    b.vert(q.x + across.x * w, q.y + across.y * w, q.z + across.z * w, n.x, n.y, n.z, c, WHITE_U, 0.5);
  }
  b.rows(first, segs + 1, 2);
}

// The flower's shape along its axis: [distance from the stalk, radius], as shares of flower_length_in.
const URN = [[0, 0.1], [0.08, 0.3], [0.3, 0.42], [0.58, 0.38], [0.84, 0.22], [1, 0.12]]; // In bloom: closed at the mouth.
const CUP = [[0, 0.1], [0.06, 0.24], [0.2, 0.33], [0.38, 0.38], [0.55, 0.42], [0.72, 0.46]]; // In fruit: a cup that holds the plume.
const BUD = [[0, 0.12], [0.1, 0.26], [0.3, 0.32], [0.55, 0.26], [0.8, 0.14], [1, 0.02]];

// One flower at the end of its stalk. A: the unit axis, out of the stalk. phase: 1 bud, 2..3 bloom,
// 3..4 turning upright while the styles grow, 4..5 the plume fades to straw and falls apart.
function flower(b, P, S, rng, at, A, phase, size, wind) {
  const open = ramp(2.95, 3.35, phase), bud = 1 - ramp(1.2, 2, phase), dry = ramp(S.plume_fade[0], S.plume_fade[1], phase);
  const L = P.flower_length_in * size * lerp(1, 0.8, open), [e1, e2] = perp(A);
  // Every flower draws the same random values at every stage, so it keeps its shape.
  const turn = rng.uniform(0, TAU), tint = rng.uniform(-0.15, 0.15);
  const straw = rgb(S.dry_calyx_color);
  const dark = mix(rgb(P.sepal_dark_color), straw, dry), bright = mix(mix(rgb(P.sepal_color), rgb(P.sepal_dark_color), 0.2 + tint + bud * 0.3), straw, dry);
  const petal = mix(mix(rgb(P.petal_color), bright, bud), bright, open);
  // The urn: 5 sepals side by side, so the color runs dark, bright, dark around it.
  // The cup under a plume is mostly hidden, so it needs fewer rows.
  const sides = 10, first = b.count(), rows = phase > 3.2 ? [0, 2, 5] : [0, 1, 2, 4, 5];
  rows.forEach((i) => {
    const [u, ur] = URN[i];
    const t = lerp(lerp(u, BUD[i][0], bud), CUP[i][0], open) * L, r = lerp(lerp(ur, BUD[i][1], bud), CUP[i][1], open) * L;
    for (let s = 0; s < sides; s++) {
      const a = turn + (TAU * s) / sides, x = Math.cos(a), y = Math.sin(a), rr = r * (s % 2 ? 0.9 : 1.04);
      const nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y, tilt = 0.8 * (u - 0.4);
      const c = i === 5 ? petal : mix(s % 2 ? dark : bright, dark, i === 0 ? 0.7 : 0);
      b.vert(at.x + A.x * t + nx * rr, at.y + A.y * t + ny * rr, at.z + A.z * t + nz * rr,
        nx + A.x * tilt, ny + A.y * tilt, nz + A.z * tilt, c, WHITE_U, 0.5);
    }
  });
  b.rows(first, rows.length, sides, true);
  // 5 narrow bractlets: pressed to the bud, then spread and curled back from the open flower.
  const spread = ramp(1.4, 2.2, phase);
  for (let k = 0; k < 5; k++) {
    const a = turn + (TAU * (k + 0.5)) / 5, out = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
    const jit = rng.uniform(-0.15, 0.15), len = P.bractlet_length_in * size * rng.uniform(0.85, 1.15) * lerp(0.75, 1, spread);
    const p = at.clone().addScaledVector(A, L * 0.05).addScaledVector(out, L * 0.24);
    const d0 = out.clone().multiplyScalar(lerp(0.45, 1, spread)).addScaledVector(A, lerp(1, 0.35 + jit, spread)).normalize();
    const d1 = out.clone().multiplyScalar(lerp(-0.1, 1, spread)).addScaledVector(A, lerp(1, 0.1 - 0.5 * open + jit, spread)).normalize();
    blade(b, p, d0, d1, len, P.bractlet_width_in * size, dark, mix(dark, straw, dry), phase > 3.2 ? 1 : 2);
  }
  if (phase > 3.2) plume(b, P, S, rng, at.clone().addScaledVector(A, L * 0.3), A, e1, e2, phase, dry, size, wind);
}

// The plume: feathery styles that leave the cup in a narrow cone, spread, and sweep to one side.
// A shell of soft hairs fills the space between them. n: how many styles (0: only the haze).
function plume(b, P, S, rng, o, A, e1, e2, phase, dry, size, wind, n = P.styles_per_head, shells = P.haze_shells) {
  const grow = ramp(3.2, 3.8, phase), shed = ramp(S.plume_shed[0], S.plume_shed[1], phase);
  const L = P.plume_length_in * size * lerp(0.3, 1, grow);
  const cBase = mix(rgb(P.plume_base_color), rgb(S.dry_plume_color), dry), cMid = mix(rgb(P.plume_color), rgb(S.dry_plume_color), dry);
  const cTip = mix(rgb(P.plume_tip_color), rgb(S.dry_plume_tip_color), dry);
  const colorAt = (s) => (s < 0.4 ? mix(cBase, cMid, s / 0.4) : mix(cMid, cTip, (s - 0.4) / 0.6));
  const center = o.clone().addScaledVector(A, L * 0.35);
  // Path of a style: from polar angle th and azimuth az; it bends out, downwind, and (dry) down.
  const spreadOut = P.plume_spread * lerp(0.2, 1, grow), sweep = P.plume_sweep * grow * (1 - 0.7 * dry);
  // An old plume arches out and hangs like a mop (reference 29404405).
  const droop = P.plume_droop * grow + S.dry_droop * dry, hang = lerp(2, 1.1, dry);
  // A strip across the plume: `us` gives its u at the two edges, and widthAt(s) its width.
  const path = (th, az, len, segs, visit) => {
    const ca = Math.cos(az), sa = Math.sin(az), st = Math.sin(th), ct = Math.cos(th);
    const ox = e1.x * ca + e2.x * sa, oy = e1.y * ca + e2.y * sa, oz = e1.z * ca + e2.z * sa;
    let x = o.x + ox * 0.08, y = o.y + oy * 0.08, z = o.z + oz * 0.08;
    for (let j = 0; j <= segs; j++) {
      const s = j / segs, k = spreadOut * s, w = sweep * s, g = droop * Math.pow(s, hang);
      let dx = A.x * ct + ox * (st + k) + wind.x * w, dy = A.y * ct + oy * (st + k) + wind.y * w - g, dz = A.z * ct + oz * (st + k) + wind.z * w;
      const n = 1 / Math.hypot(dx, dy, dz);
      dx *= n; dy *= n; dz *= n;
      if (j) { x += (dx * len) / segs; y += (dy * len) / segs; z += (dz * len) / segs; }
      visit(j, s, x, y, z, ox, oy, oz, dx, dy, dz);
    }
  };
  const segs = P.style_segments;
  for (let i = 0; i < n; i++) {
    const az = i * GOLDEN + rng.uniform(-0.3, 0.3), th = rad(P.plume_cone_deg) * Math.sqrt((i + 0.5) / n);
    const len = L * rng.uniform(0.72, 1.12), roll = rng.uniform(-0.9, 0.9), fall = rng.next(), wv = rng.uniform(-1, 1) * P.style_wave, wv2 = rng.uniform(-0.6, 0.6) * P.style_wave;
    if (fall < shed) continue;
    const first = b.count(), w = P.style_width_in * size * lerp(0.4, 1, grow), cr = Math.cos(roll), sr = Math.sin(roll);
    path(th * lerp(0.35, 1, grow), az, len, segs, (j, s, x, y, z, ox, oy, oz, dx, dy, dz) => {
      // Across the strip: around the plume, rolled a little toward its middle.
      let ax = dy * oz - dz * oy, ay = dz * ox - dx * oz, az2 = dx * oy - dy * ox;
      const q = 1 / (Math.hypot(ax, ay, az2) || 1);
      ax = ax * q * cr + ox * sr; ay = ay * q * cr + oy * sr; az2 = az2 * q * cr + oz * sr;
      const bow = len * (wv * s * s + wv2 * Math.sin(TAU * s) * 0.5), hw = (w / 2) * (1 - 0.55 * s * s), c = colorAt(s);
      x += ax * bow; y += ay * bow; z += az2 * bow;
      const nx = x - center.x + ox * 0.2, ny = y - center.y + 0.5, nz = z - center.z + oz * 0.2;
      b.vert(x - ax * hw, y - ay * hw, z - az2 * hw, nx, ny, nz, c, 0.004, s);
      b.vert(x + ax * hw, y + ay * hw, z + az2 * hw, nx, ny, nz, c, FEATHER_U - 0.006, s);
    });
    b.rows(first, segs + 1, 2);
  }
  // The shell: cones of haze. It thins out first when the plume falls apart.
  if (shed > 0.5) return;
  const around = P.haze_sides;
  for (const [thDeg, lk] of shells) {
    const first = b.count(), rows = 3, start = rng.uniform(0, TAU);
    for (let i = 0; i <= around; i++) {
      // Every second edge shows the other end of the sheet, so the sheet mirrors and has no seam.
      const uu = i % 2 ? HAZE_U - 0.01 : FEATHER_U + 0.01;
      const az = start + (TAU * (i % around)) / around;
      path(rad(thDeg) * lerp(0.35, 1, grow), az, L * lk * (1 - 0.5 * shed) * (i % 2 ? 0.94 : 1.04), rows - 1, (j, s, x, y, z, ox, oy, oz) =>
        b.vert(x, y, z, x - center.x + ox * 0.2, y - center.y + 0.5, z - center.z + oz * 0.2, colorAt(s), uu, s));
    }
    b.rows(first, around + 1, rows);
  }
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'evergreen' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spreadIn = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lo, hi), R = bell(prng, spreadIn.min, spreadIn.max) / 2;
  const windYaw = prng.uniform(0, TAU), wind = V(Math.cos(windYaw), 0.15, Math.sin(windYaw)).normalize();
  const leaves = meshBuilder(), stems = meshBuilder(), smoke = meshBuilder(), heads = [];
  const evergreen = st.winterForm === 'evergreen';

  // The mat is a group of crowns. A seedling has one; more fill in around it with age.
  const crownsAt = (m) => Array.from({ length: P.crowns }, (_, i) => {
    const rng = makeRng(seed * 89 + i), r = i ? Math.sqrt((i + rng.uniform(-0.2, 0.2)) / P.crowns) : 0, a = i * GOLDEN + rng.uniform(-0.4, 0.4), matR = R * P.crown_spread * ramp(0.25, 1, m);
    return V(Math.cos(a) * r * matR, 0, Math.sin(a) * r * matR);
  });

  // ---- Leaves ----
  const plantTint = prng.uniform(-1, 1), plantShade = prng.uniform(0.9, 1.1), spin = prng.uniform(0, TAU);
  const fallColors = S.fall_leaf_colors.map(rgb), young = rgb(P.young_leaf_color), winterGreen = rgb(S.winter_green_color), winterPurple = rgb(S.winter_purple_color);
  const green = mix(rgb(P.leaf_color), rgb(plantTint > 0 ? P.leaf_color_blue : P.leaf_color_yellow), Math.abs(plantTint));
  // m: the maturity of the year that the leaves are from. turn: 0 = summer, about 0.6 = fall color, 1 = the
  // duller winter rosette. decay: 0..1, last year's leaves wither in spring.
  function rosette(m, turn, grow, decay = null) {
    const crowns = crownsAt(m), nCrowns = Math.max(1, Math.round(P.crowns * ramp(0.2, 1, m))), ageSize = lerp(S.young_leaf_size, 1, ramp(0.25, 1, m));
    const nLeaves = Math.round(lerp(S.seedling_leaves, P.leaf_count, Math.pow(ramp(0.25, 1, m), 1.2)));
    for (let i = 0; i < nLeaves; i++) {
      const rng = makeRng(seed * 401 + i), old = decay != null;
      const crown = crowns[i % nCrowns], rank = ((i / nCrowns) | 0) / Math.max(1, nLeaves / nCrowns); // 0 = outer and oldest, 1 = inner
      const out = Math.atan2(crown.z, crown.x), phi = nCrowns > 1 && i % nCrowns ? out + rng.uniform(-1, 1) * lerp(1.6, 3.1, rank) : // Inner leaves point any way, so they fill the middle.
        spin + i * GOLDEN + rng.uniform(-0.4, 0.4);
      const len0 = rng.uniform(...P.leaf_length_in) * lerp(1, 0.68, rank), rise = lerp(...P.leaf_rise_deg, rank) + rng.uniform(-9, 9);
      const bend = P.leaf_bend_deg * rng.uniform(0.6, 1.4), roll = rng.uniform(-0.45, 0.45), which = rng.next() < 0.5 ? 0 : 1;
      const shade = rng.uniform(0.82, 1.14) * plantShade, when = rng.next() * 0.45, pick = rng.next(), drop = rng.next(), ripple = rng.uniform(0.03, 0.12);
      if (old && drop < (decay - 0.25) * 1.1) continue;
      const t = ramp(when * 0.7, when * 0.7 + 0.3, turn), dull = ramp(0.6, 1, turn) * S.winter_dull;
      // Winter leaves lie flat. New leaves start small and upright in the middle.
      const flat = Math.max(ramp(0.3, 1, turn) * S.winter_flat, old ? S.winter_flat : 0);
      let len = len0 * ageSize * lerp(0.18, 1, grow) * lerp(1, S.winter_leaf_size, turn);
      let mid = mix(young, green, grow * 1.1 - 0.2 * rank), edge = mid;
      // Each leaf takes its own fall color, from the margins in. Some stay a dull green.
      const stays = pick < S.fall_green_share;
      const to = stays ? rgb(S.winter_green_color) : fallColors[Math.floor(((pick - S.fall_green_share) / (1 - S.fall_green_share)) * fallColors.length)];
      mid = mix(mid, to, Math.pow(t, 1.6) * (stays ? 1 : 0.9)); edge = mix(edge, stays ? mix(to, fallColors[0], 0.45) : to, Math.pow(t, 0.7));
      // In winter the fall color fades to a dull gray-green, with purple on some leaves and margins (338462065, 410610851).
      mid = mix(mid, mix(winterGreen, winterPurple, pick < 0.3 ? 0.75 : 0.08), dull); edge = mix(edge, mix(winterGreen, winterPurple, pick < 0.3 ? 0.95 : 0.3), dull);
      if (old) {
        const w = clamp01(decay * 1.6 - when * 0.6), gone = rgb(pick < 0.5 ? S.dead_leaf_color : S.dead_leaf_color_2);
        mid = mix(mid, gone, w); edge = mix(edge, gone, w * 1.3);
        len *= 1 - 0.35 * decay;
      }
      const base = V(crown.x + Math.cos(phi) * 0.15, 0.08 + (i % 9) * 0.03 + (old ? 0 : 0.05), crown.z + Math.sin(phi) * 0.15);
      leaf(leaves, P, base, phi, len, len * P.leaf_width_share, lerp(rise + (1 - grow) * 25, 4 + 10 * rank, flat), lerp(bend, 4, flat), roll, which,
        scaled(mid, shade), scaled(edge, shade * 0.96), ripple);
    }
  }
  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20, m = step(st.maturity), last = step(st.lastMaturity);
  if (st.dead) { if (evergreen) rosette(st.leafGrow > 0 ? m : last, 1, 1); }
  else if (st.leafGrow > 0) rosette(m, st.fall, st.leafGrow);
  if (st.oldLeaves) rosette(last, 1, 1, st.oldDecay);

  // ---- Flower stalks ----
  const crowns = crownsAt(m), leanYaw = prng.uniform(0, TAU);
  function stalk(i) {
    const rng = makeRng(seed * 101 + i), hd = st.head;
    const full = THREE.MathUtils.clamp(plantH * rng.uniform(...P.stem_height_share), lo * 0.8, hi) * (st.bloomYear === 1 ? S.first_bloom_height : 1);
    // Most stalks lean a little one way. A few lean far out.
    const far = rng.next() < P.far_lean_chance, yaw0 = i * GOLDEN + rng.uniform(-0.5, 0.5), lean0 = rng.uniform(4, P.stem_lean_deg) + (far ? 12 : 0);
    const yaw = Math.atan2(Math.sin(yaw0) + 0.6 * Math.sin(leanYaw), Math.cos(yaw0) + 0.6 * Math.cos(leanYaw)), sway = rng.uniform(-1, 1), late = rng.uniform(-0.15, 0.15);
    const crown = crowns[i % P.crowns], colorRoll = rng.uniform(-0.15, 0.15), bractYaw = rng.uniform(0, TAU);
    // The flowers can open while the leaves are still small; the stalk then grows with the leaves.
    const g = Math.max(st.stemGrow, hd >= 2 ? Math.min(1, 0.3 + st.leafGrow * 2.2) : 0, hd >= 1 ? 0.15 : 0);
    if (g < 0.08) return;
    const wither = ramp(4.6, 5, hd);
    // Stalks keep growing after bloom, so the plumes stand higher than the flowers did.
    const h = full * P.umbel_height * lerp(0.12, 1, g) * lerp(P.bloom_height_share, 1, ramp(2.7, 3.8, hd));
    const lean = rad(lean0 + wither * S.wither_lean_deg), out = V(Math.cos(yaw), 0, Math.sin(yaw)), side = V(-out.z, 0, out.x);
    const base = V(crown.x + out.x * 0.3, 0, crown.z + out.z * 0.3), pts = [], k = P.stem_segments;
    for (let j = 0; j <= k; j++) {
      const s = j / k;
      pts.push(base.clone().addScaledVector(out, Math.sin(lean) * h * Math.pow(s, 1.4)).addScaledVector(side, sway * P.stem_sway_in * (h / 10) * Math.sin(Math.PI * s))
        .setY(h * s * lerp(1, Math.cos(lean), s)));
    }
    const dry = rgb(S.dry_stem_color), cb = mix(rgb(P.stem_color_base), dry, wither), ct = mix(mix(rgb(P.stem_color_top), rgb(P.stem_color_base), 0.15 + colorRoll), dry, wither);
    const r = (P.stem_width_in / 2) * lerp(0.7, 1, g);
    tube(stems, pts, pts.map((_, j) => r * lerp(1.15, 0.85, j / k)), pts.map((_, j) => mix(cb, ct, (j / k) * 1.5)), 4);
    const tip = pts[k], along = tip.clone().sub(pts[k - 1]).normalize(), [e1, e2] = perp(along);

    // Small 3-lobed leaves partway up the stalk, and a ring of narrow bracts under the flowers.
    const redGreen = mix(mix(green, rgb(P.stem_color_top), 0.15), dry, wither);
    const midAt = pts[Math.round(k * 0.5)];
    const leafAt = P.stem_leaf_length_in * lerp(0.5, 1, g);
    for (const q of [0, 1, 2]) {
      for (const lobe of [-0.45, 0, 0.45]) {
        const a = bractYaw + (TAU * q) / 3 + lobe, o = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
        blade(smoke, midAt, along.clone().multiplyScalar(1.3).addScaledVector(o, 1).normalize(), along.clone().multiplyScalar(0.5).addScaledVector(o, 1).normalize(),
          leafAt * (lobe ? 0.75 : 1), 0.17, redGreen, mix(redGreen, rgb(P.stem_color_top), 0.25 * (1 - wither)), 1);
      }
    }
    const size = lerp(P.bud_size, 1, ramp(1, 2.1, hd)) * (st.bloomYear === 1 ? 0.9 : 1);
    for (let q = 0; q < P.umbel_bracts; q++) {
      const a = bractYaw + (TAU * q) / P.umbel_bracts, o = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
      const d0 = along.clone().addScaledVector(o, 0.6).normalize(), d1 = along.clone().multiplyScalar(0.5).addScaledVector(o, 1).normalize();
      blade(smoke, tip, d0, d1, P.umbel_bract_length_in * size * (q % 2 ? 0.75 : 1), 0.13, ct, mix(mix(rgb(P.sepal_dark_color), redGreen, 0.35), dry, wither), 1);
    }

    // The flowers. The stalk of each arches over to hang its flower, then turns upright in fruit.
    let veil = 0; // The stage of the most open flower.
    const nF = rng.next() < P.three_flower_chance ? 3 : rng.pick([2, 4, 5]);
    for (let f = 0; f < nF; f++) {
      const fr = makeRng(seed * 307 + i * 11 + f);
      const ph = hd >= 5 ? 5 : Math.max(1, Math.min(4.98, hd + late + fr.uniform(-0.12, 0.12) + (f === 0 ? 0.08 : -0.04)));
      const a = bractYaw + (TAU * f) / nF + fr.uniform(-0.35, 0.35), o = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
      const nod = ramp(1.1, 1.75, ph) * (1 - ramp(3, 3.4, ph)), nodDeg = fr.uniform(...P.nod_deg), upDeg = fr.uniform(...P.fruit_angle_deg) * (f ? 1 : 0.35);
      const len = fr.uniform(...P.pedicel_length_in) * lerp(0.2, 1, ramp(1, 2, ph)) * lerp(1, P.fruit_pedicel_scale, ramp(3, 3.5, ph)) * size * (f ? 1 : 1.25);
      // The angle from the stalk's own direction, at the start and at the end of the small stalk.
      const a0 = rad(lerp(upDeg, 22, nod)), a1 = rad(lerp(upDeg * 0.7, nodDeg, nod)), pk = P.pedicel_segments, pp = [tip.clone()], dir = V(0, 0, 0);
      const p = tip.clone();
      for (let j = 1; j <= pk; j++) {
        const t = a0 + (a1 - a0) * Math.pow((j - 0.5) / pk, 1.3);
        dir.copy(along).multiplyScalar(Math.cos(t)).addScaledVector(o, Math.sin(t));
        p.addScaledVector(dir, len / pk);
        pp.push(p.clone());
      }
      tube(stems, pp, pp.map(() => r * 0.6), pp.map(() => ct), 3);
      const axis = along.clone().multiplyScalar(Math.cos(a1)).addScaledVector(o, Math.sin(a1)).normalize();
      flower(smoke, P, S, fr, p, axis, ph, size, wind);
      veil = Math.max(veil, ph);
      heads.push(p.clone().addScaledVector(axis, ph > 3.3 ? P.plume_length_in * 0.45 : P.flower_length_in * 0.5));
    }
    // One wide, thin haze over the whole stalk joins its plumes to each other and to the next stalk's.
    // It is gone early in the fade: over hanging plumes it would look like an umbrella.
    if (veil > 3.2 && veil < 4.45) {
      const o = tip.clone().addScaledVector(along, P.pedicel_length_in[0] * 0.7), old = ramp(S.plume_fade[0], S.plume_fade[1], veil);
      plume(smoke, P, S, makeRng(seed * 211 + i), o, along, e1, e2, veil, old, P.veil_size, wind, 0, P.veil_shells);
    }
  }
  // The stalks are gone when the last seed is ripe (reference 237727101: none left on August 24).
  if (st.blooms && !st.dead && st.leafGrow > 0 && st.head < 5) {
    const count = stemCount(S.first_bloom_stems, P.stems, st.bloomYear);
    for (let i = 0; i < count; i++) stalk(i);
  }

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat, P.leaf_normal_up), smoke.mesh(looks.smokeMat)]) if (mesh) root.add(mesh);
  return { root, heads };
}
