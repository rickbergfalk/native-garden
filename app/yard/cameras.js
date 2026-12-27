// The cameras: a person standing at the garden or on the sidewalk, orbit, street, top, and isometric.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FT } from './site.js';
import { touch, zoomWord } from '../phone.js';

const AZ = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
const EYE_FT = 5.5;
// Fingers, outside the plan: 1 = the picture moves as far as the fingers. A choice by feel, on the owner's phone.
const FAST = { move: 1.4, turn: 1.5, zoom: 1.4 };
const HOW = touch ? 'drag to move, two fingers to turn and zoom' : 'drag to turn, scroll to zoom';
const NAMES = { garden: `Standing at the garden (${HOW})`, sidewalk: 'Standing on the sidewalk', street: 'From the street', top: 'From above (north is up)', plan: 'Plan (drag to move, ' + zoomWord + ' to zoom)' };

export class Cameras {
  // focus(kind): the rectangle { x0_ft, x1_ft, z0_ft, z1_ft } that a view looks at.
  // free(): the window size, and the pixels on each side that panels cover (for the plan).
  constructor(site, Y, dom, aspect, focus, free) {
    Object.assign(this, { site, Y, focus, free });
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

  set(kind, az = 'SE') {
    if (kind !== 'iso' && !this.views.includes(kind)) kind = 'garden';
    const { site, persp, ortho, Y } = this, S = Y.site, bed = this.focus(kind);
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
      persp.position.copy(Y.house ? at(55, 45, 85) : at(bx + 18, 16, bz + 32));
    }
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
    // The middle of the view stays over the garden, so a drag cannot lose it. The plan has no limit, because new beds can go anywhere.
    const all = this.focus('plan'), from = site.worldToLocal(target.clone());
    this.limit = flat ? null : new THREE.Box3(new THREE.Vector3(all.x0_ft * FT, -Infinity, all.z0_ft * FT), new THREE.Vector3(all.x1_ft * FT, Infinity, all.z1_ft * FT)).expandByPoint(from);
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
    const [f] = this.fingers.values(), c = this.controls[this.current === this.persp ? 'persp' : 'ortho'];
    // The ground looks shorter up and down than it is, more so from low. Without this, it falls behind the finger.
    // Not the full amount from very low: near plants would jump.
    const lean = Math.max(0.6, Math.cos(c.getPolarAngle()));
    c.pan((f.x - f.x0) * FAST.move, ((f.y - f.y0) * FAST.move) / lean);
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

  update() {
    for (const c of Object.values(this.controls)) {
      if (!c.enabled) continue;
      if (this.limit) {
        const at = this.site.worldToLocal(c.target.clone()), back = this.site.localToWorld(this.limit.clampPoint(at, new THREE.Vector3())).sub(c.target);
        c.target.add(back);
        c.object.position.add(back);
      }
      c.update();
    }
  }
}
