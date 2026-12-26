// Shared parts for species with daisy heads (rays around a center): colors, the leaf and head materials, a
// geometry builder, and one function each for a stem, a leaf and a head. A species module makes its own habit
// from them. The look file (P) sets every shape and color. Units are inches; +Y is up.
//
// The first version came from species/rudbeckia-fulgida.js. That species and rudbeckia-hirta.js keep their own copies.
// Color comes from vertex colors, so every stage of every plant shares 3 materials: leaves, stems and "bloom".

import * as THREE from 'three';
import { makeRng, rad, lerp } from './parts.js';

export const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const ramp = (a, b, t) => clamp01((t - a) / (b - a));
export const ease = (t) => t * t * (3 - 2 * t);
export const GOLDEN = Math.PI * (3 - Math.sqrt(5));
export const TAU = Math.PI * 2;
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);
export const yawDir = (a) => V(Math.cos(a), 0, Math.sin(a));
// The yard rounds st.maturity to 0.05. Round last year's value the same way, so nothing changes on January 1.
export const step05 = (v) => Math.round(v * 20) / 20;

// Colors as linear [r, g, b] arrays: faster to mix than THREE.Color, once per vertex.
const hexCache = new Map();
export const rgb = (hex) => {
  if (!hexCache.has(hex)) { const c = new THREE.Color(hex); hexCache.set(hex, [c.r, c.g, c.b]); }
  return hexCache.get(hex);
};
export const mix = (a, b, t) => { t = clamp01(t); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
export const scaled = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const gray = (v) => { v = Math.round(Math.min(255, v)); return `rgb(${v},${v},${v})`; };
const f3 = (x) => Number(x).toFixed(3);

// The state in full bloom, for callers that pass no stage.
export const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winter: 0, winterForm: 'standing' };

// The flowers' own clock: -1 the stems start, 0 the first flower opens, 1 the last ones are open, 2 the last rays
// drop, 3 all heads are dry. Each head runs on this clock with its own lag.
export const flowerClock = (st) => (st.dead ? 9 : st.head >= 2 ? st.head - 2 : st.stemGrow - 1);

// ---- Textures ----

// Leaf texture, light gray, so the vertex color sets the real color. The tip is up. The strip's shape makes the
// outline; the texture's alpha cuts the teeth. P.leaf_veins: "pinnate", "three" (two strong side veins from
// the base) or "plain". P.leaf_teeth: { count, depth (share of the width), from, to (share of the length) }.
function leafTexture(P) {
  const W = 128, H = 256, c = document.createElement('canvas'), rng = makeRng(47), T = P.leaf_teeth;
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#c6c6c6'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '90,90,90'},0.07)`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), rng.uniform(4, 14), rng.uniform(4, 14)); }
  const vein = (s, y0, x1, y1, w, k) => {
    for (const [col, dy, lw] of [[`rgba(70,70,70,${0.4 * k})`, 4, w * 2.4], [`rgba(255,255,255,${0.55 * k})`, 0, w]]) {
      g.strokeStyle = col; g.lineWidth = lw;
      g.beginPath(); g.moveTo(W / 2, y0 + dy); g.quadraticCurveTo(W / 2 + s * x1 * 0.8, lerp(y0, y1, 0.25) + dy, W / 2 + s * x1, y1 + dy); g.stroke();
    }
  };
  for (const s of [-1, 1]) {
    if (P.leaf_veins === 'three') vein(s, H * 0.68, 34, H * 0.16, 3, 1);
    if (P.leaf_veins !== 'plain') for (let i = 0; i < 6; i++) vein(s, H * (0.9 - i * 0.14), 56, H * (0.9 - i * 0.14) - 60, 2, P.leaf_veins === 'three' ? 0.5 : 1);
  }
  g.fillStyle = '#f2f2f2'; g.fillRect(W / 2 - 3, 0, 6, H);
  if (T) {
    g.globalCompositeOperation = 'destination-out';
    const y0 = H * (1 - T.from), h = (H * (T.to - T.from)) / T.count, d = W * T.depth;
    for (const s of [-1, 1]) for (let i = 0; i < T.count; i++) { // Each tooth points to the tip.
      const y = y0 - i * h, x = W / 2 + s * (W / 2 + 1);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - s * d, y - h * 0.8); g.lineTo(x, y - h * 0.92); g.fill();
    }
  }
  const { data } = g.getImageData(0, 0, W, H);
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 128) data[i] = data[i + 1] = data[i + 2] = 198; // No dark fringe at a cut edge.
  const t = new THREE.DataTexture(new Uint8Array(data), W, H, THREE.RGBAFormat);
  Object.assign(t, { flipY: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, colorSpace: THREE.SRGBColorSpace, needsUpdate: true });
  return t;
}

