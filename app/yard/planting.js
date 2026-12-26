// The random fill: plant positions for a bed that lists species but no positions.
import { makeRng } from '../parts.js';
import { poissonMixed } from '../layout.js';
import { wellInside } from '../shape.js';

const FT = 12;

// A species' own garden spacing, inches: the middle of the spacing_in range in its data file.
export function spacingOf(plant, fallback = 18) {
  const v = plant.spacing_in?.value;
  return v ? (v.min + v.max) / 2 : fallback;
}

// Fill a bed (see shape.js) with the species in ids. Two plants are at least the
// mean of their two spacings apart. dataOf(id) gives a species' data file. Each plant gets its own
// seed: seedBase + its place in the list. `standing` is plants that are already there, as { plant, x, z }
// in inches; the fill keeps clear of them. Returns [{ plant, x, z, seed, yaw }], in inches.
export function fillBed(bed, ids, dataOf, { seed, seedBase, margin = 6, fallback = 18, standing = [] }) {
  const w = (bed.x1_ft - bed.x0_ft) * FT - 2 * margin, d = (bed.z1_ft - bed.z0_ft) * FT - 2 * margin;
  if (w <= 0 || d <= 0 || !ids.length) return [];
  const rng = makeRng(seed);
  const kinds = ids.map((id) => ({ spacing: spacingOf(dataOf(id), fallback) }));
  const fixed = standing.map((p) => ({ x: p.x - bed.x0_ft * FT - margin, y: p.z - bed.z0_ft * FT - margin, spacing: spacingOf(dataOf(p.plant), fallback) }));
  const isInside = (x, y) => wellInside(bed, bed.x0_ft + (margin + x) / FT, bed.z0_ft + (margin + y) / FT, margin / FT);
  return poissonMixed(rng, w, d, kinds, 200, fixed, isInside).map(({ x, y, kind }, i) => ({
    plant: ids[kind], x: bed.x0_ft * FT + margin + x, z: bed.z0_ft * FT + margin + y, seed: seedBase + i, yaw: rng.next() * Math.PI * 2,
  }));
}

// All beds of a yard file, filled at random. A bed lists its species in "plants"; otherwise it uses planting.plant.
export function fillYard(Y, dataOf) {
  const p = Y.planting;
  return Y.beds.flatMap((bed, i) => fillBed(bed, bed.plants || [p.plant], dataOf,
    { seed: p.seed * 7919 + i, seedBase: (p.seed * 100 + i) * 1000, margin: p.margin_in, fallback: p.fallback_spacing_in }));
}
