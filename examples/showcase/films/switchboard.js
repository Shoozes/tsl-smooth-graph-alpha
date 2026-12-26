import { T, tau, random, graph, glowMap, sprite, line, dust } from './kit.js';
import { indexGraph } from '../../dist/stage/index.js';

export function create(scene) {
  scene.background = new T.Color(0x100921);
  const rng = random(200),
    map = glowMap(),
    stars = dust(scene, 4400, 0.046, 0xeac5ff);
  sprite(scene, map, 0x411174, 32, 1, 0, -6);
  const nodes = [],
    calls = [];
  const colors = [0xe8aeff, 0xff608f, 0x52baff, 0x49ffcb, 0xffbf50, 0xac7aff];
  for (let i = 0; i < 72; i++) {
    const sector = Math.floor(i / 12),
      a = (tau * (i + 0.85 * sector)) / 77;
    nodes.push({
      id: i,
      x: 5 * Math.cos(a),
      y: 5 * Math.sin(a),
      z: 0,
      color: colors[sector],
      radius: i % 12 ? 2.8 : 6,
      shape: i % 12 ? 'circle' : 'ring',
      text: ['TOKYO', 'LAGOS', 'PARIS', 'LIMA', 'SEOUL', 'OSLO'][sector]
    });
    calls.push({ source: i, target: (i + 15 + Math.floor(42 * rng())) % 72 });
    if (i % 6 === 0) calls.push({ source: i, target: i });
    if (i % 4 === 0) for (let k = 0; k < 4; k++) calls.push({ ...calls[calls.length - 1] });
  }
  const network = indexGraph({ nodes, links: calls });
  const links = network.links.map(({ from, to, lane }) => ({
    from,
    to,
    loop: from === to ? 0.32 + 0.13 * lane : 0,
    bend: 0.16 * lane + 0.08,
    lift: 1.2 + 2.5 * rng(),
    color: nodes[from].color,
    width: 1,
    opacity: 0.44
  }));
  const layer = graph(scene, nodes, links, { segments: 36 });
  const pulses = links.map((e) => sprite(scene, map, e.color, 0.46));
  const ticks = new T.Group();
  scene.add(ticks);
  const tickPoints = [];
  for (let i = 0; i < 288; i++) {
    const a = (tau * i) / 288;
    for (const r of [5.24, 5.26 + (i % 12 === 0 ? 0.35 : 0.11 * rng())])
      tickPoints.push(new T.Vector3(r * Math.cos(a), r * Math.sin(a), 0));
  }
  ticks.add(
    new T.LineSegments(
      new T.BufferGeometry().setFromPoints(tickPoints),
      new T.LineBasicMaterial({ color: 0xa695d8, transparent: true, opacity: 0.78 })
    )
  );
  line(
    ticks,
    Array.from(
      { length: 257 },
      (_, i) => new T.Vector3(5.63 * Math.cos((i * tau) / 256), 5.63 * Math.sin((i * tau) / 256), 0)
    ),
    0x9473aa,
    0.66
  );
  const selected = new Set();
  return {
    layer,
    targets: nodes.map((n, i) => n.text + ' ' + ((i % 12) + 1)),
    reset() {
      selected.clear();
    },
    act(hit) {
      if (!hit && selected.size) {
        selected.clear();
        return;
      }
      const id = !hit ? 10 : hit.kind === 'node' ? hit.index : links[hit.index].from;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
    },
    frame(t) {
      const s = (t * tau) / 12;
      stars.rotation.z = -s;
      ticks.rotation.z = s * 0.5;
      let total = 0;
      for (const [i, n] of nodes.entries()) {
        n.z = Math.sin(s * 2 + i * 0.43) * 0.34;
        n.radius = selected.has(i) ? 8 : i % 12 ? 2.8 : 5;
      }
      for (const [i, e] of links.entries()) {
        const on = selected.has(e.from) || selected.has(e.to);
        if (on) total++;
        e.opacity = selected.size ? (on ? 1 : 0.038) : 0.23 + 0.15 * Math.cos(i + s);
        e.width = on ? 2.2 : 1;
        e.arrow = on ? 10 : 0;
        const u = (i * 0.373 + (t * (1 + (i % 4))) / 12) % 1;
        layer.sample(i, u, pulses[i].position);
        pulses[i].material.opacity = selected.size ? (on ? 1 : 0) : 0.83;
      }
      layer.update();
      return {
        distance: 18,
        tilt: 0.45 + 0.49 * Math.sin(s),
        orbit: 0.46 * Math.cos(s),
        labels: nodes.filter((n) => n.id % 12 === 0),
        story: selected.size
          ? selected.size + ' stations selected · ' + total + ' active calls. Pick another to compare.'
          : links.length + ' calls in flight. Pick a station to trace its calls.',
        action: selected.size ? 'Show all calls' : 'Isolate a call'
      };
    }
  };
}
