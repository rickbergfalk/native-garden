// The shape of a bed. Pure functions, no three.js and no page. All lengths are feet.
// A bed has its outer rectangle (x0_ft, x1_ft, z0_ft, z1_ft). A bed of another shape also has `points`:
// [x, z] for a corner, or [x, z, 1] for a round point, where the edge bends smoothly. The outer rectangle
// then follows from the points (see fitBed). Do not change a points array: replace it (see outlineOf).
const STEPS = 8; // straight pieces in one bent side
const r2 = (v) => Math.round(v * 100) / 100;

// The ready shapes, in a square from 0 to 1. The front (toward the viewer) is at z = 1.
const oval = Array.from({ length: 8 }, (_, i) => [0.5 + Math.cos((i * Math.PI) / 4) / 2, 0.5 + Math.sin((i * Math.PI) / 4) / 2, 1]);
const arc = [30, 60].map((a) => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180), 1]);
export const SHAPES = {
  rectangle: ['Rectangle', null],
  oval: ['Oval', oval],
  kidney: ['Kidney', [[0, 0.5, 1], [0.2, 0.06, 1], [0.5, 0, 1], [0.8, 0.06, 1], [1, 0.5, 1], [0.83, 0.95, 1], [0.5, 0.62, 1], [0.17, 0.95, 1]]],
  l: ['L-shape', [[0, 0], [1, 0], [1, 0.5], [0.5, 0.5], [0.5, 1], [0, 1]]],
  corner: ['Corner', [[0, 0], [1, 0], ...arc, [0, 1]]],
};

// The points of a bed. A rectangle has its four corners.
export const pointsOf = (b) => b.points ?? [[b.x0_ft, b.z0_ft], [b.x1_ft, b.z0_ft], [b.x1_ft, b.z1_ft], [b.x0_ft, b.z1_ft]];

// One side, from point i to the next one: f(t) gives [x, z] for t from 0 to 1.
function side(points, i) {
  const n = points.length, at = (k) => points[(k + n) % n], a = at(i), b = at(i + 1);
  const dx = b[0] - a[0], dz = b[1] - a[1], long = Math.hypot(dx, dz);
  const straight = (t) => [a[0] + dx * t, a[1] + dz * t];
  if ((!a[2] && !b[2]) || !long) return { straight: true, f: straight };
  // At a round point, the edge runs parallel to the line between its two neighbors.
  const slope = (k) => { const p = at(k - 1), q = at(k + 1), d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [((q[0] - p[0]) / d) * long, ((q[1] - p[1]) / d) * long]; };
  // At a corner next to a round point, the side is a part of a circle.
  const mirror = ([x, z]) => { const s = (2 * (x * dx + z * dz)) / long ** 2; return [s * dx - x, s * dz - z]; };
  let u = a[2] && slope(i), v = b[2] && slope(i + 1);
  u ||= mirror(v); v ||= mirror(u);
  return { straight: false, f: (t) => { const h1 = t * (1 - t) ** 2, h2 = t * t * (t - 1), s = t * t * (3 - 2 * t); return [0, 1].map((k) => a[k] + (b[k] - a[k]) * s + u[k] * h1 + v[k] * h2); } };
}
export const middleOfSide = (points, i) => side(points, i).f(0.5);

// The edge of a bed as straight pieces: [[x, z], ...].
const known = new WeakMap();
export function outlineOf(b) {
  const points = pointsOf(b);
  if (!known.has(points)) known.set(points, points.flatMap((_, i) => { const s = side(points, i); return s.straight ? [s.f(0)] : Array.from({ length: STEPS }, (__, k) => s.f(k / STEPS)); }));
  return known.get(points);
}

const pieces = (o) => o.map((p, i) => [p, o[(i + 1) % o.length]]);
export function inside(outline, x, z) {
  let yes = false;
  for (const [a, b] of pieces(outline)) if (a[1] > z !== b[1] > z && x < a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) yes = !yes;
  return yes;
}
export function toEdge(outline, x, z) {
  return Math.min(...pieces(outline).map(([a, b]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
  }));
}

export const inBed = (b, x, z) => x >= b.x0_ft && x <= b.x1_ft && z >= b.z0_ft && z <= b.z1_ft && (!b.points || inside(outlineOf(b), x, z));
// For a plant: in the bed, and at least `margin` feet from its edge. (The outer rectangle is the caller's part.)
export const wellInside = (b, x, z, margin) => !b.points || (inside(outlineOf(b), x, z) && toEdge(outlineOf(b), x, z) >= margin);
export const areaOf = (b) => Math.abs(pieces(outlineOf(b)).reduce((n, [p, q]) => n + p[0] * q[1] - q[0] * p[1], 0)) / 2;

// The middle of the widest part of the bed, and the width there: the room for one plant. From a grid of spots.
export function heartOf(b) {
  const w = b.x1_ft - b.x0_ft, d = b.z1_ft - b.z0_ft, N = 25;
  let best = { x: b.x0_ft + w / 2, z: b.z0_ft + d / 2, room: b.points ? 0 : Math.min(w, d) };
  if (!b.points) return best;
  const o = outlineOf(b), middle = best;
  const far = (x, z) => Math.hypot(x - middle.x, z - middle.z);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = b.x0_ft + ((i + 0.5) / N) * w, z = b.z0_ft + ((j + 0.5) / N) * d;
    if (!inside(o, x, z)) continue;
    const room = toEdge(o, x, z) * 2, more = room - best.room;
    if (more > 0.01 || (more > -0.01 && far(x, z) < far(best.x, best.z))) best = { x, z, room };
  }
  return best;
}
export const roomOf = (b) => heartOf(b).room;

