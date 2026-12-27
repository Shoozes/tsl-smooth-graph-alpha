import * as T from 'three/webgpu';
import { tracePoint } from './network.js';

function lightMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, alpha] of [[0, 1], [.13, .72], [.35, .28], [.65, .07], [1, 0]]) {
    gradient.addColorStop(at, 'rgba(255,255,255,' + alpha + ')');
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}

// Keep the scene accents separate from the two native graph batches. Only the
// handful of labeled stations and live packets need work on the animation clock.
export function ornaments(scene) {
  const map = lightMap();
  const batches = [];
  const transform = new T.Object3D();
  const tint = new T.Color();
  function batch(geometry, capacity, glow = false, surface) {
    const material = surface ?? new T.MeshBasicMaterial(glow ? {
      map, transparent: true, depthWrite: false, blending: T.AdditiveBlending
    } : {});
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    batches.push(mesh);
    return (point, size, color, brightness, x, y, z) => {
      if (mesh.count >= capacity) throw new RangeError('Flowchart instance capacity exceeded');
      transform.position.copy(point);
      transform.scale.setScalar(size);
      if (glow) transform.quaternion.copy(x);
      else transform.rotation.set(x, y, z);
      transform.updateMatrix();
      mesh.setMatrixAt(mesh.count, transform.matrix);
      mesh.setColorAt(mesh.count++, tint.set(color).multiplyScalar(brightness));
    };
  }
  const key = new T.DirectionalLight(0xfff7ea, 3.9);
  key.position.set(-4, 5, 2);
  const rim = new T.DirectionalLight(0xaecfff, 6);
  rim.position.set(5, 1, -4);
  const fill = new T.HemisphereLight(0xcad7ff, 0x7479ab, .68);
  scene.add(key, rim, fill);
  const core = batch(new T.SphereGeometry(1, 36, 24), 14, false,
    new T.MeshStandardMaterial({ roughness: .25, metalness: .18 }));
  const zero = new T.Matrix4().makeScale(0, 0, 0);
  const ring = batch(new T.TorusGeometry(1, .019, 5, 72), 36);
  const arc = batch(new T.TorusGeometry(1, .032, 6, 32, Math.PI * .76), 27);
  const halo = batch(new T.PlaneGeometry(), 24, true);
  const bead = batch(new T.SphereGeometry(1, 9, 6), 21);
  const diamond = batch(new T.TorusGeometry(1, .025, 5, 4), 4);
  const packet = new T.Vector3();
  const boardPlane = new T.Quaternion();
  function animate(camera, topology, indexed, step, fraction, turn) {
    for (const mesh of batches) mesh.count = 0;
    const { stations } = topology;
    stations.forEach(({ at, radius, step: rank }, i) => {
      const { color, enabled, shape, id } = indexed.nodes[i].data;
      const lit = enabled && step === rank;
      const light = enabled ? lit ? 1.5 : .68 : .08;
      if (topology.board) {
        if (lit) {
          packet.copy(at);
          packet.z = topology.vertical ? 22 : 36;
          halo(packet, topology.vertical ? 132 : 201, color, .46, boardPlane);
        }
        return;
      }
      const angle = turn + i * 1.83;
      const tilt = .88 + .25 * Math.sin(angle);
      const spin = Math.cos(angle * .67) * .66;
      core(at, radius * 1.02, enabled ? color : 0x525973, enabled ? .95 : .42, 0, 0, 0);
      halo(at, radius * 6.7, color, light * .67, camera.quaternion);
      if (shape === 'decision' || shape === 'mixer') {
        diamond(at, radius * 1.61, color, light, .25, .45 * Math.sin(turn), 0);
        diamond(at, radius * 1.84, color, light * .52, -.29, -.45 * Math.sin(turn), 0);
      }
      ring(at, radius * 1.39, color, light, tilt, spin, 0);
      arc(at, radius * 1.39, enabled ? 0xffffff : color, light, tilt, spin, angle * 1.35);
      ring(at, radius * 1.16, color, light * .58, -.49, -.8 - spin, 0);
      if (lit || shape === 'source' || id === 'orbit') {
        arc(at, radius * 1.68, color, light, -.33, spin, -angle);
        arc(at, radius * 1.68, color, light, -.33, spin, Math.PI - angle);
      }
      if (id === 'mix' || id === 'prism') {
        ['#ff425d', '#45ffab', '#668bff'].forEach((c, k) =>
          ring(at, radius * 1.47, c, .96, 1.2, k * 1.05 + turn, 0));
      }
    });
    for (const { data, from, to } of indexed.links) {
      if (!data.enabled || stations[from].step !== step) continue;
      const a = stations[from], b = stations[to];
      const distance = packet.copy(a.at).distanceTo(b.at);
      const scale = topology.width < 500 ? .57 : 1;
      const t = (a.radius + fraction * (distance - a.radius - b.radius)) / distance;
      for (let i = 6; i >= 0; i--) {
        const position = Math.max(0, t - i * 4 * scale / distance);
        if (topology.board) tracePoint(packet, a.at, b.at, topology.vertical, position);
        else packet.copy(a.at).lerp(b.at, position);
        bead(packet, (5.2 - i * .62) * scale, i ? data.color : 0xffffff, 2 - i * .23, 0, 0, 0);
      }
      if (topology.board) packet.z = 3;
      halo(packet, 66 * scale, data.color, 2.5, topology.board ? boardPlane : camera.quaternion);
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      // Three builds the WebGPU uniform buffer for the initial instance count.
      // Keep that size stable when the next step lights a different number of arcs.
      while (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, zero);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  return {
    animate,
    hide() { for (const mesh of batches) mesh.visible = false; },
    dispose() {
      for (const mesh of batches) {
        mesh.removeFromParent();
        mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      scene.remove(key, rim, fill);
      map.dispose();
    }
  };
}
