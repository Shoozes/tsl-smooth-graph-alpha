// Board buses leave the package along one axis, jog across, then enter the next chip.
export function tracePoint(out, a, b, vertical, t, lane = 0) {
  const across = Math.max(0, Math.min(1, (t - .3) * 2.5));
  out.x = a.x + (b.x - a.x) * (vertical ? across : t) + (vertical ? lane : 0);
  out.y = a.y + (b.y - a.y) * (vertical ? t : across) + (vertical ? 0 : lane);
  out.z = 0;
  return out;
}

// A ranked DAG with a bundle of linked sample paths for each logical edge.
// Increasing the sample count changes the data sent to the graph, not the camera or the story.
export function network(graph, ranks, vertical, dense) {
  const board = graph.nodes[0].data.shape === 'chip';
  const depth = Math.max(...ranks.map(r => r.x)) * 2;
  const width = vertical ? 390 : 1200 + Math.max(0, depth - 4) * 122;
  const height = vertical ? 638 + Math.max(0, depth - 4) * 77 : 488;
  const lane = depth >= 5 ? 177 : depth === 2 ? 158 : 135;
  const stations = graph.nodes.map(({ id, data }, i) => {
    const { x, y } = ranks[i];
    const step = x + depth / 2;
    if (board) {
      const at = vertical ? { x: y * 176, y: -x * (height - 154) / depth, z: 0 } : { x: x * (width - 312) / depth, y: -y * 204, z: 0 };
      return { id, step, radius: vertical ? 2 : 3, at };
    }
    const radius = (data.shape === 'decision' ? 47 : data.shape === 'process' ? 27 : 36) * (vertical ? .56 : 1);
    const reach = (vertical ? height - 142 : width - 226) / depth;
    const z = (data.shape === 'decision' ? 120 : Math.cos(step * 2.4 + y * 1.5) * 78) * (vertical ? .45 : 1) * (depth >= 5 ? .56 : 1);
    const at = vertical
      ? { x: y * (Math.abs(y) === .5 ? 185 : lane), y: -x * reach + 9, z }
      : { x: x * reach, y: -y * 171 + 14, z };
    return { id, step, radius, at };
  });
  const nodes = stations.map(({ id, at, radius }, station) =>
    ({ id, initialPosition: at, data: { station, radius } }));
  const links = [];
  const remaining = (dense ? 10000 : 1000) - stations.length;
  const share = i => Math.floor(remaining * i / graph.links.length);
  const strands = dense ? 22 : 5;
  let seed = 492;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  graph.links.forEach(({ from, to }, edge) => {
    const source = stations[from], target = stations[to];
    const a = source.at, b = target.at;
    const count = share(edge + 1) - share(edge);
    function connect(start, end, strength) {
      links.push({ id: links.length, source: start, target: end, data: { edge, strength } });
    }
    if (!board) connect(source.id, target.id, 1);
    for (let strand = 0; strand < strands; strand++) {
      let prev = source.id;
      const length = Math.floor(count / strands) + (strand < count % strands ? 1 : 0);
      const phase = Math.PI * 2 * strand / strands;
      const span = (vertical ? 14 : 32) * (.32 + .98 * random());
      for (let j = 1; j <= length; j++) {
        const t = j / (length + 1);
        const wave = Math.sin(t * Math.PI) * span;
        const angle = phase + 5.4 * t;
        const side = Math.cos(angle) * wave;
        const offset = (strand - (strands - 1) / 2) * (vertical ? 26 : 45) / strands;
        const initialPosition = board ? tracePoint({}, a, b, vertical, t, offset) : {
          x: a.x + (b.x - a.x) * t + (vertical ? side : 0),
          y: a.y + (b.y - a.y) * t + (vertical ? 0 : side),
          z: a.z + (b.z - a.z) * t + Math.sin(angle) * wave * 1.6
        };
        const id = nodes.length;
        const radius = board ? (vertical ? .68 : 1.25) * (dense ? .38 : 1) : (.4 + 1.9 * random() ** 3) * (dense ? .7 : 1) * (vertical ? .58 : 1);
        nodes.push({ id, initialPosition, data: { edge, radius } });
        connect(prev, id, board ? .76 : dense ? .13 : .32);
        prev = id;
      }
      connect(prev, target.id, board ? .76 : dense ? .13 : .32);
    }
  });
  return { board, vertical, width, height, stations, nodes, links };
}
