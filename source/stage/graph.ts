import type { GraphId, Vec3 } from '../core/types.js';

export type Key<T, V> = keyof T | ((item: T) => V);
export interface Network<N, L> {
  nodes: readonly N[];
  links: readonly L[];
}
export interface Accessors<N, L> {
  nodeId?: Key<N, GraphId>;
  linkId?: Key<L, GraphId>;
  linkSource?: Key<L, GraphId | N>;
  linkTarget?: Key<L, GraphId | N>;
}
export interface IndexedGraph<N, L> {
  nodes: { id: GraphId; data: N }[];
  links: { id: GraphId; source: GraphId; target: GraphId; data: L; from: number; to: number; lane: number }[];
}

function read<T>(item: T, key: Key<T, unknown> | undefined, fallback: string): unknown {
  return typeof key === 'function' ? key(item) : item[key ?? (fallback as keyof T)];
}
function valid(value: unknown): GraphId {
  if ((typeof value === 'string' && value.length) || (typeof value === 'number' && Number.isFinite(value)))
    return value;
  throw new TypeError('Expected a finite numeric or non-empty string graph ID.');
}

/** Leave application objects untouched, including already resolved endpoints. */
export function indexGraph<N, L>(data: Network<N, L>, keys: Accessors<N, L> = {}): IndexedGraph<N, L> {
  const byId = new Map<GraphId, number>();
  const nodeId = (node: N) => valid(read(node, keys.nodeId, 'id'));
  const nodes = data.nodes.map((node, index) => {
    const id = nodeId(node);
    if (byId.has(id)) throw new Error('Duplicate node: ' + id);
    byId.set(id, index);
    return { id, data: node };
  });
  const endpoint = (value: unknown) =>
    typeof value === 'object' && value !== null ? nodeId(value as N) : valid(value);
  const counts = new Map<string, number>(),
    pairs = new Map<string, number>();
  const ids = new Set<GraphId>();
  const links = data.links.map((link) => {
    const source = endpoint(read(link, keys.linkSource, 'source'));
    const target = endpoint(read(link, keys.linkTarget, 'target'));
    const from = byId.get(source),
      to = byId.get(target);
    if (from === undefined || to === undefined) throw new Error('Missing endpoint: ' + source + ' → ' + target);
    const name = JSON.stringify([source, target]);
    const occurrence = counts.get(name) ?? 0;
    counts.set(name, occurrence + 1);
    const raw = read(link, keys.linkId, 'id');
    const id = raw === undefined && keys.linkId === undefined ? '@edge:' + name + ':' + occurrence : valid(raw);
    if (ids.has(id)) throw new Error('Duplicate link: ' + id);
    ids.add(id);
    const pair = Math.min(from, to) + ':' + Math.max(from, to);
    const lane = pairs.get(pair) ?? 0;
    pairs.set(pair, lane + 1);
    return { id, source, target, data: link, from, to, lane };
  });
  for (const edge of links) {
    const { from, to } = edge;
    if (from === to) continue;
    const total = pairs.get(Math.min(from, to) + ':' + Math.max(from, to))!;
    edge.lane = (edge.lane - (total - 1) / 2) * (from > to ? -1 : 1);
  }
  return { nodes, links };
}

export type Direction = 'td' | 'bu' | 'lr' | 'rl' | 'radialout' | 'radialin';
export class CycleError extends Error {
  constructor(readonly cycle: GraphId[]) {
    super('Directed cycle: ' + cycle.join(' → '));
  }
}

/** Longest-path ranks. Apply these positions as initialPosition or fixed in either layout host. */
export function rankGraph<N, L>(graph: IndexedGraph<N, L>, mode: Direction = 'td', gap = 36): Vec3[] {
  if (!(gap > 0 && Number.isFinite(gap))) throw new RangeError('Level spacing must be positive.');
  const n = graph.nodes.length,
    rank = new Uint32Array(n),
    incoming = new Uint32Array(n);
  const next = Array.from({ length: n }, (): number[] => []);
  for (const { from, to } of graph.links) {
    next[from]!.push(to);
    incoming[to]!++;
  }
  const queue: number[] = [];
  for (let i = 0; i < n; i++) if (!incoming[i]) queue.push(i);
  let depth = 0;
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]!;
    for (const to of next[at]!) {
      rank[to] = Math.max(rank[to]!, rank[at]! + 1);
      depth = Math.max(depth, rank[to]!);
      if (!--incoming[to]!) queue.push(to);
    }
  }
  if (queue.length !== n) {
    const parent = new Uint32Array(n);
    for (const { from, to } of graph.links) if (incoming[from]) parent[to] = from;
    let at = incoming.findIndex((v) => v > 0);
    const trail: number[] = [],
      seen = new Map<number, number>();
    while (!seen.has(at)) {
      seen.set(at, trail.length);
      trail.push(at);
      at = parent[at]!;
    }
    throw new CycleError([...trail.slice(seen.get(at)), at].reverse().map((i) => graph.nodes[i]!.id));
  }
  const sizes = new Uint32Array(depth + 1),
    indices = new Uint32Array(depth + 1);
  for (const r of rank) sizes[r]!++;
  return Array.from(rank, (r) => {
    const i = indices[r]!++,
      count = sizes[r]!;
    const along = (r - depth / 2) * gap,
      across = (i - (count - 1) / 2) * gap;
    if (mode === 'lr' || mode === 'rl') return { x: mode === 'lr' ? along : -along, y: across, z: 0 };
    if (mode === 'td' || mode === 'bu') return { x: across, y: mode === 'td' ? -along : along, z: 0 };
    const outer = mode === 'radialout',
      a = (2 * Math.PI * i) / count;
    const radius = ((outer ? r : depth - r) + (sizes[outer ? 0 : depth]! > 1 ? 1 : 0)) * gap;
    return { x: Math.sin(a) * radius, y: Math.cos(a) * radius, z: 0 };
  });
}

/** A single parametric path for the stroke, hit test, trains and arrow tangent. */
export function sampleLink(
  a: Vec3,
  b: Vec3,
  t: number,
  bend = 0,
  lift = 0,
  loop = 0,
  out: Vec3 = { x: 0, y: 0, z: 0 }
): Vec3 {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z;
  if (loop > 0) {
    const angle = 2 * Math.PI * t;
    out.x = a.x + Math.sin(angle) * loop;
    out.y = a.y + (1 - Math.cos(angle)) * loop;
    out.z = a.z + Math.sin(angle) * lift;
  } else {
    const arc = 4 * t * (1 - t);
    out.x = a.x + t * dx - arc * bend * (dy || (!dx ? dz : 0));
    out.y = a.y + t * dy + arc * bend * dx;
    out.z = a.z + t * dz + arc * lift;
  }
  return out;
}
