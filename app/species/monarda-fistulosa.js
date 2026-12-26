// Monarda fistulosa (wild bergamot): a clump of upright square stems with opposite toothed leaves.
// Each stem ends in a round head of lavender two-lipped flowers over a ring of leafy bracts.
// After bloom the head dries to a round brown seed head that stands into winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// Color comes from vertex colors, so every stage of every plant shares the same 3 materials
// (leaves, flowers, stems). Each has one builder, so a plant needs no merge.
// The flower heads get an artistic treatment so they read at yard distance: a crown card of
// painted florets inside the 3D corollas, and a glow where the sun or the sky lights them (see
// flowerMaterial and crownCard).

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp, mixHex } from '../parts.js';
import { stemCount } from '../season.js';

const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = (t) => THREE.MathUtils.clamp(t, 0, 1);
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

// Generic helper: a material whose glow follows its vertex colors and texture. A plain emissive
// color would light every vertex the same.
function vertexGlow(mat, k) {
  mat.emissive = new THREE.Color(1, 1, 1);
  mat.emissiveIntensity = k;
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= diffuseColor.rgb;');
  };
  mat.customProgramCacheKey = () => 'vertex-glow';
  return mat;
}

// Leaf texture: the outline (a short stalk, then a lance-ovate blade with forward teeth), and the
// veins. It is light gray, so the vertex color sets the real color.
function leafTexture(P) {
  const W = 96, H = 384, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const stalk = P.leaf_stalk_share, teeth = P.leaf_teeth;
  const a = 0.38, b = 1.3, top = Math.pow(a / (a + b), a) * Math.pow(b / (a + b), b);
  // Half width (0..0.5 of the strip) at v (0 = base, 1 = tip).
  const half = (v) => {
    if (v < stalk) return 0.05;
    const s = (v - stalk) / (1 - stalk);
    let w = 0.5 * Math.max(0.1, Math.pow(s, a) * Math.pow(1 - s, b) / top);
    if (s > 0.12 && s < 0.9) w *= 1 - P.leaf_tooth_depth * ((s * teeth) % 1);
    return Math.max(0.05, w);
  };
  const y = (v) => H * (1 - v); // The canvas top is the leaf tip.
  g.beginPath();
  for (let i = 0; i <= 200; i++) { const v = i / 200; g.lineTo(W * (0.5 - half(v)), y(v)); }
  for (let i = 200; i >= 0; i--) { const v = i / 200; g.lineTo(W * (0.5 + half(v)), y(v)); }
  g.closePath();
  g.fillStyle = '#d8d8d8';
  g.fill();
  g.save();
  g.clip();
  const rng = makeRng(17);
  for (let i = 0; i < 700; i++) { // Fine hairs and speckles.
    g.fillStyle = `rgba(255,255,255,${rng.uniform(0.08, 0.25)})`;
    g.fillRect(rng.uniform(0, W), rng.uniform(0, H), 1, rng.uniform(1, 3));
  }
  g.strokeStyle = '#f4f4f4';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, y(0.97)); g.stroke();
  g.lineWidth = 1.4;
  for (let k = 0; k < 6; k++) { // Side veins curve forward toward the margin.
    const v0 = stalk + 0.06 + k * 0.12;
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(W / 2, y(v0));
      g.quadraticCurveTo(W / 2 + side * W * half(v0 + 0.05) * 0.6, y(v0 + 0.05), W / 2 + side * W * half(v0 + 0.12) * 0.85, y(v0 + 0.14));
      g.stroke();
    }
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The flower texture: a small atlas, 128 px square.
// * u 0..PATCH_U: a patch of painted florets for the crown card (see crownCard): light strokes on
//   clear, base at v = 0, tip at v = 1.
// * COROLLA_U: a band that is darker at its edges, across the corolla strips, so a flat strip
//   reads as a round tube.
// * WHITE_UV: plain white, for the calyces and the core (the vertex color is the color).
// The patch's lower mip levels keep its share of opaque pixels, so far away the card stays a solid
// crown of color instead of fading out under the alpha test.
const ATLAS = 128, PATCH_U = 0.75, COROLLA_U = [0.82, 0.93], WHITE_UV = [0.97, 0.5];
function flowerAtlas() {
  const S = ATLAS, PW = S * PATCH_U, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true }); // Read back once below; keeps it off the GPU.
  g.fillStyle = '#fff';
  g.fillRect(PW, 0, S - PW, S);
  // White on both sides of the band, so its smaller mip levels stay opaque.
  const [b0, b1] = [S * 0.8125, S * 0.9375], band = g.createLinearGradient(b0, 0, b1, 0);
  for (const [at, v] of [[0, 150], [0.3, 225], [0.5, 255], [0.7, 225], [1, 150]]) band.addColorStop(at, `rgb(${v},${v},${v})`);
  g.fillStyle = band;
  g.fillRect(b0, 0, b1 - b0, S);
  const rng = makeRng(29);
  // Florets: a tube that widens into the lip and ends in a point, and leans and curls a little.
  // Canvas y is v (the base is at the top of the canvas), so the pixels need no flip.
  const floret = (x, len, lean, w, gray) => {
    const path = (k) => {
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const v = i / 14, half = w * k * (v < 0.45 ? lerp(0.42, 0.5, v / 0.45) : 0.5 * Math.pow(1 - (v - 0.45) / 0.55, 0.5));
        pts.push([x + lean * v * v, v * len * S, Math.max(0.6, half)]);
      }
      g.beginPath();
      pts.forEach(([px, py, h]) => g.lineTo(px - h, py));
      pts.reverse().forEach(([px, py, h]) => g.lineTo(px + h, py));
      g.closePath();
    };
    const fill = (v) => { v = Math.round(Math.min(255, v)); g.fillStyle = `rgb(${v},${v},${v})`; g.fill(); };
    path(1); fill(gray);
    path(0.45); fill(gray + 14); // A highlight down the middle.
  };
  // Short florets behind (darker), long ones in front. They overlap, so the crown is closed low down
  // and shaggy at its edge.
  for (let i = 0; i < 4; i++) floret(i * (PW / 3) + rng.uniform(-3, 3), rng.uniform(0.68, 0.82), rng.uniform(-8, 8), 34, rng.uniform(200, 222));
  for (let i = 0; i < 3; i++) floret((i + 0.5) * (PW / 3) + rng.uniform(-3, 3), rng.uniform(0.84, 0.98), rng.uniform(-10, 10), 27, rng.uniform(230, 244));
  // Copy out the pixels. Clear pixels get a light color, so filtering makes no dark fringe.
  const px = g.getImageData(0, 0, S, S).data;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 8) { px[i] = px[i + 1] = px[i + 2] = 225; px[i + 3] = 0; }
  const cover = (d) => { let k = 0; for (let i = 3; i < d.length; i += 4) k += d[i] >= 128; return k / (d.length / 4); };
  const target = cover(px), levels = [{ data: new Uint8Array(px), width: S, height: S }];
  for (let s = S / 2; s >= 1; s /= 2) {
    const prev = levels[levels.length - 1], d = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      let r = 0, gg = 0, bl = 0, a = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const j = ((y * 2 + dy) * prev.width + x * 2 + dx) * 4, w = prev.data[j + 3] + 1;
        r += prev.data[j] * w; gg += prev.data[j + 1] * w; bl += prev.data[j + 2] * w; a += prev.data[j + 3]; // Weighted by alpha.
      }
      const W = a + 4, o = (y * s + x) * 4;
      d[o] = r / W; d[o + 1] = gg / W; d[o + 2] = bl / W; d[o + 3] = a / 4;
    }
    // Scale alpha so this level has the same share of opaque pixels as the full-size image.
    let lo = 1, hi = 8;
    const scaled = (k) => { const t = new Uint8Array(d); for (let i = 3; i < t.length; i += 4) t[i] = Math.min(255, t[i] * k); return t; };
    for (let it = 0; it < 10; it++) { const mid = (lo + hi) / 2; if (cover(scaled(mid)) < target) lo = mid; else hi = mid; }
    levels.push({ data: scaled(hi), width: s, height: s });
  }
  const t = new THREE.DataTexture(levels[0].data, S, S, THREE.RGBAFormat);
  t.mipmaps = levels;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// The flower material: vertex colors over the atlas, with a sun glow. Artistic license: real
