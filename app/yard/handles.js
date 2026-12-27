// The handles of the selected bed: one for each point, a "+" on each side, and one in the middle that moves the bed.
// A garage door has one that moves it along its wall.
// They keep the same size on the screen at each zoom.
import * as THREE from 'three';
import { FT } from './site.js';
import { pointsOf, middleOfSide, heartOf } from '../shape.js';
import { touch } from '../phone.js';

const SIZE = touch ? { point: 30, add: 24, move: 40, door: 34 } : { point: 18, add: 16, move: 28, door: 24 }; // pixels
const REACH = touch ? 26 : 13; // how far from its middle a press still counts, pixels
const SHORT_SIDE = SIZE.point + SIZE.add + 8; // a side shorter than this on the screen has no "+"

// The pictures: a square for a corner, a circle for a round point, a "+", and four arrows.
const pictures = new Map();
function picture(name, active) {
  const key = `${name} ${active}`;
  if (!pictures.has(key)) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 96;
    Object.assign(g, { fillStyle: active ? '#f5c518' : name === 'move' || name === 'door' ? '#2f5d3a' : '#ffffff', strokeStyle: '#2f5d3a', lineWidth: 11, lineCap: 'round' });
    g.beginPath();
    if (name === 'corner') g.rect(14, 14, 68, 68); else g.arc(48, 48, 40, 0, Math.PI * 2);
    if (name === 'add') g.globalAlpha = 0.85;
    g.fill();
    if (name !== 'move' && name !== 'door') g.stroke();
    g.beginPath();
    if (name === 'add') { g.moveTo(48, 28); g.lineTo(48, 68); g.moveTo(28, 48); g.lineTo(68, 48); }
    if (name === 'door') { // two arrows along the wall
      Object.assign(g, { strokeStyle: '#ffffff', lineWidth: 7, lineJoin: 'round' });
      g.moveTo(20, 48); g.lineTo(76, 48);
      for (const [tip, back] of [[20, 31], [76, 65]]) { g.moveTo(back, 37); g.lineTo(tip, 48); g.lineTo(back, 59); }
    }
    if (name === 'move') {
      Object.assign(g, { strokeStyle: '#ffffff', lineWidth: 6, lineJoin: 'round' });
      for (let i = 0; i < 4; i++) { g.moveTo(48, 48); g.lineTo(48, 20); g.moveTo(39, 29); g.lineTo(48, 20); g.lineTo(57, 29); g.translate(48, 48); g.rotate(Math.PI / 2); g.translate(-48, -48); }
    }
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    pictures.set(key, t);
  }
  return pictures.get(key);
}

// How many inches of ground one pixel shows, at a spot.
function inchesAPixel(camera, at) {
  if (camera.isOrthographicCamera) return (camera.top - camera.bottom) / camera.zoom / innerHeight;
  return (2 * at.distanceTo(camera.position) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / innerHeight;
}

export class Handles {
  constructor(site, cameras) {
    Object.assign(this, { site, cameras, list: [] });
    this.group = new THREE.Group();
    this.plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    site.add(this.group);
  }

  // bed: the selected bed, or null for no handles. chosen: the point that is selected. list: the handles of another thing.
  show(bed, chosen = null, list = null) {
    for (const m of this.group.children) m.material.dispose();
    this.group.clear();
    this.list = [];
    if (!bed) return;
    const points = list ? [] : pointsOf(bed);
    this.list.push(...(list ?? [{ kind: 'move', ...heartOf(bed) }]));
    points.forEach((p, i) => { const [x, z] = middleOfSide(points, i), q = points[(i + 1) % points.length]; this.list.push({ kind: 'add', i, x, z, long: Math.hypot(q[0] - p[0], q[1] - p[1]) }); });
    points.forEach(([x, z, round], i) => this.list.push({ kind: 'point', i, x, z, round }));
    for (const h of this.list) {
      const m = new THREE.Mesh(this.plane, new THREE.MeshBasicMaterial({ map: picture(h.kind === 'point' ? (h.round ? 'round' : 'corner') : h.kind, h.kind === 'point' && h.i === chosen), transparent: true, depthTest: false, toneMapped: false, fog: false }));
      m.position.set(h.x * FT, 5, h.z * FT);
      m.rotation.y = THREE.MathUtils.degToRad(-(h.turn ?? 0));
      m.renderOrder = 20;
      m.frustumCulled = false;
      m.onBeforeRender = (r, s, camera) => {
        const inch = inchesAPixel(camera, new THREE.Vector3().setFromMatrixPosition(m.matrixWorld));
        m.scale.setScalar(this.hidden(h, inch) ? 1e-6 : SIZE[h.kind] * inch);
        m.updateMatrixWorld();
      };
      this.group.add(m);
    }
  }

  hidden(h, inch) { return h.kind === 'add' && (h.long * FT) / inch < SHORT_SIDE; }

  // The handle under a pointer event, or null. The nearest one wins.
  at(e, dom) {
    const box = dom.getBoundingClientRect(), camera = this.cameras.current;
    let best = null, d = REACH;
    for (const h of this.list) {
      const v = this.site.localToWorld(new THREE.Vector3(h.x * FT, 5, h.z * FT)), inch = inchesAPixel(camera, v);
      v.project(camera);
      if (v.z > 1 || this.hidden(h, inch)) continue;
      const far = Math.hypot(box.left + ((v.x + 1) / 2) * box.width - e.clientX, box.top + ((1 - v.y) / 2) * box.height - e.clientY);
      if (far <= d) { best = h; d = far; }
    }
    return best;
  }
}
