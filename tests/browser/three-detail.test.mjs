import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDetail, traceDepth } from '../../examples/showcase/vault/detail.js';
import { indexVault, placeVault, placeDetail, views } from '../../examples/showcase/vault/views.js';
import { placeCircuit } from '../../examples/showcase/vault/circuit.js';
import { members } from '../../examples/showcase/vault/three-members.js';
import { threeVault } from '../../examples/showcase/vault/three.js';

const model = indexVault(threeVault());
const detail = buildDetail(model, members);
const mesh = 'api/Mesh.md';

test('each preset keeps the real hierarchy at depth and cannot rewrite another scene', () => {
  const baseline = detail.members(mesh);
  const signatures = new Set();
  for (const portrait of [false, true]) {
    for (const view of views) {
      for (const [depth, scene] of [[0, structuredClone(detail.overview)], [2, detail.classes(mesh)], [3, detail.members(mesh)]]) {
        scene.depth = depth;
        const ids = scene.nodes.map(n => n.id);
        placeDetail(scene, view, portrait);
        if (view.id === 'board') placeCircuit(scene, portrait, mesh);
        assert.deepEqual(scene.nodes.map(n => n.id), ids);
        for (const { source, target, from, to } of scene.links) {
          assert.equal(ids[from], source);
          assert.equal(ids[to], target);
        }
        const positions = scene.nodes.map(n => n.initialPosition);
        assert.ok(positions.every(p => Object.values(p).every(Number.isFinite)), view.id);
        assert.equal(new Set(positions.map(p => p.x + ',' + p.y)).size, ids.length, view.id);
        if (depth === 3 && !portrait) signatures.add(JSON.stringify(positions));
      }
    }
  }
  assert.ok(signatures.size >= 8);
  assert.deepEqual(detail.members(mesh), baseline);
});

function verifyScene(scene) {
  const { nodes, visible, links } = scene;
  assert.equal(nodes.length, visible.size);
  for (const n of nodes) {
    assert.ok(n.data.radius > 0 && n.data.color > 0);
    assert.ok(Object.values(n.initialPosition).every(Number.isFinite));
  }
  for (const e of links) {
    assert.equal(nodes[e.from].id, e.source);
    assert.equal(nodes[e.to].id, e.target);
  }
  if (nodes.length > 1) assert.ok(new Set(nodes.map(n => n.initialPosition.z)).size > 1);
}

test('topics partition every page and combine only real cross-topic edges', () => {
  const { overview, topics, owner } = detail;
  verifyScene(overview);
  assert.equal(overview.nodes.length, 55);
  assert.equal(owner.size, 921);
  assert.equal(overview.nodes.reduce((sum, n) => sum + n.data.total, 0), owner.size);
  const cross = overview.links.reduce((sum, e) => sum + e.data.weight, 0);
  const internal = [...topics.values()].reduce((sum, topic) => sum + topic.links.length, 0);
  assert.equal(cross + internal, model.graph.links.filter(e => e.data.kind !== 'hierarchy').length);
  assert.equal(owner.get(mesh).id, 'three/API/objects');
  for (const topic of topics.values()) {
    const page = detail.resolve(topic.id);
    assert.equal(owner.get(page), topic);
    const scene = detail.classes(page);
    verifyScene(scene);
    assert.equal(scene.nodes.length, topic.pages.length + 1);
  }
});

test('members have distinct stable IDs, searchable qualified names and exactly one declaring page', () => {
  const { byPage, symbols, resolve } = detail;
  assert.equal(symbols.size, 6983);
  assert.equal(byPage.size, 762);
  assert.equal(byPage.get(mesh).length, 10);
  assert.equal(byPage.get('tsl/introduction/architecture.md'), undefined);
  const ray = byPage.get(mesh).find(n => n.text.startsWith('mesh.raycast()'));
  assert.equal(resolve(ray.id), mesh);
  assert.equal(resolve('three/API/objects', mesh), mesh);
  assert.equal(ray.data.qualified, 'Mesh.raycast()');
  assert.equal(ray.data.source, model.records.get(mesh).data.source);
  for (const [page, items] of byPage) {
    const scene = detail.members(page);
    verifyScene(scene);
    assert.equal(scene.nodes.length, items.length + 1);
    assert.equal(scene.links.length, items.length);
    assert.ok(scene.links.every(e => e.source === page && resolve(e.target) === page));
  }
  assert.equal(detail.members('api/TSL.md').nodes.length, 632);
});

test('3D transitions move pages to their own topic and members out of their own class', () => {
  const map = placeVault(model, model.graph, views[0], 0, false, new Map());
  map.depth = 1;
  const topics = { ...detail.overview, depth: 0 };
  const collapse = traceDepth(map, topics, detail, mesh);
  const expand = traceDepth(topics, map, detail, mesh);
  assert.equal(collapse.length, 979);
  assert.equal(collapse.filter(p => p.r1 && p.r0 && p.from !== p.to).length, 921 + 55);
  collapse.forEach(({ from, to }, i) => {
    assert.equal(from, expand[i].to);
    assert.equal(to, expand[i].from);
    assert.equal(collapse[i].r0, expand[i].r1);
    assert.equal(collapse[i].color1, expand[i].color0);
  });
  const classes = { ...detail.classes(mesh), depth: 2 };
  const group = { ...detail.members(mesh), depth: 3 };
  const points = traceDepth(classes, group, detail, mesh);
  assert.equal(points.filter(p => p.r1).length, 11);
  assert.equal(points.filter(p => !p.r1).length, classes.nodes.length - 1);
  assert.ok(points.filter(p => p.r1).every(p => p.from === classes.nodes[classes.visible.get(mesh)].initialPosition));
  assert.equal(model.graph.nodes.length, 979);
});