// bergamot corollas are thin, hairy and lit through, so a head in sun reads brighter than its
// paint. The glow adds light from the sun to the flower colors:
// * through: light through a petal seen from its shaded side;
// * back: more when the camera looks toward the sun (the head lit from behind);
// * rim: the edges of a lit head (side light on the hairs);
// * sky: sky light through the petals from their other side, so a head in shade still reads.
// It goes into the shader's loops over lights, so the sun's shadow and the light's color and
// strength (dusk, night) apply. Only lavender colors glow (blue over green), so calyces, seed
// heads and winter heads do not. A small constant glow (flower_glow) lifts the shaded side.
function flowerMaterial(P) {
  const G = P.sun_glow, f = (x) => Number(x).toFixed(3);
  const mat = vertexGlow(new THREE.MeshStandardMaterial({ map: flowerAtlas(), vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.5, alphaToCoverage: true, roughness: 0.7 }), P.flower_glow);
  const glsl = `
float bergamotGlowMask( vec3 c ) { return clamp( ( c.b - c.g ) * ${f(G.mask)}, 0.0, 1.0 ); }
void bergamotGlow( IncidentLight L, vec3 N, vec3 V, vec3 albedo, inout ReflectedLight rl ) {
	float w = bergamotGlowMask( albedo );
	if ( w <= 0.0 ) return;
	float ndl = dot( N, L.direction );
	float through = clamp( - ndl, 0.0, 1.0 );
	float back = pow( clamp( dot( - V, L.direction ), 0.0, 1.0 ), 3.0 );
	float rim = pow( 1.0 - abs( dot( N, V ) ), 2.0 ) * clamp( 0.5 + 0.5 * ndl, 0.0, 1.0 );
	// Light that passes through a petal is filtered twice: a deeper, more saturated color.
	vec3 tint = albedo * mix( vec3( 1.0 ), albedo / max( max( albedo.r, max( albedo.g, albedo.b ) ), 1e-3 ), ${f(G.saturate)} );
	rl.directDiffuse += L.color * tint * RECIPROCAL_PI * w * ( ${f(G.through)} * through + ${f(G.back)} * back + ${f(G.rim)} * rim );
}
`;
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const hemi = 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );';
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(call) || !chunk.includes(hemi)) console.warn('monarda-fistulosa: three.js light chunk changed; the flower glow is off.');
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${glsl}`)
      .replace('#include <lights_fragment_begin>', chunk
        .replaceAll(call, `${call}\n\t\tbergamotGlow( directLight, geometryNormal, geometryViewDir, material.diffuseColor, reflectedLight );`)
        .replaceAll(hemi, `${hemi}\n\t\t\tirradiance += ${f(G.sky)} * bergamotGlowMask( material.diffuseColor ) * getHemisphereLightIrradiance( hemisphereLights[ i ], - geometryNormal );`));
  };
  const key = `monarda-flower-glow|${[G.mask, G.saturate, G.through, G.back, G.rim, G.sky].map(f).join(',')}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P, seed = 1) {
  const leafMat = vertexGlow(new THREE.MeshStandardMaterial({ map: leafTexture(P), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.85 }), P.leaf_glow);
  return { leafMat, flowerMat: flowerMaterial(P) };
}

