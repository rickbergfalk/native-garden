// Andropogon gerardii (big bluestem): a tall clump grass. Leafy shoots (tillers) make a mound of
// long, arching, blue-green blades. Late in summer, stiff stems (culms) rise far above it. Each one
// ends in a "turkey foot": a head of about three purple-bronze spikes from one point. The whole
// plant turns red-bronze and copper in fall, and the stems stand through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the
// other species.
//
// A plant has at most 2 meshes: blades with stems (bladeMat), and heads (headMat). There are no
// textures. Color comes from vertex colors, so every plant at every stage shares the 2 materials.
// The heads are larger than life, and they glow when the sun hits them (artistic).

import * as THREE from 'three';
import { makeRng, bell, rad, lerp } from '../parts.js';
import { stemCount } from '../season.js';

const TAU = Math.PI * 2, GOLDEN = Math.PI * (3 - Math.sqrt(5));
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ramp = (a, b, t) => clamp01((t - a) / (b - a));
const f3 = (x) => Number(x).toFixed(3);

// Colors as linear [r, g, b] arrays. They are faster than THREE.Color objects in the inner loops.
const rgb = (hex) => new THREE.Color(hex).toArray();
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- Materials ----
// Artistic light terms, all from the scene's own lights, so they stop at night and in shade:
// * through: the sun behind the part. * wrap: the sun from any side.
// * rim: sun on the edges, as on the fine hairs of a head. * sky: extra sky light.
function glowMaterial(G, name) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: G.roughness });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    // directLight is the last directional light (the sun), with its shadow applied.
    float behind = 0.5 - 0.5 * dot( geometryViewDir, directLight.direction );
    float edge = 1.0 - abs( dot( geometryNormal, geometryViewDir ) );
    reflectedLight.directDiffuse += directLight.color * material.diffuseColor * ( ${f3(G.through)} * behind * behind + ${f3(G.wrap)} + ${f3(G.rim)} * edge * edge );
  }
#endif
#if NUM_HEMI_LIGHTS > 0
  irradiance += ${f3(G.sky)} * hemisphereLights[ 0 ].skyColor;
