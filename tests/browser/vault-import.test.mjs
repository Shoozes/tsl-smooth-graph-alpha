import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readVault } from '../../examples/showcase/vault/import.js';

function file(name, body = '', options = {}) {
  return {
    name: name.split('/').at(-1),
    webkitRelativePath: name.includes('/') ? name : '',
    size: Buffer.byteLength(body),
    async text() {
      if (options.forbid) throw new Error('Private or binary content was read');
      options.onRead?.();
      return body;
    },
    ...options.overrides
  };
}
const node = (graph, path) => graph.nodes.find(n => n.data.path === path);
function hasLink(graph, a, b, kind) {
  return graph.links.some(l => l.source === node(graph, a)?.id &&
    l.target === node(graph, b)?.id && l.data.kind === kind);
}
function validateGraph(graph) {
  const ids = new Set(graph.nodes.map(n => n.id));
  assert.equal(ids.size, graph.nodes.length);
  assert.equal(new Set(graph.links.map(l => l.id)).size, graph.links.length);
  for (const n of graph.nodes) {
    assert.equal(typeof n.id, 'string');
    assert.deepEqual(Object.keys(n.data), ['label', 'path', 'kind', 'group', 'size']);
    assert.equal(typeof n.data.size, 'number');
  }
  for (const l of graph.links) assert.ok(ids.has(l.source) && ids.has(l.target));
}

test('folder import builds hierarchy, note references, tags and attachments without reading private or binary files', async () => {
  const input = [
    file('My vault/Projects/Start.md', '---\ntags: [work, project/sub]\n---\n[[Other#Heading|alias]] [diagram](../img.png) #example'),
    file('My vault/Other.md', '# Heading\n[[Projects/Start]]'),
    file('My vault/img.png', '', { forbid: true }),
    file('My vault/.obsidian/config.json', '', { forbid: true }),
    file('My vault/private/hidden.md', '', { forbid: true }),
    file('My vault/credentials.md', '', { forbid: true }),
    file('My vault/.env', '', { forbid: true })
  ];
  const progress = [];
  const graph = await readVault(input, 'folder', { onProgress: (...args) => progress.push(args) });
  validateGraph(graph);
  assert.equal(graph.name, 'My vault');
  assert.ok(hasLink(graph, 'Projects', 'Projects/Start.md', 'hierarchy'));
  assert.ok(hasLink(graph, 'Projects/Start.md', 'Other.md', 'reference'));
  assert.ok(hasLink(graph, 'Other.md', 'Projects/Start.md', 'reference'));
  assert.ok(hasLink(graph, 'Projects/Start.md', 'img.png', 'reference'));
  for (const tag of ['work', 'project/sub', 'example']) assert.ok(hasLink(graph, 'Projects/Start.md', tag, 'tag'));
  assert.equal(graph.nodes.filter(n => /private|credentials|\.obsidian|\.env/.test(n.data.path)).length, 0);
  assert.deepEqual(progress.at(-1), [3, 3]);
  assert.ok(!JSON.stringify(graph).includes('Heading'));
  assert.deepEqual(graph, await readVault([...input].reverse(), 'folder'));
});

test('Markdown import handles relative, encoded, ambiguous, missing and external references', async () => {
  const graph = await readVault([
    file('Start.md', '[[Duplicate]] [[Missing]] [a](A%20note.md#section) https://example.com #topic\n' +
      '\`[[not-a-link]]\`\n\`\`\`text\n[[hidden]]\n\`\`\`\n<!-- [[comment]] -->'),
    file('A note.md'),
    file('One/Duplicate.md'),
    file('Two/Duplicate.md'),
    file('ignored.pdf', '', { forbid: true })
  ], 'markdown');
  validateGraph(graph);
  assert.ok(hasLink(graph, 'Start.md', 'A note.md', 'reference'));
  assert.ok(hasLink(graph, 'Start.md', 'topic', 'tag'));
  assert.equal(node(graph, 'ignored.pdf'), undefined);
  assert.ok(graph.warnings.some(w => w.includes('Ambiguous') && w.includes('Duplicate')));
  assert.ok(graph.warnings.some(w => w.includes('Missing')));
  assert.ok(!graph.warnings.some(w => /not-a-link|hidden|comment|example.com/.test(w)));
});

test('YAML tag lists and wiki embeds resolve while fenced and inline code are ignored', async () => {
  const graph = await readVault([
    file('A.md', '---\ntags:\n  - design\n  - team/ui\n---\n![[B#section|shown]] \`#ignored\`'),
    file('B.md')
  ], 'markdown');
  assert.ok(hasLink(graph, 'A.md', 'B.md', 'reference'));
  assert.ok(hasLink(graph, 'A.md', 'design', 'tag'));
  assert.ok(hasLink(graph, 'A.md', 'team/ui', 'tag'));
  assert.equal(node(graph, 'ignored'), undefined);
});

