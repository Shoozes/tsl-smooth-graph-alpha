import * as T from 'three/webgpu';
import { boardParts, boardColors } from './circuit.js';

// One instanced box batch for the physical board and one line batch for
// the routed connections. The graph's actual nodes are the activity LEDs.
export function hardware(scene, layout, palette) {
  const { tracks, base } = layout.board;
  const group = new T.Group();
  const material = new T.MeshStandardMaterial({ metalness: .31, roughness: .47 });
  // Three chooses uniform or vertex storage by mesh.count, but uploads
  // the entire matrix buffer. Keep the allocation exact at that boundary.
  let count = 0, placed = false;
  boardParts(layout, palette, () => count++);
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), material, count);
  const key = new T.DirectionalLight(0xfff7ea, 3.9);
  key.position.set(-4, 5, 2);
  const rim = new T.DirectionalLight(0xaecfff, 6);
  rim.position.set(5, 1, -4);
  group.add(key, rim, new T.HemisphereLight(0xcad7ff, 0x7479ab, .68), mesh);

  const wires = new T.BufferGeometry();
  const vertices = new Float32Array(layout.links.length * 30);
  let cursor = 0;
  for (let j = 0; j < tracks.length; j += 12) {
    for (let k = j; k < j + 10; k += 2) {
      vertices[cursor++] = tracks[k];
      vertices[cursor++] = tracks[k + 1];
      vertices[cursor++] = base - 2.8;
      vertices[cursor++] = tracks[k + 2];
      vertices[cursor++] = tracks[k + 3];
      vertices[cursor++] = base - 2.8;
    }
  }
  wires.setAttribute('position', new T.BufferAttribute(vertices, 3));
  const copper = new T.LineBasicMaterial({ transparent: true, depthWrite: false,
    opacity: Math.min(.82, 2.4 / Math.sqrt(Math.max(1, layout.links.length))) });
  if (vertices.length) group.add(new T.LineSegments(wires, copper));
  const matrix = new T.Matrix4(), color = new T.Color();
  function setTheme(theme) {
    let i = 0;
    boardParts(layout, theme, (x, y, z, w, h, d, tint) => {
      if (!placed) {
        mesh.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
      }
      mesh.setColorAt(i++, color.setHex(tint));
    });
    // Palette changes render on demand. Upload the new colors on that
    // draw even if there is no later orbit or camera animation.
    if (!placed) mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    placed = true;
    mesh.instanceColor.needsUpdate = true;
    copper.color.setHex(theme.light ? boardColors(theme)[2] : theme.nodes[0]);
  }
  setTheme(palette);
  scene.add(group);
  return {
    setTheme,
    dispose() {
      group.removeFromParent();
      wires.dispose();
      copper.dispose();
      mesh.dispose();
      mesh.geometry.dispose();
      material.dispose();
    }
  };
}
