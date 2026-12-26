import { T, random, tau, graph, glowMap, sprite, dust } from './kit.js';
export function create(scene) {
  scene.background = new T.Color(0x030913);
  const stars = dust(scene, 4000, 0.055, 0x8aeaff, 41),
    map = glowMap();
  const colors = [0x6fb4ff, 0xffb573, 0x65ebff, 0x9381ff, 0xff6187, 0x9efbdc];
  const levels = [1000, 10000, 50000];
  let level = 0,
    nodes,
    links,
    layer,
    selected = -1;
  const hubs = colors.map((c) => sprite(scene, map, c, 3));
  function build() {
    const rng = random(66);
    const count = levels[level];
    nodes = [];
    links = [];
    selected = -1;
    for (let i = 0; i < count; i++) {
      const arm = i % 6,
        a = (tau * arm) / 6,
        r = i < 6 ? 0 : rng() ** 1.5 * 4;
      const angle = a + r * 0.65 + (rng() - 0.5) * 0.68;
      nodes.push({
        x: 2.4 * Math.cos(a) + Math.cos(angle) * r,
        y: 2.4 * Math.sin(a) + Math.sin(angle) * r,
        z: Math.sin(a) * 1.1 + (rng() - 0.5) * r * 0.84,
        color: colors[arm],
        radius: i < 6 ? 8 : (0.85 + 1.52 * rng()) / (1 + level * 0.29),
        shape: i < 6 ? 'ring' : 'circle'
      });
      for (let j = 0; j < 3; j++) {
        const other = Math.floor(rng() * Math.floor(count / 6)) * 6 + arm;
        const to = i < 6 ? (i + 1 + j) % 6 : other === i ? arm : other;
        links.push({
          from: i,
          to,
          color: colors[arm],
          width: i < 6 ? 1.15 : 0.72,
          opacity: i < 6 ? 0.4 : [0.095, 0.029, 0.011][level]
        });
      }
    }
    layer?.dispose();
    layer = graph(scene, nodes, links);
    hubs.forEach((h, i) => h.position.copy(nodes[i]));
  }
  build();
  return {
    targets: colors.map((_, i) => 'Hub ' + (i + 1)),
    get layer() {
      return layer;
    },
    reset() {
      level = 0;
      build();
    },
    act(hit) {
      if (hit?.kind === 'node') {
        selected = hit.index;
        return;
      }
      level = (level + 1) % levels.length;
      build();
    },
    drag(hit, dx, dy, camera, w, h) {
      if (hit?.kind !== 'node') return false;
      selected = hit.index;
      const node = nodes[selected],
        v = new T.Vector3().copy(node).project(camera);
      v.x += (2 * dx) / w;
      v.y -= (2 * dy) / h;
      v.unproject(camera);
      node.x = v.x;
      node.y = v.y;
      node.z = v.z;
      if (selected < 6) hubs[selected].position.copy(v);
      layer.update();
      return true;
    },
    frame(t) {
      stars.rotation.z = t * 0.01;
      return {
        distance: 19.5,
        orbit: 0.84 * Math.sin((t * tau) / 12),
        tilt: 0.58 * Math.cos((t * tau) / 12),
        story:
          levels[level].toLocaleString('en-US') +
          ' nodes · ' +
          links.length.toLocaleString('en-US') +
          ' links · ' +
          (selected < 0 ? 'Drag a hub.' : 'Node ' + selected + ' selected.'),
        action: 'Load ' + levels[(level + 1) % levels.length] / 1000 + 'k nodes'
      };
    }
  };
}
