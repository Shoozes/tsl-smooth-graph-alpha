import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardParts, placeCircuit } from '../../examples/showcase/vault/circuit.js';
import { indexVault, placeVault, views } from '../../examples/showcase/vault/views.js';
import { themes } from '../../examples/theme/palettes.js';

const board = views.find(v => v.id === 'board');

function fixture(n) {
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: String(i), data: { label: 'Chip ' + i, group: String(i % 4), kind: 'note' }
  }));
  const link = i => ({ source: '0', target: String(i), data: { kind: 'ref' } });
  const links = n === 1 ? [] : [link(0), link(1), link(1), link(n - 1)];
  return { nodes, links };
}

test('the board keeps every socket distinct up to the import limit and promotes the selected record', () => {
  for (const n of [1, 8, 11, 55, 72, 73, 979, 20000]) {
    const graph = fixture(n);
    const model = indexVault(graph);
    for (const portrait of [false, true]) {
      const layout = placeVault(model, graph, board, 0, portrait, new Map());
      const { chips, width, height, primary } = placeCircuit(layout, portrait, String(n - 1)).board;
      assert.equal(primary[0], n - 1);
      assert.equal(primary.length, n <= 72 ? n : portrait ? 9 : 8);
      assert.equal(chips.length, n);
      assert.equal(new Set(chips.map(p => p.x + ',' + p.y)).size, n);
      for (const [i, p] of chips.entries()) {
        assert.ok(Math.abs(p.x) + p.w/2 < width/2 && Math.abs(p.y) + p.h/2 < height/2);
        assert.ok(p.lamp.z > p.z && layout.nodes[i].data.lamp > 0);
        assert.equal(layout.nodes[i].initialPosition.x, p.x);
        assert.equal(layout.nodes[i].initialPosition.y, p.y);
      }
    }
    assert.deepEqual(graph, fixture(n));
  }
});

test('parallel traces and a self-loop follow their real endpoints without changing the source', () => {
  const graph = fixture(979);
  const layout = placeVault(indexVault(graph), graph, board, 0, false, new Map());
  const { chips, tracks } = placeCircuit(layout, false, '0').board;
  assert.equal(tracks.length, 12 * graph.links.length);
  for (const { track, from, to } of layout.links) {
    const trace = tracks.subarray(track, track+12);
    assert.ok(trace.every(Number.isFinite));
    assert.deepEqual([...trace.slice(0, 2)], [chips[from].x, chips[from].y].map(Math.fround));
    assert.deepEqual([...trace.slice(-2)], [chips[to].x, chips[to].y].map(Math.fround));
    assert.ok(trace[0] !== trace[2] || trace[1] !== trace[3]);
  }
  assert.notDeepEqual(tracks.slice(12, 24), tracks.slice(24, 36));
  assert.deepEqual(graph, fixture(979));
});

test('a theme change recolors the same physical parts, including a single isolated chip', () => {
  for (const n of [1, 11, 979]) {
    const graph = fixture(n);
    const layout = placeCircuit(placeVault(indexVault(graph), graph, board, 0, false, new Map()), false, '0');
    const surfaces = new Set();
    let positions;
    for (const theme of themes) {
      const boxes = [];
      boardParts(layout, theme, (...box) => boxes.push(box));
      assert.ok(boxes.length >= layout.board.primary.length * 80 + n);
      assert.ok(boxes.every(box => box.every(Number.isFinite) && box.slice(3, 6).every(v => v > 0)));
      surfaces.add(boxes[1][6]);
      const next = boxes.map(box => box.slice(0, 6));
      if (positions) assert.deepEqual(next, positions);
      positions = next;
    }
    assert.equal(surfaces.size, themes.length);
  }
});
