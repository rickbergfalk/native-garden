// Plant parts that many species can share: random numbers, ribbons (leaves, rays, blades),
// tube stems with a color gradient, and lance-shaped leaves. Units are inches; +Y is up.

import * as THREE from 'three';

export { makeRng } from './rng.js';

// A value from a normal curve centered on the range, kept inside the range.
export function bell(rng, lo, hi) {
  const mid = (lo + hi) / 2, sd = (hi - lo) / 4;
  for (;;) {
    const v = mid + sd * rng.gauss();
    if (v >= lo && v <= hi) return v;
  }
}

export const rad = THREE.MathUtils.degToRad;

// A strip of quads along a path: 3 vertices across (left, middle, right). `cup` moves the middle
// vertex along the strip's normal, so a leaf can fold or a ray can curve.
export function ribbon(points, widths, acrossDirs, cup) {
  const pos = [], uv = [], idx = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i], a = acrossDirs[i], w = widths[i] / 2;
    const t = points[Math.min(i + 1, n - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
    const normal = new THREE.Vector3().crossVectors(t, a).normalize();
    const left = p.clone().addScaledVector(a, -w);
    const mid = p.clone().addScaledVector(normal, cup * w);
    const right = p.clone().addScaledVector(a, w);
    for (const [q, u] of [[left, 0], [mid, 0.5], [right, 1]]) {
      pos.push(q.x, q.y, q.z);
      uv.push(u, i / (n - 1));
    }
    if (i < n - 1) {
      const b = i * 3;
      idx.push(b, b + 3, b + 1, b + 1, b + 3, b + 4, b + 1, b + 4, b + 2, b + 2, b + 4, b + 5);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function leafTexture(P, rng, color) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 900; i++) { // Fine hairs give the leaf its gray cast.
    g.fillStyle = `rgba(235,240,225,${rng.uniform(0.15, 0.4)})`;
    g.fillRect(rng.uniform(0, 64), rng.uniform(0, 256), 1, rng.uniform(1, 3));
  }
  g.strokeStyle = '#' + new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35).getHexString();
  for (const [x, w] of [[32, 2.5], [20, 1.2], [44, 1.2]]) {
    g.lineWidth = w; g.beginPath(); g.moveTo(32 + (x - 32) * 0.3, 256); g.quadraticCurveTo(x, 128, 32, 0); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function stemMesh(curve, P, baseColor, topColor) {
  const geo = new THREE.TubeGeometry(curve, 48, P.stem_width_in / 2, 7, false);
  const colors = [], pos = geo.attributes.position;
  const ys = Array.from({ length: pos.count }, (_, i) => pos.getY(i));
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const base = new THREE.Color(baseColor), top = new THREE.Color(topColor);
  for (const y of ys) {
    const c = base.clone().lerp(top, (y - lo) / (hi - lo || 1));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geo, stemMaterial);
  mesh.castShadow = true;
  return mesh;
}

export const stemMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

// A lance-shaped leaf that rises from `base`, leans out toward `yaw`, and arches over.
export function leafMesh(P, rng, base, mat, { size = 1, tiltDeg = null, yaw = null, flatten = 0 } = {}) {
  const len = rng.uniform(...P.leaf_length_in) * size;
  const width = P.leaf_width_in * rng.uniform(0.8, 1.15) * Math.max(0.3, size);
  const tilt = rad(tiltDeg ?? rng.uniform(P.leaf_tilt_deg[0], P.leaf_tilt_deg[1])) + flatten * rad(45);
  const bend = rad(P.leaf_bend_deg * rng.uniform(0.6, 1.3)) * (1 + flatten);
  const phi = yaw ?? rng.uniform(0, Math.PI * 2);
  const across = new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi));
  const twist = rad(rng.uniform(-P.leaf_twist_deg, P.leaf_twist_deg));
  let p = base.clone();
  const pts = [], ws = [], acr = [], k = 20;
  for (let j = 0; j <= k; j++) {
    const s = j / k, a = Math.min(tilt + bend * s * s, rad(100));
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(phi), Math.cos(a), Math.sin(a) * Math.sin(phi));
    if (j) p = p.clone().addScaledVector(dir, len / k);
    pts.push(p);
    ws.push(Math.max(0.001, width * 2.6 * Math.sqrt(s) * Math.pow(1 - s, 0.9)));
    acr.push(across.clone().applyAxisAngle(dir, twist * s)); // The blade twists along its length.
  }
  const mesh = new THREE.Mesh(ribbon(pts, ws, acr, P.leaf_fold), mat);
  mesh.castShadow = true;
  return mesh;
}

export const lerp = (a, b, t) => a + (b - a) * t;

export const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp(t, 0, 1)).getHexString();

