// The things in a garden that are not plants: ground (paving, a deck), fences, buildings and general trees.
// Pure functions, no three.js and no page. The pictures are in yard/things.js. All lengths are feet.
//
// Each thing has a `kind` (see KINDS). The other fields follow from the kind's group:
//   ground:   the fields of a bed (x0_ft, x1_ft, z0_ft, z1_ft, and `points` for another shape; see shape.js)
//   fence:    from: [x, z], to: [x, z], height_ft, style, color
//   building: x_ft, z_ft (its middle), width_ft, depth_ft, height_ft (of the walls), turn_deg (clockwise on the plan;
//             at 0 its front is at the bottom of the plan), and the choices in BUILDING. A porch has only `covered` and
//             `roof_color`; its height_ft is the space under its roof. A garage, and a house with `garage`, can have
//             door_ft (the middle of the garage door, from the middle of the front) and door_width_ft; see doorOf. A porch and a garage join a house (see `joined`).
//   tree:     x_ft, z_ft, height_ft, width_ft (of the crown)
import { inBed, fitBed, outlineOf, turnBed } from './shape.js';

const r2 = (v) => Math.round(v * 100) / 100;

export const KINDS = {
  house: ['House', 'building'], garage: ['Garage', 'building'], porch: ['Porch', 'building'], shed: ['Shed', 'building'], fence: ['Fence', 'fence'], tree: ['Shade tree', 'tree'], evergreen: ['Evergreen tree', 'tree'],
  concrete: ['Concrete', 'ground'], asphalt: ['Asphalt', 'ground'], gravel: ['Gravel', 'ground'], pavers: ['Pavers', 'ground'], brick: ['Brick', 'ground'], deck: ['Wood deck', 'ground'],
};
export const nameOf = (t) => KINDS[t.kind][0];
export const groupOf = (kind) => KINDS[kind][1];

const PAINT = { white: ['White', '#eeebe3'], cream: ['Cream', '#e3d6b4'], tan: ['Tan', '#c3aa84'], gray: ['Gray', '#9a9d9c'], blue: ['Blue', '#6f8ba3'], green: ['Green', '#74866a'], red: ['Red', '#9c4a3c'], brown: ['Brown', '#765a45'] };
export const COLORS = {
  wall: PAINT,
  roof_color: { charcoal: ['Charcoal', '#4a4b4e'], brown: ['Brown', '#66503f'], gray: ['Gray', '#85878a'], clay: ['Clay red', '#a35a41'] },
  color: { cedar: ['Cedar', '#b98a5c'], weathered: ['Weathered gray', '#a39c90'], white: ['White', '#efede6'], dark: ['Dark brown', '#5b4636'] },
};
// The choices of a building and of a fence: field -> [heading, { value: text }].
export const BUILDING = {
  roof: ['Roof', { gable: 'Gable', hip: 'Hip', slant: 'One slope', flat: 'Flat' }],
  siding: ['Walls', { boards: 'Boards', batten: 'Upright boards', brick: 'Brick', plain: 'Plain' }],
};
export const FENCE = { style: ['Kind of fence', { boards: 'Boards, closed', pickets: 'Pickets', rails: 'Rails' }] };

// A new thing, before the user sets its size.
const START = {
  fence: { height_ft: 6, style: 'boards', color: 'cedar' },
  house: { width_ft: 40, depth_ft: 28, height_ft: 10, turn_deg: 0, roof: 'gable', roof_turned: false, siding: 'boards', wall: 'cream', roof_color: 'charcoal', garage: false },
  garage: { width_ft: 22, depth_ft: 22, height_ft: 9, turn_deg: 0, roof: 'gable', roof_turned: false, siding: 'boards', wall: 'cream', roof_color: 'charcoal', garage: false },
  porch: { width_ft: 12, depth_ft: 6, height_ft: 8.5, turn_deg: 0, covered: true, roof_color: 'charcoal' },
  shed: { width_ft: 10, depth_ft: 8, height_ft: 7, turn_deg: 0, roof: 'gable', roof_turned: false, siding: 'batten', wall: 'red', roof_color: 'charcoal', garage: false },
  tree: { height_ft: 35, width_ft: 28 },
  evergreen: { height_ft: 30, width_ft: 14 },
};
export const startOf = (kind) => ({ kind, ...START[kind] });
// Smallest and largest: feet.
export const LIMITS = { width_ft: [2, 120], depth_ft: [2, 120], height_ft: [1, 120] };
const FAR = 500;

