// The cameras: a person standing at the garden or on the sidewalk, orbit, street, top, and isometric.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FT } from './site.js';
import { touch, zoomWord } from '../phone.js';

const AZ = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
const EYE_FT = 5.5;
const ROOM_FT = 15; // how far a finger moves the view past the garden
// Fingers, outside the plan: 1 = the picture moves as far as the fingers. A choice by feel, on the owner's phone.
const FAST = { move: 1.15, turn: 1.5, zoom: 1.4 };
const HOW = touch ? 'drag to move, two fingers to turn and zoom' : 'drag to turn, scroll to zoom';
const NAMES = { garden: `Standing at the garden (${HOW})`, sidewalk: 'Standing on the sidewalk', street: 'From the street', top: 'From above (north is up)', plan: 'Plan (drag to move, ' + zoomWord + ' to zoom)' };

export class Cameras {
  // focus(kind): the rectangle { x0_ft, x1_ft, z0_ft, z1_ft } that a view looks at.
  // free(): the window size, and the pixels on each side that panels cover (for the plan).
  // marks(): points of the garden { x_ft, z_ft, y_in }, to see if it is on the screen.
  // clear(a, b): whether a person at [x, z] sees to [x, z] over the ground, for open land.
  constructor(site, Y, dom, aspect, focus, free, marks, clear = () => true) {
    Object.assign(this, { site, Y, focus, free, marks, clear });
    this.isoHalf = (Y.view_ft ?? 48) * FT;
    this.persp = new THREE.PerspectiveCamera(45, aspect, 10, 20000);
    this.ortho = new THREE.OrthographicCamera(-this.isoHalf * aspect, this.isoHalf * aspect, this.isoHalf, -this.isoHalf, 10, 20000);
    this.controls = { persp: new OrbitControls(this.persp, dom), ortho: new OrbitControls(this.ortho, dom) };
    this.current = this.persp;
    this.name = '';
    this.kind = '';
    this.fingers = new Map();
    // In the capture phase, so that the controls see the settings for this pointer.
    dom.addEventListener('pointerdown', (e) => this.down(e), true);
    dom.addEventListener('pointermove', (e) => this.move(e));
    for (const end of ['pointerup', 'pointercancel']) dom.addEventListener(end, (e) => { this.fingers.delete(e.pointerId); this.hold(); });
  }

  // The views that this place has.
  get views() {
    return ['garden', ...(this.Y.house ? ['sidewalk', 'orbit', 'street'] : ['orbit']), 'top', 'plan'];
  }