// An edge that crosses itself has no clear inside.
export function crosses(outline) {
  const p = pieces(outline), n = p.length, turn = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue; // these two are neighbors
    const [a, b] = p[i], [c, d] = p[j];
    if (turn(a, b, c) !== turn(a, b, d) && turn(c, d, a) !== turn(c, d, b)) return true;
  }
  return false;
}

// The bed with other points, and the outer rectangle that follows from them. Null if that is no useful bed.
export function fitBed(b, points) {
  const out = { ...b, points: points.map(([x, z, round]) => (round ? [r2(x), r2(z), 1] : [r2(x), r2(z)])) }, o = outlineOf(out);
  const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]);
  Object.assign(out, { x0_ft: r2(Math.min(...xs)), x1_ft: r2(Math.max(...xs)), z0_ft: r2(Math.min(...zs)), z1_ft: r2(Math.max(...zs)) });
  return points.length < 3 || areaOf(out) < 1 || crosses(o) ? null : out;
}

// The bed with a ready shape in the same outer rectangle.
export function reshape(b, shape) {
  const { points, ...plain } = b, unit = SHAPES[shape][1];
  if (!unit) return plain;
  return resize(fitBed(plain, unit.map(([x, z, round]) => [b.x0_ft + x * (b.x1_ft - b.x0_ft), b.z0_ft + z * (b.z1_ft - b.z0_ft), round])), b);
}

// The bed stretched to an outer rectangle. A bend does not stretch exactly like its points, so this repeats a few times.
export function resize(b, { x0_ft, x1_ft, z0_ft, z1_ft }) {
  if (!b.points) return { ...b, x0_ft, x1_ft, z0_ft, z1_ft };
  let out = b;
  for (let i = 0; i < 5 && out; i++) {
    const from = out, sx = (x1_ft - x0_ft) / (from.x1_ft - from.x0_ft), sz = (z1_ft - z0_ft) / (from.z1_ft - from.z0_ft);
    out = fitBed(from, from.points.map(([x, z, round]) => [x0_ft + (x - from.x0_ft) * sx, z0_ft + (z - from.z0_ft) * sz, round]));
  }
  return out;
}

// A turn around the middle of the bed, clockwise on the plan. turnSpot turns one spot in the same way.
export function turnSpot(b, deg, x, z) {
  const cx = (b.x0_ft + b.x1_ft) / 2, cz = (b.z0_ft + b.z1_ft) / 2, a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [cx + (x - cx) * c - (z - cz) * s, cz + (x - cx) * s + (z - cz) * c];
}
export function turnBed(b, deg) {
  if (!b.points && deg % 90 === 0) {
    const [ax, az] = turnSpot(b, deg, b.x0_ft, b.z0_ft), [bx, bz] = turnSpot(b, deg, b.x1_ft, b.z1_ft);
    return { ...b, x0_ft: r2(Math.min(ax, bx)), x1_ft: r2(Math.max(ax, bx)), z0_ft: r2(Math.min(az, bz)), z1_ft: r2(Math.max(az, bz)) };
  }
  return fitBed(b, pointsOf(b).map(([x, z, round]) => [...turnSpot(b, deg, x, z), round]));
}

// The points of a bed from a line that a finger drew ([[x, z], ...]): the fewest round points that follow the line well.
// Null if the line has no clear inside.
const EVEN = 120, LEAST = 5, MOST = 16;
export function traced(line) {
  // The finger seldom stops where it began. So cut the line where its end comes nearest to its start.
  const n = line.length, part = Math.floor(n / 5);
  if (n < 8) return null;
  let cut = [0, n - 1], near = Infinity;
  for (let i = 0; i <= part; i++) for (let j = n - 1 - part; j < n; j++) {
    const d = Math.hypot(line[i][0] - line[j][0], line[i][1] - line[j][1]);
    if (d < near) { near = d; cut = [i, j]; }
  }
  let o = evenly(line.slice(cut[0], cut[1] + 1), EVEN);
  if (!o) return null;
  for (let k = 0; k < 4; k++) o = o.map((p, i) => [0, 1].map((a) => (o.at(i - 1)[a] + 2 * p[a] + o[(i + 1) % EVEN][a]) / 4)); // take the shake out
  const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]), size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  let best = null, off = Infinity;
  for (let count = LEAST; count <= MOST; count++) {
    for (let turn = 0; turn < 4; turn++) {
      const points = Array.from({ length: count }, (_, i) => [...o[Math.round(((i + turn / 4) * EVEN) / count) % EVEN], 1]), b = fitBed({}, points);
      if (!b) continue;
      const edge = outlineOf(b), far = Math.max(...o.map(([x, z]) => toEdge(edge, x, z)));
      if (far < off) { best = b.points; off = far; }
    }
    if (off < Math.max(0.15, size * 0.02)) break;
  }
  return best;
}
// A closed line as `count` spots at equal distances.
function evenly(line, count) {
  const p = pieces(line), long = p.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1])), all = long.reduce((x, y) => x + y, 0);
  if (!all) return null;
  let i = 0, before = 0;
  return Array.from({ length: count }, (_, k) => {
    const at = (k / count) * all;
    while (i < p.length - 1 && before + long[i] < at) before += long[i++];
    const t = long[i] ? (at - before) / long[i] : 0, [a, b] = p[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });
}
