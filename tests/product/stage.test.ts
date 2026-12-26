import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createParticleStream } from '@ours/forcegraph-tsl/stage';
import { BarnesHutOctree } from '@ours/forcegraph-tsl/layout';
import { indexGraph, rankGraph, CycleError, sampleLink, createGraphLayer } from '@ours/forcegraph-tsl/stage';
import { createHeadlessForceGraph } from '@ours/forcegraph-tsl/headless';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { ForceGraph2D, ForceGraph3D } from '@ours/forcegraph-tsl/react';
import { PlaybackClock } from '../../source/react/playback.js';

test('repeated pauses preserve old and queued particles across input and frame timestamps', () => {
  const stream = createParticleStream();
  const clock = new PlaybackClock();
  const progress = (now: number) => {
    const result: number[] = [];
    stream.animate(clock.read(now), (_, t) => result.push(t));
    return result;
  };
  stream.emitParticle(1, clock.read(10));
  clock.pause(210);
  clock.pause(500);
  stream.emitParticle(2, clock.read(1200));
  assert.deepEqual(progress(8000), [0.25, 0]);
  clock.resume(9000);
  clock.resume(9010);
  assert.deepEqual(progress(8995), [0.25, 0]);
  assert.deepEqual(progress(9400), [0.75, 0.5]);
  clock.pause(9600);
  clock.resume(10000);
  assert.deepEqual(progress(10000), [0.75]);
  assert.deepEqual(progress(10200), []);
});

test('renderer-independent events use one bounded host clock, including future events', () => {
  const s = createParticleStream({ limit: 2 }),
    seen: number[][] = [];
  const visit = (...values: number[]) => {
    seen.push(values);
  };
  assert.equal(s.emitParticle(-1, 0), false);
  assert.equal(s.emitParticle(1, 0, NaN), false);
  assert.equal(s.emitParticle(1, 25, 50, 0x123456, 3), true);
  assert.equal(s.emitParticle(2, 80), true);
  assert.equal(s.emitParticle(3, 90), false);
  assert.equal(s.animate(0, visit), 2);
  assert.deepEqual(seen, []);
  assert.equal(s.animate(50, visit), 2);
  assert.deepEqual(seen, [[1, 0.5, 0x123456, 3]]);
  assert.equal(s.animate(75, visit), 1);
  assert.equal(seen.length, 1);
  s.clear();
  assert.equal(s.animate(90, visit), 0);
});

test('clearing during a visit cancels this frame and defers replacement events until the next sample', () => {
  const stream = createParticleStream({ limit: 2 });
  stream.emitParticle(1, 0);
  stream.emitParticle(2, 0);
  const seen: number[] = [];
  assert.equal(stream.animate(20, (index) => {
    seen.push(index);
    if (index === 1) {
      stream.clear();
      assert.ok(stream.emitParticle(3, 20));
      assert.ok(stream.emitParticle(4, 20));
    }
  }), 2);
  assert.deepEqual(seen, [1]);
  assert.equal(stream.animate(30, (index) => seen.push(index)), 2);
  assert.deepEqual(seen, [1, 3, 4]);
});