  // Look at one thing from its front and a little from the side. spot, long, high: feet. turn: degrees, clockwise on the plan.
  // The panel of the editor covers a part of the window, so the picture moves to the free part.
  lookAt({ x, z, long, high, turn }) {
    const { w, h, left, right, top, bottom } = this.free(), c = this.persp, wide = (w - left - right) / h, tall = (h - top - bottom) / h;
    this.set('orbit');
    this.kind = 'near';
    this.name = '';
    const half = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)), far = Math.max(long * 0.62 / (half * wide), high * 0.72 / (half * tall)) + long * 0.3, a = THREE.MathUtils.degToRad(turn + 28);
    const at = (px, y, pz) => this.site.localToWorld(new THREE.Vector3(px * FT, y * FT, pz * FT)), target = at(x, high * 0.45, z);
    c.position.copy(at(x - Math.sin(a) * far, Math.max(5.5, high * 0.45 + far * 0.22), z + Math.cos(a) * far));
    c.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
    c.lookAt(target);
    this.controls.persp.target.copy(target);
    this.controls.persp.update();
  }

  // From above: if a part of this rectangle is not in the free part of the window, show it together with the garden.
  include(box) {
    if (this.kind !== 'plan') return;
    const { w, h, left, right, top, bottom } = this.free(), all = this.focus('plan');
    const seen = [[box.x0_ft, box.z0_ft], [box.x1_ft, box.z0_ft], [box.x0_ft, box.z1_ft], [box.x1_ft, box.z1_ft]].every(([x, z]) => {
      const v = this.site.localToWorld(new THREE.Vector3(x * FT, 0, z * FT)).project(this.current), px = ((v.x + 1) / 2) * w, py = ((1 - v.y) / 2) * h;
      return px > left && px < w - right && py > top && py < h - bottom;
    });
    if (!seen) this.set('plan', undefined, { x0_ft: Math.min(all.x0_ft, box.x0_ft), x1_ft: Math.max(all.x1_ft, box.x1_ft), z0_ft: Math.min(all.z0_ft, box.z0_ft), z1_ft: Math.max(all.z1_ft, box.z1_ft) });
  }

  // area: the rectangle to look at, in place of focus(kind).
  set(kind, az = 'SE', area = null) {
    if (kind !== 'iso' && !this.views.includes(kind)) kind = 'garden';
    const { site, persp, ortho, Y } = this, S = Y.site, bed = area ?? this.focus(kind);
    const at = (x, y, z) => site.localToWorld(new THREE.Vector3(x * FT, y * FT, z * FT));
    const target = Y.house ? new THREE.Vector3(0, 6 * FT, 4 * FT) : new THREE.Vector3(0, 0, 0);
    const bx = (bed.x0_ft + bed.x1_ft) / 2, bz = (bed.z0_ft + bed.z1_ft) / 2;
    site.updateMatrixWorld(true);
    this.current = kind === 'top' || kind === 'plan' || kind === 'iso' ? ortho : persp;
    if (kind === 'garden' || kind === 'sidewalk') {
      // A person at eye height: 3 ft in front of the front bed's center, or in the middle of the sidewalk.
      persp.fov = 55;
      persp.position.copy(at(bx, EYE_FT, kind === 'garden' ? bed.z1_ft + 3 : S.sidewalk_ft + S.sidewalk_width_ft / 2));
      // Look at the back of the bed, a little down, so the house behind it shows too.
      target.copy(at(bx, kind === 'garden' ? 3 : 4.5, kind === 'garden' ? bed.z0_ft - 2 : bz));
      // A tall screen is too narrow for the long side of a bed. So stand at its short end, and look along it.
      if (kind === 'garden' && !Y.house && persp.aspect < 1) {
        const w = (bed.x1_ft - bed.x0_ft) / 2, d = (bed.z1_ft - bed.z0_ft) / 2, back = Math.max(5, 2.1 * Math.min(w, d));
        persp.fov = 50;
        persp.position.copy(w > d ? at(bx - w - back, 7, bz + d - 0.5) : at(bx - w + 0.5, 7, bz + d + back));
        target.copy(at(bx, 0, bz));
      }
    } else if (kind === 'street') {
      persp.fov = 50;
      persp.position.copy(at(2, 5.5, 72));
      target.copy(at(0, 12, 0));
    } else if (kind === 'top') {
      ortho.position.set(0, 5000, 0.01);
      target.set(0, 0, 0);
    } else if (kind === 'plan') {
      // From above, with the front of the garden at the bottom of the screen, zoomed to the garden.
      target.copy(at(bx, 0, bz));
      ortho.position.copy(target).add(new THREE.Vector3(0, 5000, 0)).add(new THREE.Vector3(0, 0, 0.01).applyEuler(site.rotation));
    } else if (kind === 'iso') {
      const a = THREE.MathUtils.degToRad(AZ[az]);
      ortho.position.copy(target).add(new THREE.Vector3(Math.sin(a), Math.SQRT1_2, -Math.cos(a)).normalize().multiplyScalar(5000));
    } else {
      persp.fov = 45;
      // Farther away for a large garden, or one with a house.
      const all = this.focus('all'), k = Math.max(1, Math.hypot(all.x1_ft - all.x0_ft, all.z1_ft - all.z0_ft) / 34) * (persp.aspect < 1 ? 1.5 : 1), ax = (all.x0_ft + all.x1_ft) / 2, az = (all.z0_ft + all.z1_ft) / 2;
      if (!Y.house && k > 1) target.copy(at(ax, 0, az));
      persp.position.copy(Y.house ? at(55, 45, 85) : at((k > 1 ? ax : bx) + 18 * k, 16 * k, (k > 1 ? az : bz) + 32 * k));
    }
    if (kind === 'garden' && !Y.house) this.standClear(target, bx, bz);
    this.center();
    const camera = this.current;
    camera.zoom = 1;
    if (kind === 'plan') {
      // Fit the garden, with 3 ft of lawn around it, in the part of the window that no panel covers.
      const { w, h, left, right, top, bottom } = this.free(), room = 3;
      const perFt = Math.min((w - left - right) / (bed.x1_ft - bed.x0_ft + 2 * room), (h - top - bottom) / (bed.z1_ft - bed.z0_ft + 2 * room));
      const zoom = perFt / ((h / 2) / (this.isoHalf / FT)); // pixels in a foot, over the same at zoom 1
      camera.zoom = THREE.MathUtils.clamp(zoom, 0.3, 8);
      const px = (h / 2) / (this.isoHalf / FT) * camera.zoom;
      const shift = at(0, 0, 0).sub(at((left - right) / 2 / px, 0, (top - bottom) / 2 / px));
      target.add(shift);
      camera.position.add(shift);
    }
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    const flat = this.flat = kind === 'plan' || kind === 'top';
    for (const c of Object.values(this.controls)) {
      c.enabled = c.object === camera;
      // One finger moves the view. From above, the mouse does too. In the other views, the mouse turns the view.
      c.enableRotate = !flat;
      c.mouseButtons.LEFT = flat ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      c.touches.ONE = flat ? THREE.TOUCH.PAN : null; // see drag()
      c.touches.TWO = flat ? THREE.TOUCH.DOLLY_PAN : THREE.TOUCH.DOLLY_ROTATE;
      c.target.copy(target);
      c.update();
    }
    this.kind = kind;
    this.name = kind === 'iso' ? `Isometric, from ${az}` : NAMES[kind] || `Orbit (${HOW})`;
  }

  // A house or a high fence can stand where the person stands. Then look from the back, or from another corner.
  standClear(target, bx, bz) {
    const p = this.site.worldToLocal(this.persp.position.clone()), q = this.site.worldToLocal(target.clone()), side = (v, m, s) => m + (v - m) * s;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [x, z] = [side(p.x, bx * FT, sx), side(p.z, bz * FT, sz)];
      if (!this.clear([x / FT, z / FT], [bx, bz])) continue;
      this.persp.position.copy(this.site.localToWorld(new THREE.Vector3(x, p.y, z)));
      target.copy(this.site.localToWorld(new THREE.Vector3(side(q.x, bx * FT, sx), q.y, side(q.z, bz * FT, sz))));
      return;
    }
  }

  // Fingers: from above, the controls do all. In the other views, one finger moves the view along the ground, and two turn
  // it (both here); the controls do the zoom.
  down(e) {
    const c = this.controls[this.current === this.persp ? 'persp' : 'ortho'], finger = e.pointerType === 'touch';
    if (e.isPrimary) this.fingers.clear();
    if (finger) this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    this.hold();
    c.zoomSpeed = finger && !this.flat ? FAST.zoom : 1;
    c.enableRotate = !this.flat && !finger;
    c.screenSpacePanning = this.flat || !finger;
  }

  // The fingers' next move counts from here.
  hold() { for (const f of this.fingers.values()) Object.assign(f, { x0: f.x, y0: f.y }); }

  move(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    Object.assign(f, { x: e.clientX, y: e.clientY });
    // Each finger has its own event, so wait for both.
    if (!this.flat) this.moving ??= requestAnimationFrame(() => { this.moving = null; if (!this.flat) { this.drag(); this.turn(); this.hold(); } });
  }

  drag() {
    if (this.fingers.size !== 1) return;
    const [f] = this.fingers.values(), x = (f.x - f.x0) * FAST.move, y = (f.y - f.y0) * FAST.move;
    // A drag cannot lose the garden. At the limit, the part of the drag that still fits slides along.
    if (!this.slide(x, y) && x && y) this.slide(x, 0) || this.slide(0, y);
  }

  // Move the view by a drag in pixels. Returns false, and moves nothing, when the garden would leave the screen.
  slide(x, y) {
    const c = this.controls[this.current === this.persp ? 'persp' : 'ortho'], camera = c.object, was = [c.target.clone(), camera.position.clone()];
    const all = this.focus('all'), before = this.sees(c, all);
    c.pan(x, y);
    const after = this.sees(c, all);
    // A turn can hide the garden. Then a drag toward it is good.
    if (after === 0 || after < before) return true;
    c.target.copy(was[0]);
    camera.position.copy(was[1]);
    c.update();
    return false;
  }

  // 0 when the garden is near and on the screen, or when the view looks at a point in it. If not, how far away that point is.
  sees(c, all) {
    const at = this.site.worldToLocal(c.target.clone()), out = (v, a, b) => Math.max(a * FT - v, 0, v - b * FT);
    const far = Math.hypot(out(at.x, all.x0_ft, all.x1_ft), out(at.z, all.z0_ft, all.z1_ft));
    if (!far) return 0;
    if (far > ROOM_FT * FT) return far; // here the garden is only a dot at the horizon
    const { h, bottom } = this.free(), low = -1 + (2 * bottom) / h + 0.12, v = new THREE.Vector3();
    c.object.updateMatrixWorld();
    for (const m of this.marks()) {
      this.site.localToWorld(v.set(m.x_ft * FT, m.y_in, m.z_ft * FT)).project(c.object);
      if (Math.abs(v.x) < 0.8 && v.y > low && v.y < 0.85 && Math.abs(v.z) < 1) return 0;
    }
    return far;
  }

  // A twist turns the view. So do two fingers that move the same way: to the side it turns, up or down it tilts.
  turn() {
    if (this.fingers.size !== 2) return;
    const [a, b] = this.fingers.values(), c = this.controls[this.current === this.persp ? 'persp' : 'ortho'];
    const same = (p, q) => (p * q > 0 ? Math.sign(p) * Math.min(Math.abs(p), Math.abs(q)) : 0), perPx = (FAST.turn * 2 * Math.PI) / c.domElement.clientHeight;
    const twist = Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(b.y0 - a.y0, b.x0 - a.x0);
    c.rotateLeft(same(a.x - a.x0, b.x - b.x0) * perPx - FAST.turn * Math.atan2(Math.sin(twist), Math.cos(twist)));
    // Not lower than the point that the camera looks at, so that the camera stays over the ground.
    const up = same(a.y - a.y0, b.y - b.y0) * perPx, room = Math.max(0, Math.PI / 2 - 0.03 - c.getPolarAngle());
    c.rotateUp(Math.max(up, -room));
  }

  // A phone on its side: the bar covers much of the low screen, so the middle of the picture moves up.
  center() {
    const { w, h, bottom } = this.free();
    if (w > h && h <= 500 && bottom) this.persp.setViewOffset(w, h, 0, bottom / 2, w, h); else this.persp.clearViewOffset();
  }

  resize(aspect) {
    this.persp.aspect = aspect;
    this.center();
    Object.assign(this.ortho, { left: -this.isoHalf * aspect, right: this.isoHalf * aspect });
    this.persp.updateProjectionMatrix();
    this.ortho.updateProjectionMatrix();
  }

  update() { for (const c of Object.values(this.controls)) if (c.enabled) c.update(); }
}
