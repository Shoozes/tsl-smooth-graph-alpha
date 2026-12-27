import { themes, tintColor } from '../../theme/palettes.js';

// Three.js semantic zoom. The full document map stays immutable. Only the
// focused topic or class is expanded into the renderer at the deeper levels.
const colors = themes[0].nodes;
const spin = Math.PI * (3 - Math.sqrt(5));
const center = { x: 0, y: 0, z: 0 };

function vertex(record, radius, tint, position) {
  const color = tintColor(themes[0], tint);
  return { id: record.id, data: { ...record.data, radius, color, tint }, initialPosition: { ...position } };
}

function scene(nodes, edges, label) {
  const visible = new Map(nodes.map((n, i) => [n.id, i]));
  const links = edges.map(({ source, target, kind, weight }, i) => ({
    id: 'detail' + i, source, target, data: { kind, weight },
    from: visible.get(source), to: visible.get(target)
  }));
  return { nodes, links, visible, label, opacity: .56 / Math.sqrt(Math.max(1, links.length / 64)) };
}

// Leave room for the parent. Nodes follow a golden-angle spiral in XY,
// with a separate depth coordinate so the same layout also reads in 2D.
function position(i, count, offset = 0) {
  const a = count < 12 ? 2 * Math.PI * i / count + .32 : i * spin;
  const r = count < 12 ? 197 : Math.sqrt(94 ** 2 + 62000 * (i + .5) / count);
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, z: offset + Math.sin(i * 1.67 + .42) * 62 };
}

export function buildDetail(model, declarations) {
  const { records, graph } = model;
  const topics = new Map(), owner = new Map(), symbols = new Map(), byPage = new Map();
  for (const { source, target, data } of graph.links) {
    if (data.kind !== 'hierarchy' || !records.get(target).data.source) continue;
    if (!topics.has(source)) {
      const record = records.get(source);
      topics.set(source, { ...record, pages: [], links: [], tint: topics.size % colors.length });
    }
    const topic = topics.get(source);
    topic.pages.push(target);
    owner.set(target, topic);
    const page = records.get(target);
    const entries = declarations[target];
    if (!entries) continue;
    const members = entries.map(([kind, name, signature], i) => {
      const label = name + (kind === 'method' ? '()' : '');
      const qualified = page.data.label + '.' + label;
      const id = target + '#' + i;
      const symbol = { id, page: target, text: (qualified + ' ' + kind).toLowerCase(),
        data: { label, group: page.data.label, kind, signature, qualified, source: page.data.source, path: target } };
      symbols.set(id, symbol);
      return symbol;
    });
    byPage.set(target, members);
  }

  // Aggregate real cross-topic relationships. Hierarchy links stay separate
  // so a topic never gets an artificial connection through a common root.
  const pairs = new Map();
  for (const { source, target, data } of graph.links) {
    if (data.kind === 'hierarchy') continue;
    const a = owner.get(source), b = owner.get(target);
    if (a === b) {
      a.links.push({ source, target, kind: data.kind });
    } else {
      const key = a.id + '>' + b.id;
      if (!pairs.has(key)) pairs.set(key, { source: a.id, target: b.id, kind: 'related', weight: 0 });
      pairs.get(key).weight++;
    }
  }
  const ordered = [...topics.values()].sort((a, b) => b.pages.length - a.pages.length);
  const overview = scene(ordered.map((topic, i) => {
    const a = i * spin, r = 270 * Math.sqrt((i + .45) / ordered.length);
    const pos = { x: r * Math.cos(a), y: r * Math.sin(a), z: 108 * Math.sin(i * 1.9) };
    const node = vertex(topic, 9 + Math.sqrt(topic.pages.length) * 1.33, topic.tint, pos);
    node.data.total = topic.pages.length;
    node.data.section = records.get(topic.pages[0]).data.kind;
    return node;
  }), [...pairs.values()], 'All topics');

  function resolve(id, preferred) {
    const doc = symbols.get(id)?.page ?? id;
    if (owner.has(doc)) return doc;
    const available = topics.get(id) || ordered.find(topic => topic.id.startsWith(id + '/'));
    if (!available) return graph.entry;
    if (available.pages.includes(preferred)) return preferred;
    return available.pages.find(path => byPage.has(path)) ?? available.pages[0];
  }
  function classes(page) {
    const topic = owner.get(page);
    const nodes = [vertex(topic, 24, topic.tint, center)], edges = [...topic.links];
    const count = topic.pages.length;
    topic.pages.forEach((id, i) => {
      const radius = Math.max(6, Math.min(16, 82 / Math.sqrt(count)));
      nodes.push(vertex(records.get(id), radius, byPage.has(id) ? topic.tint : 'muted', position(i, count)));
      edges.push({ source: topic.id, target: id, kind: 'hierarchy' });
    });
    return scene(nodes, edges, topic.data.label);
  }
  function members(page) {
    const doc = records.get(page), list = byPage.get(page);
    const nodes = [vertex(doc, 26, 'selected', center)], edges = [];
    list.forEach((record, i) => {
      const method = record.data.kind === 'method';
      const pos = position(i, list.length, method ? 38 : -38);
      const radius = Math.max(3, Math.min(15, 84 / Math.sqrt(list.length)));
      nodes.push(vertex(record, radius, method ? 0 : 1, pos));
      edges.push({ source: page, target: record.id, kind: record.data.kind });
    });
    return scene(nodes, edges, doc.data.label);
  }
  return { topics, owner, symbols, byPage, overview, resolve, classes, members };
}

export function traceDepth(previous, next, detail, selected, theme = themes[0]) {
  const inward = next.depth > previous.depth;
  const [fine, coarse] = inward ? [next, previous] : [previous, next];
  const points = [], represented = new Set();
  function pair(a, b) {
    const [start, end] = inward ? [a, b] : [b, a];
    const from = start ?? end, to = end ?? start;
    points.push({
      from: from.initialPosition, to: to.initialPosition,
      r0: start?.data.radius ?? 0, r1: end?.data.radius ?? 0,
      color0: tintColor(theme, from.data.tint), color1: tintColor(theme, to.data.tint)
    });
  }
  for (const node of fine.nodes) {
    const page = detail.symbols.get(node.id)?.page ?? node.id;
    const parent = coarse.depth === 0 ? detail.owner.get(page)?.id ?? page : page;
    const index = coarse.visible.get(parent) ?? (fine.depth === 3 ? coarse.visible.get(selected) : undefined);
    const origin = coarse.nodes[index];
    if (origin) represented.add(origin.id);
    pair(origin, node);
  }
  // Unrelated branches contract in place, preserving spatial context on
  // entering a topic. On the return trip they grow back from the same point.
  for (const node of coarse.nodes) if (!represented.has(node.id)) pair(node, undefined);
  return points;
}
