// Hours of direct sun on the ground and at each plant, and the compass side of each bed.
import * as THREE from 'three';
import { FT } from './site.js';
import { inBed } from '../shape.js';
import { dayOfYear } from '../season.js';
import { sunPosition, clockToDate, sunVector } from '../sun.js';

const MAP = { x0: -44, x1: 44, z0: -42, z1: 46, cell: 2 };
const nx = (MAP.x1 - MAP.x0) / MAP.cell, nz = (MAP.z1 - MAP.z0) / MAP.cell;
export const classColor = { full: [232, 116, 44], part: [226, 196, 74], shade: [74, 93, 138] };

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (az) => COMPASS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];

export class SunMap {
  // more(day): what else blocks the sun on a day of the year (see things.js).
  constructor(site, Y, { obstacles }, more = () => []) {
    Object.assign(this, { site, Y, obstacles, more });
    this.ray = new THREE.Raycaster();
    this.canvas = document.createElement('canvas');
    this.canvas.width = nx; this.canvas.height = nz;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.overlay = new THREE.Mesh(new THREE.PlaneGeometry((MAP.x1 - MAP.x0) * FT, (MAP.z1 - MAP.z0) * FT),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false }));
    this.overlay.rotation.x = -Math.PI / 2;
    this.overlay.position.set(((MAP.x0 + MAP.x1) / 2) * FT, 4, ((MAP.z0 + MAP.z1) / 2) * FT);
    this.overlay.renderOrder = 1;
    site.add(this.overlay);
  }

  blockers(date) { return [...this.obstacles, ...this.more(dayOfYear(date))]; }

  classOf(hours) {
    const c = this.Y.sun_classes;
    return hours >= c.full_h ? 'full' : hours >= c.part_h ? 'part' : 'shade';
  }

  // The directions to the sun every 15 minutes of the day, while it is up.
  steps(date) {
    const { lat, lon, std_offset_h, dst } = this.Y.location, steps = [];
    for (let m = 0; m < 24 * 60; m += 15) {
      const p = sunPosition(clockToDate(date, m / 60, std_offset_h, dst), lat, lon);
      if (p.elevation > 0) steps.push(new THREE.Vector3(...sunVector(p)));
    }
    return steps;
  }

  // A spot gets the 15 minutes when the sun is up and no house or roof is in the way.
  hoursAt(x, z, steps, blockers, height = 8) {
    const origin = this.site.localToWorld(new THREE.Vector3(x, height, z));
    let n = 0;
    for (const dir of steps) {
      this.ray.set(origin, dir);
      if (!blockers.length || this.ray.intersectObjects(blockers, false).length === 0) n++;
    }
    return n / 4;
  }

  // Draw the map for a day. Returns the hours at each plant, in the order given.
  compute(date, plants) {
    this.site.updateMatrixWorld(true);
    const steps = this.steps(date), blockers = this.blockers(date);
    if (this.overlay.visible) {
      const g = this.canvas.getContext('2d'), img = g.createImageData(nx, nz), h = this.Y.house;
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const x = MAP.x0 + (i + 0.5) * MAP.cell, z = MAP.z0 + (j + 0.5) * MAP.cell;
          if (h && Math.abs(x) < h.width_ft / 2 && Math.abs(z) < h.depth_ft / 2) continue; // inside the house
          img.data.set([...classColor[this.classOf(this.hoursAt(x * FT, z * FT, steps, blockers))], 150], (j * nx + i) * 4);
        }
      }
      g.putImageData(img, 0, 0);
      this.texture.needsUpdate = true;
    }
    return plants.map((s) => this.hoursAt(s.x, s.z, steps, blockers, 12));
  }

  // The share of a bed in each sun class, from points about 2 ft apart. The hours of a point are the mean of `dates`.
  bedSun(bed, dates) {
    this.site.updateMatrixWorld(true);
    const days = dates.map((d) => [this.steps(d), this.blockers(d)]);
    const w = bed.x1_ft - bed.x0_ft, d = bed.z1_ft - bed.z0_ft, count = (v) => Math.min(8, Math.max(2, Math.ceil(v / 2)));
    const n = count(w), m = count(d), sun = { full: 0, part: 0, shade: 0 }, all = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) all.push([bed.x0_ft + ((i + 0.5) / n) * w, bed.z0_ft + ((j + 0.5) / m) * d]);
    const mine = all.filter(([x, z]) => inBed(bed, x, z)), spots = mine.length ? mine : all;
    for (const [x, z] of spots) {
      const hours = days.reduce((h, [steps, blockers]) => h + this.hoursAt(x * FT, z * FT, steps, blockers, 12), 0) / days.length;
      sun[this.classOf(hours)] += 1 / spots.length;
    }
    return sun;
  }

  // The side of the house a bed is on: the wall it is nearest to, as a compass direction out from that wall.
  facing(bed) {
    const h = this.Y.house;
    if (!h) return null;
    const cx = (bed.x0_ft + bed.x1_ft) / h.width_ft, cz = (bed.z0_ft + bed.z1_ft) / h.depth_ft;
    const c = (Math.abs(cx) > Math.abs(cz) ? new THREE.Vector3(Math.sign(cx), 0, 0) : new THREE.Vector3(0, 0, Math.sign(cz))).applyEuler(this.site.rotation);
    return compass(THREE.MathUtils.radToDeg(Math.atan2(c.x, -c.z)));
  }
}
