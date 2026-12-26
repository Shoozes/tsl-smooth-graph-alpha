import { T, tau, lights, graph, dust, glowMap, sprite, pulse, mix, line } from './kit.js';
import { indexGraph, rankGraph, CycleError } from '../../dist/stage/index.js';

export function create(scene) {
  scene.background = new T.Color(0x081819);
  scene.fog = new T.FogExp2(0x06141d, 0.025);
  lights(scene, 0xddfffa, 0x659bff);
  const map = glowMap(),
    motes = dust(scene, 3100, 0.06, 0x8cfeec);
  sprite(scene, map, 0x095a70, 35, 0, 0, -6);
  const names = ['INTAKE', 'FILTER A', 'FILTER B', 'GATE', 'LENS', 'ROTOR', 'SPLIT', 'RELAY', 'OUTPUT'];
  const nodes = names.map((text, id) => ({ id, text, x: 0, y: 0, z: 0, color: 0xfffde5, radius: 4 }));
  const links = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
    [3, 4],
    [3, 5],
    [3, 6],
    [4, 7],
    [5, 7],
    [6, 7],
    [7, 8]
  ].map(([from, to]) => ({
    from,
    to,
    source: from,
    target: to,
    bend: 0.055,
    color: 0x89ffdf,
    width: 1.4,
    arrow: 9
  }));
  const ranks = rankGraph(indexGraph({ nodes, links }), 'lr', 2.2);
  const layer = graph(scene, nodes, links);
  const cogs = nodes.map((n, i) => {
    const group = new T.Group();
    scene.add(group);
    const crystal = new T.MeshPhysicalMaterial({
      color: i === 3 ? 0xffad62 : 0x70ffe4,
      roughness: 0.16,
      metalness: 0.42,
      transparent: true,
      opacity: 0.39,
      side: T.DoubleSide,
      depthWrite: false,
      clearcoat: 1
    });
    const steel = new T.MeshStandardMaterial({
      color: i === 3 ? 0xffbf74 : 0xa2fdea,
      metalness: 0.67,
      roughness: 0.21
    });
    const shell = new T.Mesh(new T.CylinderGeometry(0.92, 0.92, 0.54, 12), crystal);
    shell.rotation.z = Math.PI / 2;
    group.add(shell);
    const wire = new T.LineSegments(
      new T.EdgesGeometry(shell.geometry),
      new T.LineBasicMaterial({ color: 0xaaffee, transparent: true, opacity: 0.68 })
    );
    shell.add(wire);
    for (const dx of [-0.28, 0.28]) {
      const ring = new T.Mesh(new T.TorusGeometry(0.86, 0.035, 8, 64), steel);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = dx;
      group.add(ring);
    }
    const core = new T.Mesh(new T.OctahedronGeometry(0.43), steel);
    group.add(core);
    for (let j = 0; j < 12; j++) {
      const a = (j * tau) / 12;
      const tooth = new T.Mesh(new T.BoxGeometry(0.3, 0.18, 0.12), steel);
      tooth.position.set(0, 0.91 * Math.cos(a), 0.91 * Math.sin(a));
      tooth.rotation.x = a;
      group.add(tooth);
    }
    sprite(group, map, i === 3 ? 0xff9044 : 0x28ffe6, 2.8);
    return group;
  });
  const beam = line(scene, [new T.Vector3(-8, 0, 0), new T.Vector3(8, 0, 0)], 0x7deaff, 0.52);
  let lock = -1,
    error = '';
  function cycle() {
    try {
      rankGraph(indexGraph({ nodes, links: [...links, { source: 8, target: 3 }] }));
    } catch (e) {
      if (!(e instanceof CycleError)) throw e;
      error = 'Cycle blocked · ' + e.cycle.map((i) => names[i]).join(' → ');
    }
  }
  return {
    layer,
    targets: names,
    reset() {
      lock = -1;
      error = '';
    },
    act(hit, t, reduced) {
      if (hit?.kind === 'node') {
        lock = lock === hit.index ? -1 : hit.index;
        error = '';
        return;
      }
      if (error) {
        error = '';
        return reduced ? 6 : 0;
      }
      if (t >= 4 && t < 9) {
        cycle();
        return;
      }
      return reduced ? 6 : 2;
    },
    frame(t, reduced) {
      const u = pulse(t, 1.5, 11.5, 2.6);
      for (const [i, n] of nodes.entries()) {
        const p = ranks[i],
          angle = i * 2.4 + (t * tau) / 12;
        n.x = mix((i - 4) * 0.62, p.x, u);
        n.y = mix(2 * Math.sin(angle), p.y, u);
        n.z = mix(2 * Math.cos(angle), 0, u);
        if (lock === i) {
          n.y = 3;
          n.z = 1;
        }
        n.color = error && i >= 3 ? 0xff4455 : lock === i ? 0xffdc70 : 0xd8fff8;
        const cog = cogs[i];
        cog.position.copy(n);
        cog.rotation.set(((t * 0.5 + i) * Math.PI) / 3, 0.14 + 0.31 * u, 0.2 * u);
        cog.scale.setScalar(lock === i ? 1.28 : 0.82);
      }
      motes.rotation.y = (t * tau) / 12;
      beam.material.opacity = u * 0.5;
      layer.update();
      return {
        distance: 15 + u * 2,
        tilt: 0.25 + u * 0.23,
        orbit: 0.64 * Math.cos((t * tau) / 12),
        labels: nodes.filter((_, i) => [0, 3, 6, 8].includes(i)),
        story:
          error ||
          (lock >= 0
            ? names[lock] + ' pinned. Select it again to release.'
            : u < 0.8
              ? 'Nine glass rotors separate into dependency layers.'
              : 'Trace the path from intake to output. Pick a rotor to pin it.'),
        action: error ? 'Remove cycle' : t >= 4 && t < 9 ? 'Test a cycle' : 'Sort the layers'
      };
    }
  };
}