// Adds a leaf (or a bract) to the builder b as a bent strip, folded along its middle (leaf_fold), so it
// shows from the side. It rises from `base` toward the yaw `phi`, at `riseDeg` above level, and bends
// down by `bendDeg` toward the tip. Color runs from `c0` at the base to `c1`.
function addLeaf(b, P, base, phi, len, width, riseDeg, bendDeg, roll, c0, c1 = c0, k = P.leaf_segments) {
  const cols = [[], [], []], ca = new THREE.Color(c0), cb = new THREE.Color(c1), flat = new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi));
  let p = base.clone();
  for (let j = 0; j <= k; j++) {
    const s = j / k, e = rad(riseDeg - bendDeg * s * 1.3);
    const dir = new THREE.Vector3(Math.cos(e) * Math.cos(phi), Math.sin(e), Math.cos(e) * Math.sin(phi));
    if (j) p = p.clone().addScaledVector(dir, len / k);
    const across = flat.clone().applyAxisAngle(dir, roll * (0.5 + 0.5 * s)), down = new THREE.Vector3().crossVectors(dir, across), c = ca.clone().lerp(cb, s);
    if (down.y > 0) down.negate();
    cols[0].push([p.clone().addScaledVector(across, -width / 2), c, [0, s]]);
    cols[1].push([p.clone().addScaledVector(down, (P.leaf_fold * width) / 2), c, [0.5, s]]);
    cols[2].push([p.clone().addScaledVector(across, width / 2), c, [1, s]]);
  }
  b.grid(cols);
}

// The point and direction at a share f (0..1) of the way along a path of points.
function along(path, f) {
  const x = clamp01(f) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(x));
  return [path[i].clone().lerp(path[i + 1], x - i), path[i + 1].clone().sub(path[i]).normalize()];
}

// Two unit vectors at right angles to d.
function perp(d) {
  const ref = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP;
  const a = new THREE.Vector3().crossVectors(d, ref).normalize();
  return [a, new THREE.Vector3().crossVectors(a, d).normalize()];
}

// Builds triangles by hand, with a color and a uv per vertex: thin 3-sided tubes, flat strips,
// grids (leaves, the crown card), stems and balls. One builder holds all the parts of one material. Each head
// is built in its own frame, then moved into place with place(), so a plant needs no merge.
function triBuilder() {
  const pos = [], col = [], uv = [], idx = [];
  let from = 0;
  const vert = (p, c, u = WHITE_UV) => { pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); uv.push(u[0], u[1]); return pos.length / 3 - 1; };
  const v = new THREE.Vector3();
  return {
    // A 3-sided tube from a to b (open ends), radius ra to rb.
    tube(a, b, ra, rb, ca, cb) {
      const [e1, e2] = perp(v.subVectors(b, a).normalize()), first = pos.length / 3;
      for (const [p, r, c] of [[a, ra, ca], [b, rb, cb]]) {
        for (let s = 0; s < 3; s++) {
          const t = (Math.PI * 2 * s) / 3, x = Math.cos(t) * r, y = Math.sin(t) * r;
          vert(v.copy(p).addScaledVector(e1, x).addScaledVector(e2, y), c);
        }
      }
      for (let s = 0; s < 3; s++) {
        const s1 = (s + 1) % 3;
        idx.push(first + s, first + 3 + s, first + s1, first + s1, first + 3 + s, first + 3 + s1);
      }
    },
    // A flat strip through the points, `across` wide at each point. us: the u at its two edges.
    strip(points, widths, across, colors, us = [WHITE_UV[0], WHITE_UV[0]]) {
      const first = pos.length / 3;
      points.forEach((p, i) => {
        vert(v.copy(p).addScaledVector(across, -widths[i] / 2), colors[i], [us[0], 0.5]);
        vert(v.copy(p).addScaledVector(across, widths[i] / 2), colors[i], [us[1], 0.5]);
      });
      for (let i = 0; i < points.length - 1; i++) {
        const b = first + i * 2;
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    },
    // A grid of quads: cols[i][j] = [point, color, uv]; quads join neighbor columns and rows.
    grid(cols) {
      const first = pos.length / 3, m = cols[0].length;
      for (const c of cols) for (const [p, cl, u] of c) vert(p, cl, u);
      for (let i = 0; i < cols.length - 1; i++) {
        for (let j = 0; j < m - 1; j++) {
          const a = first + i * m + j, b = a + m;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    },
    // A square stem along a path, wa to wb wide, colored from base to top.
    rod(path, wa, wb, c0, c1) {
      const first = pos.length / 3, n = path.length, ca = new THREE.Color(c0), cb = new THREE.Color(c1), c = new THREE.Color(), t = new THREE.Vector3();
      path.forEach((p, i) => {
        const s = i / (n - 1), w = lerp(wa, wb, s) * 0.6;
        const [e1, e2] = perp(t.subVectors(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)]).normalize());
        c.copy(ca).lerp(cb, s);
        for (let q = 0; q < 4; q++) vert(v.copy(p).addScaledVector(e1, Math.cos((q * Math.PI) / 2) * w).addScaledVector(e2, Math.sin((q * Math.PI) / 2) * w), c);
      });
      for (let i = 0; i < n - 1; i++) for (let q = 0; q < 4; q++) {
        const a = first + i * 4 + q, b = first + i * 4 + ((q + 1) % 4);
        idx.push(a, b, a + 4, b, b + 4, a + 4);
      }
    },
    // The next place() moves only the parts added after this.
    mark() { from = pos.length / 3; },
    // A low ball (6 around, 4 down) at `center`.
    ball(center, r, c) {
      const first = pos.length / 3;
      for (let j = 0; j <= 4; j++) {
        const th = (Math.PI * j) / 4;
        for (let i = 0; i < 6; i++) {
          const ph = (Math.PI * 2 * i) / 6;
          vert(v.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)).multiplyScalar(r).add(center), c);
        }
      }
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 6; i++) {
          const a = first + j * 6 + i, b = first + j * 6 + ((i + 1) % 6);
          if (j > 0) idx.push(a, b, a + 6);
          if (j < 3) idx.push(b, b + 6, a + 6);
        }
      }
    },
    // Moves the parts added since the last place() by the matrix m.
    place(m) {
      const e = m.elements;
      for (let i = from * 3; i < pos.length; i += 3) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2];
        pos[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
        pos[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        pos[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      from = pos.length / 3;
    },
    empty: () => idx.length === 0,
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    },
  };
}

