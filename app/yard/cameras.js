// The cameras: a person standing at the garden or on the sidewalk, orbit, street, top, and isometric.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FT } from './site.js';
import { zoomWord } from '../phone.js';

export const AZ = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
const EYE_FT = 5.5;
const NAMES = { garden: 'Standing at the garden (drag to turn, ' + zoomWord + ' to zoom)', sidewalk: 'Standing on the sidewalk', street: 'From the street', top: 'From above (north is up)', plan: 'Plan (drag to move, ' + zoomWord + ' to zoom)' };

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
    for (const c of Object.values(this.controls)) {
      c.enabled = c.object === camera;
      // From above, a drag moves the view. In the other views, it turns the view.
      const flat = kind === 'plan' || kind === 'top';
      c.enableRotate = !flat;
      c.mouseButtons.LEFT = flat ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      c.touches.ONE = flat ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
      c.target.copy(target);
      c.update();
    }
    this.kind = kind;
    this.name = kind === 'iso' ? `Isometric, from ${az}` : NAMES[kind] || 'Orbit (drag to turn, ' + zoomWord + ' to zoom)';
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
