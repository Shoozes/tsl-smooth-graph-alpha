import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paintFilm, styleFilm } from '../../examples/showcase/vault/film-style.js';
import { themes } from '../../examples/theme/palettes.js';

const ids = ['night-shift', 'glass-foundry', 'tidal-archive', 'solar-weather',
  'switchboard', 'field-notes', 'paper-city', 'crowd-test'];
function layout(count = 40) {
  return {
    nodes: Array.from({ length: count }, (_, i) => ({
      id: String(i),
      data: { radius: 6, tint: i % 8 },
      initialPosition: { x: Math.sin(i) * 180, y: Math.cos(i) * 180, z: i % 9 }
    })),
    links: [{ source: '0', target: '1', from: 0, to: 1 }]
  };
}

test('film styles preserve graph structure, frame and singleton position', () => {
  const signatures = new Set();
  for (const id of ids) {
    for (const portrait of [false, true]) {
      const data = layout();
      const links = structuredClone(data.links);
      const before = structuredClone(data.nodes);
      assert.equal(styleFilm(data, { id, section: 'Films' }, 1, portrait), data);
      assert.deepEqual(data.links, links);
      assert.equal(data.nodes.length, before.length);
      assert.deepEqual(data.nodes.map(n => n.id), before.map(n => n.id));
      assert.deepEqual(data.nodes.map(n => n.data), before.map(n => n.data));
      for (const { initialPosition: p } of data.nodes) {
        assert.ok(Object.values(p).every(Number.isFinite));
        assert.ok(Math.hypot(p.x, p.y) < 275 && Math.abs(p.z) < 100);
      }
      assert.ok(data.film.paths.length > 0);
      if (!portrait) signatures.add(JSON.stringify(data.film.paths));
      const position = structuredClone(data.nodes);
      styleFilm(data, { id, section: 'Films' }, 1, portrait);
      assert.deepEqual(data.nodes, position);
    }
    const single = layout(1);
    styleFilm(single, { id, section: 'Films' });
    assert.deepEqual(single.nodes[0].initialPosition, { x: 0, y: 0, z: 0 });
    assert.equal(single.film.paths.length, 0);
  }
  assert.equal(signatures.size, ids.length);
  const plain = layout();
  styleFilm(plain, { id: 'board', section: 'Flowcharts' });
  assert.equal(plain.film, undefined);
});

test('film painting uses the projected points with a bounded glyph budget', () => {
  for (const id of ids) {
    const data = styleFilm(layout(20000), { id, section: 'Films' });
    const projected = data.nodes.map(() => ({ x: 100, y: 100, r: 4, color: '#abcdef' }));
    let strokes = 0;
    const ctx = new Proxy({}, { get: (_, key) => key === 'stroke' ? () => strokes++ : () => {} });
    let points = 0;
    paintFilm(ctx, data, projected, themes[0], 1, (x, y) => { points++; return { x, y }; });
    assert.ok(points > 0 && points < 3000);
    assert.ok(strokes <= data.film.paths.length + 240);
  }
});
