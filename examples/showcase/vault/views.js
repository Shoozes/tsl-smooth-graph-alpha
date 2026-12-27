import { themes } from '../../theme/palettes.js';
import { showcaseExamples } from '../examples/manifest.js';
import { films } from '../films/catalog.js';

// Each preset acts on real relationships. No scene-specific fixture edges
// are added to the imported graph, even for isolated nodes or cyclic data.
const presets = {
  gallery: ['cloud', 'Nearby', 'ego'],
  corpus: ['columns', 'Folder links', 'hierarchy'],
  react: ['rails', 'Next stop', 'follow'],
  basic: ['columns', 'Neighbors', 'ego'],
  clusters: ['clusters', 'Isolate group', 'group'],
  expandable: ['rings', 'Expand', 'expand'],
  materials: ['cloud', 'Flat finish', 'finish'],
  flow: ['columns', 'Follow link', 'follow'],
  cinematic: ['cloud', 'Fly to next', 'follow'],
  scale: ['matrix', 'Hubs only', 'hubs'],
  bloom: ['clusters', 'Glow', 'glow'],
  pinned: ['cloud', 'Pin selection', 'pin'],
  dynamic: ['spiral', 'Load more', 'grow'],
  'search-scan': ['clusters', 'Next match', 'match'],
  board: ['board', 'Trace chip', 'ego'],
  grid: ['matrix', 'Connected grid', 'component'],
  color: ['rings', 'Isolate color', 'group'],
  launch: ['columns', 'Next stage', 'follow'],
  'night-shift': ['rails', 'Next stop', 'follow'],
  'glass-foundry': ['columns', 'Stack layers', 'stack'],
  'tidal-archive': ['wave', 'Grow network', 'grow'],
  'solar-weather': ['rings', 'Propagate', 'expand'],
  switchboard: ['rails', 'Isolate calls', 'ego'],
  'field-notes': ['clusters', 'Isolate class', 'group'],
  'paper-city': ['matrix', 'Raise towers', 'stack'],
  'crowd-test': ['cloud', 'Grow network', 'grow']
};
function view(id, title, section, url, accent) {
  const [layout, action, effect] = presets[id];
  return { id, title, section, url, layout, action, effect, accent: accent || 'ff935f' };
}
export const views = [
  view('gallery', 'Graph playground', 'Guides', '../index.html'),
  view('corpus', 'Corpus Atlas', 'Guides', '../../corpus/index.html'),
  view('react', 'React stations', 'Guides', '../../react/index.html'),
  ...showcaseExamples.filter(d => d.slug !== 'flowcharts').map(({ slug, title }) =>
    view(slug, title, 'Examples', '../examples/' + slug + '/index.html')),
  ...Object.entries({ board: 'Motherboard', launch: 'Launch', grid: 'Power grid', color: 'Color lab' })
    .map(([id, title]) => view(id, title, 'Flowcharts', '../examples/flowcharts/index.html#' + id)),
  ...films.map(film => view(film.slug, film.title, 'Films', '../films/index.html?film=' + film.slug, film.accent))
];

export function indexVault(graph) {
  const records = new Map();
  const colors = new Map();
  for (const { id, data } of graph.nodes) {
    const group = data.group || data.kind;
    if (!colors.has(group)) colors.set(group, colors.size);
    records.set(id, { id, data, group, groupIndex: colors.get(group), edges: [], depth: -1,
      text: [data.label, data.path, data.kind, data.group].join(' ').toLowerCase() });
  }
  for (const { source, target, data } of graph.links) {
    records.get(source).edges.push({ id: target, kind: data.kind, out: true });
    if (source !== target) records.get(target).edges.push({ id: source, kind: data.kind, out: false });
  }
  const ranked = [...records.values()].sort((a, b) => b.edges.length - a.edges.length);
  const start = records.get(graph.entry) || ranked.find(n => n.data.kind === 'root') || ranked[0];
  for (const node of [start, ...ranked]) {
    if (node.depth >= 0) continue;
    const queue = [node];
    node.depth = 0;
    for (let i = 0; i < queue.length; i++) {
      const parent = queue[i];
      for (const edge of parent.edges) {
        const next = records.get(edge.id);
        if (next.depth >= 0) continue;
        next.depth = parent.depth + 1;
        queue.push(next);
      }
    }
  }
  return { graph, ranked, records, start, groups: colors.size };
}