// The head at a stage (see plantState in season.js). For bergamot: 1 green bud head wrapped in
// bracts, 2..3 flowers open (fresh, then ragged), 3..4 flowers drop, 4..5 the head dries brown.
// old: 0..1, how far it has weathered for winter (it follows the plant's fall color).
function headLook(P, S, phase, old = 0) {
  const dry = ramp(4, 5, phase);
  const brown = ramp(3, 4.4, phase);
  const calyx = mixHex(mixHex(mixHex(P.calyx_color, S.seed_head_color, brown), S.dry_head_color, dry), S.winter_head_color, old * dry);
  const bud = 1 - ramp(1.6, 2.2, phase);
  return {
    scale: lerp(1, P.bud_scale, bud),
    calyxLen: P.calyx_length_in * lerp(1, 0.7, bud),
    spreadDeg: lerp(P.head_spread_deg, P.head_spread_deg * 0.85, bud),
    calyx, calyxTip: mixHex(mixHex(P.calyx_tip_color, calyx, brown), S.dry_tip_color, dry * S.dry_tip_share),
    core: mixHex(calyx, '#000000', 0.2), coreFill: lerp(P.core_fill, S.dry_core_fill, dry),
    // The share of flowers open; then ragged (drooping, faded); then the share fallen.
    open: phase < 1.8 ? 0 : phase < 2 ? 0.35 * ramp(1.8, 2, phase) : lerp(0.35, 1, ramp(2, 2.25, phase)),
    ragged: ramp(2.45, 3, phase),
    fallen: ramp(2.85, 3.7, phase),
    bractScale: lerp(1, S.dry_bract_size, dry) * (1 - old * dry),
    bractColor: mixHex(P.bract_color, S.dry_head_color, ramp(3.2, 5, phase)),
    bractTip: mixHex(P.bract_tip_color, S.dry_head_color, ramp(3, 4.6, phase)),
    // Bracts cup the bud, then spread under the open head, then hang as they dry.
    bractRise: lerp(P.bract_rise_deg, P.bud_bract_rise_deg, bud) - 30 * dry,
  };
}

