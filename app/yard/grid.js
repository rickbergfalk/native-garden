// A grid on the ground of the plan, for a sense of scale. Its squares are 1 ft, or 5 ft when the view is far away.
import * as THREE from 'three';
import { FT } from './site.js';

const HALF = 100; // feet from the middle to the edge of the grid
const NEAR = 9; // pixels: a square of 1 ft that is smaller than this is too fine to see
const HEIGHT = 3.4; // inches: over the soil of a bed, under the plants
const KEY = 'plant-grid';

export class Grid {
  // chip: the button that names the scale and turns the grid on and off.
  constructor(site, cameras, chip) {
    Object.assign(this, { cameras, chip, editing: false });
    try { this.wanted = localStorage.getItem(KEY) !== '0'; } catch { this.wanted = true; }
    const lines = (step, skip, opacity) => {
      const at = [];
      for (let v = -HALF; v <= HALF; v += step) if (!skip || v % skip) at.push(v, 0, -HALF, v, 0, HALF, -HALF, 0, v, HALF, 0, v);
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity, depthWrite: false }));
      l.scale.setScalar(FT);
      l.position.y = HEIGHT;
      site.add(l);
      return l;
    };
    this.fine = lines(1, 5, 0.22);
    this.wide = lines(5, 0, 0.6);
    chip.onclick = () => { this.wanted = !this.wanted; try { localStorage.setItem(KEY, this.wanted ? '1' : '0'); } catch { /* only for this page */ } };
    this.update();
  }

  // Before each drawing: which squares fit the zoom.
  update() {
    const c = this.cameras.current, plan = this.editing && !!c.isOrthographicCamera, foot = plan ? (innerHeight * c.zoom * FT) / (c.top - c.bottom) : 0;
    this.wide.visible = plan && this.wanted;
    this.fine.visible = this.wide.visible && foot >= NEAR;
    this.chip.hidden = !plan;
    const text = !this.wanted ? 'Show the grid' : foot >= NEAR ? 'Small square: 1 ft, large: 5 ft' : 'Each square: 5 ft';
    if (this.chip.textContent !== text) this.chip.textContent = text;
  }
}
