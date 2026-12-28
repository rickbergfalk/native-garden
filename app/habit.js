// How a plant's stems stand among its neighbors. Alone, more stems lean and flop outward; close neighbors hold them up.
// This is an estimate. It changes only the lean values of a look file, so each model draws its own stems, and
// it uses the same random numbers: the same stems of a plant stand or flop each time.
//   support: 0 alone, 1 with close neighbors all around (see supportOf in footprint.js). 0.5: the look file as it is, which
//   the plant guide shows. A look file can name its own values for a plant that stands alone or held ("alone": { key: value },
//   "held": { key: value }), also for keys that are not in the lists below. "habit": "fixed" is for a mat, a shrub or a vine.
const LEAN = /^(?:(?:stem|edge|far|culm|shoot|lazy_stem|tiller|stalk)_lean(?:_deg)?|lean|lean_deg|lean_out|flop|flop_deg|reach_share)$/;
const SHARE = /^(?:far_lean_share|far_lean_chance|flop_share|lazy_stem_chance|wide_stem_chance)$/;
const ALONE = { lean: 1.35, share: 1.6 }, HELD = { lean: 0.5, share: 0.35 };
const MOST_DEG = 80;
export const STEPS = 4; // the support has this many steps, so that a small change redraws nothing

const cache = new WeakMap(); // look -> its forms, one for each step
export function stepOf(support) { return Math.round(support * STEPS); }

export function habitOf(P, step) {
  if (step === STEPS / 2 || P.habit === 'fixed' || P.season.age_limit) return P; // a tree stands by itself
  if (!cache.has(P)) cache.set(P, new Map());
  const forms = cache.get(P);
  if (!forms.has(step)) forms.set(step, make(P, step / STEPS));
  return forms.get(step);
}

function make(P, support) {
  const alone = support < 0.5, t = Math.abs(support - 0.5) * 2, to = alone ? ALONE : HELD, out = { ...P };
  const each = (v, f) => (Array.isArray(v) ? v.map(f) : f(v));
  for (const [key, v] of Object.entries(P)) {
    const end = (alone ? P.alone : P.held)?.[key];
    if (end != null) {
      const go = (x, to) => (Array.isArray(x) ? x.map((y, i) => go(y, to[i])) : x + (to - x) * t);
      out[key] = go(v, end);
    } else if (LEAN.test(key)) out[key] = each(v, (x) => { const y = x * (1 + (to.lean - 1) * t); return key.endsWith('_deg') && Math.abs(x) <= MOST_DEG ? Math.max(-MOST_DEG, Math.min(MOST_DEG, y)) : y; });
    else if (SHARE.test(key)) out[key] = Math.min(1, v * (1 + (to.share - 1) * t));
  }
  return out;
}
