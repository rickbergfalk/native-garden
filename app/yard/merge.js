import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Merge the meshes of a group that share a material into one mesh, in the group's own frame.
// Instanced meshes that share a geometry and a material (the cone bristles) become one instanced mesh.
// Many small meshes are slow to draw; a few large ones are fast.
export function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), rel = new THREE.Matrix4();
  const out = new THREE.Group(), lists = new Map(), insts = new Map();
  group.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    rel.multiplyMatrices(inv, o.matrixWorld);
    if (o.isInstancedMesh) {
      const k = o.geometry.uuid + o.material.uuid;
      if (!insts.has(k)) insts.set(k, []);
      insts.get(k).push({ o, m: rel.clone() });
      return;
    }
    const m = o.material;
    const k = [m.type, m.color?.getHexString(), m.map?.uuid, m.vertexColors, m.side, m.emissive?.getHexString(), m.customProgramCacheKey?.(), m.alphaTest, m.roughness, m.transparent, o.geometry.index ? 'i' : 'n', Object.keys(o.geometry.attributes).sort().join()].join('|');
    if (!lists.has(k)) lists.set(k, { m, geos: [] });
    lists.get(k).geos.push(o.geometry.clone().applyMatrix4(rel));
  });
  for (const { m, geos } of lists.values()) {
    const merged = new THREE.Mesh(mergeGeometries(geos, false), m);
    for (const g of geos) g.dispose();
    merged.castShadow = merged.receiveShadow = true;
    merged.userData.merged = 'mesh';
    out.add(merged);
  }
  const a = new THREE.Matrix4(), c = new THREE.Color();
  for (const list of insts.values()) {
    const { geometry, material } = list[0].o;
    const im = new THREE.InstancedMesh(geometry, material, list.reduce((n, { o }) => n + o.count, 0));
    let k = 0;
    for (const { o, m } of list) {
      for (let i = 0; i < o.count; i++, k++) {
        o.getMatrixAt(i, a);
        im.setMatrixAt(k, a.premultiply(m));
        if (o.instanceColor) { o.getColorAt(i, c); im.setColorAt(k, c); }
      }
    }
    im.castShadow = true;
    im.userData.merged = 'instanced';
    out.add(im);
  }
  return out;
}
// Free what mergeByMaterial made. Shared geometries (such as the bristle shape) stay.
export function disposeMerged(g) {
  g.traverse((o) => {
    if (o.userData.merged === 'mesh') o.geometry.dispose();
    else if (o.userData.merged === 'instanced') o.dispose();
  });
}
