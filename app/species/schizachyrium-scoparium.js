// Schizachyrium scoparium (little bluestem): a bunchgrass. Many narrow, folded blades rise from a
// tight base. Late in summer, thin flowering stems (culms) carry small racemes along their upper
// part. The racemes turn into fluffy silvery seed tufts. The clump turns copper in fall and stays
// standing through winter.
// Every species module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state).
//
// All parts of one plant merge into two meshes: blades and stems (one material), and the
// racemes (one material with a feathery texture). Colors are vertex colors, so every plant of
// this species, at every stage, uses the same two materials.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng, bell, rad, ribbon, lerp } from '../parts.js';
import { stemCount } from '../season.js';

// Parsing a hex color is slow, and the blades ask for the same few colors at every vertex, so keep them.
const parsed = new Map();
const col = (hex) => {
  if (!parsed.has(hex)) parsed.set(hex, new THREE.Color(hex));
  return parsed.get(hex).clone();
};
const clamp01 = (t) => THREE.MathUtils.clamp(t, 0, 1);

// Generic helper: give a geometry one color per vertex from a function of the vertex index.
function paint(geo, colorAt) {
  const n = geo.attributes.position.count, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const c = colorAt(i); out[i * 3] = c.r; out[i * 3 + 1] = c.g; out[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}

// Generic helper: a material that also glows a little in its own vertex color. The glow lifts
// the shaded side of thin blades, as light through a real blade does.
// Two more terms (artistic, not measured; both are uniforms, so the blade and raceme materials
// share one shader program):
// * translucency: sunlight that comes through the part toward the camera. It is 0 when the sun is
//   behind the camera, a quarter at a side light, and full when the sun is straight behind the
//   part. It uses the sun's light after its shadow, so a part in the house's shadow does not glow,
//   and it goes out with the sun at night.
// * mipBoost: thin hairs in a texture fade out when the texture shrinks (the small mipmaps average
//   them with the clear pixels around them). This scales the alpha up as the texture shrinks, so
//   the seed fluff keeps its coverage at yard distance. Only the seed half of the texture gets it.
//   Far away, the seed fluff also skips the sharp alpha-to-coverage edge, so it covers a share of
//   each pixel (a soft haze over the stems) and not the whole pixel.
function glowMaterial(opts, glow, { translucency = 0, mipBoost = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...opts });
  m.emissive = new THREE.Color(1, 1, 1);
  m.emissiveIntensity = glow;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.translucency = { value: translucency };
    sh.uniforms.mipBoost = { value: mipBoost };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float translucency;\nuniform float mipBoost;')
      .replace('#include <map_fragment>', `float fluffFar = 0.0, fluffAlpha = 1.0;
#ifdef USE_MAP
  // The seed half of the raceme texture (u > 0.5) samples no smaller mipmap than 8 x 16 texels
  // (level 5), so the two halves do not blend together far away.
  vec2 tx = vMapUv * vec2(textureSize(map, 0));
  float lod = 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))));
  float seedHalf = step(0.5, vMapUv.x);
  diffuseColor *= mix(texture2D(map, vMapUv), textureLod(map, vMapUv, min(lod, 5.0)), seedHalf);
  fluffAlpha = min(1.0, diffuseColor.a * (1.0 + mipBoost * max(lod - 5.0, 0.0)));
  fluffFar = seedHalf * smoothstep(1.5, 4.5, lod);
#endif`)
      .replace('#include <alphatest_fragment>', `#ifdef USE_ALPHATEST
  #ifdef ALPHA_TO_COVERAGE
  // Up close, sharp hairs. Far away, the fluff covers a share of the pixel equal to its boosted
  // alpha, so the stems show through it.
  diffuseColor.a = mix(smoothstep(alphaTest, alphaTest + fwidth(diffuseColor.a), diffuseColor.a), fluffAlpha, fluffFar);
  if (diffuseColor.a < 0.02) discard;
  #else
  if (diffuseColor.a < alphaTest) discard;
  #endif
#endif`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    // directLight is the last directional light (the sun), with its shadow applied.
    float behind = 0.5 - 0.5 * dot(geometryViewDir, directLight.direction);
    reflectedLight.directDiffuse += directLight.color * material.diffuseColor * translucency * behind * behind;
  }
#endif`)
      // The glow takes the part's own color: the vertex color times the texture.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  m.customProgramCacheKey = () => 'schizachyrium-glow-v2';
  return m;
}

