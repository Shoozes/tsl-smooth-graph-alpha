import { pages, revision } from './three-index.js';

// Only the bundled index can create outbound source links.
export function threeVault() {
  const nodes = [], links = [], folders = new Set();
  const name = 'Three.js documentation';
  const root = 'three';
  nodes.push({ id: root, data: { label: 'Three.js', kind: 'root', group: 'Documentation', path: '' } });
  function link(source, target, kind) {
    links.push({ id: 'e' + links.length, source, target, data: { kind } });
  }
  function folder(parent, label) {
    const id = parent + '/' + label;
    if (!folders.has(id)) {
      folders.add(id);
      nodes.push({ id, data: { label, kind: 'topic', group: label, path: '' } });
      link(parent, id, 'hierarchy');
    }
    return id;
  }
  const names = { api: 'API', tsl: 'TSL', manual: 'Manual' };
  for (const [path, label, size, group, original, parent, references] of pages) {
    const section = path.split('/')[0];
    const collection = folder(root, names[section]);
    const topic = section === 'manual' ? collection : folder(collection, group);
    const source = 'https://github.com/mrdoob/three.js/blob/' + revision + '/' + original;
    nodes.push({ id: path, data: { path, label, size, kind: names[section], group, source } });
    if (parent !== null) link(path, pages[parent][0], 'extends');
    for (const ref of references) link(path, pages[ref][0], 'reference');
    link(topic, path, 'hierarchy');
  }
  return { name, nodes, links, warnings: [], entry: 'api/Mesh.md' };
}