test('packed octree keeps exact leaf forces with no approximations and across rebuilt dimensions', () => {
  const tree = new BarnesHutOctree();
  for (const dimensions of [3, 2, 3] as const) {
    const count = dimensions === 2 ? 43 : 91;
    const points = Float32Array.from({ length: count * 3 }, (_, i) => Math.sin(7.23 * i) * 8);
    tree.build(points, count, dimensions);
    const output = new Float64Array(points.length);
    for (let i = 0; i < count; i++) {
      tree.apply(i, output, { dimensions, strength: -27, theta: 0, softening: 0.5 });
      const expected = [0, 0, 0];
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const delta = Array.from({ length: dimensions }, (_, k) => points[3 * j + k]! - points[3 * i + k]!);
        const m = -27 / (delta.reduce((sum, d) => sum + d * d, 0) + 0.25);
        delta.forEach((d, k) => (expected[k]! += m * d));
      }
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(expected[k]! - output[i * 3 + k]!) < 1e-10);
    }
  }
});
const nodes = Object.freeze([{ id: 0 }, { id: '0' }, { id: 'z' }].map((p) => Object.freeze(p)));
const links = Object.freeze([
  { source: nodes[0]!, target: '0' },
  { source: '0', target: 'z' }
]);
test('resolved endpoints retain identity across immutable reorders and primitive types', () => {
  const g = indexGraph({ nodes, links });
  assert.equal(g.links[0]!.source, 0);
  assert.equal(g.links[0]!.target, '0');
  assert.equal(g.links[0]!.id, indexGraph({ nodes, links: [...links].reverse() }).links[1]!.id);
  assert.equal(g.links[0]!.data, links[0]);
  const multi = indexGraph({ nodes, links: [links[0]!, links[0]!] });
  assert.notEqual(multi.links[0]!.id, multi.links[1]!.id);
  assert.deepEqual(
    multi.links.map((e) => e.lane),
    [-0.5, 0.5]
  );
  assert.throws(() => indexGraph({ nodes, links: [{ source: 1, target: '0' }] }), /Missing endpoint/);
  assert.throws(() => indexGraph({ nodes, links: [links[0]!, links[0]!] }, { linkId: () => 0 }), /Duplicate link/);
});
test('ranked positions respect DAG depth, directions, multiple roots and fixed axes', () => {
  const g = indexGraph({ nodes, links });
  for (const mode of ['lr', 'rl', 'td', 'bu', 'radialout', 'radialin'] as const) {
    const positions = rankGraph(g, mode, 20);
    const simulation = createHeadlessForceGraph();
    try {
      simulation.setData({
        nodes: nodes.map(({ id }, i) => ({ id, fixed: positions[i]! })),
        links: g.links.map(({ id, source, target }) => ({ id, source, target }))
      });
      simulation.stepLayout(3);
      for (const [i, n] of nodes.entries())
        assert.ok(
          new T.Vector3().copy(simulation.graph.getNodePosition(n.id)!).distanceTo(positions[i]!) < 0.0001
        );
    } finally {
      simulation.dispose();
    }
  }
  assert.deepEqual(
    rankGraph(g, 'lr', 10).map((p) => p.x),
    [-10, 0, 10]
  );
  assert.equal(
    new Set(rankGraph(indexGraph({ nodes, links: [] }), 'radialout').map((p) => JSON.stringify(p))).size,
    3
  );
  assert.throws(
    () => rankGraph(indexGraph({ nodes, links: [...links, { source: '0', target: 0 }] })),
    (e: unknown) => e instanceof CycleError && e.cycle.length === 3 && !e.cycle.includes('z')
  );
});
test('one curve drives shader segments, hit detection, loops and bounded particles', () => {
  const a = { x: -30, y: 0, z: 0 },
    b = { x: 30, y: 0, z: 0 };
  assert.deepEqual(sampleLink(a, b, 0.5, 0.5, 10), { x: 0, y: 30, z: 10 });
  const layer = createGraphLayer(
    T,
    [a, b],
    [
      { from: 0, to: 1, bend: 0.5 },
      { from: 0, to: 0 }
    ],
    { particleLimit: 1 }
  );
  const camera = new T.OrthographicCamera(-50, 50, 50, -50, 0.1, 500);
  camera.position.z = 100;
  layer.resize(100, 100);
  assert.equal(layer.pick(camera, 50, 20)?.index, 0);
  assert.equal(layer.pick(camera, 50, 50), undefined);
  assert.equal(layer.pick(camera, 20, 30)?.index, 1);
  assert.equal(layer.pick(camera, 20, 50)?.kind, 'node');
  assert.ok(layer.emitParticle(0, 20, 100));
  assert.ok(!layer.emitParticle(1, 30, 100));
  assert.equal(layer.animate(70), 1);
  assert.equal(layer.animate(120), 0);
  const scene = new T.Scene();
  scene.add(layer.group);
  let freed = 0;
  for (const child of layer.group.children) (child as T.Mesh).geometry.addEventListener('dispose', () => freed++);
  layer.dispose();
  layer.dispose();
  assert.equal(layer.emitParticle(0, 150), false);
  assert.equal(layer.animate(200), 0);
  assert.equal(freed, 3);
  assert.equal(scene.children.length, 0);
});
test('React imports and server rendering require no DOM or WebGL context', () => {
  for (const Graph of [ForceGraph2D, ForceGraph3D]) {
    const html = renderToString(createElement(Graph, { graphData: { nodes, links }, height: 300 }));
    assert.match(html, /canvas/);
    assert.match(html, /300px/);
  }
});