test('graph JSON accepts numeric and string IDs independently, object endpoints and sanitized metadata', async () => {
  const graph = await readVault([file('graph.json', JSON.stringify({
    name: 'Research',
    nodes: [{ id: 1, data: { name: 'First', group: 7, kind: 'note', size: 42 } },
      { id: '1', name: 'Second' }],
    links: [{ source: { id: 1 }, target: '1', data: { kind: 'cites' } },
      { source: 1, target: '1', kind: 'cites' }]
  }))], 'json');
  validateGraph(graph);
  assert.equal(graph.name, 'Research');
  assert.equal(graph.nodes[0].data.label, 'First');
  assert.equal(graph.nodes[0].data.group, '7');
  assert.equal(graph.nodes[0].data.size, 42);
  assert.equal(graph.links[0].data.kind, 'cites');
  assert.equal(graph.links.length, 2);
  assert.equal(graph.links[1].data.kind, 'cites');
  assert.equal(graph.nodes[1].data.label, 'Second');
  await assert.rejects(readVault([file('empty.json', '{"nodes":[],"links":[]}')], 'json'), /at least one node/);
  await assert.rejects(readVault([file('bad.json', '{"nodes":[{"id":1},{"id":1}],"links":[]}')], 'json'), /Duplicate/);
  await assert.rejects(readVault([file('bad.json', '{"nodes":[{"id":1}],"links":[{"source":1,"target":2}]}')], 'json'), /missing node/);
  await assert.rejects(readVault([file('bad.json', '{')], 'json'), /Invalid JSON/);
});

test('existing corpus manifests are validated and converted into hierarchy', async () => {
  const manifest = {
    schema: 'forcegraph_local_corpus_manifest_v1', archive: 'Example',
    entryCount: 2, fileCount: 1, directoryCount: 1, totalBytes: 7,
    records: [
      { path: 'Folder', kind: 'directory', size: 0, extension: '' },
      { path: 'Folder/A.md', kind: 'file', size: 7, extension: '.md' }
    ]
  };
  const graph = await readVault([file('manifest.json', JSON.stringify(manifest))], 'json');
  validateGraph(graph);
  assert.equal(graph.name, 'Example');
  assert.ok(hasLink(graph, 'Folder', 'Folder/A.md', 'hierarchy'));
  await assert.rejects(readVault([file('manifest.json', JSON.stringify({ ...manifest, totalBytes: 9 }))], 'json'), /manifest/);
});

test('input limits, unsafe paths and private JSON fail before reading', async () => {
  await assert.rejects(readVault([], 'folder'), /Select/);
  await assert.rejects(readVault([file('A.md')], 'unknown'), /mode/);
  await assert.rejects(readVault([file('../A.md')], 'folder'), /Unsafe/);
  await assert.rejects(readVault([file('A.md'), file('A.md')], 'markdown'), /Duplicate/);
  await assert.rejects(readVault([file('.secret.json', '', { forbid: true })], 'json'), /private/);
  await assert.rejects(readVault([file('A.md', '', { forbid: true, overrides: { size: 1024 * 1024 + 1 } })], 'folder'), /1 MiB/);
  await assert.rejects(readVault(Array.from({ length: 33 }, (_, i) =>
    file(i + '.md', '', { forbid: true, overrides: { size: 1024 * 1024 } })), 'folder'), /32 MiB/);
  await assert.rejects(readVault([file('large.json', '', { forbid: true, overrides: { size: 32 * 1024 * 1024 + 1 } })], 'json'), /32 MiB/);
});

test('cancellation is checked before and after file reads', async () => {
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(readVault([file('A.md')], 'markdown', { signal: abort.signal }), { name: 'AbortError' });
  const during = new AbortController();
  await assert.rejects(readVault([file('A.md', '', { onRead: () => during.abort() })],
    'markdown', { signal: during.signal }), { name: 'AbortError' });
});

test('YAML lists and multiline comments and fences do not create phantom tags or links', async () => {
  const graph = await readVault([
    file('A.md', '---\ntags:\n  - design\n  - team/ui\n---\n' +
      '<!-- comment opens\n[[hidden]] #hidden\n--> [[B]]\n' +
      '~~~text\n[[fenced]] #fenced\n~~~~\n' +
      '```text\n[[code]]\n```\n#visible'),
    file('B.md')
  ], 'markdown');
  for (const tag of ['design', 'team/ui', 'visible']) assert.ok(hasLink(graph, 'A.md', tag, 'tag'));
  assert.ok(hasLink(graph, 'A.md', 'B.md', 'reference'));
  assert.ok(!graph.nodes.some(n => ['-', 'hidden', 'fenced'].includes(n.data.path)));
  assert.deepEqual(graph.warnings, []);
});

test('absolute paths resolve from the vault root and ambiguity is reported only once', async () => {
  const graph = await readVault([
    file('Dir/Start.md', '[root](/Target.md) [local](Target.md) [[Duplicate.md]] [[Duplicate.md]] ' +
      '[escape](../../Target.md)'),
    file('Target.md'), file('Dir/Target.md'),
    file('One/Duplicate.md'), file('Two/Duplicate.md')
  ], 'markdown');
  assert.ok(hasLink(graph, 'Dir/Start.md', 'Target.md', 'reference'));
  assert.ok(hasLink(graph, 'Dir/Start.md', 'Dir/Target.md', 'reference'));
  assert.equal(graph.warnings.filter(w => w.includes('Ambiguous') && w.includes('Duplicate.md')).length, 1);
  assert.equal(graph.warnings.filter(w => w.includes('Unresolved') && w.includes('Duplicate.md')).length, 0);
  assert.ok(graph.warnings.some(w => w.includes('Unresolved') && w.includes('../../Target.md')));
});

test('large unmatched delimiters and overlong targets leave subsequent links usable', async () => {
  const graph = await readVault([
    file('A.md', '['.repeat(100000) + '\n' + '[x](a '.repeat(10000) + '\n' +
      '[[' + 'x'.repeat(1100) + ']]\n[long](' + 'y'.repeat(1100) + ')\n[[B]]'),
    file('B.md')
  ], 'markdown');
  assert.ok(hasLink(graph, 'A.md', 'B.md', 'reference'));
  assert.ok(graph.warnings.some(w => w.includes('Overlong')));
});
