// Astragalus canadensis (Canada milk-vetch): a few stout, leafy stems with long, feather-like leaves of oval leaflets. In summer
// dense, upright spikes of cream to pale green pea flowers stand on bare stalks above the leaves. The flowers open from the
// bottom to the top. Then packed pods turn dark brown, and stand on bare stems through winter.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// A leaf is one folded strip of 8 triangles with its leaflets cut out by the texture (../compound.js). A flower, a bud and a pod
// are each a solid, curved horn of 6 triangles, so a spike has a real outline from every side.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { leafStage } from '../branching.js';
import { pinnateTexture } from '../compound.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, ease, flowerClock, leaf, leafMaterial, mix, ramp, rgb, scaled, step05, tube, yawDir } from '../daisy.js';
import { PLAIN, corollaMaterial, tone } from '../corolla.js';

const HORN = 0;
const PAINT = [(g, w, h) => { // A flower: a green cup with teeth at its foot (accent_color), then cream, with a line between the petals.
  const f = g.createLinearGradient(0, h * 0.2, 0, h);
  f.addColorStop(0, tone(0.8)); f.addColorStop(0.4, tone(0.96)); f.addColorStop(1, tone(1));
  g.fillStyle = f; g.fillRect(0, 0, w, h);
  g.fillStyle = tone(0.8); for (let i = 0; i < 3; i++) g.fillRect(((i + 0.5) * w) / 3 - 2, h * 0.4, 4, h * 0.45);
  g.fillStyle = tone(0.9, 1); g.fillRect(0, 0, w, h * 0.24);
  for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo((i * w) / 5, h * 0.23); g.lineTo(((i + 0.5) * w) / 5, h * 0.36); g.lineTo(((i + 1) * w) / 5, h * 0.23); g.fill(); }
}];

// Materials that every plant of this species shares, at every stage.
export const sharedLooks = (P) => ({ leafMat: leafMaterial(P, pinnateTexture(P)), flowerMat: corollaMaterial(P, PAINT) });
const WHOLE = () => 1; // The texture makes the outline of the leaf.

