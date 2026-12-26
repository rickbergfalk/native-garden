// A plume: very many tiny flower heads along a curved branch, mostly on its upper side, for symphyotrichum-ericoides.js
// and solidago-nemoralis.js. One card of 4 triangles shows a painted group of P.flower_cluster heads, so a plume of
// about 50 heads costs 24 to 32 triangles. The cards and the material come from species/symphyotrichum-oblongifolium.js,
// and the look file sets the colors. Units are inches; +Y is up.
//
// Look values (P): flower_cluster, cluster_head_share (the size of one painted head in its picture), cluster_in (the width
// of a card), plume_wrap_deg (how far around the branch the cards go: 180 is all around), plume_depth_in (how far they
// stand off the branch), flower_life, plume_lag [from, to] (how much later a card opens), cluster_bud_size.

import { makeRng, rad, lerp } from './parts.js';
import { UP, V, mix, ramp, rgb, scaled } from './daisy.js';
import { BUD, DAISY, FLUFF, OLD, head as card } from './species/symphyotrichum-oblongifolium.js';

// at(q): the point at a share q of the branch. grown: how much of it shows. x: the flower clock less this branch's lag.
// petal: the color of the rays. how: { old, wear, decay }: a dead plume, the winter's wear, and how far it has gone in spring.
// Returns the place of the card nearest to the camera of the close view.
export function plume(b, P, S, { seed, id, at, from = 0.2, count, grown = 1, x, size = 1, petal, how }) {
  const { old, wear, decay } = how;
  let best = null;
  for (let j = 0; j < count; j++) {
    const r = makeRng(seed * 499 + id * 37 + j), q = lerp(from, 1, (j + 0.7 + r.uniform(-0.25, 0.25)) / count), turn = r.uniform(-1, 1), lose = r.next(), lose2 = r.next(), k = r.uniform(0.84, 1.16) * size * lerp(1.08, 0.78, q), tone = r.uniform(0.93, 1.05), spin = r.uniform(0, 1.6), y = x - r.uniform(...P.plume_lag), life = P.flower_life * r.uniform(0.88, 1.12);
    if (q > grown || (old && lose < wear * S.winter_head_loss + decay * 0.9)) continue;
    const bud = ramp(-0.75, -0.1, y);
    if (bud <= 0) continue;
    const p = at(q), t = at(q).sub(at(Math.max(0, q - 0.06))).normalize(), up = UP.clone().addScaledVector(t, -t.y);
    if (up.lengthSq() < 0.05) up.set(1, 0, 0).addScaledVector(t, -t.x);
    up.normalize();
    const side = V(0, 0, 0).crossVectors(t, up), a = rad(P.plume_wrap_deg) * turn, n = up.multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).addScaledVector(t, j === count - 1 ? 1 : 0.2).normalize();
    const light = n.clone().multiplyScalar(0.5).addScaledVector(UP, 0.65).normalize(), open = ramp(-0.12, 0.06, y), fade = ramp(life, life + 0.25, y), fluff = old ? 1 : ramp(life + 0.6, life + 1.2, y);
    const R = (P.cluster_in / 2) * k;
    let col, c, Rn;
    if (open > 0.05 && fade < 0.9) {
      col = y > life * 0.6 ? OLD : DAISY; c = mix(petal, rgb(S.faded_ray_color), fade); Rn = R * lerp(0.7, 1, open) * lerp(1, 0.78, fade);
    } else if (fade < 0.9) { // Buds.
      col = BUD; c = mix(rgb(P.bud_color), rgb(P.bud_tip_color), ramp(-0.5, 0, y)); Rn = R * P.cluster_bud_size * lerp(0.4, 1, bud);
    } else if (fluff > 0.25 && !(old && lose2 < wear * S.fluff_loss)) {
      col = FLUFF; c = mix(rgb(S.fluff_color), rgb(S.old_fluff_color), wear); Rn = R * S.fluff_size * lerp(0.75, 1, fluff);
    } else { // Closed, spent heads, and later the empty bracts.
      col = BUD; c = mix(rgb(S.spent_color), rgb(S.old_head_color), old ? 1 : fluff); Rn = R * 0.72;
    }
    const o = p.clone().addScaledVector(n, P.plume_depth_in * k * (col === BUD ? 0.6 : 1));
    if (o.y < Rn * 0.5) o.y = Rn * 0.5;
    // The middle stands out, so a card is round from the side too. The inner side is a little darker.
    const shade = 1 - 0.18 * Math.abs(turn);
    card(b, o, n, light, Rn, Rn * 0.42, spin, col, scaled(c, tone), scaled(c, tone * shade));
    const score = o.z * 0.9 + o.x * 0.5 + o.y * 0.3;
    if (!best || score > best.score) best = { p: o, score };
  }
  return best;
}
