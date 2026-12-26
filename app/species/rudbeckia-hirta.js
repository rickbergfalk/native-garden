// Rudbeckia hirta (black-eyed Susan): a rosette of hairy, gray-green leaves, and stiff, hairy stems that
// are leafy below and bare above. Each stem and each branch ends in one golden daisy with a dark brown
// dome. The heads open one after the other through summer, so buds, flowers and dark seed heads stand on
// one plant. The rays wither, the bracts dry to silver-gray stars, and the domes stand through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials: leaves,
// stems, and "bloom" (heads and stem hairs). Each has one builder, so a plant needs no merge. The heads
// are larger than life, so the gold and the dark eye read at yard distance.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { diedBack } from '../season.js';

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

// Leaf texture: a pale midrib, two long side veins, white hairs and a pale hairy edge. The strip's shape
// makes the outline. Light gray, so the vertex color sets the real color.
function leafTexture() {
  const W = 64, H = 256, c = document.createElement('canvas'), rng = makeRng(43);
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(70,70,70,0.22)'; g.lineWidth = 2;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W / 2 + s * 5, H); g.quadraticCurveTo(W / 2 + s * 24, H * 0.5, W / 2 + s * 6, 10); g.stroke(); }
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(255,255,255,${rng.uniform(0.1, 0.34)})`; g.fillRect(rng.uniform(0, W), rng.uniform(0, H), 1, rng.uniform(1, 4)); }
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(0, 0, 3, H); g.fillRect(W - 3, 0, 3, H);
  g.fillStyle = '#f4f4f4'; g.fillRect(W / 2 - 2, 0, 4, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The bloom atlas, 512 x 256, in columns of u. Canvas y is v (v = 0 is the top row of the canvas).
// * RAY: one ray, across: two grooves and darker edges.
// * DISK: the packed florets of the dome, seen from above.
// * BRACT: a green bract with a fringe of hairs: base at v = 0, tip at v = 1.
// * HAIR: hairs on both sides of a clear middle, for the stems. It repeats along v.
const RAY = [0, 0.125], DISK = [0.125, 0.625], BRACT = [0.625, 0.75], HAIR = [0.75, 0.875];
const INSET = 0.01; // Keeps the smaller mip levels of one column out of the next.
function bloomAtlas() {
  const W = 512, H = 256, c = document.createElement('canvas'), rng = makeRng(61);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const column = ([u0, u1], draw) => {
    const x0 = u0 * W, w = (u1 - u0) * W;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip(); draw(x0, w); g.restore();
  };
  column(RAY, (x0, w) => {
    const band = g.createLinearGradient(x0, 0, x0 + w, 0);
    for (const [at, v] of [[0, 205], [0.12, 235], [0.3, 252], [0.36, 205], [0.42, 250], [0.58, 250], [0.64, 205], [0.7, 252], [0.88, 235], [1, 205]]) band.addColorStop(at, gray(v));
    g.fillStyle = band; g.fillRect(x0, 0, w, H);
  });
  column(DISK, (x0, w) => {
    g.fillStyle = gray(95); g.fillRect(x0, 0, w, H);
    for (let i = 0; i < 260; i++) { // Florets in a spiral: each a bright dot with a shadow around it.
      const r = Math.sqrt((i + 0.5) / 260) * 0.52, a = i * GOLDEN, x = x0 + w * (0.5 + Math.cos(a) * r), y = H * (0.5 + Math.sin(a) * r);
      g.fillStyle = gray(rng.uniform(190, 255)); g.beginPath(); g.arc(x, y, 5.4, 0, TAU); g.fill();
    }
  });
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
  const key = `rudbeckia-leaf|${[G.under_pale, G.through, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Heads and stem hairs. Artistic license: the rays get extra light (P.bloom_glow), so the gold stays
// bright on a head that faces away from the sun:
// * ray_through: the sun behind the ray. ray_wrap: the sun from any side. ray_sky: sky light.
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
  float isHair = step( ${f3(HAIR[0])}, u );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  diffuseColor *= textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <alphatest_fragment>', `
  if ( isHair < 0.5 ) diffuseColor.a = smoothstep( 0.3, 0.6, diffuseColor.a );
  if ( diffuseColor.a < 0.04 ) discard;`)
      // Both faces use the builder's normals.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );')
      .replace('#include <lights_fragment_begin>', lightGlsl(
        `isRay * ( ${f3(G.ray_through)} * behind * behind + ${f3(G.ray_wrap)} )`, '1.0', `isRay * ${f3(G.ray_sky)}`));
  };
  const key = `rudbeckia-bloom|${[G.ray_through, G.ray_wrap, G.ray_sky].map(f3).join(',')}`;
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

// Leaf outlines, as a share of the full width along the length. BASAL has a long stalk and is widest
// past the middle. STEM has no stalk and is widest near its base.
const BASAL = (s) => (s < 0.3 ? 0.13 + 0.25 * s : s < 0.66 ? lerp(0.2, 1, ease((s - 0.3) / 0.36)) : Math.pow(1 - (s - 0.66) / 0.34, 0.6) + 0.02);
const STEM = (s) => (s < 0.38 ? lerp(0.45, 1, s / 0.38) : Math.pow(1 - (s - 0.38) / 0.62, 0.8) + 0.02);

// A leaf: a folded strip, 3 vertices across. It leaves `base` toward the yaw phi at riseDeg above level,
// and bends down by bendDeg toward its tip.
function leaf(b, P, k, shape, base, phi, len, width, riseDeg, bendDeg, roll, c0, c1) {
  const first = b.count(), cp = Math.cos(phi), sp = Math.sin(phi), cr = Math.cos(roll), sr = Math.sin(roll);
  let x = base.x, y = base.y, z = base.z;
  for (let j = 0; j <= k; j++) {
    const s = j / k, e = rad(riseDeg - bendDeg * s * s), ce = Math.cos(e), se = Math.sin(e);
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

// One head at `at`, facing A. look (each 0..1 unless noted):
//   size    scale of the head
//   open    0 a closed bud, 1 rays spread
//   age     the rays droop, and the dome grows from a button to a cone while its ring of open florets climbs
//   wither  the rays hang, shrink and dry; `gone`: the share of rays that have dropped
//   dry     the bracts turn into a silver-gray star; the dome turns brown-black
//   old     weathered paler brown
function head(b, P, S, rng, at, A, look, gold) {
  const turn = rng.uniform(0, TAU), sz = rng.uniform(0.86, 1.12) * look.size, shade = rng.uniform(0.94, 1.06), n = Math.round(rng.uniform(...P.rays)), droop = rng.uniform(...P.ray_droop_deg);
  const [e1, e2] = perp(A), R = (P.head_width_in / 2) * sz, { open, age, wither, dry } = look, rd = R * P.disk_share * lerp(0.8, 1, Math.max(open, dry)) * lerp(1, 0.9, dry);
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

  // Bracts: long, hairy and green. A star around the bud, flat under the rays, and a ragged star when dry.
  const green = mix(rgb(P.bract_color), mix(rgb(S.dry_bract_color), rgb(S.old_bract_color), look.old), dry), nb = P.bracts;
  for (let i = 0; i < nb; i++) {
    const az = turn + ((i + rng.uniform(-0.25, 0.25)) * TAU) / nb, len = R * P.bract_share * rng.uniform(0.7, 1.1) * lerp(1, 0.72, dry), wild = rng.uniform(-1, 1);
    const a = rad(lerp(lerp(42, -8, open), -12, dry) + wild * lerp(10, 26, dry)), a2 = a - rad(lerp(25, 38, dry)), w = P.bract_width_in * 0.5 * sz * lerp(1, 0.7, dry), r0 = rd * 0.55, y0 = -rd * 0.22;
    const r1 = r0 + Math.cos(a) * len * 0.55, y1 = y0 + Math.sin(a) * len * 0.55, c = scaled(green, rng.uniform(0.85, 1.12));
    strip(az, [[r0, y0, w * 0.8, 0, scaled(c, 0.8), 0.02], [r1, y1, w, 0.2, c, 0.55], [r1 + Math.cos(a2) * len * 0.45, y1 + Math.sin(a2) * len * 0.45, w * 0.12, 0.4, scaled(c, 1.08), 0.98]], BRACT, 2, 0);
  }

  // The dome. Its florets open in a ring that climbs from the rim to the top.
  const h = rd * lerp(lerp(0.75, 1.0, open), rng.uniform(...P.dome_height), Math.max(age, dry)), dark = rgb(P.disk_color), top = rgb(P.disk_top_color), ringC = rgb(P.disk_ring_color), seedC = mix(rgb(S.seed_dome_color), rgb(S.old_dome_color), look.old);
  const budC = rgb(P.bud_disk_color), prof = [[0.2, -0.42], [0.85, -0.1], [1, 0.22], [0.9, 0.55], [0.55, 0.86], [0, 1]], sides = P.dome_sides, first = b.count(), last = prof.length - 1;
  prof.forEach(([pr, py], j) => {
    const f = Math.max(0, j - 1) / (last - 1), at01 = lerp(0.1, 0.8, age);
    let c = f > at01 ? top : dark;
    c = mix(c, ringC, open * (1 - wither) * clamp01(1 - Math.abs(f - at01) / 0.22) * 0.85);
    c = mix(mix(budC, c, ramp(0, 0.5, open)), seedC, dry);
    if (!j) c = scaled(green, 0.75);
    if (j === last) { b.vert(at.x + A.x * h, at.y + A.y * h, at.z + A.z * h, A.x, A.y + 0.2, A.z, c, (DISK[0] + DISK[1]) / 2, 0.5); return; }
    for (let i = 0; i < sides; i++) {
      const a = turn + (TAU * i) / sides, x = Math.cos(a), z = Math.sin(a), ox = e1.x * x + e2.x * z, oy = e1.y * x + e2.y * z, oz = e1.z * x + e2.z * z, r = rd * pr * (1 + ((i + j) % 2 ? 0.05 : -0.05) * dry), y = j ? h * py : rd * py, tr = 0.47 * (1 - f);
      b.vert(at.x + ox * r + A.x * y, at.y + oy * r + A.y * y, at.z + oz * r + A.z * y, ox * (1 - f) + A.x * f, oy * (1 - f) + A.y * f + 0.15, oz * (1 - f) + A.z * f, c, lerp(DISK[0], DISK[1], 0.5 + x * tr), 0.5 + z * tr);
    }
  });
  b.rows(first, last, sides, true);
  const row = first + (last - 1) * sides;
  for (let i = 0; i < sides; i++) b.tri(row + i, row + ((i + 1) % sides), first + last * sides);

  // Rays: grooved strips that leave the rim and arch down.
  if (open <= 0.02 || look.gone >= 1) return;
  const spent = rgb(S.faded_ray_color), unripe = rgb(P.young_ray_color), tint = (hex) => scaled(mix(mix(unripe, hex, ramp(0.1, 0.8, open)), spent, wither), shade);
  const cBase = tint(gold.base), cMid = tint(gold.ray), cTip = tint(gold.tip), L0 = (R - rd * 0.85) * lerp(0.4, 1, open) * lerp(1, 0.85, wither), W = R * P.ray_width_share * lerp(0.55, 1, open) * lerp(1, 0.5, wither);
  for (let i = 0; i < n; i++) {
    const q = rng.uniform(-1, 1), q2 = rng.uniform(-1, 1), drop = rng.next();
    if (drop < look.gone) continue;
    const az = turn + ((i + q * 0.2) * TAU) / n, L = L0 * (1 + q2 * 0.07), a0 = lerp(84, lerp(20, -2, age), open) + q2 * 7 - wither * (48 + 16 * q), bend = lerp(8, droop + 16 * age + q * 9, open) + wither * 22;
    const rows = [];
    let r = rd * 0.82, y = h * 0.1;
    [[0, 0.55], [0.32, 0.95], [0.74, 0.92], [1, 0.3]].forEach(([s, w], j, all) => {
      const a = rad(a0 - bend * s * 1.3);
      if (j) { const d = (s - all[j - 1][0]) * L; r += Math.cos(a) * d; y += Math.sin(a) * d; }
      r = Math.max(r, rd * 0.7);
      rows.push([r, y, (W * w) / 2, -Math.sin(a) * 0.8, j === 0 ? cBase : j === 3 ? cTip : cMid, s]);
    });
    strip(az, rows, RAY, 3, 0.22);
  }
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldStemCount: null, oldLeaves: false, oldDecay: 0, maturity: 1, firstBloomYear: false, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5);
  const plantH = bell(prng, lo, hi), R = bell(prng, spread.min, spread.max) / 2, warm = prng.next();
  // Each plant has its own yellow, from clear gold to orange-gold (bloom_colors).
  const ray = mix(rgb(P.ray_color), rgb(P.ray_orange_color), warm * warm), gold = { ray, base: mix(ray, rgb(P.ray_base_color), 0.7), tip: mix(ray, rgb(P.ray_tip_color), 0.5) };
  const leaves = builder(2500), stems = builder(2500), bloom = builder(12000), heads = [];

  const lg = st.leafGrow;
  // The flowers' own clock: -0.5 the first small buds, 0 the first flower opens, 1 the last ones are open
  // or fade, 2 most rays have dropped, 3 all heads are dry. Each head runs on this clock with its own lag.
  const clock = st.dead ? 9 : st.head >= 2 ? st.head - 2 : st.head >= 1 ? lerp(-0.5, 0, ramp(0.55, 1, st.stemGrow)) : -9;
  const wear = st.dead ? 1 : ramp(0.5, 3, clock);
  const greenC = rgb(P.leaf_color), youngC = rgb(P.young_leaf_color), deadL = rgb(S.dead_leaf_color), grayL = rgb(S.dead_stem_leaf_color), fallC = [rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2)];
  const deadS = rgb(S.dead_stem_color), oldS = rgb(S.old_stem_color);

  // ---- The rosette ----
  // winter: the leaves that stay through winter, flat on the ground. decay: how far they have withered in spring.
  function rosette(maturity, growth, turn, winter, decay = 0) {
    const m = ramp(0.2, 1, maturity), n = Math.round(lerp(S.seedling_leaves, P.basal_leaves, m)), size = lerp(S.young_leaf_size, 1, m);
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 401 + i), rank = (i + 0.5) / P.basal_leaves; // 0 in the middle, 1 at the edge.
      const phi = i * GOLDEN + rng.uniform(-0.35, 0.35), r = R * P.crown_share * Math.sqrt(rank) * lerp(0.4, 1, m), len0 = rng.uniform(...P.basal_length_in) * lerp(0.75, 1.05, rank), wide = P.basal_width_share * rng.uniform(0.85, 1.15);
      const rise0 = lerp(P.basal_rise_deg[1], P.basal_rise_deg[0], Math.sqrt(rank)) + rng.uniform(-8, 8), bend0 = rng.uniform(...P.leaf_bend_deg), roll = rng.uniform(-0.3, 0.3), shade = rng.uniform(0.84, 1.13), when = rng.next(), keep = rng.next(), pick = rng.next(), order = rng.next() * 0.35;
      const stays = keep < S.winter_leaf_keep;
      if (winter && (!stays || keep < S.winter_leaf_keep * decay)) continue;
      const own = winter ? 1 : clamp01(ease(growth) * 1.35 - order);
      if (own <= 0.02) continue;
      const lie = winter ? 1 : ramp(0.5 + 0.25 * when, 1, turn), wilt = winter ? Math.max(decay * 0.8, diedBack(st)) : stays ? 0 : lie;
      if (!winter && !stays && turn > 0.96 - 0.15 * when) continue;
      const t = stays ? 0 : ramp(when * 0.5, when * 0.5 + 0.35, turn), base = mix(mix(greenC, youngC, (1 - own) * 1.1 + 0.15 * when), fallC[0], wear * S.summer_wear * when);
      const tone = (k) => scaled(mix(mix(mix(base, fallC[pick < 0.6 ? 0 : 1], t * k), rgb(S.winter_leaf_color), stays ? lie * 0.85 : 0), deadL, st.died ? wilt : wilt * k), shade);
      const len = len0 * size * lerp(0.3, 1, own) * lerp(1, 0.72, lie);
      leaf(leaves, P, P.basal_segments, BASAL, V(Math.cos(phi) * r, 0.1, Math.sin(phi) * r), phi, len, len0 * size * wide * lerp(0.35, 1, own) * lerp(1, 0.8, lie), lerp(lerp(82, rise0, own), 8, lie), lerp(bend0 * own, 14, lie), roll * (1 + wilt), tone(0.8), tone(1.25));
    }
  }

  // ---- Flowering stems ----
  // when: 'now' is this year's stem; 'old' is last year's, from January until it rots away in spring.
  // The dead stem of December and the old stem of January use the same values, so nothing jumps.
  function stem(i, when, firstTime) {
    const rng = makeRng(seed * 101 + i), old = when === 'old', dead = old || st.dead ? 1 : 0, decay = old ? st.oldDecay : 0, x = dead ? 9 : clock, dry = dead ? 1 : ramp(0.1, 0.85, st.fall);
    const share = Math.sqrt((i + 0.35) / P.stems), r = R * P.crown_share * share * 0.8, yaw = i * GOLDEN + rng.uniform(-0.35, 0.35);
    const full = THREE.MathUtils.clamp(plantH * rng.uniform(0.8, 1.06), lo, hi) * (firstTime ? S.first_bloom_height : 1), lean0 = rng.uniform(...P.stem_lean_deg), sway = rng.uniform(-1, 1), falls = rng.next(), shade = rng.uniform(0.9, 1.1);
    if (decay > 0.1 + 0.5 * falls) return; // The old stems break off one by one.
    const g = dead ? 1 : ease(st.stemGrow), h = full * 0.96 * g;
    if (h < 1) return;
    const lean = rad(lean0 + share * P.edge_lean_deg + falls * falls * S.old_stem_lean_deg * (dead ? 1 : 0.6 * ramp(0.5, 1, st.fall)) + 22 * decay * falls);
    const out = yawDir(yaw), side = V(-out.z, 0, out.x), k = P.stem_segments, pts = [V(out.x * r, 0, out.z * r)];
    for (let j = 1; j <= k; j++) {
      const s = j / k, a = lean * lerp(1.5, 0.5, s); // Stems lean out at the base and turn up.
      pts.push(pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (sway * P.stem_sway_in * g * Math.cos(Math.PI * s * 1.5)) / k).addScaledVector(UP, (Math.cos(a) * h) / k));
    }
    const deadC = mix(deadS, oldS, decay), cb = scaled(mix(rgb(P.stem_color_base), deadC, dry), shade), ct = scaled(mix(rgb(P.stem_color_top), deadC, dry), shade), w = (P.stem_width_in / 2) * lerp(0.55, 1, clamp01(h / 20)), hairC = rgb(P.stem_hair_color);
    tube(stems, pts, pts.map((_, j) => w * lerp(1.15, 0.72, j / k)), pts.map((_, j) => mix(cb, ct, j / k)), 5);
    if (!dead) stemHairs(bloom, P, pts, w * 0.85, hairC);

    // A leaf of the stem or a branch: long low on the stem, small near the top.
    const leafAt = (at, phi, u, lr, own) => {
      const len0 = lr.uniform(...P.stem_leaf_length_in) * lerp(1.1, 0.5, u), rise0 = lr.uniform(18, 52), bend0 = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.3, 0.3), tint = lr.uniform(0.84, 1.13), turnR = lr.next(), keep = lr.next(), curl = lr.uniform(0.6, 1.3);
      if (own < 0.08 || (dead && keep > S.dead_leaf_keep * (1 - decay))) return;
      const from = u * 0.3 + turnR * 0.35, t = dead ? 1 : ramp(from, from + 0.25, st.fall), brown = dead ? 1 : ramp(from + 0.15, from + 0.4, st.fall);
      if (!dead && brown > 0.9 && keep > S.dead_leaf_keep) return;
      let c = mix(mix(greenC, youngC, 0.2 * u + (1 - own)), fallC[keep < 0.5 ? 0 : 1], Math.max(t, wear * S.summer_wear * (1 - u) * turnR));
      c = scaled(mix(c, grayL, brown), tint);
      const len = len0 * lerp(0.3, 1, own) * lerp(1, 0.62, brown);
      leaf(leaves, P, P.leaf_segments, STEM, at, phi, len, len0 * P.stem_leaf_width_share * lerp(0.4, 1, own) * lerp(1, 0.55, brown), lerp(lerp(78, rise0, own), -25 - 35 * curl, brown), lerp(bend0 * own, 70 * curl - 90, brown), roll * (1 + 2.5 * brown), c, mix(c, dead ? grayL : youngC, 0.15));
    };

    // One head at the end of a stem or a branch. lag: it opens this much later than the plant's first.
    const headAt = (end, dir, o, lag, id) => {
      const hr = makeRng(seed * 601 + i * 37 + id), face = hr.uniform(...P.head_face), size = hr.uniform(0.9, 1.05), jx = hr.uniform(-0.22, 0.22), jz = hr.uniform(-0.22, 0.22), kept = hr.next(), life = P.flower_life * hr.uniform(0.85, 1.15), y = x - lag, bud = ramp(-0.5, -0.05, y);
      if (bud <= 0 || (old && kept < decay * 1.2)) return;
      const A = dir.clone().multiplyScalar(0.5).addScaledVector(UP, 0.5).addScaledVector(o, face * (dead ? 0.7 : 1));
      A.x += jx; A.z += jz; A.normalize();
      const look = { size: size * lerp(0.35, 1, bud) * (firstTime ? 0.95 : 1), open: ramp(-0.12, 0.04, y), age: ramp(0.04, life, y), wither: ramp(life - 0.05, life + 0.1, y), gone: ramp(life + 0.04, life + 0.2, y), dry: ramp(life + 0.02, life + 0.55, y), old: old ? 0.5 + 0.5 * decay : dead * 0.5 };
      const p = end.clone().addScaledVector(A, P.head_width_in * P.disk_share * 0.12);
      head(bloom, P, S, hr, p, A, look, gold);
      heads.push({ p, score: p.z * 0.9 + p.x * 0.5 + (look.open * (1 - look.wither)) * 30 + A.z * 8 });
    };

    const phi0 = rng.uniform(0, TAU), nl = P.stem_leaves, top = P.leafy_share;
    const lrng = makeRng(seed * 211 + i);
    for (let j = 0; j < nl; j++) {
      const u = (j + 0.7) / nl, lr = makeRng(seed * 307 + i * 31 + j);
      leafAt(along(pts, u * lerp(1, top, ramp(0.1, 0.6, g)))[0], phi0 + j * GOLDEN + lrng.uniform(-0.3, 0.3), u, lr, dead ? 1 : Math.max(clamp01(g * 1.7 - u * 0.7), 0.5 * ramp(0.02, 0.15, g))); // The young tip is a tuft of small leaves.
    }
    const [tip, tipDir] = along(pts, 1);
    headAt(tip, tipDir, out, rng.uniform(...P.first_lag), 0);

    // Branches: each comes from a leaf node, turns up, and carries one head. It grows until its head opens.
    const nb = Math.max(1, Math.round(rng.uniform(...P.branches) * (firstTime ? 0.7 : 1)));
    for (let q = 0; q < nb; q++) {
      const br = makeRng(seed * 701 + i * 11 + q), f = top * lerp(0.92, 0.4, (q + br.uniform(0.1, 0.6)) / nb), phi = phi0 + q * 2.3 + br.uniform(-0.5, 0.5), lag = lerp(...P.branch_lag, Math.pow(clamp01((q + br.next()) / nb), P.lag_power)), goal = full * br.uniform(...P.branch_top_share), ang = rad(br.uniform(...P.branch_angle_deg));
      const grow = ease(ramp(-0.62, 0.02, x - lag));
      if (grow <= 0.02) continue;
      const [from, d] = along(pts, f), L = Math.max(3, (goal - full * 0.96 * f) * 1.08) * lerp(0.08, 1, grow), o = yawDir(phi), bp = [from], kb = P.branch_segments;
      for (let j = 1; j <= kb; j++) {
        const a = ang * lerp(1.3, 0.25, (j - 0.5) / kb), v = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(o, Math.sin(a));
        bp.push(bp[j - 1].clone().addScaledVector(v, L / kb));
      }
      tube(stems, bp, bp.map((_, j) => w * lerp(0.72, 0.6, j / kb)), bp.map((_, j) => mix(mix(cb, ct, f), ct, j / kb)), 4);
      if (!dead) stemHairs(bloom, P, bp, w * 0.5, hairC);
      leafAt(along(bp, 0.3)[0], phi + 1.2, 0.85, br, dead ? 1 : grow);
      const [end, dir] = along(bp, 1);
      headAt(end, dir, o, lag, q + 1);
    }
  }

  // The first flowers come in year 2 (years_to_first_bloom), so a year is a step of 1/3 in maturity. The
  // yard rounds st.maturity: snap it back, so the winter rosette does not change on January 1.
  const maturity = Math.round(st.maturity * 3) / 3, lastMaturity = st.oldStemCount === 1 ? 2 / 3 : maturity >= 1 ? 1 : maturity - 1 / 3;
  if (st.dead) rosette(lg > 0 ? maturity : lastMaturity, 1, 1, true);
  else if (lg > 0) rosette(maturity, lg, st.fall, false);
  if (st.oldLeaves) rosette(lastMaturity, 1, 1, true, st.oldDecay);
  if (st.blooms && lg > 0) for (let i = 0; i < (st.firstBloomYear ? S.first_bloom_stems : P.stems); i++) stem(i, 'now', st.firstBloomYear);
  // st.oldStems can last longer than st.oldLeaves, and st.oldDecay is 0 again after that: the old stems are gone then.
  if (st.oldStems && (st.oldLeaves || lg === 0)) for (let i = 0; i < (st.oldStemCount === 1 ? S.first_bloom_stems : P.stems); i++) stem(i, 'old', st.oldStemCount === 1);

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), bloom.mesh(looks.bloomMat)]) if (mesh) root.add(mesh);
  return { root, heads: heads.map((s) => s.p) };
}
