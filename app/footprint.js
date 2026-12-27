// How much ground and light a plant takes, and what its neighbors do to it. Pure functions, no three.js.
//
// footprints.json has the sizes of each species. app/measure.sh measures them on the models, straight from above, so they are
// as good as the models: the height and the width come from the plant's data file, the rest is an estimate.
// One row for each age in AGES: [height, ground, base, base cover, foliage, foliage cover]. All sizes are radii in inches (the height is not a radius).
//   ground: the plant at the soil. Nothing else can come up there.
//   base: the leaves in the lowest 6 inches, and which share (0..1) of that round they cover. They keep the soil closed.
//   foliage: the whole plant from above, and its cover. It shades the soil, but light comes in from the side below tall leaves.
export const AGES = [1, 2, 3, 5, 8];
const KEYS = ['high', 'ground', 'base', 'baseCover', 'wide', 'cover'];
const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const smooth = (a, b, t) => { const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };

// The size of a plant at an age. vigor (0..1): a crowded plant is smaller (see growth.js).
export function sizeAt(rows, age, vigor = 1) {
  let i = 0;
  while (i < AGES.length - 2 && age > AGES[i + 1]) i++;
  const t = clamp01((age - AGES[i]) / (AGES[i + 1] - AGES[i])), k = 0.4 + 0.6 * vigor;
  return Object.fromEntries(KEYS.map((key, j) => [key, (rows[i][j] + (rows[i + 1][j] - rows[i][j]) * t) * (key.endsWith('over') ? 1 : k)]));
}

const HIGH_SHADE = 0.5; // how much of the light the leaves above the base keep from the soil
const inside = (d, r) => 1 - smooth(r * 0.75, r * 1.25, d); // a plant has a soft edge
// How much light (0..1) a plant leaves on the soil at a distance from its middle.
export const lightAt = (s, d) => (1 - s.baseCover * inside(d, s.base)) * (1 - HIGH_SHADE * s.cover * inside(d, s.wide));

// Which share of a round with radius a lies under a round with radius b, at distance d.
export function overlap(a, b, d) {
  if (d >= a + b || !a) return 0;
  if (d <= Math.abs(a - b)) return Math.min(1, (b * b) / (a * a));
  const p = Math.acos((d * d + a * a - b * b) / (2 * d * a)), q = Math.acos((d * d + b * b - a * a) / (2 * d * b));
  return (a * a * (p - Math.sin(2 * p) / 2) + b * b * (q - Math.sin(2 * q) / 2)) / (Math.PI * a * a);
}

// How well the neighbors hold up a plant's stems: 0 alone, 1 with close neighbors all around (an estimate).
// A neighbor helps when the two plants touch and it is at least half as tall. others: [{ size, x, z }] near the plant.
const SIDES = 6;
export function supportOf(size, others) {
  const held = new Array(SIDES).fill(0);
  for (const o of others) {
    const d = Math.hypot(o.x, o.z), gap = d - size.wide - o.size.wide;
    const help = (1 - smooth(-2, 6, gap)) * smooth(0.25, 0.6, o.size.high / size.high) * smooth(0.2, 0.6, o.size.cover);
    if (!help) continue;
    // A wide or close neighbor holds more than one side.
    const way = Math.atan2(o.z, o.x), half = Math.atan2(o.size.wide, d) + Math.PI / SIDES;
    for (let i = 0; i < SIDES; i++) {
      const off = Math.abs(Math.atan2(Math.sin(way - (i / SIDES) * 2 * Math.PI), Math.cos(way - (i / SIDES) * 2 * Math.PI)));
      if (off < half) held[i] = Math.max(held[i], help);
    }
  }
  return held.reduce((a, b) => a + b, 0) / SIDES;
}

// How a plant reaches for the light among taller neighbors (an estimate): it leans to the open side and grows a little taller and thinner.
// Returns { x, z, tall, thin }. x, z: how far the plant leans, as a share of the height. All around in the shade, it leans nowhere and only gets taller.
const LEAN = 0.2, TALLER = 0.12;
export function reachOf(size, others) {
  let x = 0, z = 0, shade = 0;
  for (const o of others) {
    const d = Math.hypot(o.x, o.z), dark = smooth(1, 1.6, o.size.high / size.high) * overlap(size.wide, o.size.wide, d) * o.size.cover;
    if (!dark) continue;
    shade += dark;
    if (d) { x -= (dark * o.x) / d; z -= (dark * o.z) / d; }
  }
  const far = Math.hypot(x, z), lean = far ? (LEAN * smooth(0, 0.8, far)) / far : 0, more = TALLER * smooth(0.1, 1, shade), step = (v) => Math.round(v * 50) / 50 || 0;
  return { x: step(x * lean), z: step(z * lean), tall: 1 + step(more), thin: 1 - step(more / 2) };
}
