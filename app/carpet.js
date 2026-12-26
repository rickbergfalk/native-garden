// Shared parts for low plants that cover the ground (antennaria-neglecta.js, fragaria-virginiana.js) and for other fine,
// cheap plants (bouteloua-gracilis.js, ruellia-humilis.js). A plant is one mesh with one material: fineMaterial() of carex-pensylvanica.js. Its
// texture is an atlas with painted cells at u < 0.9. A part with u = SOLID skips the texture. The vertex color sets the real color.

import * as THREE from 'three';
import { builder, painter, fineMaterial } from './species/carex-pensylvanica.js';
import { stemCount } from './season.js';

export { builder, painter, fineMaterial };
export const TAU = Math.PI * 2, GOLDEN = Math.PI * (3 - Math.sqrt(5)), SOLID = 0.95;
export const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const ramp = (a, b, t) => clamp01((t - a) / (b - a));
export const rgb = (hex) => new THREE.Color(hex).toArray();
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// All colors of the look file and its season block, as linear [r, g, b]: C.leaf_color and so on.
export function colorsOf(P) {
  const C = {};
  for (const o of [P, P.season]) for (const k of Object.keys(o)) if (/_color(_\d)?$/.test(k)) C[k] = rgb(o[k]);
  return C;
}

// The atlas: each cell is [u0, u1, draw(g, w, h), fill]. draw paints in pixels, with y = 0 at the base of the part (v = 0).
// fill: the gray (0 to 255) of clear pixels, so that the smaller mip levels make no dark fringe.
export function atlas(W, H, cells) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (const [u0, u1, draw] of cells) {
    g.save();
    g.beginPath(); g.rect(u0 * W, 0, (u1 - u0) * W, H); g.clip();
    g.translate(u0 * W, 0);
    draw(g, (u1 - u0) * W, H);
    g.restore();
  }
  const data = new Uint8Array(g.getImageData(0, 0, W, H).data);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    if (data[o + 3] < 8) { data[o] = data[o + 1] = data[o + 2] = cells.find((k) => x < k[1] * W)?.[3] ?? 200; data[o + 3] = 0; }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  return Object.assign(t, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
}

// A small leaf: a strip from (x, y, z) toward `yaw`, `rise` radians above level, that bends down by `bend`. It stays above `floor`.
// cell: [u0, u1] of its picture. across: 2 (flat) or 3 (folded by `fold`). Its normals lean up, so a carpet is shaded as one
// soft surface, and `tilt` turns the two halves a little apart. color(s): s from 0 at the base to 1 at the tip.
export function leaf(b, x, y, z, { yaw, len, width, rise, bend = 0, roll = 0, fold = 0, across = 2, rows = 3, floor = 0.1, tilt = 0.35, cell }, color, tone = 1) {
  const first = b.count(), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll), step = len / rows, w = width / 2;
  for (let j = 0; j <= rows; j++) {
    const s = j / rows, e = rise - bend * s, ce = Math.cos(e), se = Math.sin(e);
    if (j) { x += cy * ce * step; y = Math.max(floor, y + se * step); z += sy * ce * step; }
    const c = color(s);
    for (let i = 0; i < across; i++) {
      const o = (i / (across - 1)) * 2 - 1, up = fold * w * Math.abs(o) + sr * o * w, out = o * w * cr;
      const nx = -sy * o * -tilt - cy * se * 0.5, nz = cy * o * -tilt - sy * se * 0.5, n = 1 / Math.hypot(nx, 1, nz);
      b.vert(x - sy * out, Math.max(floor, y + up), z + cy * out, nx * n, n, nz * n, c, tone, cell[0] + (cell[1] - cell[0]) * ((o + 1) / 2), s);
    }
  }
  b.join(first, rows + 1, across);
}

// A thin stem: two crossed strips through the points. color(s) along it.
export function stem(b, pts, width, color, tone = 1, planes = 2) {
  for (let q = 0; q < planes; q++) {
    const first = b.count(), ex = q ? 0 : 1, ez = q ? 1 : 0;
    pts.forEach((p, j) => {
      const s = j / (pts.length - 1), w = (width / 2) * (1 - 0.35 * s), c = color(s);
      for (const o of [-1, 1]) b.vert(p[0] + ex * w * o, p[1], p[2] + ez * w * o, ex * o * 0.5, 0.86, ez * o * 0.5, c, tone, SOLID, s);
    });
    b.join(first, pts.length, 2);
  }
}