// The bloom atlas, 512 x 256, in columns of u. Canvas y is v (v = 0 is the top row of the canvas).
// * RAY: one ray, across: two grooves and darker edges. P.ray_tip { lobes, depth } cuts its tip (v = 1) into lobes.
// * DISK: the packed florets of the center, seen from above.
// * BRACT: a green bract; its strip's shape makes the outline.
const RAY = [0, 0.25], DISK = [0.25, 0.75], BRACT = [0.75, 1];
const INSET = 0.012; // Keeps the smaller mip levels of one column out of the next.
function bloomAtlas(P) {
  const W = 512, H = 256, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  column(RAY, (x0, w) => {
    const band = g.createLinearGradient(x0, 0, x0 + w, 0);
    for (const [at, v] of [[0, 178], [0.1, 236], [0.3, 252], [0.36, 214], [0.42, 250], [0.58, 250], [0.64, 214], [0.7, 252], [0.9, 236], [1, 178]]) band.addColorStop(at, gray(v));
    g.fillStyle = band; g.fillRect(x0, 0, w, H);
    const T = P.ray_tip;
    if (!T) return;
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i <= T.lobes; i++) { // The middle notches are the deepest, and the outer lobes are shorter.
      const edge = i === 0 || i === T.lobes, x = x0 + (w * i) / T.lobes, half = (w / T.lobes) * 0.44, d = H * T.depth * (edge ? 1.15 : 0.8 + 0.4 * ((i * 7) % 3) / 2);
      g.beginPath(); g.moveTo(x - half, H + 1); g.quadraticCurveTo(x - half * 0.35, H - d * 0.45, x, H - d); g.quadraticCurveTo(x + half * 0.35, H - d * 0.45, x + half, H + 1); g.fill();
    }
  });
  column(DISK, (x0, w) => {
    g.fillStyle = gray(P.disk_gap ?? 95); g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 260; i++) { // Florets in a spiral: each a bright dot with a shadow around it.
      const r = Math.sqrt((i + 0.5) / 260) * 0.52, a = i * GOLDEN;
      g.fillStyle = gray(rng.uniform(190, 255)); g.beginPath(); g.arc(x0 + w * (0.5 + Math.cos(a) * r), H * (0.5 + Math.sin(a) * r), 5.4, 0, TAU); g.fill();
    }
  });
  column(BRACT, (x0, w) => { g.fillStyle = gray(212); g.fillRect(x0, 0, w, H); g.fillStyle = gray(245); g.fillRect(x0 + w / 2 - 4, 0, 8, H); });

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
  Object.assign(t, { mipmaps: levels, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, colorSpace: THREE.SRGBColorSpace, needsUpdate: true });
  return t;
}

// ---- Materials ----

// Sunlight through a thin part toward the camera. `behind` is 0 with the sun behind the camera and 1 with the sun
// behind the part. It uses the sun's light after its shadow, so it stops in shade and at night. `amount` is GLSL.
// sky: extra sky light.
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