// One head in its own frame (stem tip at the origin, +Y along the stem). Adds the flower parts
// (core, calyx tubes, corollas, crown card) to the builder b and the bracts to `leaves`, and returns
// the height of the head's top. minor: a branch head, with fewer parts.
function addHead(P, rng, look, size, b, leaves, minor) {
  b.mark(); leaves.mark();
  const sc = look.scale * size, rc = P.head_core_in * sc, cl = look.calyxLen * sc;
  const center = new THREE.Vector3(0, (rc + cl) * 0.5, 0);
  const n = Math.round(P.calyces_per_head * (minor ? 0.7 : 1));
  // Every calyx draws the same random values at every stage, so the head keeps its shape.
  const fl = Array.from({ length: n }, () => ({
    jit: rng.uniform(-0.25, 0.25), pj: rng.uniform(-0.06, 0.06), len: rng.uniform(0.8, 1.15), clen: rng.uniform(0.85, 1.1),
    pick: rng.next(), open: rng.next(), fall: rng.next(), droop: rng.uniform(0.5, 1.5), lift: rng.uniform(-0.2, 0.3), roll: rng.uniform(-0.5, 0.5),
  }));
  const crownTurn = rng.uniform(0, Math.PI * 2);
  const cal = new THREE.Color(look.calyx), calTip = new THREE.Color(look.calyxTip);
  const fresh = new THREE.Color(P.flower_color), tubeC = new THREE.Color(P.flower_tube_color), fade = new THREE.Color(P.flower_fade_color);
  const tubeNow = tubeC.clone().lerp(fade, look.ragged * 0.6), lipNow = fresh.clone().lerp(fade, look.ragged * 0.7);
  const maxPolar = rad(look.spreadDeg);
  const d = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3();
  fl.forEach((f, k) => {
    // Calyces spread over the ball from the top (k = 0) down past its middle.
    const cosT = 1 - ((k + 0.5) / n) * (1 - Math.cos(maxPolar));
    const th = Math.acos(THREE.MathUtils.clamp(cosT, -1, 1)) + f.pj, ph = k * GOLDEN + f.jit;
    d.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    p0.copy(center).addScaledVector(d, rc * 0.7); p1.copy(center).addScaledVector(d, rc + cl * f.clen);
    b.tube(p0, p1, P.calyx_width_in * sc * 0.4, P.calyx_width_in * sc * 0.6, cal, calTip);
    // Flowers grow from the upper calyces only.
    if ((k + 0.5) / n > P.flower_zone || f.pick > P.flower_density) return;
    if (f.open >= look.open || f.fall < look.fallen) return;
    // The corolla: a tube out of the calyx, then a long narrow upper lip that arches, and a
    // shorter, wider lower lip that turns down.
    const L = P.flower_length_in * f.len * sc;
    t.copy(d).addScaledVector(UP, P.flower_lift + f.lift).normalize();
    t.addScaledVector(UP, -look.ragged * 0.6 * f.droop).normalize();
    let [across, up] = perp(t);
    // "up" points away from the head's middle where it can. The tube arches that way.
    u.copy(d).addScaledVector(t, -d.dot(t));
    if (u.lengthSq() > 0.02) { up = u.clone().normalize(); across = new THREE.Vector3().crossVectors(t, up).normalize(); }
    across.applyAxisAngle(t, f.roll); up.applyAxisAngle(t, f.roll);
    const turn = (deg) => { const a = rad(deg); return t.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)); };
    const arch = P.flower_arch_deg * f.droop + 35 * look.ragged;
    const pm = p1.clone().addScaledVector(turn(arch * 0.3), L * 0.28), p2 = pm.clone().addScaledVector(turn(arch), L * 0.27);
    // The tube and the long narrow upper lip are one flat strip that faces out of the head;
    // the shorter lower lip turns down from the mouth.
    const w = P.flower_lip_width_in * sc, tw = P.flower_tube_in * sc;
    const lipEnd = (len, bendDeg, k) => {
      const pts = [];
      let p = p2.clone();
      for (let s = 1; s <= k; s++) { p = p.clone().addScaledVector(turn(arch + (bendDeg * s) / k), len / k); pts.push(p); }
      return pts;
    };
    const upper = lipEnd(L * 0.45, -P.upper_lip_bend_deg, 2);
    b.strip([p1.clone(), pm, p2, ...upper], [tw * 0.7, tw, w * 0.8, w * 0.75, w * 0.4], across, [tubeNow, tubeNow, lipNow, lipNow, lipNow], COROLLA_U);
    b.strip([p2, ...lipEnd(L * 0.25, P.lower_lip_bend_deg + 40 * look.ragged, 1)], [w * 0.5, w * 0.6], across, [lipNow, lipNow], COROLLA_U);
  });
  // The core: a ball that fills the gaps between the calyx tubes, so the head reads as dense.
  b.ball(center, rc + cl * look.coreFill, new THREE.Color(look.core));
  crownCard(P, b, look, center, rc + cl * P.crown_base_share, P.flower_length_in * sc, crownTurn, tubeNow, lipNow, rng, minor);

  for (let i = 0; i < P.bracts_per_head; i++) {
    const phi = (Math.PI * 2 * i) / P.bracts_per_head + rng.uniform(-0.3, 0.3);
    const len = P.bract_length_in * look.bractScale * size * rng.uniform(0.75, 1.2);
    const rise = look.bractRise + rng.uniform(-10, 10), bend = P.bract_bend_deg * rng.uniform(0.6, 1.4), roll = rng.uniform(-0.3, 0.3);
    if (len < 0.1) continue;
    const base = new THREE.Vector3(Math.cos(phi) * rc * 0.5, 0, Math.sin(phi) * rc * 0.5);
    addLeaf(leaves, P, base, phi, len, P.bract_width_in * size * look.bractScale, rise, bend, roll, look.bractColor, look.bractTip, 2);
  }
  return center.y + rc + cl;
}

