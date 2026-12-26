import {
  T,
  tau,
  random,
  texture,
  graph,
  glowMap,
  lights,
  instances,
  place,
  sprite,
  line,
  pulse,
  smooth,
  mix
} from './kit.js';

const river = (y) => 0.65 * Math.sin(y * 0.85) - 0.28 * y;
function city(scene) {
  const rng = random(126),
    base = new T.Group();
  scene.add(base);
  const map = texture(2048, 2048, (c, w, h) => {
    c.fillStyle = '#101521';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 38000; i++) {
      c.fillStyle = rng() < 0.6 ? '#384051' : '#232b38';
      c.fillRect(rng() * w, rng() * h, 1 + rng() * 5, rng() * 3);
    }
    c.lineCap = 'round';
    for (let lane = -24; lane <= 24; lane++) {
      c.beginPath();
      for (let j = 0; j <= 400; j++) {
        const y = (j / 400) * 36 - 18;
        c.lineTo(w * (0.5 + (river(y) + lane * 0.042) / 36), h * (0.5 - y / 36));
      }
      c.strokeStyle =
        Math.abs(lane) === 24
          ? '#e39556'
          : Math.abs(lane) > 20
            ? '#363f50'
            : lane % 4 === 0
              ? '#112c45'
              : '#0b1e32';
      c.lineWidth = Math.abs(lane) === 24 ? 2 : 3.5;
      c.stroke();
    }
  });
  const ground = new T.Mesh(new T.PlaneGeometry(36, 36), new T.MeshBasicMaterial({ map }));
  ground.position.z = -0.012;
  scene.add(ground);
  const windows = texture(64, 128, (c, w, h) => {
    c.fillStyle = '#151d2c';
    c.fillRect(0, 0, w, h);
    for (let i = 3; i < w; i += 7)
      for (let j = 3; j < h; j += 7) {
        c.fillStyle = rng() > 0.86 ? '#ffda91' : rng() < 0.45 ? '#486487' : '#27364f';
        c.fillRect(i, j, 4, 2);
      }
  });
  const sides = new T.MeshStandardMaterial({
    map: windows,
    emissiveMap: windows,
    emissive: 0x937852,
    roughness: 0.61
  });
  const roof = new T.MeshStandardMaterial({ color: 0x455065, roughness: 0.67 });
  const blocks = instances(base, new T.BoxGeometry(), [sides, sides, sides, sides, roof, roof], 8800);
  const points = [],
    color = new T.Color();
  let n = 0;
  for (let i = -54; i <= 54; i++)
    for (let j = -39; j <= 39; j++) {
      const u = i * 0.29,
        v = j * 0.34,
        x = u * 0.963 - v * 0.269,
        y = v * 0.963 + u * 0.269;
      if (i % 6 === 0 || j % 5 === 0 || Math.abs(x - river(y)) < 1.16 || rng() < 0.1) continue;
      const high =
        Math.exp(-((x + 3) ** 2 + (y - 1) ** 2) * 0.095) + 0.6 * Math.exp(-((x - 4) ** 2 + (y + 2) ** 2) * 0.2);
      const height = 0.05 + 0.28 * rng() + high * rng() ** 4 * 2.35;
      place(blocks, n, x, y, height / 2, 0.14 + rng() * 0.116, 0.18 + rng() * 0.13, height, 0.272);
      blocks.setColorAt(n++, color.setScalar(0.17 + rng() * 0.56));
      if (rng() < 0.36) points.push(x + 0.12, y + 0.14, height + 0.005);
    }
  blocks.count = n;
  const dots = new T.BufferGeometry();
  dots.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  base.add(
    new T.Points(
      dots,
      new T.PointsMaterial({ color: 0xffaa58, size: 0.045, transparent: true, map: glowMap(), depthWrite: false })
    )
  );
  return base;
}
export function create(scene) {
  scene.background = new T.Color(0x070d19);
  scene.fog = new T.FogExp2(0x091322, 0.045);
  lights(scene, 0xcfdfff, 0x6ca5ff);
  const blocks = city(scene),
    map = glowMap();
  const nodes = [],
    links = [],
    trains = [],
    glows = [];
  const bridges = [],
    names = ['NORTH PIER', 'CENTRAL', 'OLD PORT'];
  const lines = [
    [
      [-13, 3.6],
      [-8, 2.7],
      [-5, 2.8],
      [-2.1, 3.5],
      [1.6, 3.5],
      [4, 4.8],
      [7, 4.8],
      [13, 6]
    ],
    [
      [-13, -2],
      [-8, -1],
      [-5, 1],
      [-2, 0],
      [2, 0],
      [4, 1.4],
      [7, 1.2],
      [13, 2]
    ],
    [
      [-14, -5],
      [-8, -5],
      [-5, -3],
      [-1.7, -3],
      [2, -3],
      [4, -4.5],
      [8, -4],
      [12, -2]
    ]
  ];
  const colors = [0x51dafa, 0xff9f45, 0xf56c95];
  for (const [r, route] of lines.entries()) {
    for (const [i, [x, y]] of route.entries()) {
      const id = nodes.length,
        hub = i === 3 || i === 4;
      nodes.push({
        x,
        y,
        z: 0.4,
        color: hub ? 0xfff2cb : colors[r],
        shape: hub ? 'ring' : 'circle',
        radius: hub ? 7 : 3.5
      });
      const glow = sprite(scene, map, colors[r], hub ? 1.4 : 0.75, x, y, 0.45);
      glows.push(glow);
      if (!i) continue;
      if (i === 4) bridges.push(links.length);
      links.push({
        from: id - 1,
        to: id,
        bend: i % 2 ? 0.045 : -0.06,
        lift: 0.05,
        color: colors[r],
        opacity: 1,
        width: 2,
        arrow: 7
      });
    }
  }
  for (let i = 0; i < 2; i++)
    for (const j of [1, 2, 3, 4, 5, 6]) {
      const from = i * 8 + j;
      links.push({
        from,
        to: from + 8,
        bend: (j % 2 ? 1 : -1) * 0.19,
        lift: 0.32,
        color: 0x93a5c5,
        width: 1,
        opacity: 0.52
      });
    }
  // Paired express tracks unfold on either side of the failed span.
  const bypass = links.length;
  for (const d of [-1, 1])
    links.push({ from: 11, to: 12, bend: d * 0.42, lift: 1, color: 0xffd374, width: 3, arrow: 10 });
  const layer = graph(scene, nodes, links, { segments: 36 });
  const fleet = instances(
    scene,
    new T.SphereGeometry(1, 8, 6),
    new T.MeshBasicMaterial({ color: 0xfff7d5 }),
    links.length * 12
  );
  for (let i = 0; i < links.length; i++) trains.push(sprite(scene, map, i % 2 ? 0xff8622 : 0x89e9ff, 0.8));
  const trace = new T.Vector3(),
    beacon = sprite(scene, map, 0xff3027, 3);
  const halos = [];
  for (let j = 0; j < 3; j++) {
    const circle = line(
      scene,
      Array.from({ length: 81 }, (_, k) => new T.Vector3(Math.cos((tau * k) / 80), Math.sin((tau * k) / 80), 0)),
      0xff7256
    );
    halos.push(circle);
  }
  let closed = 1;
  function select(hit) {
    if (hit?.kind === 'node') closed = Math.floor(hit.index / 8);
    else if (hit?.kind === 'link' && hit.index < 21) closed = Math.floor(hit.index / 7);
    else closed = (closed + 1) % 3;
    for (const e of links.slice(bypass)) {
      e.from = closed * 8 + 3;
      e.to = e.from + 1;
    }
  }
  return {
    layer,
    targets: names,
    targetIndex: (i) => i * 8,
    reset() {
      closed = 0;
      select();
    },
    act(hit, t, reduced) {
      select(hit);
      return reduced ? 6 : 2.1;
    },
    frame(t, reduced) {
      const lift = pulse(t, 2.1, 11.5, 2.4),
        failure = pulse(t, 1.65, 10.7, 0.36),
        detour = pulse(t, 2.5, 10.35, 1);
      blocks.scale.z = 0.1 + lift * 0.9;
      const stop = bridges[closed],
        a = nodes[closed * 8 + 3];
      for (const [i, node] of nodes.entries()) {
        node.z = 0.29 + lift * (0.87 + 0.34 * Math.sin(i * 0.7));
        glows[i].position.z = node.z;
      }
      for (const [r, id] of bridges.entries()) {
        const failed = r === closed && failure > 0.4;
        links[id].color = failed ? 0xff382a : colors[r];
        links[id].width = failed ? 1.4 : 3;
        links[id].opacity = failed ? 0.55 : 1;
      }
      for (const [i, e] of links.slice(bypass).entries()) {
        e.opacity = detour;
        e.lift = detour * (i ? 2.48 : 1.6);
        e.bend = (i ? 1 : -1) * 0.44 * detour;
      }
      layer.update();
      for (const [i, train] of trains.entries()) {
        const progress = (t * (i % 2 ? 0.5 : 0.75) + i * 0.317) % 1;
        const diverted = i === stop && failure > 0.4;
        const hidden = i >= bypass && detour < 0.1;
        for (let j = 0; j < 12; j++) {
          const u = diverted ? Math.min(progress, 0.27) : Math.max(0, progress - j * 0.01);
          layer.sample(i, u, trace);
          if (!j) {
            train.position.copy(trace);
            train.visible = !hidden;
          }
          place(
            fleet,
            i * 12 + j,
            trace.x,
            trace.y,
            trace.z,
            hidden ? 0 : (i >= bypass ? 0.08 : 0.048) * (1 - j / 13)
          );
        }
      }
      fleet.instanceMatrix.needsUpdate = true;
      layer.sample(stop, 0.5, beacon.position);
      beacon.material.opacity = failure;
      for (const [i, o] of halos.entries()) {
        const k = (t + i / 3) % 1;
        o.position.copy(beacon.position);
        o.scale.setScalar(0.15 + 1.6 * k);
        o.material.opacity = (1 - k) * failure;
      }
      const focus = pulse(t, 3.2, 9.6, 2.1);
      layer.sample(bypass + 1, smooth(4, 7.8, t), trace);
      const labels = names.map((text, i) => ({
        ...nodes[i * 8 + 3],
        text: i === closed && failure > 0.4 ? text + '  /  CLOSED' : text
      }));
      labels.push({ ...nodes[13], text: 'EAST GATE' }, { ...nodes[10], text: 'UNION' });
      return {
        distance: mix(19.4, 11.6, focus),
        tilt: 0.14 + lift * 0.68,
        orbit: lift * mix(-0.44, 0.49, smooth(3, 9.2, t)),
        target: { x: trace.x * focus * 0.65, y: a.y * lift * 0.8, z: focus * 1.85 },
        labels,
        story:
          failure < 0.4
            ? 'Three crossings. One city in motion.'
            : detour < 0.5
              ? names[closed] + ' is closed. Trains are holding.'
              : 'Two express tracks carry traffic around the break.',
        action: failure > 0.4 ? 'Switch bridge' : 'Close a bridge'
      };
    }
  };
}
