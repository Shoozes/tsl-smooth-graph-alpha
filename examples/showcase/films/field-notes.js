import { T, tau, random, texture, graph, glowMap, sprite, dust, line } from './kit.js';

// A painted forewing and hindwing share a hinge at the thorax.
function wing(hue, seed) {
  const rng = random(seed);
  return texture(512, 512, (c) => {
    for (const fore of [false, true]) {
      c.save();
      c.beginPath();
      c.moveTo(4, 258);
      if (fore) {
        c.bezierCurveTo(90, 92, 358, 3, 478, 19);
        c.bezierCurveTo(460, 168, 392, 266, 260, 278);
      } else {
        c.bezierCurveTo(420, 160, 431, 427, 267, 449);
        c.bezierCurveTo(173, 455, 170, 505, 144, 503);
        c.quadraticCurveTo(138, 423, 4, 250);
      }
      c.closePath();
      const grad = c.createRadialGradient(25, 247, 1, 25, 247, 465);
      grad.addColorStop(0, '#39261c');
      grad.addColorStop(0.24, 'hsl(' + hue + ' 89% 42%)');
      grad.addColorStop(0.59, 'hsl(' + (hue + 18) + ' 90% 66%)');
      grad.addColorStop(0.86, '#271f24');
      grad.addColorStop(1, '#060813');
      c.fillStyle = grad;
      c.fill();
      c.clip();
      c.strokeStyle = '#170f18';
      c.lineWidth = 26;
      c.stroke();
      for (let i = 0; i < 12; i++) {
        const y = fore ? -95 + i * 39 : 184 + i * 37;
        c.beginPath();
        c.moveTo(0, 258);
        c.quadraticCurveTo(222, fore ? 165 + i * 9 : 235 + i * 17, fore ? 510 : 340, y);
        c.lineWidth = 3 + rng() * 5;
        c.stroke();
      }
      for (let i = 0; i < 3100; i++) {
        c.fillStyle = rng() < 0.5 ? '#fff8c955' : '#00000044';
        c.fillRect(rng() * 512, rng() * 512, 3, 2);
      }
      if (!fore)
        for (const [r, ink] of [
          [56, '#261827'],
          [44, '#c28532'],
          [32, '#190f24'],
          [18, '#54c1e1'],
          [9, '#fffddd']
        ]) {
          c.fillStyle = ink;
          c.beginPath();
          c.arc(238, 352, r, 0, tau);
          c.fill();
        }
      for (let i = 0; i < 23; i++) {
        const a = i * 0.085 - 0.54;
        c.fillStyle = '#fff7ca';
        c.beginPath();
        c.arc(380 * Math.cos(a), 232 + 377 * Math.sin(a), rng() * 7 + 2, 0, tau);
        c.fill();
      }
      c.restore();
    }
  });
}

export function create(scene) {
  const rng = random(928),
    map = glowMap();
  scene.background = new T.Color(0x102718);
  scene.fog = new T.FogExp2(0x122a14, 0.037);
  const pollen = dust(scene, 3500, 0.11, 0xffeba1, 29);
  for (let i = 0; i < 95; i++)
    sprite(
      scene,
      map,
      rng() > 0.7 ? 0x968531 : 0x3c9c4c,
      rng() * 10 + 2,
      (rng() - 0.5) * 36,
      (rng() - 0.5) * 23,
      -9 - rng() * 8
    ).material.opacity = 0.5;
  const mats = [19, 182, 259, 338, 61].map(
    (h, i) => new T.MeshBasicMaterial({ map: wing(h, i + 27), side: T.DoubleSide, alphaTest: 0.35 })
  );
  const black = new T.MeshBasicMaterial({ color: 0x221621 });
  const plane = new T.PlaneGeometry(1, 1);
  plane.translate(0.5, 0, 0);
  const body = new T.SphereGeometry(1, 10, 8);
  const nodes = [],
    links = [],
    flock = [];
  const names = ['EMBER', 'LAGOON', 'IRIS', 'POPPY', 'CITRON'];
  for (let i = 0; i < 85; i++) {
    const fam = i % 5,
      lead = i < 5;
    const group = new T.Group();
    scene.add(group);
    const wings = [];
    for (const sign of [-1, 1]) {
      const o = new T.Mesh(plane, mats[fam]);
      o.scale.x = sign;
      group.add(o);
      wings.push(o);
      if (lead)
        line(
          group,
          [
            new T.Vector3(0, 0.28, 0.035),
            new T.Vector3(sign * 0.11, 0.51, 0),
            new T.Vector3(sign * 0.16, 0.54, 0)
          ],
          0x291c0b
        );
    }
    const thorax = new T.Mesh(body, black);
    thorax.scale.set(0.048, 0.34, 0.064);
    group.add(thorax);
    nodes.push({ x: 0, y: 0, z: 0, text: names[fam], radius: lead ? 18 : 6, opacity: 0.001 });
    if (!lead)
      links.push({ from: fam, to: i, bend: (rng() - 0.5) * 0.7, color: 0xf0ffbb, opacity: 0.25, width: 0.9 });
    flock.push({
      group,
      wings,
      phase: rng() * tau,
      size: lead ? 0.84 : 0.12 + rng() * 0.22,
      radius: lead ? 0 : 1.2 + rng() * 2.4
    });
  }
  const layer = graph(scene, nodes, links);
  let selected = -1;
  return {
    layer,
    targets: names,
    reset() {
      selected = -1;
    },
    act(hit) {
      selected = hit ? (hit.kind === 'node' ? hit.index % 5 : links[hit.index].from) : selected < 0 ? 0 : -1;
    },
    frame(t) {
      const s = (t * tau) / 12;
      pollen.rotation.z = s;
      for (const [i, { group, wings, phase, size, radius }] of flock.entries()) {
        const n = nodes[i],
          a = ((i % 5) * tau) / 5 + 0.3 * Math.sin(s);
        n.x = 4.12 * Math.cos(a) + Math.cos(phase + s) * radius;
        n.y = 2.64 * Math.sin(a) + Math.sin(phase + s) * radius * 0.79 + 0.21 * Math.sin(s * 4 + phase);
        n.z = Math.cos(phase + s * 2) * radius * 0.65 + Math.sin(a);
        group.position.copy(n);
        group.rotation.z = 0.5 * Math.cos(a + phase + s);
        group.scale.setScalar(size * (selected === i ? 1.55 : 1));
        wings[0].rotation.y = 0.5 + 0.63 * Math.sin(s * 24 + phase);
        wings[1].rotation.y = -wings[0].rotation.y;
        if (i >= 5) links[i - 5].opacity = selected === -1 ? 0.24 : selected === i % 5 ? 0.68 : 0.026;
      }
      layer.update();
      return {
        distance: selected < 0 ? 15 : 6.5,
        target: selected < 0 ? undefined : nodes[selected],
        labels: nodes.slice(0, 5).map((n) => ({ ...n, y: n.y + 0.62 })),
        story:
          selected < 0
            ? 'Five families of illustrated butterflies. Select one to follow.'
            : names[selected] + ' · Sixteen relatives share this wing pattern.',
        action: selected < 0 ? 'Inspect a wing' : 'See the flock'
      };
    }
  };
}
