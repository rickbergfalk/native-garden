// Small tube-shaped flowers from a few triangles and one painted texture: lobelia-siphilitica.js and
// gentianella-quinquefolia.js. The leaves, the stems and the geometry builder come from daisy.js. Units are inches; +Y is up.
//
// The texture is data, not color: red = shade of the vertex color, green = how much it turns pale (toward
// P.accent_color). So one texture serves flowers of each color, and brown, dry ones. It has 4 columns of u. The species
// module paints columns 0 to 2; column 3 stays plain, for capsules and stalks.

import * as THREE from 'three';
import { TAU, UP, V, rgb } from './daisy.js';

const f3 = (x) => Number(x).toFixed(3);
const INSET = 0.012; // Keeps the smaller mip levels of one column out of the next.
export const PLAIN = 3;
const inCol = (col, t) => col / 4 + INSET + t * (0.25 - 2 * INSET);
export const tone = (shade, pale = 0) => `rgb(${Math.round(shade * 255)},${Math.round(pale * 255)},0)`;

// paint: a list of functions (g, w, h), one per column. Each draws on a clear ground w x h; the top (y = 0) is v = 0.
function atlas(paint) {
  const C = 128, W = 4 * C, H = 128, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  paint.forEach((draw, i) => { g.save(); g.beginPath(); g.rect(i * C, 0, C, H); g.clip(); g.translate(i * C, 0); draw(g, C, H); g.restore(); });
  g.fillStyle = tone(1); g.fillRect(PLAIN * C, 0, C, H);
  // Own mipmaps: values are averaged by alpha, so clear pixels make no dark fringe.
  const levels = [{ data: new Uint8Array(g.getImageData(0, 0, W, H).data), width: W, height: H }];
  for (let p = levels[0]; p.width > 1 || p.height > 1; p = levels[levels.length - 1]) {
    const w = Math.max(1, p.width >> 1), h = Math.max(1, p.height >> 1), sx = p.width > 1 ? 1 : 0, sy = p.height > 1 ? 1 : 0, d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, gg = 0, a = 0, wt = 0;
      for (const [dx, dy] of [[0, 0], [sx, 0], [0, sy], [sx, sy]]) {
        const j = ((y * (1 + sy) + dy) * p.width + x * (1 + sx) + dx) * 4, k = p.data[j + 3] + 0.01;
        r += p.data[j] * k; gg += p.data[j + 1] * k; a += p.data[j + 3]; wt += k;
      }
      const o = (y * w + x) * 4;
      d[o] = r / wt; d[o + 1] = gg / wt; d[o + 3] = a / 4;
    }
    levels.push({ data: d, width: w, height: h });
  }
  const t = new THREE.DataTexture(levels[0].data, W, H, THREE.RGBAFormat);
  Object.assign(t, { mipmaps: levels, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
  return t;
}

// Artistic license: the petals get extra light (P.flower_glow), so that they show at yard distance. through: the sun behind the
// petal. wrap: the sun from any side. sky: sky light.
export function corollaMaterial(P, paint) {
  const G = P.flower_glow, A = rgb(P.accent_color).map(f3).join(', ');
  const m = new THREE.MeshStandardMaterial({ map: atlas(paint), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true, roughness: 0.8,
    // Write the color and keep the canvas alpha, so a part-covered pixel does not show the page.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
  float isPetal = 1.0 - step( 0.75, vMapUv.x );
  vec2 tx = vMapUv * vec2( textureSize( map, 0 ) );
  float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) );
  // No smaller level than 64 px wide, so the texture's columns do not blend together.
  vec4 petalTx = textureLod( map, vMapUv, min( lod, 3.0 ) );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float bright = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) );
  diffuseColor.rgb = mix( diffuseColor.rgb * petalTx.r, vec3( ${A} ) * bright, petalTx.g * ${f3(P.accent_share)} );
  diffuseColor.a = petalTx.a;`)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.a = smoothstep( 0.25, 0.55, diffuseColor.a * ( 1.0 + 0.25 * lod ) );
  if ( diffuseColor.a < 0.04 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );') // Both faces use the builder's normals.
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  {
    float behind = 0.5 - 0.5 * dot( geometryViewDir, directLight.direction );
    reflectedLight.directDiffuse += directLight.color * material.diffuseColor * isPetal * ( ${f3(G.through)} * behind * behind + ${f3(G.wrap)} );
  }
#endif
#if NUM_HEMI_LIGHTS > 0
  irradiance += isPetal * ${f3(G.sky)} * hemisphereLights[ 0 ].skyColor;
#endif`);
  };
  const key = `corolla|${[G.through, G.wrap, G.sky, P.accent_share].map(f3).join(',')}|${A}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// Rings around the axis d from `at`, with `sides` sides. rings: [distance, radius, color]. A radius of 0 makes a point. The normals lean up.
export function corollaTube(b, at, d, rings, sides, col, turn = 0) {
  const e1 = V(0, 0, 0).crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), e2 = V(0, 0, 0).crossVectors(d, e1), first = b.count(), last = rings.length - 1;
  rings.forEach(([t, r, c], j) => {
    for (let s = 0; s <= sides; s++) { // One column more than sides: the last one closes the ring, with its own u.
      const a = turn + (TAU * s) / sides, x = Math.cos(a), y = Math.sin(a), nx = e1.x * x + e2.x * y, ny = e1.y * x + e2.y * y, nz = e1.z * x + e2.z * y;
      b.vert(at.x + d.x * t + nx * r, at.y + d.y * t + ny * r, at.z + d.z * t + nz * r, nx, ny + 0.35, nz, c, inCol(col, s / sides), INSET + (j / last) * (1 - 2 * INSET));
    }
  });
  for (let j = 0; j < last; j++) for (let s = 0; s < sides; s++) {
    const a = first + j * (sides + 1) + s, n = a + sides + 1;
    if (rings[j][1] > 0) b.tri(a, a + 1, n);
    if (rings[j + 1][1] > 0) b.tri(a + 1, n + 1, n);
  }
}

// A petal: a strip along the points pts, w wide at each, across the direction `side`. n: its normal.
export function petal(b, pts, side, widths, n, colors, col) {
  const first = b.count(), last = pts.length - 1;
  pts.forEach((p, j) => { for (const o of [-1, 1]) b.vert(p.x + side.x * o * widths[j], p.y + side.y * o * widths[j], p.z + side.z * o * widths[j], n.x + side.x * o * 0.4, n.y, n.z + side.z * o * 0.4, colors[j], inCol(col, (o + 1) / 2), INSET + (j / last) * (1 - 2 * INSET)); });
  b.rows(first, pts.length, 2);
}