// Checks one thing from a file or a link, and returns a clean copy. Throws an Error with a message for the user.
export function cleanThing(t, i) {
  const what = `Thing ${i + 1}`;
  if (!t || !Object.hasOwn(KINDS, t.kind)) throw new Error(`${what} is of a kind that this version of the app does not know.`);
  const num = (v, name, lo = -FAR, hi = FAR) => { if (!Number.isFinite(v) || v < lo || v > hi) throw new Error(`${what}, ${name}: not a usable number.`); return r2(v); };
  const spot = (p, name) => [num(p?.[0], name), num(p?.[1], name)];
  const size = (k) => num(t[k], k, ...LIMITS[k]);
  const one = (v, options, start) => (Object.hasOwn(options, v ?? '') ? v : start);
  const { kind } = t, group = groupOf(kind), start = START[kind];
  if (group === 'ground') {
    const out = { kind };
    for (const k of ['x0_ft', 'x1_ft', 'z0_ft', 'z1_ft']) out[k] = num(t[k], k);
    if (out.x1_ft <= out.x0_ft || out.z1_ft <= out.z0_ft) throw new Error(`${what} has no size.`);
    if (!t.points) return out;
    if (!Array.isArray(t.points) || t.points.length > 200) throw new Error(`${what} has no usable shape.`);
    const shaped = fitBed(out, t.points.map((p) => [...spot(p, 'a point'), p[2]]));
    if (!shaped) throw new Error(`${what} has a shape without a clear inside.`);
    return shaped;
  }
  if (group === 'fence') {
    const [from, to] = [spot(t.from, 'from'), spot(t.to, 'to')];
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.5) throw new Error(`${what} has no length.`);
    return { kind, from, to, height_ft: size('height_ft'), style: one(t.style, FENCE.style[1], start.style), color: one(t.color, COLORS.color, start.color) };
  }
  const out = { kind, x_ft: num(t.x_ft, 'x_ft'), z_ft: num(t.z_ft, 'z_ft'), width_ft: size('width_ft'), height_ft: size('height_ft') };
  if (group === 'tree') return out;
  Object.assign(out, { depth_ft: size('depth_ft'), turn_deg: ((Math.round(num(t.turn_deg ?? 0, 'turn_deg')) % 360) + 360) % 360 });
  if (kind === 'porch') return { ...out, covered: t.covered !== false, roof_color: one(t.roof_color, COLORS.roof_color, start.roof_color) };
  return { ...out,
    roof: one(t.roof, BUILDING.roof[1], start.roof), roof_turned: !!t.roof_turned, siding: one(t.siding, BUILDING.siding[1], start.siding),
    wall: one(t.wall, COLORS.wall, start.wall), roof_color: one(t.roof_color, COLORS.roof_color, start.roof_color), garage: kind === 'house' && !!t.garage,
    ...(t.door_ft == null ? {} : { door_ft: num(t.door_ft, 'door_ft') }), ...(t.door_width_ft == null ? {} : { door_width_ft: num(t.door_width_ft, 'door_width_ft', ...DOOR) }) };
}

// The garage door on the front of a building: its middle, from the middle of the front, and its width. Null without one.
// It stays on the wall when the wall gets shorter.
export const DOOR = [6, 40];
export function doorOf(t) {
  const W = t.width_ft, own = t.kind === 'garage';
  if (!own && !(t.kind === 'house' && t.garage && W >= 16)) return null;
  const width = Math.min(t.door_width_ft ?? (W >= (own ? 18 : 32) ? 16 : 9), W - 4 / 3), most = Math.max(0, (W - width) / 2 - 0.5), at = t.door_ft ?? (own ? 0 : W / 2 - width / 2 - 1.5);
  return { at: Math.min(most, Math.max(-most, at)), width };
}
// The door after a drag to a spot. It lines up with the middle of paving in front of the wall, or with the middle of the wall.
export function doorTo(t, x, z, things) {
  const to = into(t, x, z)[0], middles = [];
  for (const g of things) if (groupOf(g.kind) === 'ground') {
    let from = null;
    for (let a = -t.width_ft / 2 - 20; a <= t.width_ft / 2 + 20.1; a += 0.25) {
      const paved = [0.5, 1.5, 3].some((out) => inBed(g, ...outOf(t, a, t.depth_ft / 2 + out)));
      if (paved) from ??= a;
      else if (from != null) { const long = a - 0.25 - from; if (long >= 6 && long <= 32) middles.push(from + long / 2); from = null; }
    }
  }
  const near = (list, reach) => list.filter((v) => Math.abs(v - to) < reach).sort((a, b) => Math.abs(a - to) - Math.abs(b - to))[0];
  return { ...t, door_ft: r2(doorOf({ ...t, door_ft: near(middles, 2) ?? near([0], 0.75) ?? half(to) }).at) };
}

