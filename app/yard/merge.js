import * as THREE from 'three';

// One geometry from many, each moved by its own matrix. It writes straight into the new arrays, without a copy of each part:
// this runs for each changed plant while the season plays. The parts have the same attributes.
const normals = new THREE.Matrix3();
function joinGeometries(parts) {
  const out = new THREE.BufferGeometry(), first = parts[0].g;
  let count = 0, corners = 0;
  for (const { g } of parts) { count += g.attributes.position.count; corners += g.index?.count ?? 0; }
  for (const [name, a] of Object.entries(first.attributes)) {
    const to = new a.array.constructor(count * a.itemSize);
    let at = 0;
    for (const { g, m } of parts) {
      const { array: from, count: n } = g.attributes[name], end = n * a.itemSize;
      if (name !== 'position' && name !== 'normal') to.set(end === from.length ? from : from.subarray(0, end), at);
      else {
        const e = name === 'position' ? m.elements : normals.getNormalMatrix(m).elements, w = name === 'position' ? 4 : 3;
        for (let i = 0; i < end; i += 3) {
          const x = from[i], y = from[i + 1], z = from[i + 2];
          let p = e[0] * x + e[w] * y + e[2 * w] * z, q = e[1] * x + e[w + 1] * y + e[2 * w + 1] * z, r = e[2] * x + e[w + 2] * y + e[2 * w + 2] * z;
          if (w === 4) { p += e[12]; q += e[13]; r += e[14]; } else { const l = Math.sqrt(p * p + q * q + r * r) || 1; p /= l; q /= l; r /= l; }
          to[at + i] = p; to[at + i + 1] = q; to[at + i + 2] = r;
        }
      }
      at += end;
    }
    out.setAttribute(name, new THREE.BufferAttribute(to, a.itemSize, a.normalized));
  }
  if (corners) {
    const to = new (count > 65535 ? Uint32Array : Uint16Array)(corners);
    let at = 0, base = 0;
    for (const { g } of parts) {
      const from = g.index.array, n = g.index.count;
      for (let i = 0; i < n; i++) to[at + i] = from[i] + base;
      at += n; base += g.attributes.position.count;
    }
    out.setIndex(new THREE.BufferAttribute(to, 1));
  }
  return out;
}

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
    lists.get(k).geos.push({ g: o.geometry, m: rel.clone() });
  });
  for (const { m, geos } of lists.values()) {
    const merged = new THREE.Mesh(joinGeometries(geos), m);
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
