import { chipPackage } from './chip.js';
import * as T from 'three/webgpu';

// A single instanced batch for the substrate, packages, pins and passives.
export function motherboard(scene, layout) {
  const { vertical, stations } = layout;
  const w = vertical ? 350 : layout.width - 80, h = vertical ? layout.height - 28 : 426;
  const parts = [];
  const add = (x, y, z, width, height, depth, color, rotation = 0) => parts.push({ x, y, z, width, height, depth, color, rotation });
  const gold = 0xd49b55;
  const dark = 0x151c26;
  const edge = 0x347c78;
  add(0, 0, -12, w, h, 14, 0x0c3034);
  add(0, 0, -17, w + 2, h + 2, 2, gold);
  for (const sign of [-1, 1]) {
    add(sign * (w/2 - 6), 0, -5, 1, h - 12, .5, edge);
    add(0, sign * (h/2 - 6), -5, w - 12, 1, .5, edge);
    for (const side of [-1, 1]) {
      const x = sign * (w/2 - 18), y = side * (h/2 - 18);
      add(x, y, -4, 13, 13, 3, gold);
      add(x, y, -2, 8, 8, 2, dark);
      add(x, y, 0, 5, 1, 2, 0x959281);
    }
    for (let i = 0; i < 6; i++) {
      const d = 11 + i * 3;
      add(sign * (w/2 - d), 0, -4.8, 1, h - 90 - i * 12, .5, edge);
      add(0, sign * (h/2 - d), -4.8, w - 94 - i * 12, 1, .5, edge);
    }
  }
  for (let i = -15; i <= 15; i++) {
    if (i % 8 === 0) continue;
    if (vertical) add(-w/2 + 7, i * 9, -4, 14, 6, 2, gold);
    else add(i * 11, -h/2 + 8, -4, 8, 16, 2, gold);
  }
  // Etched auxiliary tracks terminate in small plated vias beside each IC.
  const etch = (u, v, length, angle) => {
    const du = Math.cos(angle) * length, dv = Math.sin(angle) * length;
    add(u + du / 2, v + dv / 2, -4.5, length + .5, vertical ? .75 : 1.25, .4, edge, angle);
    return [u + du, v + dv];
  };
  for (const sign of [-1, 1]) {
    for (const side of [-1, 1]) {
      for (let j = 0; j < 8; j++) {
        const t = sign === 1 ? 0 : Math.PI;
        const x = vertical ? sign * (103 + 4 * j) : sign * (145 + j * 6);
        const y = vertical ? side * (21 + 4 * j) : side * (96 + j * 7);
        const [u, v] = etch(x, y, vertical ? 14 : 128, t);
        const [a, b] = etch(u, v, vertical ? 20 : 37, t + sign * side * Math.PI / 4);
        const [c, d] = etch(a, b, vertical ? 13 : 30, t);
        add(c, d, -4, 3, 3, 1, gold);
      }
    }
  }
  const strips = [];
  for (const { id, at: { x, y } } of stations) {
    const large = id === 'cpu' || id === 'mux' || stations.length === 4;
    const width = vertical ? (large ? 112 : 90) : 126;
    const height = vertical ? 58 : large ? 128 : 94;
    const scale = vertical ? .65 : 1;
    strips.push(chipPackage(add, x, y, width, height, scale, vertical) - 1);
  }
  const material = new T.MeshStandardMaterial({ roughness: .47, metalness: .31 });
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), material, parts.length);
  const matrix = new T.Matrix4(), color = new T.Color(), size = new T.Vector3();
  parts.forEach(({ x, y, z, width, height, depth, color: shade, rotation }, i) => {
    mesh.setMatrixAt(i, matrix.makeRotationZ(rotation).scale(size.set(width, height, depth)).setPosition(x, y, z));
    mesh.setColorAt(i, color.set(shade));
  });
  scene.add(mesh);
  return {
    show(active) { mesh.visible = active; },
    update(indexed) {
      strips.forEach((index, i) => {
        const node = indexed.nodes[i].data;
        mesh.setColorAt(index, color.set(node.color).multiplyScalar(node.enabled ? 3 : .12));
      });
      mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      material.dispose();
    }
  };
}
