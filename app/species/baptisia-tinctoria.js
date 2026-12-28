// Baptisia tinctoria (yellow wild indigo): a round, bushy plant like a small shrub. In spring bare, dark stalks come up, and
// then small, blue-green leaves of three round leaflets open. In summer small, loose clusters of yellow pea flowers stand at the
// ends of all the branches. Small, round pods turn blue-black, and then the whole plant turns black. Early in the winter the dead
// plant breaks off at the ground, lies on its side and rolls away. Only short stubs are left.
// The module exports sharedLooks(P, seed) and buildPlant(P, plant, seed, looks, state), like the other species.
//
// The branches come from ../branching.js. One strip of 4 triangles shows a leafy twig with several leaves (../compound.js). A
// flower is a folded card of 4 triangles and a solid spindle of 6 (../corolla.js), and a pod is a spindle of 6.

import * as THREE from 'three';
import { makeRng, bell, rad, stemMaterial, lerp } from '../parts.js';
import { stemCount } from '../season.js';
import { branchedStem, leafStage } from '../branching.js';
import { trefoilTexture } from '../compound.js';
import { BLOOM, GOLDEN, TAU, UP, V, builder, ease, flowerClock, leaf, leafMaterial, mix, ramp, rgb, scaled, step05, tube, yawDir } from '../daisy.js';
import { PLAIN, corollaMaterial, corollaTube, tone } from '../corolla.js';

const BANNER = 0, KEEL = 1;
const PAINT = [
  (g, w, h) => { // The round petal that stands at the back, with a notch at its top (y = h).
    g.fillStyle = tone(0.94); g.beginPath(); g.moveTo(w * 0.5, 0); g.bezierCurveTo(-w * 0.12, h * 0.25, w * 0.02, h * 1.1, w * 0.5, h * 0.9); g.bezierCurveTo(w * 0.98, h * 1.1, w * 1.12, h * 0.25, w * 0.5, 0); g.fill();
    g.strokeStyle = tone(0.76); g.lineWidth = 4; g.beginPath(); g.moveTo(w * 0.5, 0); g.lineTo(w * 0.5, h * 0.8); g.stroke();
  },
  (g, w, h) => { // The two wings and the keel, all the way round: a dark line where two petals meet, and a shaded foot.
    const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, tone(0.78)); f.addColorStop(0.4, tone(1)); f.addColorStop(1, tone(1, 0.15));
    g.fillStyle = f; g.fillRect(0, 0, w, h);
    g.fillStyle = tone(0.78); for (let i = 0; i < 3; i++) g.fillRect(((i + 0.5) * w) / 3 - 2, h * 0.12, 4, h * 0.7);
  },
];

// Materials that every plant of this species shares, at every stage.
export const sharedLooks = (P) => ({ leafMat: leafMaterial(P, trefoilTexture(P)), flowerMat: corollaMaterial(P, PAINT) });
const WHOLE = () => 1; // The texture makes the outline.

// The banner: 4 triangles, folded along its middle, with both halves leaning forward (along `way`).
function banner(b, at, s, back, way, F, [c0, c1]) {
  const first = b.count(), col = BANNER / 4;
  for (const [v, up, c] of [[0, 0, c0], [1, 0.86, c1]]) for (const o of [-1, 0, 1]) {
    const x = o * F * 0.46, y = up * F, z = F * ((o ? 0.2 : -0.04) - 0.1 * v), n = V(way.x * 0.7 - s.x * o * 0.5, way.y * 0.7 + 0.7, way.z * 0.7 - s.z * o * 0.5).normalize();
    b.vert(at.x + s.x * x + back.x * y + way.x * z, at.y + s.y * x + back.y * y + way.y * z, at.z + s.z * x + back.z * y + way.z * z, n.x, n.y, n.z, c, col + 0.012 + ((o + 1) / 2) * 0.226, 0.012 + v * 0.976);
  }
  b.rows(first, 2, 3);
}