// All things of a file. A house from before 2026-12-28 can have `porch: true`: that porch becomes a thing at the same place.
export const cleanThings = (list) => list.flatMap((t, i) => { const c = cleanThing(t, i); return c.kind === 'house' && t.porch === true ? [c, oldPorch(c)] : [c]; });
function oldPorch(h) {
  const W = h.width_ft, door = doorOf(h), right = door ? door.at - door.width / 2 : W / 2, free = right + W / 2;
  const width_ft = r2(Math.max(2, Math.min(free, Math.max(10, free * 0.7)))), [x, z] = outOf(h, (right - W / 2) / 2, h.depth_ft / 2 + 3);
  return { kind: 'porch', x_ft: r2(x), z_ft: r2(z), width_ft, height_ft: r2(Math.max(1, Math.min(h.height_ft - 0.5, 8.6))), depth_ft: 6, turn_deg: h.turn_deg, covered: true, roof_color: h.roof_color };
}

// A spot in a building's own frame (x to the right of its middle, z to its front) on the plan, and the way back.
export function outOf(t, x, z) {
  const a = (t.turn_deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [t.x_ft + x * c - z * s, t.z_ft + x * s + z * c];
}
export function into(t, x, z) {
  const a = (t.turn_deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = x - t.x_ft, dz = z - t.z_ft;
  return [dx * c + dz * s, dz * c - dx * s];
}
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

// The edge on the plan: [[x, z], ...].
export function edgeOf(t) {
  const group = groupOf(t.kind);
  if (group === 'ground') return outlineOf(t);
  if (group === 'fence') return [t.from, t.to];
  if (group === 'building') return CORNERS.map(([x, z]) => outOf(t, (x * t.width_ft) / 2, (z * t.depth_ft) / 2));
  return Array.from({ length: 32 }, (_, i) => [t.x_ft + (Math.cos((i * Math.PI) / 16) * t.width_ft) / 2, t.z_ft + (Math.sin((i * Math.PI) / 16) * t.width_ft) / 2]);
}
export function boxOf(t) {
  const e = edgeOf(t), xs = e.map((p) => p[0]), zs = e.map((p) => p[1]);
  return { x0_ft: Math.min(...xs), x1_ft: Math.max(...xs), z0_ft: Math.min(...zs), z1_ft: Math.max(...zs) };
}
export const highOf = (t) => (groupOf(t.kind) === 'ground' ? 0 : groupOf(t.kind) === 'building' ? t.height_ft + Math.min(t.width_ft, t.depth_ft) / 4 : t.height_ft);

function toLine([ax, az], [bx, bz], x, z) {
  const dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * k - x, az + dz * k - z);
}
const inBuilding = (t, x, z, more = 0) => { const [a, b] = into(t, x, z); return Math.abs(a) <= t.width_ft / 2 + more && Math.abs(b) <= t.depth_ft / 2 + more; };

// The thing under a press, as its place in the list, or -1. reach: feet around a trunk or a fence that still count.
// thin: only trees and fences, or only the rest. A bed on a patio is found between the two (see the editor).
export function thingAt(things, x, z, reach, thin) {
  return things.findLastIndex((t) => {
    const group = groupOf(t.kind);
    if ((group === 'tree' || group === 'fence') !== thin) return false;
    if (group === 'tree') return Math.hypot(t.x_ft - x, t.z_ft - z) <= Math.max(reach, 1.5);
    if (group === 'fence') return toLine(t.from, t.to, x, z) <= reach;
    return group === 'building' ? inBuilding(t, x, z) : inBed(t, x, z);
  });
}

// The building or porch that covers a spot, as its place in the list, or -1. No plant can stand there.
export const coverAt = (things, x, z) => things.findLastIndex((t) => groupOf(t.kind) === 'building' && inBuilding(t, x, z));

// Whether a person at `a` can see to `b` over the ground: no building at `a` or between, and no fence that is higher than the eyes.
export function clear(things, a, b, eye_ft) {
  const steps = 12;
  for (const t of things) {
    const group = groupOf(t.kind);
    if (t.kind === 'porch') continue;
    if (group === 'building') { for (let i = 0; i <= steps; i++) if (inBuilding(t, a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps, i ? 0 : 1.5)) return false; }
    else if (group === 'fence' && t.height_ft >= eye_ft - 1 && t.style === 'boards') {
      const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      if (side(a, b, t.from) * side(a, b, t.to) < 0 && side(t.from, t.to, a) * side(t.from, t.to, b) < 0) return false;
    }
  }
  return true;
}

export function shifted(t, dx, dz) {
  const group = groupOf(t.kind), by = ([x, z, ...more]) => [r2(x + dx), r2(z + dz), ...more];
  if (group === 'ground') return t.points ? fitBed(t, t.points.map(by)) : { ...t, x0_ft: r2(t.x0_ft + dx), x1_ft: r2(t.x1_ft + dx), z0_ft: r2(t.z0_ft + dz), z1_ft: r2(t.z1_ft + dz) };
  if (group === 'fence') return { ...t, from: by(t.from), to: by(t.to) };
  return { ...t, x_ft: r2(t.x_ft + dx), z_ft: r2(t.z_ft + dz) };
}

// A turn around its middle, clockwise on the plan. Null if that is not possible.
export function turned(t, deg) {
  const group = groupOf(t.kind);
  if (group === 'ground') return turnBed(t, deg);
  if (group === 'building') return { ...t, turn_deg: (((t.turn_deg + deg) % 360) + 360) % 360 };
  if (group !== 'fence') return t;
  const [cx, cz] = [0, 1].map((k) => (t.from[k] + t.to[k]) / 2), a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const by = ([x, z]) => [r2(cx + (x - cx) * c - (z - cz) * s), r2(cz + (x - cx) * s + (z - cz) * c)];
  return { ...t, from: by(t.from), to: by(t.to) };
}

// A porch or a garage stands against a wall of a house.
// The sides of a house: the way out in its own frame, and how far a porch there turns from the house.
const SIDES = [[0, 1, 0], [-1, 0, 90], [0, -1, 180], [1, 0, 270]];
export const joins = (kind) => kind === 'porch' || kind === 'garage';
const round360 = (deg) => ((deg % 360) + 360) % 360;
// How a thing lies at a side of a house: gap to the wall, place along it, and the half lengths along it of the house and of the thing.
function along(h, t, [sx, sz]) {
  const [a, b] = into(h, t.x_ft, t.z_ft), across = round360(t.turn_deg - h.turn_deg) % 180 !== 0, [ex, ez] = across ? [t.depth_ft / 2, t.width_ft / 2] : [t.width_ft / 2, t.depth_ft / 2];
  return sx ? { gap: sx * a - h.width_ft / 2 - ex, at: b, wall: h.depth_ft / 2, own: ez, out: h.width_ft / 2 + ex } : { gap: sz * b - h.depth_ft / 2 - ez, at: a, wall: h.width_ft / 2, own: ex, out: h.depth_ft / 2 + ez };
}
function putAt(h, t, [sx, sz], out, at) {
  const [x, z] = outOf(h, sx ? sx * out : at, sx ? at : sz * out);
  return { ...t, x_ft: r2(x), z_ft: r2(z) };
}
function sideOf(h, t) {
  const turn = round360(t.turn_deg - h.turn_deg);
  if (h.kind !== 'house' || !joins(t.kind) || turn % 90) return null;
  return SIDES.find((s) => { const { gap, at, wall, own } = along(h, t, s); return (t.kind === 'garage' || s[2] === turn) && Math.abs(gap) < 0.1 && Math.abs(at) < wall + own - 0.2; }) ?? null;
}
export const isJoined = (t, things) => things.some((h) => sideOf(h, t));
export const joinedTo = (h, things) => things.filter((t) => sideOf(h, t));

// The porch or garage at the wall of a house, if one is within `near` feet or if they overlap. Else the same thing.
// A porch turns its front away from the house. ends: also go to the end of the wall when that is near.
// drawn: the user drew this area, so it keeps its place on the ground when it turns.
export function joined(t, things, { near = 3, ends = true, drawn = false } = {}) {
  if (!joins(t.kind)) return t;
  let best = null;
  for (const h of things) if (h.kind === 'house') for (const s of SIDES) {
    const turn = t.kind === 'porch' ? s[2] : Math.round(round360(t.turn_deg - h.turn_deg) / 90) * 90, u = { ...t, turn_deg: round360(h.turn_deg + turn) };
    if (drawn && Math.round((u.turn_deg - t.turn_deg) / 90) % 2) [u.width_ft, u.depth_ft] = [t.depth_ft, t.width_ft];
    const { gap, at, wall, own, out } = along(h, u, s);
    if (gap > near || gap < -2 * out || Math.abs(at) > wall + own - 1 || (best && Math.abs(gap) >= best.gap)) continue;
    const end = ends ? [wall - own, own - wall].find((v) => Math.abs(v - at) < 1) ?? at : at;
    best = { gap: Math.abs(gap), t: putAt(h, u, s, out, end) };
  }
  return best?.t ?? t;
}

// What was joined to a house, after the house changed: it moves and turns with it, and stays at its wall.
export function carried(was, now, t) {
  if (was.width_ft === now.width_ft && was.depth_ft === now.depth_ft) {
    const [x, z] = outOf(now, ...into(was, t.x_ft, t.z_ft));
    return { ...t, x_ft: r2(x), z_ft: r2(z), turn_deg: round360(t.turn_deg + now.turn_deg - was.turn_deg) };
  }
  const s = sideOf(was, t), old = along(was, t, s), { at, wall, own, out } = along(now, t, s);
  // On the wall it stays on the wall, if it fits there.
  const most = Math.abs(old.at) <= old.wall - old.own + 0.1 ? Math.max(0, wall - own) : wall + own - 2;
  return putAt(now, t, s, out, Math.min(most, Math.max(-most, at)));
}

// The handle of a garage door is a little in front of the wall, so that the roof and the corners leave it free.
function doorHandle(t) {
  const d = doorOf(t), [x, z] = d ? outOf(t, d.at, t.depth_ft / 2 + 2) : [];
  return d ? [{ kind: 'door', x, z, turn: t.turn_deg }] : [];
}
// The handles of a fence, a building or a tree (see yard/handles.js). Ground has those of a bed.
export function handlesOf(t) {
  const group = groupOf(t.kind), point = ([x, z], i) => ({ kind: 'point', i, x, z });
  if (group === 'fence') return [{ kind: 'move', x: (t.from[0] + t.to[0]) / 2, z: (t.from[1] + t.to[1]) / 2 }, point(t.from, 0), point(t.to, 1)];
  return [{ kind: 'move', x: t.x_ft, z: t.z_ft }, ...(group === 'building' ? edgeOf(t).map(point) : []), ...doorHandle(t)];
}

const half = (v) => Math.round(v * 2) / 2;
// The thing after a drag of its point i to a spot. An end of a fence goes to the end of another fence that is near.
export function pulled(t, i, x, z, things = []) {
  if (groupOf(t.kind) === 'fence') {
    const ends = things.filter((o) => o.kind === 'fence' && o !== t).flatMap((o) => [o.from, o.to]), near = ends.find((p) => Math.hypot(p[0] - x, p[1] - z) < 1.2);
    const end = near ? [...near] : [half(x), half(z)], other = i ? t.from : t.to;
    return Math.hypot(end[0] - other[0], end[1] - other[1]) < 1 ? t : { ...t, [i ? 'to' : 'from']: end };
  }
  // The opposite corner holds.
  const [sx, sz] = CORNERS[i], [ox, oz] = outOf(t, (-sx * t.width_ft) / 2, (-sz * t.depth_ft) / 2), [ax, az] = into({ ...t, x_ft: ox, z_ft: oz }, x, z);
  const [lo, hi] = LIMITS.width_ft, fit = (v) => Math.min(hi, Math.max(lo, half(v))), width_ft = fit(sx * ax), depth_ft = fit(sz * az);
  const [cx, cz] = outOf({ ...t, x_ft: ox, z_ft: oz }, (sx * width_ft) / 2, (sz * depth_ft) / 2);
  return { ...t, width_ft, depth_ft, x_ft: r2(cx), z_ft: r2(cz) };
}

// The leaves of the general shade tree through the year: how many (0 to 1), and how far the fall color is.
// An estimate for the middle of the country. A species has its own dates; this is not one.
const LEAF = { out: [105, 140], color: [270, 295], drop: [290, 318] };
const ramp = (d, [a, b]) => Math.min(1, Math.max(0, (d - a) / (b - a)));
export const leavesOn = (day) => ({ share: ramp(day, LEAF.out) * (1 - ramp(day, LEAF.drop)), young: 1 - ramp(day, [115, 165]), fall: ramp(day, LEAF.color) });
