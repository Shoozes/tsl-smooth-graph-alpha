import * as T from 'three/webgpu';
import { attribute, float, fract, mix, positionLocal, uniform, uv, vec2, vec3 } from 'three/tsl';
import { createSilicon } from './silicon.js';

// One position for each physical gate. Zooming never alters this graph.
const grid = (i, pitch) => [((i % 4) - 1.5) * pitch, (1.5 - Math.floor(i / 4)) * pitch];
const palette = [0x27ecc3, 0x43cfff, 0xffac42, 0xbb95ff];
const linear = hex => new T.Color(hex).getHex(T.LinearSRGBColorSpace);
const high = palette.map(linear);
const tracks = palette.map(hex => linear(new T.Color(hex).multiplyScalar(.53)));
const dark = linear(0x344561);

// Two static endpoint attributes and one clock serve every high signal.
// Only changing a logic input updates the per-wire enable bits.
function signals(scene, nodes, links, values) {
  const plane = new T.PlaneGeometry(1, 1);
  plane.isInstancedBufferGeometry = true;
  plane.instanceCount = links.length;
  const a = new T.InstancedBufferAttribute(new Float32Array(links.length * 4), 4);
  const b = new T.InstancedBufferAttribute(new Float32Array(links.length * 3), 3);
  const enabled = new T.InstancedBufferAttribute(new Float32Array(links.length), 1);
  plane.setAttribute('startPoint', a);
  plane.setAttribute('endPoint', b);
  plane.setAttribute('charged', enabled);
  links.forEach(({ source, target }, i) => {
    const p = nodes[source].initialPosition, q = nodes[target].initialPosition;
    a.setXYZW(i, p.x, p.y, p.z, (source >> 2) * .076);
    b.setXYZ(i, q.x, q.y, q.z);
  });
  const clock = uniform(0);
  const start = attribute('startPoint', 'vec4');
  const at = mix(start.xyz, attribute('endPoint', 'vec3'), fract(clock.sub(start.w)));
  const intensity = float(1).sub(uv().sub(.5).length().mul(2)).max(0);
  const material = new T.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending
  });
  const along = attribute('endPoint', 'vec3').xy.sub(start.xy).normalize();
  const across = vec2(along.y.negate(), along.x);
  const offset = along.mul(positionLocal.x.mul(3.2)).add(across.mul(positionLocal.y.mul(1.4)));
  material.positionNode = at.add(vec3(offset, .39));
  material.colorNode = vec3(.57, 1, .92).mul(intensity.mul(3.4));
  material.opacityNode = intensity.mul(attribute('charged', 'float'));
  const mesh = new T.Mesh(plane, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  function update() {
    for (let i = 0; i < links.length; i++) enabled.array[i] = links[i].data.remote ? 0 : values[links[i].source];
    enabled.needsUpdate = true;
  }
  update();
  return {
    update,
    advance(dt) { clock.value = (clock.value + dt * .0011) % 1; },
    dispose() {
      mesh.removeFromParent();
      plane.dispose();
      material.dispose();
    }
  };
}