#endif`);
  };
  const key = `big-bluestem-${name}|${[G.through, G.wrap, G.rim, G.sky].map(f3).join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Materials that every plant of this species shares, at every stage.
export function sharedLooks(P) {
  return { bladeMat: glowMaterial(P.blade_glow, 'blade'), headMat: glowMaterial(P.head_glow, 'head') };
}

// ---- Geometry ----
// One builder holds all parts of a plant that share a material, so a plant needs no merge.
function builder() {
  const pos = [], nor = [], col = [], idx = [];
  return {
    vert(x, y, z, nx, ny, nz, c, k) {
      pos.push(x, y, z); nor.push(nx, ny, nz); col.push(c[0] * k, c[1] * k, c[2] * k);
    },
    count: () => pos.length / 3,
    // Joins `rows` rows of n vertices, from vertex `first`. closed: a tube.
    join(first, rows, n, closed = false) {
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = first + j * n + i, b = first + j * n + ((i + 1) % n);
        idx.push(a, a + n, b, b, a + n, b + n);
      }
    },
    tri: (a, b, c) => idx.push(a, b, c),
    mesh(mat) {
      if (!idx.length) return null;
      const g = new THREE.BufferGeometry();
      for (const [name, xs] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(name, new THREE.Float32BufferAttribute(xs, 3));
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true;
      return mesh;
    },
  };
}

// A 3-sided tube through the points of at(s), s from 0 to 1. width(s) and color(s) set its look.
function tube(b, at, rows, width, color) {
  const first = b.count();
  for (let j = 0; j < rows; j++) {
    const s = j / (rows - 1), p = at(s), w = width(s) / 2, c = color(s);
    for (let e = 0; e < 3; e++) {
      const a = (e / 3) * TAU, ex = Math.cos(a), ez = Math.sin(a);
      b.vert(p[0] + ex * w, p[1], p[2] + ez * w, ex, 0.15, ez, c, 1);
    }
  }
  b.join(first, rows, 3, true);
}

// A grass blade from (x, y, z). It follows the direction `d0` for the share `sheath` of its length,
// then arches toward `yaw` by `bend` radians in all. colorAt(s) gives its color. The middle row of
// vertices is sunk (the fold) and lighter (the midrib). reach scales how far it goes sideways.
function blade(b, x, y, z, d0, o, colorAt) {
  const { len, width, yaw, bend, sheath, curl, twist, fold, segs, rib, floor, reach } = o;
  const first = b.count(), step = len / segs;
  for (let j = 0; j <= segs; j++) {
    const s = j / segs, t = ramp(sheath, 1, s), a = Math.min(bend * Math.pow(t, 1.15), 2.75), yw = yaw + curl * t * t;
    const ca = Math.cos(a), sa = Math.sin(a), hx = Math.cos(yw), hz = Math.sin(yw);
    let dx = d0[0] * ca + hx * sa, dy = d0[1] * ca, dz = d0[2] * ca + hz * sa;
    const dl = 1 / Math.hypot(dx, dy, dz);
    dx *= dl; dy *= dl; dz *= dl;
    if (j) { x += dx * step * reach; y = Math.max(y + dy * step, floor); z += dz * step * reach; }
    // Across the blade: level, then turned around the blade by the twist.
    const lx = -hz, lz = hx, r = twist * t, cr = Math.cos(r), sr = Math.sin(r);
    let nx = dy * lz, ny = dz * lx - dx * lz, nz = -dy * lx; // d × across
    const nl = 1 / (Math.hypot(nx, ny, nz) || 1);
    nx *= nl; ny *= nl; nz *= nl;
    const ax = lx * cr + nx * sr, ay = ny * sr, az = lz * cr + nz * sr;
    const mx = nx * cr - lx * sr, my = ny * cr, mz = nz * cr - lz * sr;
    const w = (width * lerp(0.55, 1, ramp(0, 0.35, s)) * Math.max(0.08, Math.pow(1 - s, 0.5))) / 2, f = fold * w;
    const c = colorAt(s);
    b.vert(x - ax * w, y - ay * w, z - az * w, mx + ax * fold, my + ay * fold, mz + az * fold, c, 1);
    b.vert(x - mx * f, y - my * f, z - mz * f, mx, my, mz, c, rib);
    b.vert(x + ax * w, y + ay * w, z + az * w, mx - ax * fold, my - ay * fold, mz - az * fold, c, 1);
  }
  b.join(first, segs + 1, 3);
}

// The look at full bloom, for callers that pass no stage.
const BLOOM = { blooms: true, leafGrow: 1, fall: 0, dead: 0, stemGrow: 1, head: 2.4, oldStems: false, oldLeaves: false, oldDecay: 0, maturity: 1, lastMaturity: 1, winter: 0, bloomYear: 6, oldBloomYear: 5, winterForm: 'standing' };

// Builds one plant. state is from plantState() in season.js; omit it for a plant in bloom.
// Each part draws from its own random sequence, so a plant keeps its shape at every stage.
// Last year's parts use the same sequences as this year's, so nothing jumps on January 1.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  // The yard rounds maturity to steps of 0.05, but not lastMaturity. The two must match over New Year.
  const step = (v) => Math.round(v / 0.05) * 0.05, m = step(st.maturity), mLast = step(st.lastMaturity);
  looks = looks || sharedLooks(P, seed);
  const root = new THREE.Group(), heads = [];
  const green = builder(), spikes = builder();

  // The plant's own size, from the data file's ranges. height is to the top of the heads.
  const H = plant.height_in.value, W = plant.spread_in?.value || P.spread_in;
  const height = bell(makeRng(seed * 97 + 1), H.min, H.max);
  const spread = bell(makeRng(seed * 97 + 2), W.min, W.max);
  const plantTone = makeRng(seed * 97 + 3).uniform(-0.25, 0.25); // Some plants turn redder in fall.
  // The stems lean mostly one way.
  const windYaw = makeRng(seed * 97 + 4).uniform(0, TAU), windX = Math.cos(windYaw) * P.culm_wind, windZ = Math.sin(windYaw) * P.culm_wind;
  const collapsed = st.winterForm !== 'standing';
  // After January 1 the dead clump is last year's growth: it keeps last year's size and stems.
  const lateWinter = !!st.dead && st.leafGrow < 1;
  // How far the winter has worn the dead clump, 0 to 1. It is 1 while the new shoots come up.
  // freshDead: the last fall color, which goes in the first weeks after dormancy.
  const worn = st.winter, freshDead = 1 - clamp01(worn / 0.35);
  const baseR = (spread / 2) * P.base_share;
  // Blade length follows the plant's height only in part, so a tall plant is not much wider.
  const headS = P.head_scale * lerp(1, height / ((H.min + H.max) / 2), P.head_height_link); // Short plants get smaller heads.
  const leafH = lerp((H.min + H.max) / 2, height, P.blade_height_link);

  const C = {};
  for (const src of [P, S]) for (const k of Object.keys(src)) if (/_color(_\d)?$/.test(k) && typeof src[k] === 'string') C[k] = rgb(src[k]);

  // ---- Leaf mound: tillers (leafy shoots), each with a fan of blades ----
  // Tiller 0 is at the center and later ones are farther out, so a young clump grows outward.
  // Tillers from P.tillers on are the skirt: short shoots around the edge that lie low and hide the stalks.
  function tiller(k) {
    if (k >= P.tillers) {
      const rng = makeRng(seed * 223 + k), a = ((k - P.tillers + rng.uniform(-0.35, 0.35)) / P.skirt_tillers) * TAU, sl = rad(rng.uniform(...P.skirt_lean_deg)), r = baseR * rng.uniform(0.75, 1.05);
      return { skirt: true, x: Math.cos(a) * r, z: Math.sin(a) * r, share: 1, a, d: [Math.cos(a) * Math.sin(sl), Math.cos(sl), Math.sin(a) * Math.sin(sl)], fan: a, size: rng.uniform(...P.skirt_size), late: rng.uniform(0, 0.3) };
    }
    const rng = makeRng(seed * 211 + k), share = Math.sqrt((k + 0.4) / P.tillers), a = k * GOLDEN + rng.uniform(-0.3, 0.3);
    const lean = rad(lerp(P.tiller_lean_deg[0], P.tiller_lean_deg[1], share) + rng.uniform(-5, 5)), sl = Math.sin(lean);
    return { x: Math.cos(a) * share * baseR, z: Math.sin(a) * share * baseR, share, a, d: [Math.cos(a) * sl, Math.cos(lean), Math.sin(a) * sl], fan: a + rng.uniform(-0.7, 0.7), size: rng.uniform(0.82, 1.1), late: rng.uniform(0, 0.2) };
  }

  function leaf(i, T, old, age) {
    const rng = makeRng(seed * 401 + i), j = i % P.blades_per_tiller, up = (j + rng.next() * 0.6) / P.blades_per_tiller;
    const yaw = T.skirt ? T.fan + rng.uniform(-1.3, 1.3) : T.fan + (j % 2) * Math.PI + rng.uniform(-0.75, 0.75);
    // Blades that point back over the clump stay more upright than those that point out.
    const inward = 0.5 - 0.5 * Math.cos(yaw - T.a);
    let len = leafH * lerp(P.blade_share[0], P.blade_share[1], up) * rng.uniform(0.85, 1.12) * T.size * lerp(S.young_size, 1, Math.pow(age, 1.5));
    let bend = rad(lerp(P.blade_bend_deg[1], P.blade_bend_deg[0], up) * rng.uniform(0.7, 1.25)) * lerp(1, 0.85, inward * T.share);
    let width = P.blade_width_in * rng.uniform(0.75, 1.2) * lerp(0.45, 1, age);
    let twist = rad(rng.uniform(-1, 1) * P.blade_twist_deg);
    const curl = rng.uniform(-0.5, 0.5), tone = 1 + rng.uniform(-P.blade_tone, P.blade_tone), hue = rng.next(), purple = rng.next(), early = rng.uniform(-0.2, 0.2), keep = rng.next(), floor = rng.uniform(0.1, 0.8);
    let sheath = P.blade_sheath * lerp(0.2, 1.2, up); // Low blades bend from the ground up and hide the base.

    // How far the blade is on its way to a dead, curled one.
    const dry = old || st.dead ? lerp(0.6, 1, 1 - freshDead) : ramp(0.55, 1, st.fall) * 0.6;
    // Leaves drop from late fall on, so that mostly bare stems stand in late winter.
    if (keep > lerp(lerp(1, S.dead_leaf_keep, old || st.dead ? 1 : ramp(0.6, 1, st.fall)), S.late_leaf_keep, worn * (old || st.dead ? 1 : 0))) return;
    if (old || st.dead) {
      bend *= 1 + 0.35 * worn; len *= lerp(1, 0.85, worn);
      if (old && keep < Math.pow(st.oldDecay, 1.3)) return;
      if (old) { len *= lerp(1, 0.6, st.oldDecay); bend *= 1 + 0.6 * st.oldDecay; }
      if (collapsed) { len *= 0.7; bend *= 1.8; sheath *= 0.3; }
    } else {
      // Young shoots stand up. They arch over as they get long.
      const g = clamp01(st.leafGrow * 1.2 - T.late);
      if (g <= 0.01) return;
      len *= g; bend *= Math.pow(g, 0.6); width *= lerp(0.6, 1, g);
    }
    len *= lerp(1, S.dead_leaf_size, dry); bend *= lerp(1, 1.45, dry); width *= lerp(1, 0.6, dry); twist *= lerp(1, 3, dry);

    const base = mix(C.blade_color, C.blade_color_2, hue), cast = purple < P.purple_share ? P.purple_amount : P.purple_amount * 0.2;
    const fallC = mix(C.fall_leaf_color, C.fall_leaf_color_2, clamp01(hue + plantTone));
    const deadC = mix(C.dead_color, C.dead_color_2, hue);
    const colorAt = (s) => {
      let c;
      if (old || st.dead) {
        c = mix(mix(deadC, fallC, S.winter_copper * freshDead), C.weathered_color, lerp(S.weathered_share * worn, 0.9, st.oldDecay));
        c = mix(c, C.dead_base_color, 0.6 * (1 - ramp(0, 0.35, s)));
      } else {
        c = mix(C.blade_base_color, base, ramp(0, 0.4, s));
        // The purple cast is on the upper half of some blades, and stronger on young shoots.
        c = mix(c, C.blade_purple_color, clamp01(cast + S.shoot_purple * (1 - st.leafGrow)) * ramp(0.25, 0.8, s));
        if (st.fall > 0) {
          const f = clamp01(st.fall * 1.9 - (1 - s) * 0.45 + early * st.fall); // From the tip down.
          c = mix(c, fallC, f);
          c = mix(c, deadC, 0.4 * ramp(0.75, 1, st.fall));
        }
      }
      const k = tone * lerp(P.base_shade, 1, ramp(0, 0.45, s)); // The inside of the clump is dark.
      return [c[0] * k, c[1] * k, c[2] * k];
    };
    blade(green, T.x, 0, T.z, T.d, { len, width, yaw, bend, sheath, curl, twist, fold: P.blade_fold, segs: T.skirt ? P.skirt_segments : P.blade_segments, rib: P.blade_rib, floor, reach: P.blade_reach }, colorAt);
  }

  function mound(old) {
    const age = old || lateWinter ? mLast : m, per = P.blades_per_tiller;
    const n = Math.max(S.min_blades, Math.round(P.tillers * P.blades_per_tiller * Math.pow(age, S.young_count_power)));
    for (let k = 0; k * P.blades_per_tiller < n; k++) {
      const T = tiller(k);
      for (let i = k * P.blades_per_tiller; i < Math.min(n, (k + 1) * P.blades_per_tiller); i++) leaf(i, T, old, age);
    }
    const skirt = Math.round(P.skirt_tillers * per * Math.pow(age, S.young_count_power));
    for (let q = 0; q < skirt; q++) {
      const k = P.tillers + (q % P.skirt_tillers); // One blade for each shoot in turn, so a young skirt goes all the way round.
      leaf(k * per + Math.floor(q / P.skirt_tillers), tiller(k), old, age);
    }
  }

  // ---- Heads ----
  // The head's look at a stage (see plantState in season.js):
  // 1 dark closed spikes that come out of the leaf, 2-3 open "turkey foot" with hanging anthers,
  // 3-4 bronze, seeds ripen, 4-5 tan and bristly, and some spikelets fall.
  function headLook(phase, old) {
    const out = phase < 2 ? ramp(0.72, 1, st.stemGrow) : 1; // season.js holds the bud at 1.
    let a = mix(C.bud_color, C.flower_color, out), b = mix(C.bud_color, C.flower_color_2, out);
    const ripe = ramp(2.8, 3.9, phase), dry = ramp(4, 5, phase);
    a = mix(mix(a, C.ripe_color, ripe), C.dry_head_color, dry);
    b = mix(mix(b, C.ripe_color_2, ripe), C.dry_head_color_2, dry);
    a = mix(a, C.weathered_color, S.weathered_share * worn); b = mix(b, C.weathered_color, S.weathered_share * worn);
    return { a, b, size: lerp(0.45, 1, out), open: lerp(0.12, 1, out) * lerp(1, S.seed_open, ramp(3, 4.5, phase)),
      splay: rad(lerp(P.spikelet_splay_deg[0], P.spikelet_splay_deg[1], ramp(3, 4.8, phase))),
      anthers: phase >= 2 ? ramp(1.95, 2.1, phase) * (1 - ramp(2.75, 3.3, phase)) : 0, old: ramp(2.3, 3, phase),
      awn: ramp(3, 4.5, phase), keep: lerp(lerp(1, S.dead_head_keep, dry), S.late_head_keep, dry * worn) * (old ? 1 - 0.6 * st.oldDecay : 1) };
  }

  // One spike: a thin axis with overlapping pointed spikelets in two rows, and hanging anthers.
  function spike(p, d, len, look, key, sc) {
    const rng = makeRng(key), rise = rng.uniform(0.02, 0.16), turn = rng.uniform(0, TAU), n = P.spikelet_nodes;
    // Two directions at right angles to the spike.
    let ux = -d[2], uz = d[0];
    const ul = Math.hypot(ux, uz);
    if (ul < 0.05) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
    const vx = d[1] * uz, vy = d[2] * ux - d[0] * uz, vz = -d[1] * ux;
    const at = (s) => [p[0] + d[0] * len * s, p[1] + d[1] * len * s + rise * len * s * s, p[2] + d[2] * len * s];
    const f = spikes.count(), axisC = mix(look.a, look.b, 0.3), sw = P.spike_core_in * sc;
    for (let j = 0; j < 3; j++) {
      const s = j / 2, q = at(s * 0.88), w = sw * lerp(1, 0.4, s) * 0.5;
      for (let e = 0; e < 3; e++) {
        const a = turn + (e / 3) * TAU, ca = Math.cos(a), sa = Math.sin(a), ex = ux * ca + vx * sa, ey = vy * sa, ez = uz * ca + vz * sa;
        spikes.vert(q[0] + ex * w, q[1] + ey * w, q[2] + ez * w, ex, ey, ez, axisC, 0.8);
      }
    }
    spikes.join(f, 3, 3, true);

    const L0 = P.spikelet_length_in * sc, w0 = P.spikelet_width_in * sc * 0.5;
    for (let k = 0; k < n; k++) for (let q = 0; q < 2; q++) {
      const s = (k + 0.15 + q * 0.4 + rng.uniform(-0.12, 0.12)) / n, a = turn + k * Math.PI + (q ? 1.25 : -0.45) + rng.uniform(-0.35, 0.35);
      const L = L0 * rng.uniform(0.85, 1.15) * lerp(1, 0.75, s), sp = look.splay * rng.uniform(0.6, 1.4), stay = rng.next(), kt = rng.uniform(0.78, 1.2), hue = rng.next();
      const hang = rng.next(), side = rng.uniform(-1, 1), aLen = rng.uniform(0.8, 1.2);
      if (stay > look.keep) continue;
      const o = at(s), ca = Math.cos(a), sa = Math.sin(a), ex = ux * ca + vx * sa, ey = vy * sa, ez = uz * ca + vz * sa; // Out from the axis.
      const wx = -ux * sa + vx * ca, wy = vy * ca, wz = -uz * sa + vz * ca; // Along the axis' surface.
      const cs = Math.cos(sp), ss = Math.sin(sp), tx = d[0] * cs + ex * ss, ty = d[1] * cs + ey * ss, tz = d[2] * cs + ez * ss;
      const bx = o[0] + ex * sw * 0.35, by = o[1] + ey * sw * 0.35, bz = o[2] + ez * sw * 0.35, g = spikes.count();
      const c = mix(look.a, look.b, hue), tipC = mix(c, look.b, 0.6), w = w0 * (q ? 0.8 : 1), lift = w * 0.9;
      // A lance shape with a ridge along its middle, so each half takes the light differently.
      spikes.vert(bx + ex * lift, by + ey * lift, bz + ez * lift, ex, ey, ez, c, kt * 0.75);
      spikes.vert(bx + tx * L * 0.42 - wx * w, by + ty * L * 0.42 - wy * w, bz + tz * L * 0.42 - wz * w, ex * 0.5 - wx, ey * 0.5 - wy, ez * 0.5 - wz, c, kt);
      spikes.vert(bx + tx * L * 0.42 + wx * w, by + ty * L * 0.42 + wy * w, bz + tz * L * 0.42 + wz * w, ex * 0.5 + wx, ey * 0.5 + wy, ez * 0.5 + wz, c, kt);
      spikes.vert(bx + tx * L + ex * lift, by + ty * L + ey * lift, bz + tz * L + ez * lift, ex, ey, ez, tipC, kt * 1.15);
      spikes.tri(g, g + 1, g + 3); spikes.tri(g, g + 3, g + 2);
      if (!q && look.awn > 0.05) { // A thin bristle at the tip.
        const al = L * 0.8 * look.awn, h = spikes.count(), aw = 0.012 * sc;
        const tX = bx + tx * L * 0.85, tY = by + ty * L * 0.85, tZ = bz + tz * L * 0.85;
        spikes.vert(tX - wx * aw, tY - wy * aw, tZ - wz * aw, ex, ey, ez, tipC, 1.1);
        spikes.vert(tX + wx * aw, tY + wy * aw, tZ + wz * aw, ex, ey, ez, tipC, 1.1);
        spikes.vert(tX + tx * al + ex * al * 0.3, tY + ty * al + ey * al * 0.3, tZ + tz * al + ez * al * 0.3, ex, ey, ez, tipC, 1.1);
        spikes.tri(h, h + 1, h + 2);
      }
      if (!q && hang < P.anther_share * look.anthers) { // A pair of anthers, on thin threads.
        const c2 = mix(C.anther_color, C.anther_color_2, clamp01(hue * 0.6 + look.old * 0.7));
        for (const e of [-1, 1]) {
          const al = P.anther_length_in * sc * aLen, h = spikes.count(), aw = P.anther_length_in * sc * 0.11;
          let gx = ex * 0.8 + wx * (side * 0.5 + e * 0.35), gy = ey * 0.4 - 0.55, gz = ez * 0.8 + wz * (side * 0.5 + e * 0.35);
          const gl = al / Math.hypot(gx, gy, gz);
          gx *= gl; gy *= gl; gz *= gl;
          const X = bx + tx * L * 0.3, Y = by + ty * L * 0.3, Z = bz + tz * L * 0.3;
          spikes.vert(X, Y, Z, ex, 0.5, ez, c2, 0.8);
          spikes.vert(X + gx * 0.35 - d[0] * aw, Y + gy * 0.35 - d[1] * aw, Z + gz * 0.35 - d[2] * aw, ex, 0.5, ez, c2, 1);
          spikes.vert(X + gx * 0.35 + d[0] * aw, Y + gy * 0.35 + d[1] * aw, Z + gz * 0.35 + d[2] * aw, ex, 0.5, ez, c2, 1);
          spikes.vert(X + gx, Y + gy, Z + gz, ex, 0.5, ez, c2, 1.1);
          spikes.tri(h, h + 1, h + 2); spikes.tri(h + 1, h + 3, h + 2);
        }
      }
    }
  }

  // A turkey foot at point p, on a stem with direction t: a middle spike, and side spikes that
  // angle out from the same point. Most heads have three.
  function foot(p, t, look, key, share) {
    const rng = makeRng(key), roll = rng.next(), n = roll < P.three_share ? 3 : roll < P.three_share + (1 - P.three_share) * 0.4 ? 2 : 4;
    const turn = rng.uniform(0, TAU), sc = headS * share * look.size;
    for (let k = 0; k < n; k++) {
      const len = rng.uniform(...P.spike_length_in) * sc * (k ? 0.9 : 1), swing = rng.uniform(-0.45, 0.45);
      const a = k === 0 ? turn : turn + k * Math.PI + swing + (k === 3 ? Math.PI / 2 : 0);
      const ang = rad(k === 0 ? rng.uniform(1, 7) : rng.uniform(...P.foot_angle_deg)) * look.open;
      const sa = Math.sin(ang), ca = Math.cos(ang);
      const dx = t[0] * ca + Math.cos(a) * sa, dy = t[1] * ca, dz = t[2] * ca + Math.sin(a) * sa, dl = 1 / Math.hypot(dx, dy, dz);
      spike(p, [dx * dl, dy * dl, dz * dl], len, look, key * 7 + k + 1, sc);
    }
  }

  // ---- Culms: the flowering stems ----
  function culm(i, old, bloomYear) {
    const rng = makeRng(seed * 101 + i), dead = old || !!st.dead;
    const share = Math.sqrt((i + 0.5) / P.culms), a = i * GOLDEN + 1 + rng.uniform(-0.4, 0.4), r = share * baseR * 0.85;
    const first = bloomYear === 1;
    const hs = rng.uniform(...P.culm_height_share), pace = rng.uniform(0.85, 1.4), stand = rng.next(), sag = rng.uniform(0.3, 1), sway = rng.uniform(-1, 1), hue = rng.next(), tone = rng.uniform(0.88, 1.12);
    const leanDeg = lerp(P.culm_lean_deg[0], P.culm_lean_deg[1], share * 0.7 + rng.next() * 0.3);
    const spring = old ? st.oldDecay : 0;
    // Winter and spring: some stems break and go.
    if (dead && stand > lerp(1, S.old_stem_keep, worn) * (1 - spring)) return;
    const tall = height * hs * (first ? S.first_bloom_height : 1) * (dead ? 1 : Math.pow(st.stemGrow, P.culm_grow_power * pace));
    if (tall < height * 0.12) return;
    const lean = rad(leanDeg + (dead ? S.old_stem_lean_deg * sag * (worn + 0.4 * spring) : 0));
    // The head is part of the height, so the stem stops below it.
    const phase = dead ? 5 : st.head, headed = phase >= 1, look = headed ? headLook(phase, old) : null;
    const headLen = headed ? lerp(...P.spike_length_in, 0.5) * headS * look.size : 0;
    const L = Math.max(tall * 0.5, tall - headLen), out = Math.sin(lean) * L, up = Math.cos(lean) * L, cy = Math.cos(a), sy = Math.sin(a);
    const side = sway * P.culm_sway * L;
    const at = (s) => {
      const o = r + out * Math.pow(s, P.culm_curve), w = side * Math.sin(s * 2.4) * s, v = L * Math.pow(s, 1.8);
      return [cy * o - sy * w + windX * v, up * s, sy * o + cy * w + windZ * v];
    };
    const dirAt = (s) => {
      const p = at(Math.max(0, s - 0.02)), q = at(Math.min(1, s + 0.02)), x = q[0] - p[0], y = q[1] - p[1], z = q[2] - p[2], l = 1 / Math.hypot(x, y, z);
      return [x * l, y * l, z * l];
    };

    // Color: green below and purple-red above; copper-red in fall; orange-tan when dead.
    const flush = headed ? 1 : 0.35;
    let c0 = C.culm_base_color, c1 = mix(C.culm_base_color, C.culm_top_color, flush);
    if (dead) {
      const d = mix(C.dead_culm_color, C.dead_culm_color_2, hue);
      c1 = mix(mix(d, C.fall_culm_color, S.winter_copper * freshDead), C.weathered_color, S.weathered_share * 0.6 * worn);
      c0 = mix(c1, C.dead_base_color, 0.35);
    } else if (st.fall > 0) {
      const f = clamp01(st.fall * 1.7), fc = mix(C.fall_culm_color, C.fall_culm_color_2, clamp01(hue + plantTone));
      c0 = mix(c0, fc, f * 0.85); c1 = mix(c1, fc, f);
    }
    const colorAt = (s) => { const c = mix(c0, c1, ramp(0.1, 0.8, s)), k = tone * lerp(P.base_shade, 1, ramp(0, 0.3, s)); return [c[0] * k, c[1] * k, c[2] * k]; };
    tube(green, at, P.culm_segments + 1, (s) => P.culm_width_in * lerp(1, 0.6, s), colorAt);

    // Leaves on the stem. They get shorter toward the top.
    const nl = P.culm_leaves;
    for (let j = 0; j < nl; j++) {
      const lr = makeRng(seed * 503 + i * 17 + j), s = lerp(P.culm_leaf_zone[0], P.culm_leaf_zone[1], (j + lr.uniform(0.1, 0.9)) / nl);
      const len0 = leafH * P.culm_leaf_share * lerp(1, 0.4, j / (nl - 1 || 1)) * lr.uniform(0.75, 1.2), yaw = a + j * Math.PI + lr.uniform(-1, 1), bend = rad(lr.uniform(65, 125)), curl = lr.uniform(-0.6, 0.6), tw = lr.uniform(-1, 1), hold = lr.next(), purple = lr.next(), lh = lr.next();
      if (dead && hold > lerp(S.dead_leaf_keep, S.late_leaf_keep, worn) * (1 - spring)) continue;
      const dry = dead ? lerp(0.6, 1, 1 - freshDead) : ramp(0.55, 1, st.fall) * 0.6;
      const len = len0 * lerp(0.35, 1, dead ? 1 : clamp01(st.stemGrow * 1.1)) * lerp(1, S.dead_leaf_size, dry) * (first ? 0.85 : 1);
      const summer = mix(mix(C.blade_color, C.blade_color_2, lh), C.blade_purple_color, purple < P.purple_share ? P.purple_amount : 0.08);
      const fallC = mix(C.fall_leaf_color, C.fall_leaf_color_2, clamp01(lh + plantTone)), deadC = mix(C.dead_color, C.dead_color_2, lh);
      const c = dead ? mix(mix(deadC, fallC, S.winter_copper * freshDead), C.weathered_color, S.weathered_share * worn) : mix(mix(summer, fallC, clamp01(st.fall * 1.7)), deadC, 0.4 * ramp(0.75, 1, st.fall));
      const p = at(s);
      blade(green, p[0], p[1], p[2], dirAt(s), { len, width: P.blade_width_in * 0.85 * lerp(1, 0.6, dry), yaw, bend: bend * lerp(1, 1.4, dry), sheath: 0.12, curl, twist: tw * lerp(0.6, 2.2, dry), fold: P.blade_fold, segs: P.culm_leaf_segments, rib: P.blade_rib, floor: 0.2, reach: P.blade_reach }, () => c);
    }
    if (!headed) return;

    const tip = at(1), t = dirAt(1);
    foot(tip, t, look, seed * 307 + i * 53, first ? 0.85 : 1);
    heads.push(new THREE.Vector3(tip[0] + t[0] * headLen * 0.45, tip[1] + t[1] * headLen * 0.45, tip[2] + t[2] * headLen * 0.45));

    // Side stems from the upper leaf joints, each with a smaller head that comes out a little later.
    for (let k = 0; k < P.side_heads; k++) {
      const br = makeRng(seed * 701 + i * 11 + k), chance = br.next(), s = lerp(...P.side_zone, br.next()), sl = height * br.uniform(...P.side_length_share), sa = a + br.uniform(-2.2, 2.2), ang = rad(br.uniform(7, 17));
      const grown = dead ? 1 : ramp(0.82, 1, st.stemGrow);
      if (chance > P.side_chance * (first ? 0.4 : 1) || grown < 0.25) continue;
      const p = at(s), d = dirAt(s), dx = d[0] + Math.cos(sa) * Math.sin(ang), dy = d[1], dz = d[2] + Math.sin(sa) * Math.sin(ang), dl = 1 / Math.hypot(dx, dy, dz), q = [dx * dl, dy * dl, dz * dl];
      // The side stem leaves the main stem at an angle, then turns up beside it.
      const len = Math.min(sl, L * (1.02 - s)) * grown, end = (u) => [p[0] + q[0] * len * u, p[1] + q[1] * len * u, p[2] + q[2] * len * u];
      const sc = colorAt(s);
      tube(green, end, 2, () => P.culm_width_in * 0.6, () => sc);
      foot(end(1), q, look, seed * 907 + i * 53 + k * 19, P.side_head_size * (first ? 0.85 : 1));
    }
  }

  if (st.dead || st.leafGrow > 0) mound(false);
  if (st.oldLeaves) mound(true);
  // In late winter, plantState gives last year's stems as oldStems.
  if (st.blooms && !lateWinter && st.stemGrow > 0 && !(st.dead && collapsed)) {
    const n = stemCount(S.first_bloom_culms, P.culms, st.bloomYear);
    for (let i = 0; i < n; i++) culm(i, false, st.bloomYear);
  }
  if (st.oldStems) {
    const n = stemCount(S.first_bloom_culms, P.culms, st.oldBloomYear);
    for (let i = 0; i < n; i++) culm(i, true, st.oldBloomYear);
  }

  // The head nearest the close-up camera of plant.html goes first, so nothing stands in front of it.
  heads.sort((p, q) => q.x * 5 + q.z * 9 - p.x * 5 - p.z * 9);
  for (const mesh of [green.mesh(looks.bladeMat), spikes.mesh(looks.headMat)]) if (mesh) root.add(mesh);
  return { root, heads };
}
