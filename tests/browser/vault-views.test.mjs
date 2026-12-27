import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexVault, projectVault, placeVault, views } from '../../examples/showcase/vault/views.js';
import { threeVault } from '../../examples/showcase/vault/three.js';

const preset = id => views.find(view => view.id === id);
test('the pinned Three.js example keeps public sources, real relationships and a reachable document in every view', () => {
  const graph = threeVault();
  const model = indexVault(graph);
  const docs = graph.nodes.filter(n => n.data.source);
  assert.equal(docs.length, 921);
  assert.equal(model.records.size, graph.nodes.length);
  assert.deepEqual(['API', 'TSL', 'Manual'].map(kind => docs.filter(n => n.data.kind === kind).length), [829, 82, 10]);
  for (const { data } of docs) {
    assert.match(data.source, /^https:\/\/github\.com\/mrdoob\/three\.js\/blob\/1a1c86699f9c38d4bef1cf51652e5f0e0680d745\/(docs\/pages|tsl\/content|manual\/pages)\//);
    assert.ok(data.label && data.size > 0 && !('content' in data));
  }
  assert.equal(model.start.id, 'api/Mesh.md');
  const edges = model.start.edges;
  assert.ok(edges.some(e => e.out && e.kind === 'extends' && e.id === 'api/Object3D.md'));
  assert.ok(edges.some(e => e.out && e.kind === 'reference' && e.id === 'api/WebGPURenderer.md'));
  assert.equal(new Set(graph.links.map(e => e.source + '|' + e.target)).size, graph.links.length);
  assert.equal(projectVault(model, preset('grid'), graph.entry, 1).nodes.length, graph.nodes.length);
  for (const view of views) {
    const slice = projectVault(model, view, graph.entry);
    assert.ok(slice.nodes.some(n => n.id === graph.entry));
    assert.ok(slice.links.length > 0, view.id);
  }
});

function fixture(count = 8) {
  const nodes = Array.from({ length: count }, (_, i) => ({
    id: String(i), data: { label: 'File ' + i, path: 'folder/' + i, kind: i ? 'note' : 'root', group: i % 2 ? 'Red' : 'Blue' }
  }));
  const links = nodes.slice(1).map(({ id }, i) => ({
    id: 'e' + i, source: String(i), target: id, data: { kind: i ? 'reference' : 'hierarchy' }
  }));
  return { nodes, links };
}

test('every view positions imported records and preserves directed edges without changing the source', () => {
  assert.equal(views.length, 26);
  assert.equal(new Set(views.map(v => v.id)).size, views.length);
  assert.equal(new Set(views.map(v => v.url)).size, views.length);
  const graph = fixture();
  graph.links.push({ ...graph.links[0], id: 'parallel' },
    { ...graph.links[1], id: 'cycle', target: '0' }, { ...graph.links[2], id: 'loop', target: '2' });
  const original = structuredClone(graph);
  const model = indexVault(graph);
  assert.equal(model.start.id, '0');
  assert.ok(model.records.get('1').text.includes('folder/1 note red'));
  for (const view of views) {
    const slice = projectVault(model, view, '0', ['grow', 'expand'].includes(view.effect) ? 10 : 0);
    assert.deepEqual(slice.nodes, graph.nodes);
    assert.deepEqual(slice.links, graph.links);
    for (const portrait of [false, true]) {
      const layout = placeVault(model, slice, view, 0, portrait, new Map());
      assert.deepEqual(layout, placeVault(model, slice, view, 0, portrait, new Map()));
      for (const { source, target, from, to } of layout.links) {
        assert.equal(layout.nodes[from].id, source);
        assert.equal(layout.nodes[to].id, target);
      }
      for (const n of layout.nodes) assert.ok(Object.values(n.initialPosition).every(Number.isFinite));
    }
  }
  assert.deepEqual(graph, original);
});

test('expansion stops at the component boundary, while selection can reach an isolated record', () => {
  const graph = fixture();
  graph.links.pop();
  const model = indexVault(graph);
  const expand = n => projectVault(model, preset('expandable'), '0', n);
  assert.equal(expand(0).nodes.length, 2);
  assert.equal(expand(1).nodes.length, 3);
  assert.equal(expand(4).canExpand, true);
  assert.equal(expand(5).canExpand, false);
  assert.equal(projectVault(model, preset('grid'), '0', 1).nodes.length, 7);
  for (const view of views) {
    const slice = projectVault(model, view, '7', 1);
    assert.ok(slice.nodes.includes(graph.nodes[7]));
    assert.ok(slice.links.every(l => slice.nodes.some(n => n.id === l.source) && slice.nodes.some(n => n.id === l.target)));
  }
});

test('filter by group, trace neighbors, grow, filter hierarchy, and restore pins', () => {
  const model = indexVault(fixture());
  const project = (view, amount = 1) => projectVault(model, preset(view), '1', amount);
  assert.deepEqual(project('clusters').nodes.map(n => n.id), ['1', '3', '5', '7']);
  assert.deepEqual(project('board').nodes.map(n => n.id), ['0', '1', '2']);
  assert.equal(project('dynamic', 0).nodes.length, 2);
  assert.equal(project('dynamic', 3).nodes.length, 8);
  assert.deepEqual(project('corpus').links.map(l => l.id), ['e0']);
  const pin = { x: 23, y: 42, z: -14 };
  const layout = placeVault(model, project('pinned'), preset('pinned'), 0, true, new Map([['1', pin]]));
  assert.deepEqual(layout.nodes[1].initialPosition, pin);
  assert.notEqual(layout.nodes[1].initialPosition, pin);
});

test('one node is centered in every view and deep hierarchies are iterative', () => {
  const single = indexVault(fixture(1));
  for (const view of views) {
    const slice = projectVault(single, view, '0');
    const layout = placeVault(single, slice, view, 0, false, new Map());
    assert.deepEqual(layout.nodes[0].initialPosition, { x: 0, y: 0, z: 0 });
  }
  const chain = indexVault(fixture(20000));
  assert.equal(chain.records.get('19999').depth, 19999);
  const all = projectVault(chain, preset('grid'), '0', 1);
  const layout = placeVault(chain, all, preset('grid'), 1, true, new Map());
  assert.equal(layout.links.length, 19999);
  assert.equal(layout.visible.size, 20000);
});
