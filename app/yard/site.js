// The place a garden is in: the ground, and (if the yard file has one) the house, the driveway,
// the sidewalk, the street and the guessed neighbor houses. A yard file with no `house` is open land.
import * as THREE from 'three';

export const FT = 12; // Scene units are inches.
export const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
export function box(w, h, d, color, x, y, z, { shadow = true } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? mat(color) : color);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// Returns the site group, the meshes that block the sun, and a switch for the neighbor houses.
export function buildSite(scene, Y) {
  const facing = Y.house?.facing_deg ?? 180;
  const obstacles = [];
  let neighborGroups = [], neighborObstacles = [];
  // The site group holds everything in the house's own frame: +z out the front door, +x to the right
  // of a person who faces the front door. It turns so the front faces house.facing_deg.
  const site = new THREE.Group();
  site.rotation.y = THREE.MathUtils.degToRad(180 - facing);
  scene.add(site);
  // Ground: lawn, driveway, sidewalk, street. All in feet from the house center, scaled to inches.
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(220 * FT, 64), mat('#93a86d', { roughness: 1 }));
  lawn.rotation.x = -Math.PI / 2;
  lawn.receiveShadow = true;
  scene.add(lawn);
  const S = Y.site;
  if (Y.house) buildHouseLot();

  function buildHouseLot() {
    const hw = Y.house.width_ft / 2, hd = Y.house.depth_ft / 2;
    const flat = (x0, x1, z0, z1, color, y = 0.4) => {
      const m = box((x1 - x0) * FT, 0.8, (z1 - z0) * FT, color, ((x0 + x1) / 2) * FT, y, ((z0 + z1) / 2) * FT, { shadow: false });
      site.add(m);
      return m;
    };
    flat(S.driveway.x0_ft, S.driveway.x1_ft, hd, S.sidewalk_ft, '#4a4a4c');
    flat(-120, 120, S.sidewalk_ft, S.sidewalk_ft + S.sidewalk_width_ft, '#c9c6bd', 0.6);
    flat(-120, 120, S.sidewalk_ft + S.sidewalk_width_ft + (S.boulevard_ft ?? 6), S.sidewalk_ft + S.sidewalk_width_ft + (S.boulevard_ft ?? 6) + 30, '#3f4042', 0.3);
    // The house: a box with a gable roof whose ridge runs front to back.
    function makeHouse(dx) {
      const g = new THREE.Group();
      g.position.x = dx;
      const h = Y.house, w = h.width_ft * FT, d = h.depth_ft * FT, eave = h.eave_ft * FT, rise = (h.ridge_ft - h.eave_ft) * FT;
      const siding = mat('#cfc3a8'), roofMat = mat('#5d524b');
      const body = box(w, eave, d, siding, 0, eave / 2, 0);
      const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]), { depth: d, bevelEnabled: false }), siding);
      gable.position.set(0, eave, -d / 2);
      const o = 12, slope = Math.atan2(rise, w / 2 + o), len = Math.hypot(w / 2 + o, rise);
      const roofs = [-1, 1].map((s) => {
        // The slab runs from the overhanging eave edge up to the ridge, 2.5 in above the gable's slope.
        const yEdge = eave - (o * rise) / (w / 2);
        const r = box(len, 5, d + 2 * o, roofMat, (s * (w / 2 + o)) / 2, (yEdge + eave + rise) / 2 + 2.5 * Math.cos(slope), 0);
        r.rotation.z = -s * slope;
        return r;
      });
      for (const m of [gable]) { m.castShadow = true; m.receiveShadow = true; }
      g.add(body, gable, ...roofs);
      obstacles.push(body, gable, ...roofs);
      return g;
    }
    const house = makeHouse(0);
    site.add(house);
    {
      // Details on the front wall, to match the street photo: garage door, front door, windows, porch.
      const h = Y.house, zf = hd * FT + 0.6;
      const panel = (x0, x1, y0, y1, color) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) * FT, (y1 - y0) * FT), mat(color));
        m.position.set(((x0 + x1) / 2) * FT, ((y0 + y1) / 2) * FT, zf);
        m.receiveShadow = true;
        house.add(m);
      };
      panel(h.garage_door.x0_ft, h.garage_door.x1_ft, 0, h.garage_door.height_ft, '#f1efe8');
      panel(h.front_door.x_ft, h.front_door.x_ft + h.front_door.width_ft, 0.2, h.front_door.height_ft, '#7a2f2a');
      panel(10, 16, 2.5, 7, '#39424a');
      for (const x of [5, 10, 15]) panel(x, x + 3, 12, 16.5, '#39424a');
      panel(-12, -6, 12, 16, '#39424a');
      // Solar panels on the left roof slope (front half), as in the photo.
      const rise = (h.ridge_ft - h.eave_ft) * FT, slope = Math.atan2(rise, hw * FT);
      const sp = box(Math.hypot(hw * FT, rise) * 0.7, 2, hd * FT * 0.9, '#1f2733', -hw * FT * 0.5, h.eave_ft * FT + rise * 0.5 + 6, hd * FT * 0.45, { shadow: false });
      sp.rotation.z = slope;
      house.add(sp);
      const p = h.porch, pz0 = hd, pz1 = hd + p.depth_ft;
      site.add(box((p.x1_ft - p.x0_ft) * FT, 18, p.depth_ft * FT, '#cfccc4', ((p.x0_ft + p.x1_ft) / 2) * FT, 9, ((pz0 + pz1) / 2) * FT));
      for (const x of [p.x0_ft + 0.6, (p.x0_ft + p.x1_ft) / 2, p.x1_ft - 0.6]) {
        site.add(box(10, p.roof_ft * FT, 10, '#f3f1ea', x * FT, (p.roof_ft * FT) / 2, (pz1 - 0.6) * FT));
      }
      const porchRoof = box((p.x1_ft - p.x0_ft + 1) * FT, 10, (p.depth_ft + 1) * FT, '#5d524b', ((p.x0_ft + p.x1_ft) / 2) * FT, p.roof_ft * FT + 5, ((pz0 + pz1 + 1) / 2) * FT);
      site.add(porchRoof);
      obstacles.push(porchRoof);
    }
    const houseObstacles = obstacles.length;
    neighborGroups = [-1, 1].map((s) => {
      const n = makeHouse(s * (Y.house.width_ft + Y.neighbors.gap_ft) * FT);
      site.add(n);
      return n;
    });
    neighborObstacles = obstacles.splice(houseObstacles);
  }

  // Compass: an arrow on the lawn that points north, outside the house's turn.
  {
    const shape = new THREE.Shape([new THREE.Vector2(0, 60), new THREE.Vector2(-18, -30), new THREE.Vector2(0, -15), new THREE.Vector2(18, -30)]);
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat('#b8352c'));
    arrow.rotation.x = -Math.PI / 2;
    const at = new THREE.Vector3(-36 * FT, 1, 30 * FT).applyEuler(site.rotation);
    arrow.position.set(at.x, 1.2, at.z);
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); g.font = 'bold 52px system-ui'; g.fillStyle = '#b8352c'; g.textAlign = 'center'; g.fillText('N', 32, 52);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
    label.scale.set(40, 40, 1);
    label.position.set(at.x, 30, at.z - 90);
    scene.add(arrow, label);
  }
  const setNeighbors = (on) => { for (const n of neighborGroups) n.visible = on; };
  return { site, obstacles, neighborObstacles, setNeighbors };
}