// Leaves: opaque strips. The normals lean up (see leaf), so both faces use the same one. The underside is paler.
// map: another texture for the strip, such as a compound leaf from compound.js.
export function leafMaterial(P, map = leafTexture(P)) {
  const G = P.leaf_glow;
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: P.leaf_roughness });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n if ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.06, ${f3(G.under_pale)} );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(`${f3(G.through)} * behind * behind`, f3(G.sky)));
  };
  const key = `daisy-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Heads. Artistic license: the rays get extra light (P.bloom_glow), so they stay bright on a head that faces away
// from the sun. ray_through: the sun behind the ray. ray_wrap: the sun from any side. ray_sky: sky light.
export function bloomMaterial(P) {
  const G = P.bloom_glow;
  const m = new THREE.MeshStandardMaterial({ map: bloomAtlas(P), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.75,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isRay = 1.0 - step( ${f3(RAY[1])}, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = smoothstep( 0.3, 0.6, diffuseColor.a );
  if ( diffuseColor.a < 0.04 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );') // Both faces use the builder's normals.
      .replace('#include <lights_fragment_begin>', lightGlsl(`isRay * ( ${f3(G.ray_through)} * behind * behind + ${f3(G.ray_wrap)} )`, `isRay * ${f3(G.ray_sky)}`));
  };
  const key = `daisy-bloom|${[G.ray_through, G.ray_wrap, G.ray_sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of a species shares, at every stage.
export const daisyLooks = (P) => ({ leafMat: leafMaterial(P), bloomMat: bloomMaterial(P) });

// ---- Geometry ----

// Collects triangles for one mesh, with a normal, a color and a uv per vertex, in typed arrays that grow.
export function builder(cap = 4096) {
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

// Two unit vectors at right angles to d, with e1 x e2 = d.
function perp(d) {
  const e1 = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize();
  return [e1, new THREE.Vector3().crossVectors(d, e1)];
}

// The point and the direction at a share f along a list of points.
export function along(pts, f) {
  const x = clamp01(f) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x));
  return [pts[i].clone().lerp(pts[i + 1], x - i), pts[i + 1].clone().sub(pts[i]).normalize()];
}

// A round tube through the points. radii and colors: one per point.
export function tube(b, pts, radii, colors, sides) {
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

// A leaf: a folded strip, 3 vertices across. It leaves `base` toward the yaw phi at riseDeg above level, bends down by
// bendDeg toward its tip, and swings sideways by swing (radians). shape(s): the outline, as a share of the full width.
export function leaf(b, P, k, shape, base, phi, len, width, riseDeg, bendDeg, roll, swing, c0, c1) {
  const first = b.count();
  let x = base.x, y = base.y, z = base.z;
  for (let j = 0; j <= k; j++) {
    const s = j / k, e = rad(riseDeg - bendDeg * s * s), ce = Math.cos(e), se = Math.sin(e), cp = Math.cos(phi + swing * s), sp = Math.sin(phi + swing * s), r = roll * (0.4 + s), cr = Math.cos(r), sr = Math.sin(r);
    if (j) { x += (cp * ce * len) / k; y = Math.max(0.08, y + (se * len) / k); z += (sp * ce * len) / k; }
    const w = (width / 2) * shape(s), c = mix(c0, c1, s);
    for (const o of [-1, 0, 1]) {
      const h = o * w * cr, v = o * w * sr + (o ? w * P.leaf_fold : 0);
      const nx = -cp * se + sp * o * 0.35, ny = Math.abs(ce) + P.leaf_normal_up, nz = -sp * se - cp * o * 0.35, q = 1 / Math.hypot(nx, ny, nz);
      b.vert(x - sp * h - cp * se * v, Math.max(0.05, y + ce * v), z + cp * h - sp * se * v, nx * q, ny * q, nz * q, c, 0.5 + o * 0.48, s);
    }
  }
  b.rows(first, k + 1, 3);
}

// The point at a share f along the line of a leaf() with the same values, to put side lobes or leaflets there.
export function leafPoint(base, phi, len, riseDeg, bendDeg, f) {
  const p = base.clone(), n = 4;
  for (let j = 1; j <= n; j++) { const s = (f * j) / n, e = rad(riseDeg - bendDeg * s * s), d = (f * len) / n; p.x += Math.cos(phi) * Math.cos(e) * d; p.z += Math.sin(phi) * Math.cos(e) * d; p.y = Math.max(0.08, p.y + Math.sin(e) * d); }
  return p;
}

// ---- Heads ----

// The stage of one head. x: the flower clock less this head's lag. life: how long its rays stay fresh.
// P.head_stages: when the rays drop, when the green seed head forms and when it dries, each [from, to] after `life`.
export function headLook(P, x, life, { old = false, wear = 0, fall = 0 } = {}) {
  const H = P.head_stages, r = ([a, b]) => ramp(life + a, life + b, x), keep = P.ray_keep ?? 0;
  if (old) return { open: 1, age: 1, wither: 1, gone: lerp(1 - keep, 1, wear), fruit: 1, dry: 1, old: 0.4 + 0.6 * wear };
  return { open: ramp(-0.12, 0.05, x), age: ramp(0.05, life, x), wither: ramp(life - 0.04, life + 0.12, x), gone: r(H.gone) * (1 - keep), fruit: r(H.fruit), dry: r(H.dry), old: 0.4 * fall };
}

// One head at `at`, facing A. Optional look values, for plants with very many heads or another shape:
//   ray_across 2 (flat rays) and bract_rows 2 (plain bracts): about half the triangles of a head.
//   bud_closed: the bracts of a bud bend in over its center, so the bud is closed.
//   dry_ball { height (shares of the radius), profile ([radius, height] x 4), spike }: the shape of a dry center.
// look (each 0..1 unless noted):
//   size    scale of the head
//   open    0 a closed bud, 1 rays spread
//   age     the rays sink a little, and the ring of open florets climbs the center
//   wither  the rays hang, shrink and dry; `gone`: the share of rays that have dropped
//   fruit   a green seed head; the bracts move to P.fruit_bract_deg
//   dry     the bracts turn brown and move to P.dry_bract_deg; the center gets its seed color
//   old     weathered a little paler
export function head(b, P, S, rng, at, A, look, gold) {
  const turn = rng.uniform(0, TAU), sz = rng.uniform(0.88, 1.1) * look.size, shade = rng.uniform(0.94, 1.06), n = Math.round(rng.uniform(...P.rays)), droop = rng.uniform(...P.ray_droop_deg);
  const [e1, e2] = perp(A), R = (P.head_width_in / 2) * sz, { open, age, wither, fruit, dry } = look, rd = R * P.disk_share * lerp(0.8, 1, Math.max(open, dry)) * lerp(1, P.seed_head_size ?? 1.12, Math.max(fruit, dry));
  // A strip that leaves the head at the azimuth az. rows: [distance out, height, half width, normal's outward share, color, v].
  const strip = (az, rows, [u0, u1], across, cup) => {
    const x = Math.cos(az), z = Math.sin(az), ox = e1.x * x + e2.x * z, oy = e1.y * x + e2.y * z, oz = e1.z * x + e2.z * z, sx = e2.x * x - e1.x * z, sy = e2.y * x - e1.y * z, sz2 = e2.z * x - e1.z * z;
    const first = b.count();
    for (const [r, y, w, no, c, v] of rows) for (let i = 0; i < across; i++) {
      const o = (2 * i) / (across - 1) - 1, q = o * w, h = y - Math.abs(o) * w * cup;
      b.vert(at.x + ox * r + A.x * h + sx * q, at.y + oy * r + A.y * h + sy * q, at.z + oz * r + A.z * h + sz2 * q,
        A.x + ox * no + sx * o * 0.3, A.y + oy * no + sy * o * 0.3 + 0.25, A.z + oz * no + sz2 * o * 0.3, c, lerp(u0 + INSET, u1 - INSET, i / (across - 1)), v);
    }
    b.rows(first, rows.length, across);
  };

  // Bracts: a green star around the bud, flat under the rays.
  const green = mix(rgb(P.bract_color), mix(rgb(S.dry_bract_color), rgb(S.old_bract_color), look.old), dry), nb = P.bracts, late = lerp(lerp(lerp(64, -8, open), P.fruit_bract_deg ?? -8, fruit), P.dry_bract_deg ?? -12, dry);
  for (let i = 0; i < nb; i++) {
    const az = turn + ((i + rng.uniform(-0.25, 0.25)) * TAU) / nb, len = R * P.bract_share * rng.uniform(0.75, 1.1) * lerp(1, 0.8, dry), wild = rng.uniform(-1, 1);
    const shut = P.bud_closed ? 1 - open : 0, a = rad(late + shut * 22 + wild * lerp(10, 24, dry) * (1 - shut)), a2 = a - rad(lerp(lerp(25, 34, dry), -75, shut)) * (fruit > 0.5 && dry < 0.5 ? -1.6 : 1), w = P.bract_width_in * 0.5 * sz * lerp(1, 0.75, dry) * (1 + 0.5 * shut), r0 = rd * lerp(0.55, 0.8, fruit), y0 = -rd * 0.22;
    const r1 = r0 + Math.cos(a) * len * 0.55, y1 = y0 + Math.sin(a) * len * 0.55, c = scaled(green, rng.uniform(0.85, 1.12));
    const all = [[r0, y0, w * 0.8, 0, scaled(c, 0.8), 0.02], [r1, y1, w, 0.2, c, 0.55], [r1 + Math.cos(a2) * len * 0.45, y1 + Math.sin(a2) * len * 0.45, w * 0.12, 0.4, scaled(c, 1.08), 0.98]];
    strip(az, P.bract_rows === 2 ? [all[0], all[2]] : all, BRACT, 2, 0);
  }

  // The center. Its florets open in a ring that climbs from the rim to the top.
  const ball = P.dry_ball, bd = ball ? dry : 0, h = rd * lerp(lerp(lerp(0.75, 1, open) * P.dome_height[0], rng.uniform(...P.dome_height), Math.max(age, dry)), ball?.height ?? 1, bd), dark = rgb(P.disk_color), top = rgb(P.disk_top_color), ringC = rgb(P.disk_ring_color), spentC = rgb(P.disk_spent_color ?? P.disk_color), seedC = mix(rgb(S.seed_dome_color), rgb(S.old_dome_color), look.old);
  const budC = rgb(P.bud_disk_color), fruitC = rgb(P.fruit_disk_color ?? P.disk_color), prof = [[0.3, -0.35], [1, 0.1], [0.82, 0.66], [0, 1]].map(([r, y], j) => (bd ? [lerp(r, ball.profile[j][0], bd), lerp(y, ball.profile[j][1], bd)] : [r, y])), spike = ball?.spike ?? 0.05, sides = P.dome_sides, first = b.count(), last = prof.length - 1;
  prof.forEach(([pr, py], j) => {
    const f = Math.max(0, j - 1) / (last - 1), at01 = lerp(0.1, 0.8, age);
    let c = f > Math.max(at01, P.disk_top_from ?? 0) ? top : mix(dark, spentC, Math.max(age, wither));
    c = mix(c, ringC, open * (1 - wither) * clamp01(1 - Math.abs(f - at01) / 0.22) * 0.85);
    c = mix(mix(mix(budC, c, ramp(0, 0.5, open)), fruitC, fruit), seedC, dry);
    if (!j) c = scaled(green, 0.75);
    if (j === last) { b.vert(at.x + A.x * h, at.y + A.y * h, at.z + A.z * h, A.x, A.y + 0.2, A.z, c, (DISK[0] + DISK[1]) / 2, 0.5); return; }
    for (let i = 0; i < sides; i++) {
      const a = turn + (TAU * i) / sides, x = Math.cos(a), z = Math.sin(a), ox = e1.x * x + e2.x * z, oy = e1.y * x + e2.y * z, oz = e1.z * x + e2.z * z, r = rd * pr * (1 + ((i + j) % 2 ? spike : -spike) * dry), y = j ? h * py : rd * py, tr = 0.47 * (1 - f);
      b.vert(at.x + ox * r + A.x * y, at.y + oy * r + A.y * y, at.z + oz * r + A.z * y, ox * (1 - f) + A.x * f, oy * (1 - f) + A.y * f + 0.15, oz * (1 - f) + A.z * f, c, lerp(DISK[0], DISK[1], 0.5 + x * tr), 0.5 + z * tr);
    }
  });
  b.rows(first, last, sides, true);
  const row = first + (last - 1) * sides;
  for (let i = 0; i < sides; i++) b.tri(row + i, row + ((i + 1) % sides), first + last * sides);

  // Rays: grooved strips that leave the rim and arch. P.ray_profile: [share of the length, share of the full width].
  if (open <= 0.02 || look.gone >= 1) return;
  const spent = mix(rgb(S.faded_ray_color), rgb(S.dry_ray_color ?? S.faded_ray_color), dry), unripe = rgb(P.young_ray_color), tint = (hex) => scaled(mix(mix(unripe, hex, ramp(0.1, 0.8, open)), spent, wither), shade);
  const cBase = tint(gold.base), cMid = tint(gold.ray), cTip = tint(gold.tip), L0 = (R - rd * 0.85) * lerp(0.4, 1, open) * lerp(1, P.wither_length ?? 0.85, wither), W = R * P.ray_width_share * lerp(0.55, 1, open) * lerp(1, 0.55, wither), hang = P.wither_hang_deg ?? 48, across = P.ray_across ?? 3;
  for (let i = 0; i < n; i++) {
    const q = rng.uniform(-1, 1), q2 = rng.uniform(-1, 1), drop = rng.next();
    if (drop < look.gone) continue;
    const az = turn + ((i + q * 0.2) * TAU) / n, L = L0 * (1 + q2 * 0.07), a0 = lerp(84, lerp(...P.ray_rise_deg, age), open) + q2 * 7 - wither * (hang + 16 * q), bend = lerp(8, droop + P.old_ray_droop_deg * age + q * 6, open) + wither * 22;
    const rows = [];
    let r = rd * 0.82, y = h * 0.1;
    P.ray_profile.forEach(([s, w], j, all) => {
      const a = rad(a0 - bend * s * 1.3);
      if (j) { const d = (s - all[j - 1][0]) * L; r += Math.cos(a) * d; y += Math.sin(a) * d; }
      r = Math.max(r, rd * 0.7);
      rows.push([r, y, (W * w) / 2, -Math.sin(a) * 0.8, s < 0.2 ? cBase : s > 0.8 ? cTip : cMid, s]);
    });
    strip(az, rows, RAY, across, across > 2 ? 0.22 : 0);
  }
}
