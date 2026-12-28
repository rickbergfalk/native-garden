// What a garden shows through the year: for each species and each third of a month, the share of
// its plants that bloom, have fall color, or carry seed heads. Pure functions, no three.js.
import { plantState } from './season.js';

const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
export const COLUMNS = MONTH_START.flatMap((d) => [d + 4, d + 14, d + 24]); // the middle day of each column

// plants: [{ plant, cal, born }] (born: the garden year of a seedling's first spring; default 1). age: the garden's year. Returns [{ plant, count, bloom: [36 shares], fall: [36], seed: [36] }], in order of first bloom.
export function yearOfColor(plants, age) {
  const groups = Map.groupBy(plants, (p) => p.plant);
  const rows = [...groups].map(([plant, list]) => {
    const states = COLUMNS.map((day) => list.map((p) => plantState(p.cal, day, age - (p.born ?? 1) + 1)));
    const share = (test) => states.map((all) => all.filter(test).length / list.length);
    return {
      plant, count: list.length,
      bloom: share((st) => !st.dead && st.head >= 2 && st.head < 4),
      fall: share((st) => !st.dead && !st.summerRest && st.fall > 0.25),
      seed: share((st) => st.head >= 4),
    };
  });
  const first = (r) => { const i = r.bloom.findIndex((v) => v > 0); return i < 0 ? 99 : i; };
  return rows.sort((a, b) => first(a) - first(b));
}

// Growing-season months (April to October) in which no plant blooms.
export function gaps(rows) {
  return [3, 4, 5, 6, 7, 8, 9].filter((m) => !rows.some((r) => [0, 1, 2].some((k) => r.bloom[m * 3 + k] > 0)));
}
