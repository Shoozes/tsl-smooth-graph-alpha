import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexGraph, rankGraph } from '../../dist/stage/index.js';
import { project } from '../../examples/showcase/examples/flowcharts/diagram.js';
import { zoomChart } from '../../examples/showcase/examples/flowcharts/detail.js';
import { lens } from '../../examples/showcase/examples/flowcharts/zoom.js';
import { network } from '../../examples/showcase/examples/flowcharts/network.js';
import { scenarios } from '../../examples/showcase/examples/flowcharts/scenarios.js';

function liveInputs(chart, target) {
  return chart.links.filter(edge => edge.target === target && edge.enabled).map(edge => edge.source);
}

test('launch clearance picks exactly one destination after all three checks', () => {
  for (const clear of [true, false]) {
    const chart = scenarios.launch.build({ clear });
    assert.deepEqual(liveInputs(chart, 'gate'), ['radar', 'cloud', 'fuel']);
    assert.deepEqual(liveInputs(chart, 'orbit'), clear ? ['ignite'] : []);
    assert.deepEqual(liveInputs(chart, 'clock'), clear ? [] : ['standby']);
    assert.equal(chart.result, clear ? 'Go for launch' : 'Launch on hold');
  }
});

test('the color mixer passes only the selected channels, including black and white', () => {
  const outputs = ['#000000','#0000FF','#00FF00','#00FFFF','#FF0000','#FF00FF','#FFFF00','#FFFFFF'];
  for (const [i, expected] of outputs.entries()) {
    const settings = { red: Boolean(i & 4), green: Boolean(i & 2), blue: Boolean(i & 1) };
    const chart = scenarios.color.build(settings);
    assert.equal(chart.result, expected);
    assert.deepEqual(liveInputs(chart, 'mix'), Object.keys(settings).filter(key => settings[key]));
    assert.deepEqual(liveInputs(chart, 'screen'), i ? ['mix'] : []);
  }
});

test('grid prioritizes mains and supplies only the hospital on battery', () => {
  for (const mains of [true, false]) for (const battery of [true, false]) {
    const chart = scenarios.grid.build({ mains, battery });
    assert.deepEqual(liveInputs(chart, 'transfer'), mains ? ['mains'] : battery ? ['battery'] : []);
    for (const id of ['train', 'hospital', 'home']) {
      assert.deepEqual(liveInputs(chart, id), mains || (battery && id === 'hospital') ? ['convert'] : []);
    }
  }
});

test('every link advances one step and all node shapes fit the chart at phone and desktop sizes', () => {
  for (const scenario of Object.values(scenarios)) {
    const chart = scenario.build(scenario.initial);
    const graph = indexGraph(chart);
    const ranks = rankGraph(graph, 'lr', 1);
    for (const [width, height] of [[1440,590],[844,240],[390,548],[320,422],[768,700]]) {
      const { w, h, boxes } = project(graph, ranks, width, height);
      assert.equal(Math.max(...boxes.map(box => box.step)) + 1, chart.steps.length);
      for (const link of graph.links) assert.equal(boxes[link.to].step - boxes[link.from].step, 1);
      for (const a of boxes) {
        assert.ok(a.x >= a.bw/2 && a.x + a.bw/2 <= w && a.y >= a.bh/2 && a.y + a.bh/2 <= h, a.data.id);
        for (const b of boxes) {
          if (a === b) continue;
          assert.ok(Math.abs(a.x - b.x) >= (a.bw + b.bw)/2 || Math.abs(a.y - b.y) >= (a.bh + b.bh)/2,
            a.data.id + ' overlaps ' + b.data.id);
        }
      }
    }
  }
});