// A small solid body along the axis d (a unit vector) from p: two pyramids on a ring of `sides`, whose widest part is at `mid`.
// cell: null for a plain body, or the [u0, u1] of its picture.
export function egg(b, p, d, len, r, sides, mid, c0, c1, tone = 1, cell = null) {
  const e = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], k = (v) => { const l = 1 / Math.hypot(...v); return v.map((a) => a * l); };
  const a = k([d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]);
  const f = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const u = (s) => (cell ? cell[0] + (cell[1] - cell[0]) * s : SOLID), first = b.count(), cm = mix(c0, c1, mid);
  b.vert(...p, -d[0], -d[1] + 0.6, -d[2], c0, tone, u(0.5), 0);
  for (let i = 0; i < sides; i++) {
    const t = (i / sides) * TAU, x = Math.cos(t), y = Math.sin(t), n = [0, 1, 2].map((q) => a[q] * x + f[q] * y);
    b.vert(...[0, 1, 2].map((q) => p[q] + d[q] * len * mid + n[q] * r), n[0], n[1] + 0.35, n[2], cm, tone, u(i / (sides - 1)), mid);
  }
  b.vert(...[0, 1, 2].map((q) => p[q] + d[q] * len), d[0], d[1] + 0.3, d[2], c1, tone, u(0.5), 1);
  for (let i = 0; i < sides; i++) { const m = first + 1 + i, n = first + 1 + ((i + 1) % sides); b.tri(first, n, m); b.tri(m, n, first + 1 + sides); }
}

// A small painted flower: a fan of `sides` triangles across the direction d (a unit vector). The middle is at p, and the rim is
// `cup` widths in front of it (negative: behind it). cell: the [u0, u1] of its round picture, painted at DISC times the size of the cell,
// so that the straight edges do not cut it (5 sides or more). c0 is the color of the middle, c1 of the rim.
export const DISC = 0.8;
export function disc(b, p, d, w, { cell, sides = 5, cup = 0.15, turn = 0, light = 0.6 }, c0, c1, tone = 1) {
  const e = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], a = unit([d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]);
  const f = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]], um = (cell[0] + cell[1]) / 2, uh = (cell[1] - cell[0]) / 2, k = 1 / Math.cos(Math.PI / sides), first = b.count();
  b.vert(...p, d[0] * 0.6, d[1] * 0.6 + light, d[2] * 0.6, c0, tone, um, 0.5);
  for (let i = 0; i < sides; i++) {
    const t = (i / sides) * TAU, s = t + turn, x = Math.cos(s) * (w / 2) * k, y = Math.sin(s) * (w / 2) * k;
    b.vert(...[0, 1, 2].map((q) => p[q] + d[q] * cup * w + a[q] * x + f[q] * y), d[0] * 0.6 + (a[0] * x + f[0] * y) / w * 0.4, d[1] * 0.6 + light, d[2] * 0.6 + (a[2] * x + f[2] * y) / w * 0.4, c1, tone, um + Math.cos(t) * uh * k * DISC, 0.5 + Math.sin(t) * 0.5 * k * DISC);
  }
  for (let i = 0; i < sides; i++) b.tri(first, first + 1 + i, first + 1 + ((i + 1) % sides));
}
export const unit = (v) => { const l = 1 / Math.hypot(...v); return v.map((x) => x * l); };

// The line of a stem from (x, 0, z): it leans toward `yaw` by `lean` radians and bends on by `bow` toward its top. N parts of equal length.
export function stemLine(x, z, yaw, lean, bow, length, N = 5) {
  const pts = [[x, 0.05, z]], step = length / N;
  for (let j = 1; j <= N; j++) {
    const e = Math.max(-1.45, Math.min(1.45, lean + bow * (j / N) ** 1.5)), p = pts[j - 1];
    pts.push([p[0] + Math.cos(yaw) * Math.sin(e) * step, Math.max(0.15, p[1] + Math.cos(e) * step), p[2] + Math.sin(yaw) * Math.sin(e) * step]);
  }
  return pts;
}
export function pointOn(pts, s) {
  const t = clamp01(s) * (pts.length - 1), j = Math.min(pts.length - 2, Math.floor(t));
  return mix(pts[j], pts[j + 1], t - j);
}

// Draws the shoots of a plant whose dead stems stand in winter: this year's, and last year's until they go.
// draw(i, old, flowering, age, bloomYear) draws shoot i. S: first_bloom_stems and seedling_shoots. full: the stems of an old plant.
export function eachShoot(st, S, full, draw) {
  const lateWinter = !!st.dead && st.leafGrow < 1, young = (m) => Math.max(1, Math.round(S.seedling_shoots * (0.6 + 0.4 * m)));
  if (!lateWinter && (st.dead || st.leafGrow > 0)) for (let i = 0, n = st.blooms ? stemCount(S.first_bloom_stems, full, st.bloomYear) : young(st.maturity); i < n; i++) draw(i, false, st.blooms, st.maturity, st.bloomYear);
  if (st.oldStems) for (let i = 0, n = stemCount(S.first_bloom_stems, full, st.oldBloomYear); i < n; i++) draw(i, true, true, st.lastMaturity, st.oldBloomYear);
  else if ((lateWinter || st.oldLeaves) && !st.oldBloomYear) for (let i = 0, n = young(st.lastMaturity); i < n; i++) draw(i, true, false, st.lastMaturity, 0);
}