function neighborhood(records, start, depth) {
  const visible = new Set([start]);
  let next = [start];
  for (let step = 0; step < depth && next.length; step++) {
    const current = next;
    next = [];
    for (const id of current) {
      for (const edge of records.get(id).edges) {
        if (!visible.has(edge.id)) {
          visible.add(edge.id);
          next.push(edge.id);
        }
      }
    }
  }
  return visible;
}

export function projectVault(model, view, selected, amount = 0) {
  const { graph, ranked, records } = model;
  const effect = view.effect;
  let visible;
  if (effect === 'expand' || (amount && ['ego', 'component'].includes(effect))) {
    visible = neighborhood(records, selected, effect === 'component' ? Infinity : 1 + (effect === 'expand' ? amount : 0));
  } else if (amount && effect === 'group') {
    visible = new Set(ranked.filter(n => n.group === records.get(selected).group).map(n => n.id));
  } else if (amount && effect === 'hubs') {
    visible = new Set(ranked.slice(0, Math.ceil(ranked.length / 4)).map(n => n.id));
  } else if (effect === 'grow') {
    visible = new Set(ranked.slice(0, Math.ceil(ranked.length * (amount + 1) / 4)).map(n => n.id));
  }
  visible?.add(selected);
  const nodes = visible ? graph.nodes.filter(n => visible.has(n.id)) : graph.nodes;
  let canExpand = false;
  const links = graph.links.filter(l => {
    if (amount && effect === 'hierarchy' && l.data.kind !== 'hierarchy') return false;
    if (!visible) return true;
    const source = visible.has(l.source), target = visible.has(l.target);
    if (effect === 'expand' && source !== target) canExpand = true;
    return source && target;
  });
  return { nodes, links, canExpand };
}

const palette = themes[0].nodes;
const spin = Math.PI * (3 - Math.sqrt(5));

// Bucket first so uneven communities, deep trees and flat graphs all fit.
// This pass is linear in the number of visible nodes.
function arrange(keys, view, portrait, rooted = false) {
  const count = keys.length;
  const buckets = new Map();
  const { layout } = view;
  const columns = Math.max(1, Math.ceil(Math.sqrt(count * (portrait ? .76 : 1.5))));
  const spacing = 560 / Math.max(columns, Math.ceil(count / columns));
  for (const key of keys) {
    if (!buckets.has(key)) buckets.set(key, { index: buckets.size, size: 0, used: 0 });
    buckets.get(key).size++;
  }
  const groups = buckets.size;
  if (layout !== 'clusters' && layout !== 'rails') {
    [...buckets.keys()].sort((a, b) => a - b).forEach((key, index) => { buckets.get(key).index = index; });
  }
  return keys.map((key, i) => {
    const bucket = buckets.get(key);
    const j = bucket.used++, k = bucket.index;
    const a = i * spin;
    const distance = count === 1 ? 0 : 266 * Math.sqrt((i + .35) / count);
    const turn = 2 * Math.PI * j / bucket.size;
    const lane = (k + .5) / groups - .5;
    const across = (j + .5) / bucket.size - .5;
    let x = distance * Math.cos(a), y = distance * Math.sin(a), z = 0;
    if (layout === 'matrix') {
      const length = Math.min(columns, count - Math.floor(i / columns) * columns);
      x = (i % columns - (length - 1) / 2) * spacing;
      y = ((Math.ceil(count / columns) - 1) / 2 - Math.floor(i / columns)) * spacing;
      if (view.id === 'scale') z = ((i * 19) % 23 - 11) * Math.min(7, spacing / 9);
      if (view.id === 'grid') z = Math.sin(a) * Math.min(36, spacing);
    } else if (layout === 'clusters' && rooted && groups === 3) {
      // Methods and properties flank the class in separate, readable groups.
      const side = k === 1 ? -1 : 1;
      const r = bucket.size < 2 ? 0 : bucket.size < 9 ? 78 : 94 * Math.sqrt(j / bucket.size);
      const angle = bucket.size < 9 ? turn : j * spin;
      x = side * 151 + r * Math.cos(angle);
      y = r * Math.sin(angle) * 1.65;
      z = side * 50 + 16 * Math.sin(j);
      if (portrait) [x, y] = [y, -x];
    } else if (layout === 'clusters') {
      const theta = k * spin;
      const radius = groups === 1 ? 0 : 208 * Math.sqrt((k + .6) / groups);
      const d = (groups === 1 ? 250 : 116 / Math.sqrt(groups)) * Math.sqrt(j / bucket.size);
      x = radius * Math.cos(theta) + d * Math.cos(j * spin);
      y = radius * Math.sin(theta) + d * Math.sin(j * spin);
      z = Math.sin(theta) * 60 + 32 * Math.sin(j);
    } else if (layout === 'columns' || layout === 'rails') {
      const spread = 1 + Math.floor(Math.sqrt(bucket.size / 18));
      x = lane * 520 + ((j % spread + .5) / spread - .5) * 280 / groups;
      y = -across * 520;
      z = lane * 105 + 15 * Math.cos(across * Math.PI);
      if (layout === 'rails') [x, y] = [y, x];
      if (portrait) [x, y] = [y, -x];
    } else if (layout === 'rings') {
      const r = 270 * (k + 1) / groups;
      x = r * Math.cos(turn);
      y = r * Math.sin(turn);
      z = lane * 130;
    } else if (layout === 'wave') {
      x = ((i + .5) / count - .5) * 550;
      y = Math.sin(x * .033) * 128 + 75 * Math.sin(a);
      z = Math.cos(a) * 84;
    } else if (layout === 'cloud') {
      z = 126 * Math.cos(i * 1.217);
    }
    if (count === 1 || rooted && i === 0 && (layout === 'clusters' || layout === 'rings')) x = y = z = 0;
    return { x, y, z };
  });
}