export function createDie(scene, chip) {
  const logic = createSilicon(chip);
  const nodes = [], links = [], banks = [], cells = [];
  const blocks = [];
  const slab = (x, y, z, w, h, depth, color) => blocks.push([x, y, z, w, h, depth, color]);
  const gold = 0xeaac5b;
  slab(0, 0, -15, 883, 883, 22, 0x152329);
  slab(0, 0, -5, 865, 865, 4, gold);
  slab(0, 0, -3, 859, 859, 4, 0x15243a);
  slab(0, 0, 0, 823, 823, 6, 0x081321);
  for (const side of [-1, 1]) {
    for (let i = -59; i <= 59; i++) {
      if (i % 15 === 0) continue;
      slab(side * 425, i * 7, -.5, 17, 4, 3, gold);
      slab(i * 7, side * 425, -.5, 4, 17, 3, gold);
    }
    for (let i = -2; i <= 2; i++) {
      slab(i * 200 + side * 4, 0, 3, 1.1, 807, 1, 0xb88354);
      slab(0, i * 200 + side * 4, 3, 807, 1.1, 1, 0xb88354);
    }
  }
  const tint = i => (i + (i >> 2)) % 4;
  for (let bank = 0; bank < 16; bank++) {
    const [bx, by] = grid(bank, 200);
    const accent = palette[tint(bank)];
    banks.push(new T.Vector3(bx, by, 12));
    slab(bx, by, 5, 190, 190, 5, 0x344457);
    slab(bx, by, 7, 188, 188, 2, 0x0d1726);
    for (const sign of [-1, 1]) {
      slab(bx, by + sign * 93, 8, 182, 1, .5, accent);
      for (let i = -20; i <= 20; i++) {
        slab(bx + sign * 93, by + i * 4.3, 8, 3, 2, 1, i % 5 ? 0x537686 : gold);
      }
    }
    for (let cell = 0; cell < 16; cell++) {
      const [dx, dy] = grid(cell, 46);
      const x = bx + dx, y = by + dy;
      cells.push(new T.Vector3(x, y, 12));
      slab(x, y, 8.5, 42, 42, 2, 0x425368);
      slab(x, y, 9.4, 41.5, 41.5, .5, (cell + (cell >> 2)) % 2 ? 0x172739 : 0x0d1928);
      for (const sign of [-1, 1]) {
        slab(x, y + sign * 19.7, 9.7, 38, .25, .2, accent);
        for (let i = 0; i < 4; i++) {
          slab(x + sign * 20.4, y + (i - 1.5) * 10, 9.9, 1.7, 1, .6, gold);
        }
      }
      for (let gate = 0; gate < 16; gate++) {
        const [gy, gx] = grid(gate, 10);
        const id = nodes.length;
        const at = new T.Vector3(x - gx, y - gy, 11.5);
        slab(at.x, at.y, 10, 5, 3.8, .8, 0x06111e);
        nodes.push({ id, initialPosition: at, data: { gate: id, radius: 1.56 } });
        const { a, b } = logic.gates[id];
        for (const source of [a, b]) {
          if (source === null || source < 0) continue;
          const local = (id >> 4) === (source >> 4);
          const remote = !local && at.distanceToSquared(nodes[source].initialPosition) > 2500;
          links.push({ id: links.length, source, target: id, data: { gate: source, local, remote } });
        }
      }
    }
  }

  // All package layers, contacts and pads share a single GPU draw.
  const material = new T.MeshStandardMaterial({ roughness: .39, metalness: .29 });
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), material, blocks.length);
  const matrix = new T.Matrix4(), color = new T.Color();
  blocks.forEach(([x, y, z, w, h, d, shade], i) => {
    mesh.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
    mesh.setColorAt(i, color.set(shade));
  });
  scene.add(mesh);
  const packets = signals(scene, nodes, links, logic.values);
  // Two raised conductors trace the probed gate's input pins to their drivers.
  const probe = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0xffac68 }), 2);
  probe.frustumCulled = false;
  probe.visible = false;
  scene.add(probe);
  const scale = new T.Vector3();
  return {
    signals: packets,
    trace(id) {
      probe.visible = id !== undefined;
      if (!probe.visible) return;
      const target = nodes[id].initialPosition;
      let pin = 0;
      for (const input of [logic.gates[id].a, logic.gates[id].b]) {
        if (input === null) {
          probe.setMatrixAt(pin, matrix.makeScale(0, 0, 0));
          continue;
        }
        const from = input >= 0 && (input >> 4) === (id >> 4) ? nodes[input].initialPosition : undefined;
        const dx = from ? from.x - target.x : -5.7;
        const dy = from ? from.y - target.y : pin ? -1.2 : 1.2;
        matrix.makeRotationZ(Math.atan2(dy, dx)).scale(scale.set(Math.hypot(dx, dy), .27, .16));
        matrix.setPosition(target.x + dx / 2, target.y + dy / 2, 11.7);
        probe.setMatrixAt(pin++, matrix);
      }
      probe.instanceMatrix.needsUpdate = true;
    },
    ...logic, nodes, links, banksAt: banks, cellsAt: cells,
    color(i, wire = false) {
      if (!logic.values[i]) return wire ? 0x070d18 : dark;
      return (wire ? tracks : high)[tint(i >> 8)];
    },
    dispose() {
      mesh.removeFromParent();
      packets.dispose();
      probe.removeFromParent();
      probe.dispose();
      probe.geometry.dispose();
      probe.material.dispose();
      mesh.dispose();
      mesh.geometry.dispose();
      material.dispose();
    }
  };
}
