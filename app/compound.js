// Textures for compound leaves, to use with leaf() and leafMaterial() of daisy.js: one folded strip then shows a whole leaf
// with many leaflets, cut out by alpha. Used by astragalus-canadensis.js, baptisia-tinctoria.js and
// drymocallis-arguta.js. The pictures are gray, so
// the vertex color sets the real color. The base of the leaf is at the bottom of the canvas (v = 0).

import * as THREE from 'three';
import { makeRng, lerp } from './parts.js';
import { TAU } from './daisy.js';

const gray = (v) => { v = Math.round(Math.max(0, Math.min(255, v))); return `rgb(${v},${v},${v})`; };

function texture(W, H, draw) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  draw(g);
  const { data } = g.getImageData(0, 0, W, H);
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 128) data[i] = data[i + 1] = data[i + 2] = 190; // No dark fringe at a cut edge.
  const t = new THREE.DataTexture(new Uint8Array(data), W, H, THREE.RGBAFormat);
  Object.assign(t, { flipY: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, colorSpace: THREE.SRGBColorSpace, needsUpdate: true });
  return t;
}

// One leaflet from (x, y) along the angle a (0 = right, -90 deg = up). blunt: 0 widest in the middle, 1 widest near the tip.
function leaflet(g, x, y, a, len, wide, v, blunt) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.beginPath(); g.moveTo(0, 0);
  for (const s of [-1, 1]) {
    const w = (s * wide) / 2, from = s < 0 ? 0 : len, to = len - from, c1 = lerp(0.12, 0.42, blunt) * len, c2 = lerp(0.88, 1.04, blunt) * len, k = 1.32;
    if (s < 0) g.bezierCurveTo(c1, w * lerp(k, 0.75, blunt), c2, w * lerp(k, 1.65, blunt), to, 0); else g.bezierCurveTo(c2, w * lerp(k, 1.65, blunt), c1, w * lerp(k, 0.75, blunt), to, 0);
  }
  g.fillStyle = gray(v); g.fill();
  g.strokeStyle = gray(v + 26); g.lineWidth = Math.max(1.5, wide * 0.05); g.stroke(); // A pale edge and a pale middle vein.
  g.beginPath(); g.moveTo(len * 0.05, 0); g.lineTo(len * 0.85, 0); g.stroke();
  g.restore();
}

// A feather-like leaf: P.leaflet_pairs pairs of oval leaflets and one at the tip. P.leaflet_fill: their width as a share of the
// distance between them.
export const pinnateTexture = (P) => texture(256, 512, (g) => {
  const W = 256, H = 512, rng = makeRng(83), n = P.leaflet_pairs, y0 = H - 44, step = (H - 100) / n;
  g.strokeStyle = gray(236); g.lineWidth = 7; g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, 40); g.stroke();
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const t = i / (n - 1), len = W * 0.47 * Math.min(1, 0.72 + t * 1.2) * (1 - 0.42 * Math.pow(t, 3)) * rng.uniform(0.92, 1), up = rng.uniform(0.18, 0.4) + 0.3 * t;
    leaflet(g, W / 2 + s * 3, y0 - (i + 0.4 + (s > 0 ? 0.12 : 0)) * step, s > 0 ? -up : Math.PI + up, len, step * P.leaflet_fill * lerp(1, 0.85, t), rng.uniform(168, 214), 0.1);
  }
  leaflet(g, W / 2, 52, -Math.PI / 2, 50, step * P.leaflet_fill, 205, 0.2);
});

// A leafy twig: P.twig_trefoils leaves of 3 rounded leaflets each, on both sides of a thin stalk, and one at the tip.
export const trefoilTexture = (P) => texture(256, 384, (g) => {
  const W = 256, H = 384, rng = makeRng(37), n = P.twig_trefoils, L = P.trefoil_size * W;
  g.strokeStyle = gray(225); g.lineWidth = 5; g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, L); g.stroke();
  const trefoil = (x, y, a, k) => { for (const d of [-1, 1, 0]) leaflet(g, x, y, a + d * rng.uniform(0.85, 1.15), L * k * (d ? 0.94 : 1), L * k * 0.62, rng.uniform(165, 220), 0.9); };
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1, y = H - 24 - ((H - L * 1.25) * i) / n, x = W / 2 + s * L * 0.12;
    trefoil(x, y, -Math.PI / 2 + s * rng.uniform(0.75, 1.15), rng.uniform(0.86, 1));
  }
  trefoil(W / 2, L * 1.02, -Math.PI / 2, 1);
});

// A feather-like leaf with a bare stalk and coarsely toothed leaflets that grow larger toward the tip, like a strawberry or
// cinquefoil leaf. P.leaflet_pairs pairs and one at the tip. P.leaf_stalk_share: the bare part. P.leaflet_teeth: per side.
export const toothedPinnateTexture = (P) => texture(384, 512, (g) => {
  const W = 384, H = 512, rng = makeRng(59), n = P.leaflet_pairs, y0 = H * (1 - P.leaf_stalk_share), yEnd = H * 0.4;
  g.strokeStyle = gray(222); g.lineWidth = 11; g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, yEnd); g.stroke();
  const toothed = (x, y, a, len, wide, v) => {
    const half = (q) => (wide / 2) * Math.pow(Math.sin(Math.PI * Math.pow(q, 0.8)), 0.75), pts = [[0, 0]], back = [], k = P.leaflet_teeth;
    for (let i = 1; i <= k; i++) { const q = i / (k + 1), w = half(q); pts.push([len * (q + 0.035), w * 1.1], [len * (q + 0.045), w * 0.84]); back.push([len * (q + 0.035), -w * 1.1], [len * (q + 0.045), -w * 0.84]); }
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); [...pts, [len, 0], ...back.reverse()].forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath();
    g.fillStyle = gray(v); g.fill(); g.strokeStyle = gray(v - 45); g.lineWidth = 3; g.stroke();
    g.strokeStyle = gray(v + 32); g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.9, 0);
    for (let i = 1; i < k; i++) for (const s of [-1, 1]) { const q = i / (k + 1); g.moveTo(len * (q - 0.08), 0); g.lineTo(len * (q + 0.07), s * half(q) * 0.85); }
    g.stroke(); g.restore();
  };
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const t = n > 1 ? i / (n - 1) : 1, len = W * 0.46 * lerp(0.5, 1, t) * rng.uniform(0.93, 1), up = lerp(0.25, 0.62, t), y = lerp(y0, yEnd, t) + (s > 0 ? 0 : 9);
    toothed(W / 2 + s * 3, y, s > 0 ? -up : Math.PI + up, len, len * 0.62, rng.uniform(168, 210));
  }
  toothed(W / 2, yEnd + 6, -Math.PI / 2, H * 0.385, H * 0.27, 200);
});