// Detail scenes already have a 3D cloud with a centered parent. For the other
// layouts, keep the same arrangement as the map and group by actual record
// kind (such as methods and properties) instead of the old map's depth.
export function placeDetail(scene, view, portrait) {
  if (view.layout === 'cloud' || view.layout === 'board') return;
  const kinds = new Map();
  const keys = scene.nodes.map(({ data }, i) => {
    if (i === 0 && scene.depth > 0) return 0;
    const key = scene.depth === 0 ? data.section : data.kind;
    if (!kinds.has(key)) kinds.set(key, kinds.size + 1);
    return kinds.get(key);
  });
  if (scene.depth > 0 && view.layout === 'clusters' && kinds.size < 2) return;
  const positions = arrange(keys, view, portrait, scene.depth > 0);
  scene.nodes.forEach((node, i) => { node.initialPosition = positions[i]; });
}

export function placeVault(model, slice, view, amount, portrait, pins) {
  const count = slice.nodes.length;
  const groupMode = view.layout === 'clusters' || view.layout === 'rails';
  const keys = slice.nodes.map(({ id }) => {
    const n = model.records.get(id);
    return groupMode ? n.groupIndex : Math.min(16, n.depth);
  });
  const positions = arrange(keys, view, portrait);
  const nodes = slice.nodes.map(({ id, data }, i) => {
    const n = model.records.get(id);
    const initialPosition = pins.has(id) ? { ...pins.get(id) } : positions[i];
    if (count > 1 && view.effect === 'stack' && amount) initialPosition.z = Math.min(185, n.edges.length * 22);
    const radius = Math.max(2, Math.min(13, 78 / Math.sqrt(count))) * (1 + Math.min(1, Math.log2(1 + n.edges.length) / 8));
    const tint = data.kind === 'root' ? 'selected' : n.groupIndex % palette.length;
    const color = palette[tint] ?? themes[0].selected;
    return { id, data: { ...data, radius, color, tint, anchored: pins.has(id) }, initialPosition };
  });
  const visible = new Map(nodes.map((n, i) => [n.id, i]));
  const links = slice.links.map(link => ({ ...link, from: visible.get(link.source), to: visible.get(link.target) }));
  const opacity = .54 / Math.sqrt(Math.max(1, links.length / 96));
  return { nodes, links, visible, opacity };
}