// The crown card (artistic license): rings of painted florets (the atlas patch) that flare up
// and out from the calyx ball, under the 3D corollas. Close up they read as more florets behind
// the modeled ones; far away, where each corolla is thinner than a pixel, they keep a solid
// crown of color, so the head still reads. Each layer is a band of `crown_segments` quads around
// the head, in `crown_rows` steps from base to tip. The outer layer flares more; the inner one stands up.
// The card opens with the flowers, droops and fades with them, and goes when they fall.
function crownCard(P, b, look, center, r0, flowerLen, turn, tubeC, lipC, rng, minor) {
  const segs = P.crown_segments;
  P.crown_layers.forEach((layer, l) => {
    // Uneven columns, so the crown is a shaggy tuft and not a funnel.
    const uneven = Array.from({ length: segs }, () => [rng.uniform(-1, 1), rng.uniform(0.8, 1.12)]);
    const grow = ramp(layer.open[0], layer.open[1], look.open) * (1 - ramp(0, 0.8, look.fallen));
    if (grow < 0.15) return;
    const L = flowerLen * layer.length * grow;
    const flare = layer.flare_deg + 30 * look.ragged, arch = P.crown_arch_deg + 35 * look.ragged, rows = minor ? 2 : P.crown_rows;
    const base = rad(layer.base_deg), ph0 = turn + (l * Math.PI) / segs;
    const midC = tubeC.clone().lerp(lipC, 0.8);
    const col = (j, uu) => {
      const ph = ph0 + (Math.PI * 2 * j) / segs, [tilt, long] = uneven[j % segs];
      const out = new THREE.Vector3(Math.cos(ph), 0, Math.sin(ph));
      let q = center.clone().addScaledVector(out, Math.sin(base) * r0).addScaledVector(UP, Math.cos(base) * r0);
      const pts = [[q, tubeC, [uu, 0]]];
      for (let i = 1; i <= rows; i++) { // It curves out, then over.
        const a = rad(flare + tilt * P.crown_uneven_deg + (arch * (i - 1)) / (rows - 1));
        q = q.clone().addScaledVector(out, (Math.sin(a) * L * long) / rows).addScaledVector(UP, (Math.cos(a) * L * long) / rows);
        pts.push([q, i === rows ? lipC : midC, [uu, i / rows]]);
      }
      return pts;
    };
    // Each segment shows the whole patch; the inner layer shows it mirrored, so the two differ.
    const [ua, ub] = l % 2 ? [PATCH_U, 0] : [0, PATCH_U];
    for (let j = 0; j < segs; j++) {
      b.grid([col(j, ua), col(j + 1, ub)]);
    }
  });
}

