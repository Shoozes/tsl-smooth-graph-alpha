import type * as Three from 'three';
import type { Vec3 } from '../core/types.js';
import { createParticleStream } from './particles.js';
export { createParticleStream };
import { sampleLink } from './graph.js';
import { edgeVertex, edgeFragment, pointVertex, pointFragment } from './shaders.js';
export { indexGraph, rankGraph, CycleError, sampleLink } from './graph.js';
export type { Accessors, Direction, IndexedGraph, Key, Network } from './graph.js';

export interface Marker extends Vec3 {
  color?: number;
  opacity?: number;
  radius?: number;
  shape?: 'circle' | 'diamond' | 'square' | 'ring' | 'hex';
}
export interface Stroke {
  from: number;
  to: number;
  bend?: number;
  lift?: number;
  loop?: number;
  color?: number;
  opacity?: number;
  width?: number;
  arrow?: number;
}
export interface Hit {
  kind: 'node' | 'link';
  index: number;
  distance: number;
}
type Engine = typeof Three;
const shapes = ['circle', 'diamond', 'square', 'ring', 'hex'];
function attr(engine: Engine, size: number, n: number) {
  return new engine.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(engine.DynamicDrawUsage);
}
function pointLayer(T: Engine, n: number) {
  const geometry = new T.BufferGeometry();
  for (const [key, size] of [
    ['position', 3],
    ['tint', 4],
    ['marker', 2]
  ] as const)
    geometry.setAttribute(
      key,
      new T.BufferAttribute(new Float32Array(size * n), size).setUsage(T.DynamicDrawUsage)
    );
  const material = new T.ShaderMaterial({
    vertexShader: pointVertex,
    fragmentShader: pointFragment,
    uniforms: { pixelRatio: { value: 1 } },
    transparent: true,
    depthWrite: false
  });
  const points = new T.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

/** Add the group to a host scene. Coordinates are local, sizes are CSS pixels. */
export function createGraphLayer(
  T: Engine,
  nodes: Marker[],
  links: Stroke[],
  options: { segments?: number; particleLimit?: number } = {}
) {
  const segments = options.segments ?? 24,
    limit = options.particleLimit ?? 512;
  if (
    !Number.isInteger(segments) ||
    segments < 2 ||
    segments > 128 ||
    !Number.isInteger(limit) ||
    limit < 0 ||
    limit > 65536
  )
    throw new RangeError('Invalid path or particle capacity.');
  const offsets = new Uint32Array(links.length + 1);
  for (let i = 0; i < links.length; i++) {
    const edge = links[i]!;
    if (!nodes[edge.from] || !nodes[edge.to]) throw new RangeError('Missing link endpoint.');
    offsets[i + 1] = offsets[i]! + (edge.from === edge.to || edge.bend || edge.lift || edge.loop ? segments : 1);
  }
  const count = offsets[links.length]!;
  const group = new T.Group(),
    g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 3, 0]);
  g.instanceCount = count;
  const starts = attr(T, 3, count),
    ends = attr(T, 3, count),
    tints = attr(T, 4, count),
    styles = attr(T, 4, count);
  g.setAttribute('startPoint', starts);
  g.setAttribute('endPoint', ends);
  g.setAttribute('tint', tints);
  g.setAttribute('style', styles);
  const viewport = new T.Vector2(1, 1);
  const lines = new T.Mesh(
    g,
    new T.ShaderMaterial({
      vertexShader: edgeVertex,
      fragmentShader: edgeFragment,
      uniforms: { viewport: { value: viewport } },
      transparent: true,
      depthWrite: false
    })
  );
  lines.frustumCulled = false;
  const points = pointLayer(T, nodes.length),
    particles = pointLayer(T, limit);
  particles.geometry.setDrawRange(0, 0);
  particles.visible = false;
  lines.renderOrder = 1;
  points.renderOrder = 2;
  particles.renderOrder = 3;
  group.add(lines, points, particles);
  const color = new T.Color(),
    tmp = new T.Vector3();
  const stream = createParticleStream({ limit });
  function resize(w: number, h: number, ratio = 1) {
    viewport.set(w, h);
    points.material.uniforms.pixelRatio!.value = particles.material.uniforms.pixelRatio!.value = ratio;
  }
  function sample(index: number, t: number, out: Vec3 = new T.Vector3()) {
    const e = links[index]!;
    return sampleLink(nodes[e.from]!, nodes[e.to]!, t, e.bend, e.lift, e.loop ?? (e.from === e.to ? 10 : 0), out);
  }
  function mark(layer: typeof points, i: number, p: Vec3, c: number, opacity: number, r: number, s: number) {
    const a = layer.geometry.attributes;
    a.position!.setXYZ(i, p.x, p.y, p.z);
    color.setHex(c);
    a.tint!.setXYZW(i, color.r, color.g, color.b, opacity);
    a.marker!.setXY(i, r, s);
  }
  function upload(layer: typeof points) {
    for (const a of Object.values(layer.geometry.attributes)) a.needsUpdate = true;
  }
  function update() {
    for (let i = 0; i < nodes.length; i++) {
      const p = nodes[i]!;
      mark(
        points,
        i,
        p,
        p.color ?? 0xffd3a0,
        p.opacity ?? 1,
        p.radius ?? 4,
        p.shape ? shapes.indexOf(p.shape) : 0
      );
    }
    upload(points);
    for (let i = 0; i < links.length; i++) {
      const edge = links[i]!,
        a = nodes[edge.from]!,
        b = nodes[edge.to]!;
      const begin = offsets[i]!,
        n = offsets[i + 1]! - begin;
      color.setHex(edge.color ?? 0x82bfff);
      let x = a.x,
        y = a.y,
        z = a.z;
      for (let j = 0; j < n; j++) {
        const k = begin + j;
        const p = n === 1 ? b : sample(i, (j + 1) / n, tmp);
        starts.setXYZ(k, x, y, z);
        ends.setXYZ(k, p.x, p.y, p.z);
        tints.setXYZW(k, color.r, color.g, color.b, edge.opacity ?? 0.65);
        styles.setXYZW(k, edge.width ?? 1, edge.arrow ?? 0, j / n, (j + 1) / n);
        x = p.x;
        y = p.y;
        z = p.z;
      }
    }
    for (const a of [starts, ends, tints, styles]) a.needsUpdate = true;
  }
  function emitParticle(index: number, start: number, duration = 800, ink = 0xffffff, radius = 4) {
    return !disposed && !!links[index] && stream.emitParticle(index, start, duration, ink, radius);
  }
  function animate(now: number) {
    let n = 0;
    const keep = stream.animate(now, (index, t, ink, radius) =>
      mark(particles, n++, sample(index, t, tmp), ink, 1, radius, 0)
    );
    particles.visible = n > 0;
    particles.geometry.setDrawRange(0, n);
    if (n) upload(particles);
    return keep;
  }
  const matrix = new T.Matrix4(),
    a = new T.Vector3(),
    b = new T.Vector3();
  function project(p: Three.Vector3) {
    p.applyMatrix4(matrix);
    p.x = (1 + p.x) * viewport.x * 0.5;
    p.y = (1 - p.y) * viewport.y * 0.5;
  }
  function pick(camera: Three.Camera, x: number, y: number, tolerance = 5): Hit | undefined {
    group.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld);
    let best: Hit | undefined;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!;
      if (node.opacity === 0) continue;
      a.copy(node);
      project(a);
      const d2 = (a.x - x) ** 2 + (a.y - y) ** 2;
      if (Math.abs(a.z) <= 1 && d2 <= ((node.radius ?? 4) + tolerance) ** 2 && (!best || d2 < best.distance ** 2))
        best = { kind: 'node', index: i, distance: Math.sqrt(d2) };
    }
    if (best) return best;
    for (let i = 0; i < links.length; i++) {
      const e = links[i]!;
      if (e.opacity === 0) continue;
      const margin = tolerance + (e.width ?? 1) * 0.5;
      for (let k = offsets[i]!; k < offsets[i + 1]!; k++) {
        a.fromBufferAttribute(starts, k);
        b.fromBufferAttribute(ends, k);
        project(a);
        project(b);
        if (
          Math.abs(a.z) > 1 ||
          Math.abs(b.z) > 1 ||
          x < Math.min(a.x, b.x) - margin ||
          x > Math.max(a.x, b.x) + margin ||
          y < Math.min(a.y, b.y) - margin ||
          y > Math.max(a.y, b.y) + margin
        )
          continue;
        const dx = b.x - a.x,
          dy = b.y - a.y;
        const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const distance = Math.hypot(x - a.x - u * dx, y - a.y - u * dy);
        if (distance <= margin && (!best || distance < best.distance)) best = { kind: 'link', index: i, distance };
      }
    }
    return best;
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    stream.clear();
    group.removeFromParent();
    for (const layer of [lines, points, particles]) {
      layer.geometry.dispose();
      layer.material.dispose();
    }
  }
  update();
  return { group, update, resize, pick, sample, emitParticle, animate, dispose };
}