// Builds one plant. state is from plantState() in season.js; omit it for a plant in full bloom.
// Each part draws from its own random sequence, so a plant keeps the same shape at every stage.
export function buildPlant(P, plant, seed, looks = null, state = BLOOM) {
  const S = P.season, st = state;
  looks = looks || sharedLooks(P);
  const { min: lo, max: hi } = plant.height_in.value, spread = plant.spread_in.value, prng = makeRng(seed * 31 + 5);
  const H = bell(prng, lerp(lo, hi, P.height_range[0]), lerp(lo, hi, P.height_range[1])), R = bell(prng, lerp(spread.min, spread.max, P.spread_range[0]), lerp(spread.min, spread.max, P.spread_range[1])) / 2, lush = prng.next(), turned = prng.uniform(0, TAU);
  const greenC = mix(rgb(P.leaf_color), rgb(P.leaf_color_2), lush), yellow = mix(rgb(P.flower_colors[0]), rgb(P.flower_colors[1]), prng.next()), clock = flowerClock(st);
  const leaves = builder(4000), stems = builder(5000), flowers = builder(6000), stubs = builder(200), marks = [];
  // Each plant breaks off at its own time in the winter. Next it lies on its side, and then the wind takes it away.
  const breaks = prng.next() < 0.5 ? S.breaks_off[0] : S.breaks_off[1], wild = st.winterForm === 'collapsed' && (st.dead || st.oldLeaves), down = wild && st.winter >= breaks, away = down && (st.winter >= breaks + S.lies_for || !!st.leafGrow);

  function clump(bloomYear, maturity, old, decay = 0) {
    const wear = old ? st.winter : 0, how = { old, decay, wear }, n = bloomYear ? stemCount(S.first_bloom_stems, P.stems, bloomYear, P.stem_years) : S.seedling_shoots, size = bloomYear ? lerp(S.first_bloom_size, 1, Math.min(1, (bloomYear - 1) / 2)) : S.young_size * maturity;
    for (let i = 0; i < n; i++) {
      const rng = makeRng(seed * 101 + i), f = Math.sqrt((i + 0.2) / P.stems), phi = turned + i * GOLDEN + rng.uniform(-0.3, 0.3), falls = rng.next(), shade = rng.uniform(0.92, 1.08), lag = i ? rng.uniform(...P.stem_lag) : 0, high = rng.uniform(P.stem_height_share, 1) * (1 - P.edge_drop * f * f), tall = H * high * (bloomYear ? lerp(0.55, 1, size) : lerp(S.young_height, 0.75, maturity));
      if (decay > 0.1 + 0.6 * falls) continue; // The old stems break off one by one.
      // The bare stalks come up first. The branches and the leaves follow.
      const g = old ? 1 : ease(ramp(0, 0.6, st.leafGrow)) * (bloomYear ? lerp(S.spring_height, 1, ease(ramp(0, 0.7, st.stemGrow))) : 1), opened = old ? 1 : ramp(0.3, 0.95, st.leafGrow), dry = old ? 1 : ramp(0.45, 1, st.fall);
      if (g < 0.03) continue;
      if (old && down) {
        const at = V(Math.cos(phi) * R * P.crown_share * f, 0, Math.sin(phi) * R * P.crown_share * f), c = scaled(rgb(S.old_stem_color), shade);
        tube(stubs, [at, at.clone().addScaledVector(yawDir(phi), 0.4).setY(lerp(...S.stub_in, falls))], [P.stem_width_in / 2, P.stem_width_in / 2], [c, c], 3);
        if (away) continue;
      }
      const alive = mix(rgb(S.shoot_color), rgb(P.stem_color), opened), base = scaled(mix(mix(alive, rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear), shade), top = scaled(mix(mix(mix(rgb(S.shoot_color), rgb(P.twig_color), opened), rgb(S.dead_stem_color), dry), rgb(S.old_stem_color), wear), shade), color = (u) => mix(base, top, u);
      branchedStem({ P, stems, seed, id: i, base: V(Math.cos(phi) * R * P.crown_share * f, 0, Math.sin(phi) * R * P.crown_share * f), height: tall, yaw: phi, leanDeg: rng.uniform(...P.stem_lean_deg) + f * P.edge_lean_deg * (R / H) + (dry * 0.2 + wear * 0.8) * falls * S.old_stem_lean_deg, grown: g, x: old ? 9 : clock - lag, size: lerp(0.45, 1, size), color,
        leaf(id, at, leafYaw, u, own0, level) {
          const lr = makeRng(seed * 919 + id * 3), own = own0 * opened, len0 = lr.uniform(...P.leaf_length_in) * (level ? 1 : lerp(1.1, 0.9, u)), rise = lr.uniform(...P.leaf_rise_deg), bend = lr.uniform(...P.leaf_bend_deg), roll = lr.uniform(-0.7, 0.7), swing = lr.uniform(-0.3, 0.3), t = lr.uniform(0.82, 1.14), { turn, brown, curl, when, gone } = leafStage(lr, st, S, how);
          if (gone || own < 0.05) return;
          const len = len0 * lerp(0.35, 1, own) * lerp(1, 0.75, brown), inner = lerp(P.inner_shade, 1, level ? 1 : u), c = scaled(mix(mix(mix(greenC, rgb(P.young_leaf_color), 0.75 * (1 - own) + 0.25 * (1 - ramp(-1, -0.2, clock)) + (level === 2 ? 0.1 : 0)), rgb(S.fall_leaf_color), turn * 0.7 * when), mix(rgb(S.dead_leaf_color), rgb(S.old_stem_color), wear * 0.7), brown), t * inner);
          leaf(leaves, P, P.leaf_rows, WHOLE, at, leafYaw, len, len * P.leaf_width_share * lerp(0.6, 1, own) * lerp(1, 0.6, brown), lerp(lerp(80, rise, own), rise - 35 * curl, brown), lerp(bend * own, 30, brown), roll, swing, scaled(c, 0.82), scaled(c, 1.08));
        },
        // Each branch and twig ends in a short, loose cluster of flowers.
        tip(id, end, dir, outward, x, level, gr) {
          if (!bloomYear || level === 0) return;
          const r0 = makeRng(seed * 601 + id), lose = r0.next(), stands = r0.next(), bare = r0.next(), swell = old ? 1 : ease(ramp(-0.6, -0.05, x));
          if (bare > P.cluster_share || swell < 0.1 || lose < decay * 0.8 || stands < wear * S.cluster_loss) return;
          const m = Math.round(r0.uniform(...P.flowers)), L = r0.uniform(...P.cluster_in) * lerp(0.4, 1, swell), d = dir.clone().addScaledVector(UP, P.cluster_up).normalize(), tipP = end.clone().addScaledVector(d, L), cs = mix(color(1), rgb(S.dead_stem_color), old ? 0 : ramp(1.5, 2.6, x));
          tube(stems, [end, tipP], [P.stalk_width_in / 2, P.stalk_width_in / 3], [cs, cs], 3);
          const e1 = V(0, 0, 0).crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), e2 = V(0, 0, 0).crossVectors(d, e1);
          for (let j = 0; j < m; j++) {
            const fr = makeRng(seed * 499 + id * 13 + j), u = (j + fr.uniform(0.2, 0.8)) / m, a = j * GOLDEN + fr.uniform(-0.4, 0.4), way = V(0, 0, 0).addScaledVector(e1, Math.cos(a)).addScaledVector(e2, Math.sin(a)).addScaledVector(UP, 0.25).normalize(), y = x - u * P.open_span - fr.uniform(0, 0.08), life = P.flower_life * fr.uniform(0.85, 1.15), k = fr.uniform(0.85, 1.14), t = fr.uniform(0.92, 1.06), at = end.clone().addScaledVector(d, L * lerp(0.15, 1, u)).addScaledVector(way, 0.22 * swell), sets = fr.next(), open = ramp(-0.12, 0.03, y), fade = old ? 1 : ramp(life, life + 0.12, y);
            if (fade < 1) {
              const c = scaled(mix(mix(rgb(P.bud_color), yellow, open), rgb(S.faded_flower_color), fade), t), F = P.flower_in * k * lerp(1, 0.6, fade);
              if (open < 0.4) { corollaTube(flowers, at, way, [[0, 0, scaled(c, 0.8)], [F * 0.3 * swell, F * 0.17, c], [F * 0.62 * swell, 0, c]], 3, PLAIN, a); continue; }
              const s = V(-way.z, 0, way.x).normalize(), back = V(0, 0, 0).crossVectors(s, way).normalize(); // back: up, across the flower.
              if (back.y < 0) back.negate();
              // The banner stands at the back and folds along its middle. The wings and the keel are one plump, solid body
              // that points out, so the flower keeps its shape from every side.
              banner(flowers, at, s, back, way, F * lerp(0.6, 1, open), [scaled(c, 0.86), c]);
              corollaTube(flowers, at, way.clone().addScaledVector(back, fr.uniform(-0.3, 0.05)).normalize(), [[0, 0, scaled(c, 0.8)], [F * 0.6, F * 0.29, c], [F * 0.98, 0, scaled(c, 1.06)]], 3, KEEL, Math.PI / 6);
              if (level && open > 0.9 && fade < 0.1) marks.push({ p: at, score: at.z + at.y * 0.4 + at.x * 0.3 });
            } else if (sets < P.pod_share && fr.next() > S.pod_loss * wear) {
              const grow = old ? 1 : ramp(life + 0.05, life + 0.6, y), ripe = old ? 1 : Math.max(dry, ramp(life + P.pod_ripens[0], life + P.pod_ripens[1], y)), c = scaled(mix(mix(rgb(P.pod_color), rgb(S.ripe_pod_color), ripe), rgb(S.old_pod_color), wear), t), L1 = P.pod_in * k * lerp(0.4, 1, grow), d1 = way.clone().multiplyScalar(0.8).addScaledVector(d, 0.6).normalize();
              corollaTube(flowers, at, d1, [[0, 0, scaled(c, 0.75)], [L1 * 0.5, P.pod_width_in / 2 * k * lerp(0.4, 1, grow), c], [L1, 0, scaled(c, 1.2)]], 4, PLAIN, a);
              if (ripe > 0.6) marks.push({ p: at, score: at.z });
            }
          }
        } });
    }
  }
  if (st.leafGrow > 0) clump(st.bloomYear, step05(st.maturity), !!st.dead);
  if ((st.dead && !st.leafGrow) || st.oldStems || st.oldLeaves) clump(st.oldBloomYear, step05(st.lastMaturity), true, st.oldDecay);

  const root = new THREE.Group(), top = new THREE.Group();
  for (const mesh of [stems.mesh(stemMaterial), leaves.mesh(looks.leafMat), flowers.mesh(looks.flowerMat)]) if (mesh) (down && !st.leafGrow ? top : root).add(mesh);
  if (top.children.length) { // The broken plant lies on its side, on the ends of its branches.
    top.quaternion.setFromAxisAngle(V(Math.cos(turned), 0, Math.sin(turned)), rad(S.lies_deg));
    top.position.y = -new THREE.Box3().setFromObject(top, true).min.y;
    root.add(top);
  }
  const left = stubs.mesh(stemMaterial);
  if (left) root.add(left);
  // The first head is the best open flower at the front, for the close camera of plant.html.
  return { root, heads: marks.sort((a, b) => b.score - a.score).map((m) => m.p) };
}
