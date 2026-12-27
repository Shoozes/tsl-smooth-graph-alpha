import * as T from 'three/webgpu';
import { attribute, mix, normalView, positionLocal, uniform } from 'three/tsl';

// Draw the level transition as one instanced mesh using the graph's camera
// and device. Only the progress uniform changes while the points travel.
export function createDrift(capacity, chip = false) {
  const scene = new T.Scene();
  const geometry = chip ? new T.BoxGeometry(2, 1.52, .34).toNonIndexed() : new T.IcosahedronGeometry(1, 1);
  geometry.isInstancedBufferGeometry = true;
  geometry.instanceCount = 1;
  const progress = uniform(1);
  function field(name, size) {
    const values = new T.InstancedBufferAttribute(new Float32Array(capacity * size), size);
    geometry.setAttribute(name, values.setUsage(T.DynamicDrawUsage));
    return values;
  }
  const start = field('originPoint', 4), end = field('destinationPoint', 4);
  const first = field('originTint', 3), last = field('destinationTint', 3);
  const material = new T.MeshBasicNodeMaterial();
  const point = mix(attribute('originPoint', 'vec4'), attribute('destinationPoint', 'vec4'), progress);
  const hue = mix(attribute('originTint', 'vec3'), attribute('destinationTint', 'vec3'), progress);
  material.positionNode = point.xyz.add(positionLocal.mul(point.w));
  material.colorNode = hue.mul(normalView.z.mul(.48).add(.65));
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const tint = new T.Color();
  return {
    chip,
    capacity,
    set(points) {
      geometry.instanceCount = points.length;
      points.forEach(({ from, to, r0, r1, color0, color1 }, i) => {
        start.setXYZW(i, from.x, from.y, from.z, r0);
        end.setXYZW(i, to.x, to.y, to.z, r1);
        tint.set(color0);
        first.setXYZ(i, tint.r, tint.g, tint.b);
        tint.set(color1);
        last.setXYZ(i, tint.r, tint.g, tint.b);
      });
      start.needsUpdate = end.needsUpdate = first.needsUpdate = last.needsUpdate = true;
    },
    sample(t) {
      progress.value = t;
      return scene;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    }
  };
}
