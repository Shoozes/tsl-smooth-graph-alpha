import { T, random, tau, lights, graph, instances, place, pulse, texture } from './kit.js';
export function create(scene) {
  const rng = random(204);
  scene.background = new T.Color(0xe5ba89);
  scene.fog = new T.FogExp2(0xf1cda1, 0.028);
  lights(scene, 0xffdcac, 0xffc79b);
  const paper = texture(1024, 1024, (c, w, h) => {
    c.fillStyle = '#f7dfab';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 28000; i++) {
      c.fillStyle = i % 2 ? '#58221013' : '#ffffff42';
      c.fillRect(rng() * w, rng() * h, 1 + rng() * 5, 1);
    }
    c.fillStyle = '#36717a';
    c.beginPath();
    c.moveTo(0, 494);
    c.bezierCurveTo(512, 414, 512, 790, 1024, 420);
    c.lineTo(1024, 486);
    c.bezierCurveTo(512, 846, 512, 470, 0, 566);
    c.fill();
    for (let i = 0; i <= 28; i++) {
      c.fillStyle = '#74441636';
      c.fillRect((i * 1024) / 28, 0, 1.8, h);
      c.fillRect(0, (i * 1024) / 28, w, 1.8);
    }
  });
  const base = new T.Mesh(new T.PlaneGeometry(28, 28), new T.MeshBasicMaterial({ map: paper }));
  scene.add(base);
  const districts = [
    [0, 0],
    [-4, 2],
    [3, 2],
    [-2, -3],
    [5, -2],
    [-6, -2],
    [0, 4]
  ];
  const colors = [0xd34f26, 0x3a6662, 0xe49b4a, 0xb53b2a, 0x468384, 0xc78c4c, 0x577b83];
  const names = ['SPIRE', 'QUAY', 'EAST BANK', 'MARKET', 'TERRACE', 'FOUNDRY', 'GARDENS'];
  const houses = [],
    nodes = [],
    links = [];
  for (let x = -12; x <= 12; x++)
    for (let y = -11; y <= 11; y++) {
      let district = 0,
        dist = Infinity;
      districts.forEach(([u, v], i) => {
        const d = Math.hypot(x - u, y - v);
        if (d < dist) {
          district = i;
          dist = d;
        }
      });
      if (Math.abs(y - (-0.8 - 1.1 * Math.sin(x * 0.31))) < 0.76 || rng() < 0.12) continue;
      const height = 0.12 + (1.2 + rng() ** 2 * 2) * Math.exp(-dist * 0.7);
      houses.push({ x, y, height, district, w: 0.44 + rng() * 0.41, d: 0.41 + rng() * 0.41 });
    }
  const buildings = instances(
    scene,
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 1, flatShading: true }),
    houses.length
  );
  const roofs = instances(
    scene,
    new T.ConeGeometry(1, 1, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4),
    new T.MeshStandardMaterial({ flatShading: true }),
    houses.length
  );
  const shade = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, '#451208cc');
    g.addColorStop(1, '#45120800');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const shadows = instances(
    scene,
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }),
    houses.length
  );
  houses.forEach(({ district }, i) => {
    buildings.setColorAt(i, new T.Color(0xffecd0).lerp(new T.Color(colors[district]), 0.16 + rng() * 0.58));
    roofs.setColorAt(i, new T.Color(colors[district]));
  });
  for (const [i, [x, y]] of districts.entries()) {
    nodes.push({ x, y, z: 0.05, text: names[i], color: colors[i], radius: 8, shape: 'hex' });
    if (i)
      links.push({ from: 0, to: i, lift: 0.1, bend: 0.14, color: 0x392b31, opacity: 0.88, width: 2, arrow: 10 });
  }
  const layer = graph(scene, nodes, links);
  let selected = -1,
    fold = null;
  return {
    layer,
    targets: names,
    reset() {
      fold = null;
      selected = -1;
    },
    act(hit, t) {
      if (hit?.kind === 'node') {
        selected = hit.index;
        fold = 1;
      } else {
        selected = -1;
        fold = 1 - (fold ?? Math.round(pulse(t, 1, 11, 3)));
      }
    },
    frame(t) {
      const u = fold ?? pulse(t, 1, 11, 3);
      for (const [i, { x, y, height, district, w, d }] of houses.entries()) {
        const h = 0.025 + height * u * (district === selected ? 1.6 : 1);
        place(buildings, i, x, y, h / 2, w, d, h);
        place(roofs, i, x, y, h + 0.13 * u, w * 0.76, d * 0.76, 0.26 * u + 0.01);
        place(shadows, i, x + h * 0.16, y - h * 0.2, 0.012, 1.8 + h * 0.42, 1.8 + h * 0.42, 0.01);
      }
      for (const mesh of [buildings, roofs, shadows]) mesh.instanceMatrix.needsUpdate = true;
      nodes.forEach((n, i) => {
        n.z = 0.1 + u * (3.5 + (i === selected ? 1 : 0));
      });
      links.forEach((e) => {
        e.lift = 0.01 + u * 0.84;
        e.color = u > 0.4 ? 0x762920 : 0x273d46;
      });
      layer.update();
      return {
        distance: 16.5,
        tilt: u * 0.93,
        orbit: u * 0.62 * Math.sin((t * tau) / 12),
        target: { x: 0, y: 0, z: 1.5 * u },
        labels: nodes,
        story:
          selected >= 0
            ? names[selected] + ' · ' + houses.filter((b) => b.district === selected).length + ' buildings.'
            : houses.length + ' paper buildings. Seven districts. One map.',
        action: u > 0.5 ? 'Flatten map' : 'Raise buildings'
      };
    }
  };
}