test('the board routes frames through exactly one GPU to both display outputs', () => {
  for (const dedicated of [false, true]) {
    const board = scenarios.board.build({ dedicated });
    const active = dedicated ? 'gpu' : 'igpu';
    assert.deepEqual(liveInputs(board, 'cpu'), ['ram', 'nvme']);
    assert.deepEqual(liveInputs(board, active), ['cpu']);
    assert.deepEqual(liveInputs(board, dedicated ? 'igpu' : 'gpu'), []);
    assert.deepEqual(liveInputs(board, 'mux'), [active]);
    for (const id of ['panel', 'hdmi']) assert.deepEqual(liveInputs(board, id), ['mux']);
  }
});

test('both 3D loads contain real connected nodes along the same logical paths', () => {
  for (const scenario of Object.values(scenarios)) {
    const indexed = indexGraph(scenario.build(scenario.initial));
    const ranks = rankGraph(indexed, 'lr', 1);
    for (const dense of [false, true]) for (const vertical of [false, true]) {
      const { nodes, links, stations, board } = network(indexed, ranks, vertical, dense);
      assert.equal(nodes.length, dense ? 10000 : 1000);
      const graph = indexGraph({ nodes, links });
      const levels = rankGraph(graph, 'lr', 1);
      assert.equal(levels.length, nodes.length);
      const connected = new Set();
      for (const { source, target, data } of links) {
        assert.ok(indexed.links[data.edge]);
        connected.add(source);
        connected.add(target);
      }
      assert.equal(connected.size, nodes.length);
      for (const { initialPosition: p } of nodes) assert.ok(Number.isFinite(p.x + p.y + p.z));
      assert.equal(board, scenario === scenarios.board);
      if (!board) assert.ok(new Set(stations.map(node => node.at.z)).size > 2);
    }
  }
});

test('zoom groups every station once and expands the same live paths for every switch setting', () => {
  for (const scenario of Object.values(scenarios)) {
    const keys = Object.keys(scenario.initial);
    for (let mask = 0; mask < 2 ** keys.length; mask++) {
      const base = scenario.build(Object.fromEntries(keys.map((key, i) => [key, !!(mask & (1 << i))])));
      const grouped = zoomChart(base, 0), expanded = zoomChart(base, 2);
      assert.equal(zoomChart(base, 1), base);
      assert.deepEqual(grouped.nodes.flatMap(n => n.members).sort(), base.nodes.map(n => n.id).sort());
      assert.ok(grouped.nodes.length < base.nodes.length && expanded.nodes.length > base.nodes.length);
      const switches = c => c.nodes.filter(n => n.toggle).map(n => [n.id, n.enabled]);
      for (const chart of [grouped, expanded]) {
        assert.equal(chart.result, base.result);
        assert.deepEqual(switches(chart), switches(base));
        const graph = indexGraph(chart), ranks = rankGraph(graph, 'lr', 1);
        assert.equal(new Set(ranks.map(r => r.x)).size, chart.steps.length);
        for (const { from, to } of graph.links) assert.equal(ranks[to].x - ranks[from].x, 1);
        for (const vertical of [false, true]) {
          const layout = network(graph, ranks, vertical, false);
          for (const { at } of layout.stations) {
            assert.ok(Math.abs(at.x) < layout.width / 2 && Math.abs(at.y) < layout.height / 2);
          }
        }
      }
      const parent = new Map(expanded.nodes.map(n => [n.id, n.parent]));
      assert.deepEqual(expanded.links.filter(l => parent.get(l.source) !== parent.get(l.target))
        .map(l => [parent.get(l.source), parent.get(l.target), l.enabled]),
      base.links.map(l => [l.source, l.target, l.enabled]));
      for (const node of expanded.nodes.filter(n => n.id !== n.parent)) {
        assert.equal(liveInputs(expanded, node.id).length, Number(node.enabled));
      }
    }
  }
});

test('zoom stops switch topology before enlarging the finest level', () => {
  assert.deepEqual([2/3, 1, 1.5, 2.25, 3].map(value => lens(value).level), [0, 1, 2, 2, 2]);
  assert.equal(lens(3).magnification, 2);
});