// The raceme texture, in two halves. The top of the canvas is the tip of the raceme.
// Left half: a raceme in flower, a thin zigzag stalk with small spikelets and dangling anthers.
// Right half: a raceme in seed, with tufts of long hairs that spread out from each spikelet.
// It is white and gray, so vertex colors tint it. It is drawn at 2x (256 x 512) in the
// coordinates of a 128 x 256 canvas.
function plumeTexture(seed) {
  const rng = makeRng(seed * 13 + 5);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.scale(2, 2);
  g.lineCap = 'round';
  const nodes = (x0, zig = 2.5) => { // Spikelet places along a zigzag stalk.
    const out = [];
    for (let y = 250, k = 0; y > 12; y -= rng.uniform(17, 24), k++) out.push([x0 + (k % 2 ? zig : -zig), y]);
    return out;
  };
  // In flower.
  const fl = nodes(32);
  g.strokeStyle = 'rgba(215,215,215,1)'; g.lineWidth = 2;
  g.beginPath(); fl.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  for (const [x, y] of fl) {
    const side = x > 32 ? 1 : -1;
    g.fillStyle = 'rgba(235,235,235,1)';
    g.beginPath(); g.ellipse(x + side * 2, y - 5, 2.4, 6, side * 0.35, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(190,190,190,1)'; g.lineWidth = 1; g.fillStyle = 'rgba(120,120,120,1)';
    for (let a = 0; a < 3; a++) { // Anthers hang on thin threads.
      const ax = x + side * rng.uniform(4, 11), ay = y - rng.uniform(-2, 8);
      g.beginPath(); g.moveTo(x + side * 2, y - 8); g.lineTo(ax, ay); g.stroke();
      g.fillRect(ax - 1.2, ay, 2.4, 5);
    }
  }
  // In seed. The stalk and the spikelets carry their own red-brown color (as in 250040844), so the
  // white hairs stand out against them. The vertex color is near white at this stage.
  const sd = nodes(96, 1.2);
  for (const [x, y] of sd) {
    // A faint haze around each tuft, below the alpha test, so it does not show up close. When the
    // texture shrinks, it adds to the hairs' coverage, and the tufts read as soft white puffs.
    const haze = g.createRadialGradient(x, y - 12, 2, x, y - 12, 24);
    haze.addColorStop(0, 'rgba(255,255,255,0.05)'); haze.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = haze; g.fillRect(x - 32, y - 40, 64, 56);
    const n = Math.round(rng.uniform(14, 20));
    for (let h = 0; h < n; h++) { // A tuft of hairs leaves each spikelet and fans up and out, like a brush.
      const side = rng.next() < 0.5 ? -1 : 1, ang = rad(rng.uniform(5, 100)), len = rng.uniform(10, 30);
      const w = Math.round(rng.uniform(215, 255)); // Some hairs a little gray, for depth.
      g.strokeStyle = `rgba(${w},${w},${w},${rng.uniform(0.6, 1)})`;
      g.lineWidth = rng.uniform(0.6, 1.3);
      g.beginPath(); g.moveTo(x, y - 3);
      g.quadraticCurveTo(x + side * Math.sin(ang) * len * 0.4, y - 3 - len * 0.55, x + side * Math.sin(ang) * len, y - 3 - Math.cos(ang) * len);
      g.stroke();
    }
  }
  // The stalk and the spikelets go on top of the hairs.
  g.strokeStyle = 'rgba(140,62,44,1)'; g.lineWidth = 1.2;
  g.beginPath(); sd.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  g.fillStyle = 'rgba(158,104,80,1)';
  for (const [x, y] of sd) { g.beginPath(); g.ellipse(x, y - 4, 1.3, 3.5, 0, 0, Math.PI * 2); g.fill(); }
  // A canvas stores clear pixels as black. Mipmaps average them in, so the fluff turns gray at a
  // distance. Copy the pixels to a DataTexture and give the clear pixels of the seed half a light
  // gray instead. The flower half keeps black, so its look does not change.
  // The rows flip, because a texture's first row is its bottom.
  const src = g.getImageData(0, 0, c.width, c.height).data, data = new Uint8Array(src.length), row = c.width * 4;
  for (let y = 0; y < c.height; y++) {
    const to = (c.height - 1 - y) * row;
    data.set(src.subarray(y * row, (y + 1) * row), to);
    for (let i = to; i < to + row; i += 4) if (data[i + 3] === 0 && i - to >= row / 2) data[i] = data[i + 1] = data[i + 2] = 235;
  }
  const t = new THREE.DataTexture(data, c.width, c.height, THREE.RGBAFormat);
  Object.assign(t, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
  return t;
}

// Materials that every plant of this species shares.
export function sharedLooks(P, seed = 1) {
  return {
    bladeMat: glowMaterial({ roughness: 0.85 }, P.blade_glow, { translucency: P.blade_translucency }),
    // alphaToCoverage keeps the fine hairs soft at a distance (it needs an antialiased renderer).
    plumeMat: glowMaterial({ map: plumeTexture(seed), alphaTest: 0.25, alphaToCoverage: true, roughness: 0.9 }, P.plume_glow,
      { translucency: P.plume_translucency, mipBoost: P.plume_mip_boost }),
  };
}

// One grass blade: a narrow folded strip that rises from `base`, leans out toward `yaw` and
// arches over toward its tip. colorAt(s) gives its color at s (0 base, 1 tip).
function bladeGeo(base, { len, width, tiltDeg, bendDeg, yaw, fold, twistDeg, segs = 8 }, colorAt) {
  const across = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
  const tilt = rad(tiltDeg), bend = rad(bendDeg), twist = rad(twistDeg);
  let p = base.clone();
  const pts = [], ws = [], acr = [];
  for (let j = 0; j <= segs; j++) {
    const s = j / segs, a = Math.min(tilt + bend * s * s, rad(115));
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(yaw), Math.cos(a), Math.sin(a) * Math.sin(yaw));
    if (j) p = p.clone().addScaledVector(dir, len / segs);
    pts.push(p);
    ws.push(Math.max(0.004, width * Math.pow(1 - s, 0.7)));
    acr.push(across.clone().applyAxisAngle(dir, twist * s));
  }
  const geo = ribbon(pts, ws, acr, fold);
  return paint(geo, (i) => colorAt(Math.floor(i / 3) / segs));
}

// A culm (flowering stem): a thin 3-sided tube along a curve, colored from base to top.
function culmGeo(curve, width, baseColor, topColor) {
  const geo = new THREE.TubeGeometry(curve, 10, width / 2, 3, false);
  const pos = geo.attributes.position, ys = [];
  for (let i = 0; i < pos.count; i++) ys.push(pos.getY(i));
  const lo = Math.min(...ys), hi = Math.max(...ys);
  return paint(geo, (i) => baseColor.clone().lerp(topColor, (ys[i] - lo) / (hi - lo || 1)));
}

// A raceme: two crossed quads with the feathery texture, from `base` along `dir`.
// Normals point up and out from the clump, so the fluff is lit softly from all sides.
function plumeGeo(base, dir, len, width, color, outward, seedHalf) {
  const d = dir.clone().normalize();
  const a1 = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0));
  if (a1.lengthSq() < 1e-4) a1.set(1, 0, 0);
  a1.normalize();
  const a2 = new THREE.Vector3().crossVectors(d, a1).normalize();
  const n = outward.clone().setY(0).normalize().add(new THREE.Vector3(0, 0.8, 0)).normalize();
  const pos = [], nor = [], uv = [], idx = [];
  const tip = base.clone().addScaledVector(d, len);
  for (const [q, a] of [[0, a1], [4, a2]]) {
    for (const [p, u, v] of [[base, 0, 0], [base, 1, 0], [tip, 0, 1], [tip, 1, 1]]) { // u picks the texture half.
      const x = p.clone().addScaledVector(a, (u - 0.5) * width);
      pos.push(x.x, x.y, x.z); nor.push(n.x, n.y, n.z); uv.push((u + (seedHalf ? 1 : 0)) / 2, v);
    }
    idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return paint(g, () => color);
}

