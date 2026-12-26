// One plant on a round of soil with a ruler, for the plant picker: a live view that turns with the
// mouse, and small still pictures. It draws only when something changes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeRng } from './parts.js';
import { withSizes } from './species.js';
import { plantCalendar, plantState } from './season.js';
import { mergeByMaterial, disposeMerged } from './yard/merge.js';

const FOV = 30, TILT = 0.17; // the view looks down a little, radians

// A species ready to draw. sizes: see withSizes in species.js. The yard may hold the same species
// with other sizes, so this starts from the look file itself (baseP).
export class PlantModel {
  constructor(sp, sizes = 'exaggerated') {
    this.sp = sp;
    this.dieOff = false;
    this.P = withSizes(sp.baseP ?? sp.P, sizes);
    this.looks = sp.mod.sharedLooks(this.P, 1);
    // Most species are full-grown after 5 years. One with an age limit (a tree) grows longer.
    this.fullYear = this.P.season.age_limit ? this.P.season.age_limit - 1 : 5;
    this.setSeed(7);
  }

  setSeed(seed) {
    this.seed = seed;
    this.cal = plantCalendar(this.sp.plant, this.P.season, makeRng(seed * 7 + 3));
    this.frame = null;
  }

  state(year, day) { return plantState({ ...this.cal, dieOff: this.dieOff }, day, year); }

  build(year, day, st = this.state(year, day)) {
    const holder = new THREE.Group();
    if (!st.gone) holder.add(this.sp.mod.buildPlant(this.P, this.sp.plant, this.seed, this.looks, st).root);
    return mergeByMaterial(holder);
  }

  // The middle of bloom, or of summer for a plant that is still too young to bloom.
  get showDay() { return this.fullYear < this.cal.firstBloomYear ? 200 : Math.round((this.cal.bloomStart + this.cal.bloomEnd) / 2); }

  // The space of the full-grown plant, so that a young plant looks small in the same view.
  get full() {
    if (!this.frame) {
      this.frame = new THREE.Box3();
      for (const day of [this.showDay, Math.min(300, Math.round(this.cal.bloomEnd + 30))]) {
        const g = this.build(this.fullYear, day, plantState(this.cal, day, this.fullYear)); // also when it dies before that year
        this.frame.expandByObject(g);
        disposeMerged(g);
      }
      this.frame.min.y = 0;
    }
    return this.frame;
  }
}

export class PlantView {
  // live: the canvas goes in the page and turns with the mouse. Otherwise use shot().
  constructor({ live = false, onChange = () => {} } = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.dom = this.renderer.domElement;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color();
    this.sky = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.soil = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#a08a68', roughness: 1 }));
    this.soil.receiveShadow = true;
    this.ruler = new THREE.Group();
    this.scene.add(this.sky, this.sun, this.soil, this.ruler);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 4000);
    this.plant = null;
    this.dom.addEventListener('webglcontextrestored', onChange); // a phone can take the graphics away for a moment
    if (live) {
      this.controls = new OrbitControls(this.camera, this.dom);
      Object.assign(this.controls, { enablePan: false, minPolarAngle: 0.15, maxPolarAngle: Math.PI / 2 - 0.02 });
      this.controls.addEventListener('change', onChange);
    }
  }

  setSize(w, h, ratio = 1) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // Light, soil, ruler and camera for a space (a Box3). angle: where the camera stands, radians around the plant.
  aim(model, box, { ruler = false, angle = 0.35 } = {}) {
    const P = model.P, size = box.getSize(new THREE.Vector3()), reach = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z, 3);
    this.scene.background.set(P.background && P.background !== '#f4f1e8' ? P.background : '#b9c4b4');
    this.sky.color.set(P.sky_color); this.sky.groundColor.set(P.ground_color); this.sky.intensity = P.sky_intensity;
    this.sun.color.set(P.sun_color); this.sun.intensity = P.sun_intensity;
    const r = Math.hypot(reach, size.y) * 1.2;
    this.sun.position.set(...(P.sun_position || [12, 30, 18])).normalize().multiplyScalar(r * 3);
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: r * 0.5, far: r * 6 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.05;
    this.soil.scale.setScalar(reach * 1.5);
    this.drawRuler(ruler ? size.y : 0, reach);
    const tan = Math.tan((FOV / 2) * Math.PI / 180), wide = reach * (ruler ? 1.3 : 1);
    const far = Math.max((size.y * 0.55 + reach * 0.15) / tan, wide / (tan * this.camera.aspect)) * 1.06 + reach * 0.6;
    const mid = new THREE.Vector3(0, size.y * 0.47, 0);
    this.camera.position.set(Math.sin(angle) * Math.cos(TILT), Math.sin(TILT), Math.cos(angle) * Math.cos(TILT)).multiplyScalar(far).add(mid);
    this.camera.lookAt(mid);
    if (this.controls) { this.controls.target.copy(mid); Object.assign(this.controls, { minDistance: far * 0.15, maxDistance: far * 1.6 }); this.controls.update(); }
  }

  // A post with a mark at each foot, or at each half foot beside a small plant.
  drawRuler(height, reach) {
    for (const m of [...this.ruler.children]) { this.ruler.remove(m); m.geometry.dispose(); m.material.dispose(); }
    if (!height) return;
    this.band = height > 30 ? 12 : height > 8 ? 6 : 1;
    const w = Math.max(0.25, height * 0.018);
    for (let i = 0; i < Math.ceil(height / this.band); i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, this.band, w), new THREE.MeshStandardMaterial({ color: i % 2 ? '#4a4a48' : '#f4f2ea', roughness: 1 }));
      m.position.set(-reach * 1.12, (i + 0.5) * this.band, 0);
      this.ruler.add(m);
    }
  }

  show(plant) {
    if (this.plant) { this.scene.remove(this.plant); disposeMerged(this.plant); }
    this.plant = plant;
    if (plant) this.scene.add(plant);
  }

  draw() { this.renderer.render(this.scene, this.camera); }

  // A still picture into a 2D canvas. box: the space to show (default: this plant alone fills the picture).
  // Returns false when the drawing did not arrive (seen on a Pixel 7): try again later.
  shot(model, year, day, canvas, box = null) {
    const plant = model.build(year, day);
    this.show(plant);
    let space = box;
    if (!space) { space = new THREE.Box3().setFromObject(plant); space.min.y = 0; }
    this.camera.aspect = canvas.width / canvas.height;
    this.camera.updateProjectionMatrix();
    this.aim(model, space.isEmpty() ? model.full : space);
    const { width: w, height: h } = canvas;
    if (this.dom.width !== w || this.dom.height !== h) { this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); }
    this.draw();
    this.show(null);
    // Read the pixels directly: this waits for the drawing, and a copy with drawImage can come out empty on a phone.
    const gl = this.renderer.getContext(), row = w * 4, data = new Uint8Array(row * h);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const all = new Uint32Array(data.buffer);
    if (all.every((v) => v === all[0])) return false; // each picture has at least soil
    const image = new ImageData(w, h);
    for (let y = 0; y < h; y++) image.data.set(data.subarray((h - 1 - y) * row, (h - y) * row), y * row); // WebGL starts at the bottom
    canvas.getContext('2d', { willReadFrequently: true }).putImageData(image, 0, 0); // the option keeps the picture out of graphics memory
    return true;
  }
}