// A path that leaves `base` in direction `dir0` and bends toward `dir1`, `len` long, in k steps.
function bentPath(base, dir0, dir1, len, k) {
  const pts = [base.clone()];
  for (let j = 1; j <= k; j++) pts.push(pts[j - 1].clone().addScaledVector(dir0.clone().lerp(dir1, j / k).normalize(), len / k));
  return pts;
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P, seed);
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  const spread = plant.spread_in?.value || P.spread_in;
  const prng = makeRng(seed * 13 + 5);
  // A clump is one plant: its stems share a height (from height_in), each a little off.
  const plantH = bell(prng, lo, hi);
  const clumpR = (bell(prng, spread.min, spread.max) / 2) * P.clump_share;
  const turned = prng.uniform(0, Math.PI * 2), windward = prng.uniform(0, Math.PI * 2), tone = prng.uniform(-1, 1);
  const leafBase = mixHex(P.leaf_color, tone > 0 ? P.leaf_color_2 : P.leaf_color_3, Math.abs(tone));
  const leaves = triBuilder(), stems = triBuilder(), flowers = triBuilder(), heads = [];
  const yawDir = (a) => new THREE.Vector3(Math.cos(a), 0, Math.sin(a));

  // Leaf colors for a leaf. shade: -1..1; u: 0 at the stem base, 1 at the top; dry: 0 green, 1 dead.
  function leafColor(shade, u, mRoll, dry) {
    let c = mixHex(leafBase, shade > 0 ? P.leaf_light_color : '#000000', Math.abs(shade));
    c = mixHex(c, S.shoot_leaf_color, (1 - st.leafGrow) * 0.7 * (1 - dry));
    c = mixHex(c, S.fall_leaf_color, clamp01(dry * (2 - 0.8 * u) + (mRoll - 0.5) * 0.3 * dry));
    return mixHex(c, mixHex(S.dead_color, shade > 0 ? S.dead_light_color : '#000000', Math.abs(shade) * 1.5), ramp(0.6, 1, dry));
  }

  // Pairs of opposite leaves on a path, from `from` to `to` along it. Each pair turns a quarter turn
  // from the one below. Returns the yaw of each node's first leaf (branches start there).
  // dry: 0 live, 1 dead. decay: how far last year's dead leaves have gone in spring.
  function leafPairs(path, nodes, from, to, rng, sizeMul, { young = false, dry = 0, decay = 0, summer = 0, axils = true, low = 0.6 } = {}) {
    const phi0 = rng.uniform(0, Math.PI), yaws = [], wilt = ramp(0.5, 1, dry), kept = S.dead_leaf_keep * (1 - decay);
    for (let j = 0; j < nodes; j++) {
      const u = (j + 0.5) / nodes, at = along(path, lerp(from, to, u))[0];
      yaws.push(phi0 + (j * Math.PI) / 2);
      // Middle leaves are the largest. A growing tip has small young leaves.
      let sz = low + (1 - low) * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.2));
      if (young) sz *= lerp(1, 0.5, Math.pow(u, 3));
      for (const pair of [0, 1]) {
        const phi = phi0 + (j * Math.PI) / 2 + pair * Math.PI + rng.uniform(-0.4, 0.4);
        const len = rng.uniform(...P.leaf_length_in) * sz * sizeMul, wide = rng.uniform(0.85, 1.15);
        const rise = rng.uniform(...P.leaf_rise_deg) + (u - 0.5) * 20, bend = P.leaf_bend_deg * rng.uniform(0.6, 1.5);
        const roll = rng.uniform(-1, 1) * P.leaf_roll, shade = rng.uniform(-0.18, 0.18), dropRoll = rng.next(), mRoll = rng.next();
        // A small leafy shoot in the leaf's axil, on the middle of the stem.
        const axil = rng.next() < P.axil_leaf_chance && u > 0.15 && u < 0.85 && !young && axils, axSize = rng.uniform(...P.axil_leaf_size), axYaw = rng.uniform(-0.8, 0.8);
        // Lower leaves drop first: some after bloom, more in fall. Dead stems keep a few.
        if (dropRoll > Math.min(1 - summer * (1.4 - 0.8 * u), lerp(1, kept, ramp(0.4, 1, dry))) || len < 0.15) continue;
        const c = leafColor(shade, u, mRoll, dry), shrivel = lerp(1, 0.65, wilt), base = at.clone().addScaledVector(yawDir(phi), P.stem_width_in * 0.4);
        const leaf = (l, yaw, up, k) => addLeaf(leaves, P, base, yaw, l * shrivel, P.leaf_width_in * wide * (l / P.leaf_length_in[1]) * shrivel,
          rise + up - wilt * 45, bend + wilt * 40, roll * (1 + wilt * 2), mixHex(c, '#000000', 0.18), c, k);
        leaf(len, phi, 0, P.leaf_segments);
        if (axil) leaf(len * axSize, phi + axYaw, 25, 2);
      }
    }
    return yaws;
  }

  // A head on the tip of a path, with a small random nod.
  function head(path, phase, rng, size, oldness, minor) {
    const nod = rng.uniform(0, P.head_nod_deg), nodAxis = new THREE.Vector3(rng.uniform(-1, 1), 0, rng.uniform(-1, 1)).normalize();
    const look = headLook(P, S, phase, oldness);
    const top = addHead(P, rng, look, size * rng.uniform(0.88, 1.12), flowers, leaves, minor);
    const [tip, dir] = along(path, 1), tangent = dir.clone().applyAxisAngle(nodAxis, rad(nod)).normalize();
    const m = new THREE.Matrix4().compose(tip, new THREE.Quaternion().setFromUnitVectors(UP, tangent), new THREE.Vector3(1, 1, 1));
    flowers.place(m); leaves.place(m);
    heads.push({ p: tip.clone().addScaledVector(tangent, top * 0.6), score: tip.z + tip.x * 0.5 + (minor ? 0 : 6) + look.open * (1 - look.ragged) * 30 });
  }

  // A curved path: it leans out low down, bends in or out higher up, and drifts to the windward side.
  function stemPath(rng, base, yaw, lean, h, full, k) {
    const bend = rng.uniform(-1, 1), sway = rng.uniform(-1, 1), wave = rng.uniform(0, Math.PI * 2);
    const out = yawDir(yaw), side = new THREE.Vector3(-out.z, 0, out.x), wind = yawDir(windward), pts = [base];
    for (let j = 1; j <= k; j++) {
      const s = (j - 0.5) / k, a = lean * (1.85 - 1.5 * s) + rad(P.stem_bend_deg) * bend * (s - 0.35), v = (sway * P.stem_sway_in * Math.cos(wave + s * 5)) / full;
      const p = pts[j - 1].clone().addScaledVector(out, (Math.sin(a) * h) / k).addScaledVector(side, (v * h) / k).addScaledVector(wind, (Math.sin(rad(P.windward_deg)) * s * h) / k);
      p.y += (Math.cos(a) * h) / k;
      pts.push(p);
    }
    return pts;
  }
  const stemColors = (dry) => [mixHex(P.stem_color_base, S.old_stem_color, dry), mixHex(P.stem_color_top, S.old_stem_color, dry)];
  const spot = (i, total, rng, out) => clumpR * out * Math.sqrt((i + rng.next()) / total);

  // A flowering stem. old: a dead stem, in December (this year's) or from January on (last year's).
  // Both use the same values, so nothing changes on New Year's night. year: the flowering year it is from.
  function stem(i, year, old, decay = 0) {
    const rng = makeRng(seed * 101 + i), r = spot(i, P.stems, rng, 1), yaw = turned + i * GOLDEN + rng.uniform(-0.5, 0.5);
    // Most stems lean a little; about one in six leans far out. Leaning stems and stem 0 differ in height.
    const wild = rng.next(), full = THREE.MathUtils.clamp(plantH * (i ? rng.uniform(...P.stem_height_vary) : 1), lo * 0.8, hi) * (year === 1 ? S.first_bloom_height : 1);
    const lean0 = rng.uniform(...P.stem_lean_deg) + (wild < P.far_lean_share ? P.far_lean_deg : 0), falls = rng.next(), lag = i ? rng.uniform(0, P.stem_lag) : 0;
    if (decay > 0.2 + 0.6 * falls) return; // The old stems break off one by one.
    const dry = old ? 1 : st.fall, g = old ? 1 : Math.max(st.stemGrow, S.shoot_height * st.leafGrow), h = full * g;
    if (h < 0.5) return;
    const lean = rad(lean0 + dry * falls * S.old_stem_lean_deg + 25 * decay * falls);
    const path = stemPath(rng, yawDir(yaw).multiplyScalar(r), yaw + rng.uniform(-1, 1) * P.lean_astray, lean, h, full, P.stem_segments);
    const [c0, c1] = stemColors(dry), w = P.stem_width_in * Math.min(1, 0.35 + h / 30);
    stems.rod(path, w, w * 0.75, c0, c1);

    const phase = old ? 5 : st.head >= 1 ? Math.max(1, st.head - lag * (1 - ramp(3.4, 4.6, st.head))) : 0, blooming = phase >= 1;
    const nodes = Math.max(2, Math.round(P.nodes * Math.min(1, Math.sqrt((h / full) * 1.4)))), leafSize = lerp(0.35, 1, old ? 1 : st.leafGrow);
    const summer = old ? 1 : ramp(3, 5, phase), opts = { dry, decay, summer: summer * S.summer_leaf_drop };
    const yaws = leafPairs(path, nodes, 0.03, blooming ? 0.93 : 1, makeRng(seed * 211 + i), leafSize, { ...opts, young: !blooming });
    if (blooming) head(path, phase, makeRng(seed * 307 + i), year === 1 ? 0.9 : 1, dry, false);

    // Branches from the upper leaf axils, each with a smaller head that opens a little later.
    const reach = old ? 1 : ramp(0.7, 1, g);
    for (let k = 0; k < P.branch_nodes; k++) {
      const brng = makeRng(seed * 503 + i * 11 + k);
      const chance = brng.next(), pair = brng.next() < 0.5 ? 0 : 1, both = brng.next() < P.branch_pair_chance;
      const len0 = brng.uniform(...P.branch_length_in) * (1 - 0.2 * k), ang = rad(brng.uniform(...P.branch_angle_deg));
      const j = nodes - 1 - k, len = len0 * reach;
      if (j < 1 || chance > P.branch_chance || len < 0.5) continue;
      const [at, t] = along(path, lerp(0.03, 0.93, (j + 0.5) / nodes));
      for (const s of both ? [0, 1] : [pair]) {
        const outB = yawDir(yaws[j] + s * Math.PI);
        const dir0 = t.clone().multiplyScalar(Math.cos(ang)).addScaledVector(outB, Math.sin(ang)).normalize();
        const dir1 = t.clone().multiplyScalar(0.9).addScaledVector(outB, 0.25).normalize();
        const bc = bentPath(at, dir0, dir1, len, P.branch_segments), id = i * 11 + k * 2 + s;
        stems.rod(bc, w * 0.65, w * 0.5, c1, c1);
        leafPairs(bc, 1, 0.5, 0.5, makeRng(seed * 601 + id), leafSize * P.branch_leaf_size, { ...opts, axils: false });
        if (blooming && reach > 0.6) head(bc, old ? 5 : Math.max(1, phase - P.branch_lag * (1 - ramp(3.4, 4.6, st.head))), makeRng(seed * 701 + id), P.branch_head_size, dry, true);
      }
    }
  }

  // A low leafy shoot with no flower. They fill the base of the clump, and a young plant is made of them.
  // young: the plant has not flowered yet.
  function shoot(i, total, size, old, decay = 0) {
    const rng = makeRng(seed * 811 + i), r = spot(i + 0.3, total, rng, size < 1 ? 0.6 : 1.15), yaw = turned + 1 + i * GOLDEN + rng.uniform(-0.5, 0.5);
    const full = plantH * rng.uniform(...P.shoot_height_share) * size, lean = rad(rng.uniform(...P.shoot_lean_deg)), gone = rng.next();
    if (decay > 0.2 + 0.6 * gone) return;
    const dry = old ? 1 : st.fall, h = full * (old ? 1 : lerp(0.12, 1, Math.pow(st.leafGrow, 1.5)));
    if (h < 0.4) return;
    const path = stemPath(rng, yawDir(yaw).multiplyScalar(r), yaw, lean, h, full, 4), [c0, c1] = stemColors(dry);
    stems.rod(path, P.stem_width_in * 0.6, P.stem_width_in * 0.4, c0, c1);
    leafPairs(path, P.shoot_nodes, 0.08, 1.1, makeRng(seed * 907 + i), lerp(0.35, 1, old ? 1 : st.leafGrow) * lerp(S.young_leaf_size, 1, size), { dry, decay, axils: false, low: 0.85 });
  }

  // One year's growth. year: its flowering year (0: the plant has not flowered yet). grown: its maturity.
  // The yard rounds st.maturity to 0.05. Round last year's value too, so nothing changes on January 1.
  const step = (v) => Math.round(v * 20) / 20;
  function growth(year, grown, old, decay) {
    const total = Math.round(lerp(P.young_stems, P.shoots, ramp(0.33, 1, grown)));
    for (let i = 0; i < total; i++) shoot(i, total, lerp(0.55, 1, ramp(0.33, 1, grown)), old, decay);
    for (let i = 0, n = stemCount(S.first_bloom_stems, P.stems, year); i < n; i++) stem(i, year, old, decay);
  }
  if (st.leafGrow > 0) growth(st.blooms ? st.bloomYear : 0, step(st.maturity), !!st.dead, 0);
  else if (st.dead) growth(st.oldBloomYear, step(st.lastMaturity), true, 0);
  if (st.oldLeaves) growth(st.oldBloomYear, step(st.lastMaturity), true, st.oldDecay);

  // The close view looks at the first head, from the front right: put the best open one there first.
  heads.sort((a, b) => b.score - a.score);
  const root = new THREE.Group();
  for (const [b, mat] of [[stems, stemMaterial], [leaves, looks.leafMat], [flowers, looks.flowerMat]]) {
    if (b.empty()) continue;
    const mesh = new THREE.Mesh(b.geometry(), mat);
    mesh.castShadow = true;
    root.add(mesh);
  }
  return { root, heads: heads.map((s) => s.p) };
}
