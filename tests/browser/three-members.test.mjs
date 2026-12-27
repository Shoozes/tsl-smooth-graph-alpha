import assert from 'node:assert/strict';
import { test } from 'node:test';
import { declaredMembers } from '../../scripts/build-three-vault.mjs';
import { members } from '../../examples/showcase/vault/three-members.js';
import { pages } from '../../examples/showcase/vault/three-index.js';

test('only declared member headings are indexed, including static and overloaded signatures', () => {
  const markdown = [
    '# Example', '## Constructor', '### new Example()', '## Properties',
    '### .value : number (readonly)', '### .dynamic', '## Methods',
    '### .run( value : number ) : boolean', '### .run( value : string ) : boolean',
    '### .run( value : number ) : boolean', '### .bare', '```md',
    '### .fake()', '```', '## Static Methods', '### .run( value : number ) : boolean',
    '## Events', '### .change', '## Type Definitions', '### .Options', '## Source',
    '### .unrelated : string'
  ].join('\n');
  assert.deepEqual(declaredMembers(markdown), [
    ['property', 'value', '.value : number (readonly)'],
    ['property', 'dynamic', '.dynamic'],
    ['method', 'run', '.run( value : number ) : boolean'],
    ['method', 'run', '.run( value : string ) : boolean'],
    ['method', 'bare', '.bare'],
    ['method', 'run', 'static .run( value : number ) : boolean']
  ]);
});

test('the bundled Three.js index contains valid, searchable declarations on real API pages', () => {
  const paths = new Set(pages.map(p => p[0]));
  const entries = Object.entries(members);
  assert.equal(entries.length, 762);
  let count = 0;
  for (const [path, declarations] of entries) {
    assert.ok(path.startsWith('api/') && paths.has(path), path);
    assert.equal(new Set(declarations.map(d => JSON.stringify(d))).size, declarations.length);
    for (const [kind, name, signature] of declarations) {
      assert.ok(kind === 'method' || kind === 'property');
      assert.match(name, /^[A-Za-z_$][\w$]*$/);
      assert.ok(signature.startsWith('.' + name) || signature.startsWith('static .' + name));
      assert.ok(!/[\r\n]/.test(signature));
      count++;
    }
  }
  assert.equal(count, 6983);
  assert.deepEqual(members['api/Mesh.md'].find(d => d[1] === 'raycast'), [
    'method', 'raycast', '.raycast( raycaster : Raycaster, intersects : Array.<Object> )'
  ]);
  assert.deepEqual(members['api/Mesh.md'].find(d => d[1] === 'geometry'), [
    'property', 'geometry', '.geometry : BufferGeometry'
  ]);
  assert.ok(!members['api/Mesh.md'].some(d => d[1] === 'position'));
  assert.ok(members['api/Triangle.md'].some(d => d[1] === 'containsPoint' && d[2].startsWith('static ')));
});
