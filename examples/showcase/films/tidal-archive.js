import { T, random, tau, dust, graph, instances, place, glowMap, sprite, mix, smooth, pulse } from './kit.js';
export function create(scene) {
  scene.background = new T.Color(0x041522);
  scene.fog = new T.FogExp2(0x03172a, 0.038);
  const rng = random(741),
    map = glowMap(),
    water = dust(scene, 5500, 0.072, 0x6ecada);
  sprite(scene, map, 0x117294, 44, 1, 9, -10);
  const nodes = [],
    links = [],
    rest = [],
    roots = [];
  const colors = [0xff657e, 0x53eac8, 0xffc17e, 0xbc8aff, 0xff9eb3];
  const names = ['REEF ECOLOGY', 'DEEP CURRENT', 'LIGHT', 'TIDES', 'MIGRATION'];
  function branch(parent, x, y, z, heading, depth, length, root) {
    const id = nodes.length;
    const radius = depth === 0 ? 6 : depth === 7 ? 1.8 : 1.25;
    nodes.push({ x, y, z, radius, color: colors[root] });
    rest.push({ x, y, z, radius, parent, root, birth: depth * 0.09 + rng() * 0.17, phase: rng() * tau });
    if (parent >= 0)
      links.push({
        from: parent,
        to: id,
        color: colors[root],
        width: Math.max(0.7, 4.5 - depth * 0.66),
        bend: 0.11 * (rng() - 0.5)
      });
    if (depth >= 7) return;
    const branches = depth < 2 ? 3 : 2;
    for (let j = 0; j < branches; j++) {
      const a = heading * 0.78 + (j - (branches - 1) / 2) * (0.55 + rng() * 0.53) + 0.26 * (rng() - 0.5);
      const len = length * (0.68 + rng() * 0.35);
      branch(
        id,
        x + Math.sin(a) * len,
        y + Math.cos(a) * len,
        z + (rng() - 0.5) * len * 1.6,
        a,
        depth + 1,
        len * 0.86,
        root
      );
    }
  }
  for (let i = 0; i < 5; i++) {
    roots.push(nodes.length);
    branch(
      -1,
      (i - 2) * 3,
      -3.6,
      0.7 * Math.sin(i * 4),
      (i - 2) * 0.25,
      0,
      i === 2 ? 2.15 : 1.4 + rng() * 0.48,
      i
    );
  }
  const layer = graph(scene, nodes, links, { segments: 4 });
  const plankton = instances(
    scene,
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map, blending: T.AdditiveBlending, transparent: true, depthWrite: false }),
    nodes.length
  );
  for (const [i, p] of nodes.entries()) plankton.setColorAt(i, new T.Color(p.color));
  let selected = -1;
  return {
    layer,
    targets: names,
    targetIndex: (i) => roots[i],
    reset() {
      selected = -1;
    },
    act(hit, t, reduced) {
      if (hit?.kind === 'node') {
        selected = rest[hit.index].root;
        return;
      }
      selected = -1;
      return reduced ? 8 : 1;
    },
    frame(t) {
      const age = 0.25 + 0.75 * pulse(t, 0.5, 12, 3.9);
      let count = 0;
      for (const [i, n] of nodes.entries()) {
        const p = rest[i],
          parent = nodes[p.parent] ?? p;
        const u = smooth(p.birth, p.birth + 0.15, age);
        const swell = Math.sin((t * tau) / 6 + p.y * 0.6 + p.root);
        const bright = selected === -1 || selected === p.root;
        n.x = mix(parent.x, p.x + swell * (p.y + 3.6) * 0.042, u);
        n.y = mix(parent.y, p.y + 0.08 * Math.sin(p.phase + (t * tau) / 4), u);
        n.z = mix(parent.z, p.z + 0.28 * swell, u);
        n.opacity = u * (bright ? 0.93 : 0.07);
        n.radius = p.radius * u;
        if (u > 0.1) count++;
        if (i > 0 && p.parent >= 0) links[i - p.root - 1].opacity = u * (bright ? 0.62 : 0.044);
        place(plankton, i, n.x, n.y, n.z, n.opacity * (0.21 + 0.09 * Math.sin(p.phase + (t * tau) / 3)));
      }
      plankton.instanceMatrix.needsUpdate = true;
      layer.update();
      water.rotation.z = (t * tau) / 12;
      const labels = roots.map((id, i) => ({ ...nodes[id + 7], text: names[i] }));
      return {
        distance: 17.4 - age * 2,
        orbit: 0.41 * Math.sin((t * tau) / 12),
        tilt: 0.12 * Math.cos((t * tau) / 12),
        target: { x: selected < 0 ? 0 : (selected - 2) * 1.7, y: -0.5, z: 0 },
        labels: age > 0.85 ? labels : [],
        story:
          Math.floor(1980 + age * 45) +
          '  /  ' +
          count.toLocaleString('en-US') +
          ' papers · ' +
          (selected < 0 ? 'Scrub through five citation families.' : names[selected]),
        action: selected < 0 ? 'Grow the reef' : 'All families'
      };
    }
  };
}