// The raceme at a stage (see plantState in season.js). For a grass:
// 1 racemes come out of the leaf sheath, 2-3 flowering, 4 seeds forming, 5 dry fluffy seed tufts.
function plumeLook(P, S, phase, exaggerate = 1) {
  const k = [ // phase, length share, width (in), spread from the stem (deg)
    [1, 0.35, 0.2, 4], [2, 0.9, 0.3, 10], [3, 1, 0.32, 14], [4, 1, P.plume_width_in * 0.8, 20], [5, 1, P.plume_width_in, 26]];
  const i = Math.min(k.length - 2, Math.max(0, Math.floor(phase) - 1)), f = clamp01(phase - k[i][0]);
  const at = (j) => lerp(k[i][j], k[i + 1][j], f);
  let color;
  if (phase < 2) color = col(S.bud_color).lerp(col(S.flower_color), phase - 1);
  else if (phase < 3) color = col(S.flower_color);
  else color = col(S.flower_color).lerp(col(S.seed_color), clamp01((phase - 3) / 1.2));
  // Artistic: this year's seed tufts grow larger than life, so the fall fluff reads at yard
  // distance. Through the winter they wear down to their life size.
  const big = exaggerate * clamp01((phase - 3.3) / 1.2);
  return {
    length: at(1) * lerp(1, P.plume_seed_length_scale, big), width: at(2) * lerp(1, P.plume_seed_width_scale, big),
    spreadDeg: at(3), color, seed: phase >= 3.3,
  };
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.5, oldStems: false, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5, oldDecay: 0, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in bloom.
// Each blade and stem draws from its own random sequence, so a plant keeps its shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  const [lo, hi] = [plant.height_in.value.min, plant.height_in.value.max];
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group();
  const heads = [];
  const bladeGeos = [], plumeGeos = [];

  // The plant's own full height (with its flowering stems), from the data file's range.
  const height = bell(makeRng(seed * 97 + 1), lo, hi);
  // The yard rounds maturity to steps of 0.05, but not lastMaturity. The two must match over New Year.
  const step = (v) => Math.round(v / 0.05) * 0.05, m = step(st.maturity), mLast = step(st.lastMaturity);
  // How far the winter has worn the dead clump, 0 to 1. It is 1 while the new shoots come up.
  // freshDead: the last fall color, which goes in the first weeks after dormancy.
  const worn = st.winter, freshDead = 1 - clamp01(worn / 0.35);
  // The clump leans mostly one way, and whole plants differ in how red their stems turn.
  const plantRng = makeRng(seed * 89 + 11), windYaw = plantRng.uniform(0, Math.PI * 2), red = plantRng.next();
  // After January 1 the dead clump is last year's growth: it keeps last year's size and stems.
  const lastYearOnly = st.dead && st.leafGrow < 1;

  // The clump of blades. `old` blades are last year's, while the new shoots come up.
  // The first blade_count blades stand up. The low_blade_count after them are short and arch out
  // over the base; in fall they turn tan and olive under the red stems.
  function blades({ old }) {
    const dead = old || !!st.dead, age = old || lastYearOnly ? mLast : m;
    const share = lerp(S.young_blade_share, 1, age), nUp = Math.round(P.blade_count * share), n = nUp + Math.round(P.low_blade_count * share);
    const baseR = P.base_radius_in * lerp(S.young_base_share, 1, age), sizeAge = lerp(S.young_blade_size, 1, age);
    // Old blades sink and flop as the new growth comes up.
    const sink = old ? st.oldDecay : 0;
    for (let k = 0; k < n; k++) {
      const low = k >= nUp, rng = makeRng(seed * 401 + (low ? 5000 + k - nUp : k));
      // Inner blades stand up; outer blades lean out more.
      const spot = Math.sqrt(rng.next()), r = baseR * spot, a = rng.uniform(0, Math.PI * 2), outer = r ? spot : 0;
      const lenShare = low ? rng.uniform(...P.low_blade_length_share) : rng.uniform(...P.blade_length_share);
      const lean = rng.next(), bendVary = rng.uniform(0.6, 1.4), yaw = a + rng.uniform(-0.5, 0.5), hue = rng.next(), hue2 = rng.next();
      const tone = rng.uniform(-0.05, 0.05), wide = rng.uniform(0.75, 1.2), twistDeg = rng.uniform(-P.blade_twist_deg, P.blade_twist_deg);
      const keep = rng.next(), delay = rng.uniform(0, P.blade_delay);
      // The dead blades go one by one through the winter, then the rest while the new shoots grow.
      if (dead && keep > lerp(1, S.old_blade_keep, worn) * (1 - 0.8 * sink)) continue;
      const len = height * lenShare * sizeAge * (dead ? 1 - 0.35 * sink : clamp01((st.leafGrow - delay) / (1 - delay)));
      if (len < 0.4) continue;
      const base = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      // A young tuft spreads out flatter than a mature clump. A dead clump opens and flops.
      const tilt = (low ? lerp(P.low_blade_tilt_deg[0], P.low_blade_tilt_deg[1], lean) : lerp(P.blade_tilt_deg[0], P.blade_tilt_deg[1], outer * 0.7 + lean * 0.3))
        + (1 - age) * P.young_tilt_deg + (dead ? lerp(2, S.dead_tilt_deg, worn) * (0.4 + 1.2 * lean) : 2 * st.fall) + sink * 25;
      const bend = (low ? P.low_blade_bend_deg : P.blade_bend_deg) * bendVary * (dead ? lerp(1.1, 1.7, worn) : 1) * (1 + sink);
      // Colors: blue at the base, blue-green above. Fall color starts at the tip and moves down.
      const fallC = low ? col(S.fall_low_color).lerp(col(S.fall_low_color_2), hue) : col(S.fall_leaf_color).lerp(col(S.fall_leaf_color_2), hue);
      if (!low && hue2 < S.fall_low_share) fallC.lerp(col(S.fall_low_color_2), 0.7);
      const deadC = col(S.dead_color).lerp(col(S.dead_color_2), hue).lerp(fallC, 0.6 * freshDead).lerp(col(S.weathered_color), S.weathered_share * worn);
      const fallBase = fallC.clone().lerp(col(S.fall_base_color), 0.5);
      const colorAt = (s) => {
        if (dead) return deadC.clone().lerp(col(S.dead_base_color), Math.pow(1 - s, 3) * 0.6).offsetHSL(0, 0, tone);
        const c = col(P.blade_base_color).lerp(col(P.blade_color), Math.min(1, s * 2.5)).lerp(col(P.blade_tip_color), Math.max(0, s - 0.6) / 0.4);
        if (st.fall > 0) c.lerp(fallC.clone().lerp(fallBase, Math.pow(1 - s, 2)), clamp01(st.fall * 2 - (1 - s) * 0.5));
        return c.offsetHSL(0, 0, tone);
      };
      bladeGeos.push(bladeGeo(base, {
        len, width: P.blade_width_in * wide * lerp(0.6, 1, sizeAge), tiltDeg: tilt, bendDeg: bend,
        yaw, fold: P.blade_fold, twistDeg, segs: P.blade_segments,
      }, colorAt));
    }
  }

  // One flowering stem with its racemes. `old` stems are last year's, standing in winter and spring.
  function culm(i, { old, bloomYear }) {
    const rng = makeRng(seed * 101 + i), dead = old || !!st.dead, stand = makeRng(seed * 631 + i).next();
    // Dead stems break one by one through the winter, and the rest go while the new leaves grow.
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - (old ? st.oldDecay : 0))) return;
    const baseR = P.base_radius_in * lerp(S.young_base_share, 1, old || lastYearOnly ? mLast : m);
    const full = bell(rng, lo, hi) * rng.uniform(...P.culm_height_vary) * (bloomYear === 1 ? S.first_bloom_height : 1);
    // Culms stay hidden in the leaves for most of the summer, then shoot up.
    const h = dead ? full : full * Math.pow(st.stemGrow, P.culm_grow_power);
    if (h < height * 0.2) return;
    const yaw = rng.uniform(0, Math.PI * 2), r0 = baseR * 0.7 * Math.sqrt(rng.next());
    const lean = rad(rng.uniform(1, P.culm_lean_deg) + (dead ? worn * S.old_stem_lean_deg * rng.uniform(0.2, 1.8) : 0) + (old ? st.oldDecay * S.spring_stem_lean_deg * stand : 0));
    const base = new THREE.Vector3(Math.cos(yaw) * r0, 0, Math.sin(yaw) * r0);
    const wind = P.culm_wind * h;
    const top = new THREE.Vector3(base.x + Math.cos(yaw) * Math.sin(lean) * h + Math.cos(windYaw) * wind, h * Math.cos(lean), base.z + Math.sin(yaw) * Math.sin(lean) * h + Math.sin(windYaw) * wind);
    // The middle stays nearer to the base than a straight line, so the stem curves out toward its top.
    const mid = base.clone().lerp(top, 0.55), pull = 0.55 - 0.55 * P.culm_curve;
    mid.x = lerp(mid.x, base.x, pull) + rng.uniform(-1, 1) * P.culm_sway_in; mid.z = lerp(mid.z, base.z, pull) + rng.uniform(-1, 1) * P.culm_sway_in;
    const curve = new THREE.CatmullRomCurve3([base, base.clone().lerp(mid, 0.5), mid, mid.clone().lerp(top, 0.5), top]);

    // Stem color: green with a purple-red top in summer; red-copper in fall; tan when dead.
    // The purple-red top comes in as the racemes come out.
    let cBase = col(P.culm_color_base), cTop = col(P.culm_color_base).lerp(col(P.culm_color_top), clamp01(old ? 1 : st.head - 0.5));
    const hue = rng.next(), fallC = col(S.fall_culm_color).lerp(col(S.fall_culm_color_2), clamp01(red * 0.7 + hue * 0.5 - 0.1));
    if (dead) {
      const d = col(S.dead_color).lerp(col(S.dead_color_2), hue).lerp(fallC, 0.6 * freshDead).lerp(col(S.weathered_color), S.weathered_share * worn);
      cBase = d.clone().lerp(col(S.dead_base_color), 0.4); cTop = d;
    } else if (st.fall > 0) {
      cBase.lerp(fallC, st.fall * 0.8); cTop.lerp(fallC, st.fall);
    }
    bladeGeos.push(culmGeo(curve, P.culm_width_in, cBase, cTop));

    // Short leaves on the stem, from its lower half.
    for (let j = 0; j < P.culm_leaves; j++) {
      const s = rng.uniform(...P.culm_leaf_height), at = curve.getPointAt(s);
      const c = cBase.clone().lerp(cTop, s);
      bladeGeos.push(bladeGeo(at, {
        len: P.culm_leaf_length_in * rng.uniform(0.6, 1.2) * (1 - s * 0.6), width: P.blade_width_in * 0.8, tiltDeg: rng.uniform(...P.culm_leaf_tilt_deg),
        bendDeg: 30, yaw: yaw + rng.uniform(-1.5, 1.5), fold: P.blade_fold, twistDeg: 30, segs: 5,
      }, () => c));
    }

    // Racemes: along the upper part of the stem, each on a short stalk that angles out.
    const phase = dead ? 5 : st.head;
    if (phase < 1) return;
    const look = plumeLook(P, S, phase, 1 - worn);
    const nR = Math.round(rng.uniform(...P.racemes_per_culm));
    // Winter weather breaks off some of the fluff.
    const keep = dead ? lerp(S.dead_plume_keep, S.winter_plume_keep, worn) * (old ? 1 - st.oldDecay : 1) : 1;
    const color = look.color.clone();
    if (dead) color.lerp(col(S.weathered_color), 0.45 * worn);
    // The fluff of each culm takes a cast: silver, pink or tan (34381195). The owner chose a tint over pure white.
    if (look.seed) {
      const tr = makeRng(seed * 331 + i);
      color.lerp(col(tr.pick(S.seed_tints)), S.seed_tint_share * tr.uniform(0.4, 1) * clamp01((phase - 3.3) / 1.2));
    }
    for (let j = 0; j < nR; j++) {
      const pr = makeRng(seed * 307 + i * 31 + j);
      if (pr.next() > keep) continue;
      const s = j === 0 ? 1 : lerp(P.raceme_zone[0], P.raceme_zone[1], pr.next());
      const at = curve.getPointAt(Math.min(1, s));
      const t = curve.getTangentAt(Math.min(1, s));
      // The top raceme follows the stem; the others angle out to a random side.
      const side = new THREE.Vector3(pr.uniform(-1, 1), 0, pr.uniform(-1, 1)).normalize();
      const axis = new THREE.Vector3().crossVectors(t, side).normalize();
      const dir = j === 0 ? t.clone() : t.clone().applyAxisAngle(axis, rad(look.spreadDeg * pr.uniform(0.6, 1.4)));
      const len = P.raceme_length_in * look.length * pr.uniform(0.7, 1.15);
      const wide = look.width * pr.uniform(0.8, 1.2) * lerp(1, S.winter_plume_size, worn);
      plumeGeos.push(plumeGeo(at, dir, len, wide, color, at.clone().setY(0).add(dir), look.seed));
    }
    heads.push(top.clone());
  }

  if (st.dead) blades({ old: false });
  else {
    if (st.leafGrow > 0) blades({ old: false });
    if (st.oldLeaves) blades({ old: true });
  }
  const count = (year) => stemCount(S.first_bloom_culms, P.culm_count, year);
  const culmsUp = st.blooms && !lastYearOnly && !(st.dead && st.winterForm !== 'standing');
  if (culmsUp && st.stemGrow > 0) for (let i = 0; i < count(st.bloomYear); i++) culm(i, { old: false, bloomYear: st.bloomYear });
  // In late winter, plantState gives last year's stems as oldStems.
  if (st.oldStems) for (let i = 0; i < count(st.oldBloomYear); i++) culm(i, { old: true, bloomYear: st.oldBloomYear });

  for (const [geos, mat] of [[bladeGeos, looks.bladeMat], [plumeGeos, looks.plumeMat]]) {
    if (!geos.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = true;
    root.add(mesh);
    for (const g of geos) g.dispose();
  }
  return { root, heads };
}
