import * as T from 'three';
import { createGraphLayer } from '../../dist/stage/index.js';

export { T };
export const tau = 2 * Math.PI;
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
export const pulse = (t, start, end, ramp = 0.8) => smooth(start, start + ramp, t) * smooth(end, end - ramp, t);
export function random(seed = 42) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function lights(scene, key = 0xffedcb, fill = 0xaaceff) {
  const lamp = new T.DirectionalLight(key, 3.1);
  lamp.position.set(-5, 7, 9);
  const rim = new T.DirectionalLight(fill, 2);
  rim.position.set(4, -2, 3);
  scene.add(lamp, rim, new T.HemisphereLight(fill, 0x665772, 1.4));
}
export function texture(w, h, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'), w, h);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
export function glowMap() {
  return texture(128, 128, (c) => {
    const gradient = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [stop, alpha] of [
      [0, 1],
      [0.08, 0.94],
      [0.18, 0.48],
      [0.38, 0.18],
      [0.66, 0.055],
      [1, 0]
    ])
      gradient.addColorStop(stop, 'rgba(255,255,255,' + alpha + ')');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 128, 128);
  });
}
export function dust(scene, n, size, color, seed = 52, range = 32) {
  const rng = random(seed),
    pts = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pts[i] = (rng() - 0.5) * range;
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pts, 3));
  const cloud = new T.Points(
    g,
    new T.PointsMaterial({
      size,
      color,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
      map: glowMap(),
      blending: T.AdditiveBlending
    })
  );
  scene.add(cloud);
  return cloud;
}
export function line(parent, points, color, opacity = 1) {
  const l = new T.Line(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
  );
  parent.add(l);
  return l;
}
export function graph(scene, nodes, links, options) {
  const layer = createGraphLayer(T, nodes, links, options);
  scene.add(layer.group);
  return layer;
}
export function instances(scene, geometry, material, n) {
  const mesh = new T.InstancedMesh(geometry, material, n);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}
const matrix = new T.Object3D();
export function place(mesh, i, x, y, z, w, h = w, d = w, angle = 0) {
  matrix.position.set(x, y, z);
  matrix.scale.set(w, h, d);
  matrix.rotation.set(0, 0, angle);
  matrix.updateMatrix();
  mesh.setMatrixAt(i, matrix.matrix);
}
export function sprite(parent, map, color, size, x = 0, y = 0, z = 0) {
  const obj = new T.Sprite(
    new T.SpriteMaterial({ map, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false })
  );
  obj.position.set(x, y, z);
  obj.scale.setScalar(size);
  parent.add(obj);
  return obj;
}
export function release(root) {
  const seen = new Set();
  function free(item) {
    if (!item?.dispose || seen.has(item)) return;
    seen.add(item);
    item.dispose();
  }
  root.traverse((o) => {
    if (o.isInstancedMesh) free(o);
    free(o.geometry);
    if (o.material)
      for (const m of [o.material].flat()) {
        for (const k of Object.values(m)) if (k?.isTexture) free(k);
        free(m);
      }
  });
  root.clear();
}