// A flower or a pod: 6 triangles, a foot, a ring of 3 at the middle and a tip. The tip is off the line, so the horn curves.
function horn(b, at, mid, tip, r, turn, c0, c1, c2, col) {
  const d = tip.clone().sub(at).normalize(), e1 = V(0, 0, 0).crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), e2 = V(0, 0, 0).crossVectors(d, e1), first = b.count(), u = (s) => col / 4 + 0.012 + (s / 3) * 0.226;
  for (const [p, radius, c, v] of [[at, 0, c0, 0.012], [mid, r, c1, 0.55], [tip, 0, c2, 0.988]]) for (let s = 0; s <= 3; s++) {
    const a = turn + (TAU * s) / 3, x = Math.cos(a), y = Math.sin(a), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
    b.vert(p.x + nx * radius, p.y + ny * radius, p.z + nz * radius, nx, ny + 0.35, nz, c, u(s), v);
  }
  for (let s = 0; s < 3; s++) { b.tri(first + s, first + s + 4, first + s + 5); b.tri(first + s + 4, first + s + 8, first + s + 5); }
}

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, { min: sLo, max: sHi } = plant.spread_in.value, prng = makeRng(seed * 23 + 11);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), R = Math.max(2, bell(prng, sLo, sHi) / 2 - P.rim_in), turned = prng.uniform(0, TAU), hue = prng.next(), lush = prng.next(), windward = yawDir(prng.uniform(0, TAU)).multiplyScalar(P.windward);
  const cream = mix(rgb(P.flower_colors[0]), rgb(P.flower_colors[1]), hue), greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), clock = flowerClock(st);
  const leaves = builder(4000), stems = builder(1500), flowers = builder(9000), marks = [];

  // One year's plant. old: the dead plant of December or of spring.
  function year(bloomYear, maturity, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, decay, wear }, browned = old ? 1 : ramp(0.45, 1, st.fall), small = bloomYear ? 1 : lerp(0.6, 1, maturity);
    const most = bloomYear ? stemCount(S.first_bloom_stems, P.stems, bloomYear, P.stem_years) : S.seedling_shoots;
    for (let i = 0; i < most; i++) {
      const rng = makeRng(seed * 101 + i), far = Math.sqrt(i / P.stems), yaw = turned + i * GOLDEN + rng.uniform(-0.4, 0.4), h0 = H * (i ? rng.uniform(...P.stem_height_share) * (1 - P.edge_drop * far * far) : P.leader_height) * (bloomYear === 1 ? S.first_bloom_height : bloomYear ? 1 : S.seedling_height * small), reach = rng.uniform(0.6, 1), wild = i && makeRng(seed * 733 + i).next() < P.flop_share ? P.flop : 0, lean = R * (0.15 + 0.85 * far) * reach * (1 + wild), sway = rng.uniform(-1, 1) * P.stem_sway * h0, falls = rng.next(), lag = i ? rng.uniform(...P.stem_lag) : 0, shade = rng.uniform(0.92, 1.08), h = h0 * (1 - 0.22 * wild); // wild: some stems lean far out, and so stand lower.
      if (decay > 0.15 + 0.6 * falls) continue; // The old stems break off one by one.
      const x = old ? 9 : clock - lag, g = old ? 1 : bloomYear ? S.spring_height * ease(st.leafGrow) + (1 - S.spring_height) * ease(ramp(-1, -0.1, x)) : ease(st.leafGrow);
      if (g < 0.03) continue;
      const out = yawDir(yaw), side = V(-out.z, 0, out.x), tilt = rad((browned * 0.25 + wear * 0.75) * falls * S.old_stem_lean_deg + decay * 15 * falls), base = out.clone().multiplyScalar(R * P.crown_share * far);
      const line = (q) => { const o = lean * (0.5 * q + 0.5 * q * q), y = h * q; return base.clone().addScaledVector(out, o * Math.cos(tilt) + y * Math.sin(tilt)).addScaledVector(side, (Math.sin(q * 9 + i) * 0.25 + Math.sin(q * 3.2)) * sway).addScaledVector(windward, h * q * q).setY(Math.max(0.05, y * Math.cos(tilt) - o * Math.sin(tilt))); };
      const color = (u) => scaled(mix(mix(mix(rgb(P.stem_color_base), rgb(P.stem_color_top), u * 1.6), rgb(S.dead_stem_color), browned), rgb(S.old_stem_color), wear), shade), w = P.stem_width_in / 2, pts = [], rr = [], cc = [];
      for (let j = 0; j <= 6; j++) { const u = j / 6; pts.push(line(u * g)); rr.push(w * lerp(1, 0.5, u) * lerp(0.6, 1, small)); cc.push(color(u)); }
      tube(stems, pts, rr, cc, 4);

      const frond = (lr, at, a, len0, rise, own, pale) => {
        const bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.4, 0.4), swing = lr.uniform(-0.35, 0.35), t = lr.uniform(0.85, 1.12), { turn, brown, curl, when, gone } = leafStage(lr, st, S, how);
        if (own < 0.05 || gone) return;
        const len = len0 * lerp(0.3, 1, own) * lerp(1, 0.72, brown), c = scaled(mix(mix(mix(greenC, rgb(P.young_leaf_color), Math.min(1, 0.8 * (1 - own) + pale)), mix(rgb(S.fall_leaf_color), rgb(S.fall_leaf_color_2), when), turn * 0.85), mix(rgb(S.dead_leaf_color), rgb(S.old_stem_color), wear * 0.5), brown), t);
        leaf(leaves, P, 2, WHOLE, at, a, len, len * P.leaf_width_share * lerp(0.5, 1, own) * lerp(1, 0.4, brown), lerp(lerp(78, rise, own), -50 - 25 * curl, brown), lerp(bend * own, 20, brown), roll * (1 + brown), swing, scaled(c, 0.84), scaled(c, 1.08));
      };
      // The stem leaves, low to high, with a second one at the low nodes, where short side shoots fill the plant.
      const nodes = Math.max(4, Math.round(P.nodes * (bloomYear ? lerp(0.7, 1, h / hi) : 0.6)));
      for (let j = 0; j < nodes; j++) {
        const lr = makeRng(seed * 307 + i * 53 + j), u = (j + lr.uniform(0.2, 0.8)) / nodes, f = lerp(0.05, 0.98, u), a = yaw + 0.6 + j * 2.6 + lr.uniform(-0.4, 0.4), own = old ? 1 : ramp(f - 0.02, f + 0.22, g * 1.24), len = lerp(...P.leaf_length_in, u) * lr.uniform(0.85, 1.15) * lerp(0.7, 1, small);
        frond(lr, line(Math.min(f, g)), a, len, lerp(...P.leaf_rise_deg, u) + lr.uniform(-12, 12), own, 0.25 * u);
        if (lr.next() > lerp(P.second_leaf, 0.35, u)) continue;
        // A short side shoot: a few smaller leaves that spread from the same node and reach above it.
        for (let k = 0; k < P.side_shoot_leaves; k++) {
          const sr = makeRng(seed * 311 + i * 59 + j * 7 + k), at = line(Math.min(f, g)).addScaledVector(yawDir(a), k * 1.5 * own).addScaledVector(UP, k * 1.3 * own);
          frond(sr, at, a + [1.2, -1.1, 0.2][k % 3] + sr.uniform(-0.3, 0.3), len * sr.uniform(0.62, 0.85), lerp(...P.leaf_rise_deg, u) + 14, own, 0.12);
        }
      }
      if (!bloomYear) continue;

      // The spikes: one at the top, and the others on stalks from the upper leaf nodes. The top one opens first.
      const ns = Math.max(1, Math.round(lr2(seed, i).uniform(...P.spikes) * (bloomYear === 1 ? 0.8 : 1)));
      for (let k = 0; k < ns; k++) {
        const r = makeRng(seed * 503 + i * 271 + k), f = k ? 1 - (k - 0.3 + r.uniform(0, 0.5)) * P.spike_step : 1, a = yaw + 0.8 + k * 2.4 + r.uniform(-0.4, 0.4), o = yawDir(a), y = x - (k ? k * P.spike_lag + r.uniform(0, 0.08) : 0), swell = old ? 1 : ease(ramp(-0.75, 0.05, y));
        if (swell < 0.06 || f > g + 0.02) continue;
        const from = line(f), stalk = r.uniform(...P.stalk_in) * lerp(0.25, 1, swell), L = P.spike_length_in * (k ? r.uniform(0.6, 0.95) : r.uniform(0.9, 1.15)) * lerp(0.35, 1, old ? 1 : ramp(-0.6, 0.6, y)), out1 = k ? r.uniform(0.3, 0.62) : r.uniform(0, 0.2);
        const d0 = V(o.x * out1, 1, o.z * out1).normalize(), foot = from.clone().addScaledVector(d0, stalk), d = d0.clone().addScaledVector(UP, 0.7).normalize(), end = foot.clone().addScaledVector(d, L * 0.96), cs = color(0.9);
        if (wear * S.spike_loss + decay * 0.7 > r.next()) continue; // Some spikes break off in winter.
        tube(stems, [from, foot, end], [w * 0.5, w * 0.45, w * 0.3], [cs, cs, cs], 3);
        const rings = Math.round(P.whorls * lerp(0.7, 1, L / P.spike_length_in / 1.15)), e1 = V(1, 0, 0).addScaledVector(d, -d.x).normalize(), e2 = V(0, 0, 0).crossVectors(d, e1);
        for (let n = 0; n < rings; n++) for (let m = 0; m < P.whorl; m++) {
          const fr = makeRng(seed * 811 + i * 977 + k * 311 + n * 17 + m), u = (n + 0.35 + fr.uniform(-0.25, 0.25)) / rings, b = (m + (n % 2) / 2 + fr.uniform(-0.2, 0.2)) * (TAU / P.whorl), way = V(0, 0, 0).addScaledVector(e1, Math.cos(b)).addScaledVector(e2, Math.sin(b)), at = foot.clone().addScaledVector(d, L * Math.pow(u, 0.92)).addScaledVector(way, w * 0.3), z = y - u * P.open_span - fr.uniform(0, 0.06), life = P.flower_life * fr.uniform(0.85, 1.15), t = fr.uniform(0.9, 1.08), size = fr.uniform(0.88, 1.12) * lerp(1, 0.72, u * u);
          const open = ramp(-0.12, 0.04, z), fade = old ? 1 : Math.max(ramp(life, life + 0.14, z), browned), spindle = (up, len, wide, mid, c0, c1, c2, col, bow = 0) => { const v = way.clone().multiplyScalar(Math.cos(up)).addScaledVector(d, Math.sin(up)); horn(flowers, at, at.clone().addScaledVector(v, len * mid), at.clone().addScaledVector(v, len).addScaledVector(d, len * bow), wide / 2, b, c0, c1, c2, col); };
          if (fade < 1) { // A green bud that points up, then a cream horn that points out, then a wilted brown one that hangs.
            const c = scaled(mix(mix(rgb(P.bud_color), cream, open), rgb(S.faded_flower_color), fade), t), len = P.flower_in * size * lerp(lerp(0.3, 0.5, swell), 1, open) * lerp(1, 0.7, fade);
            spindle(lerp(lerp(1.15, lerp(...P.flower_rise, u), open), -0.7, fade), len, P.flower_width_in * size * lerp(0.75, 1, open) * lerp(1, 0.6, fade), 0.6, scaled(c, 0.8), c, c, HORN, P.flower_bow * open * (1 - fade));
            if (open > 0.9 && fade < 0.1 && u < 0.6) marks.push({ p: at, score: at.z + at.x * 0.5 + at.y * 0.4 + (k ? 0 : 6) });
          } else { // The pods: green, then dark brown. They stand close to the spike.
            const grow = old ? 1 : ramp(life + 0.1, life + 0.5, z), ripe = old ? 1 : Math.max(browned, ramp(life + P.pod_ripens[0], life + P.pod_ripens[1], z)), c = scaled(mix(mix(rgb(P.pod_color), mix(rgb(S.ripe_pod_color), rgb(S.ripe_pod_color_2), fr.next()), ripe), rgb(S.old_pod_color), wear), t);
            if (fr.next() < S.pod_loss * wear) continue;
            spindle(fr.uniform(...P.pod_rise), P.pod_in * size * lerp(0.4, 1, grow), P.pod_width_in * size * lerp(0.5, 1, grow), 0.45, scaled(c, 0.75), c, scaled(c, 1.25), PLAIN);
            if (ripe > 0.5 && n === 3) marks.push({ p: at, score: at.z });
          }
        }
      }
    }
  }
  if (st.leafGrow > 0) year(st.bloomYear, step05(st.maturity), !!st.dead);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) year(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  const root = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), flowers.mesh(looks.flowerMat)]) if (mesh) root.add(mesh);
  // The first head is the best open spike at the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.score - a.score).map((m) => m.p) };
}
const lr2 = (seed, i) => makeRng(seed * 601 + i);
