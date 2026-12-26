import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ReactElement, Ref, RefAttributes } from 'react';
import * as T from 'three';
import { createSolver } from './solver.js';
import { PlaybackClock } from './playback.js';
import type { WorkerLike } from '../core/types.js';
import type { GraphId, Vec3 } from '../core/types.js';
import { indexGraph, rankGraph, createGraphLayer, CycleError } from '../stage/index.js';
import type { Accessors, Network, Direction, Marker, Stroke, Hit } from '../stage/index.js';

type Value<V, T> = V | ((item: T) => V);
type Color = string | number;
export interface ForceGraphProps<N = Record<string, unknown>, L = Record<string, unknown>>
  extends Accessors<N, L> {
  graphData: Network<N, L>;
  width?: number;
  height?: number;
  backgroundColor?: Color;
  nodeLabel?: keyof N | ((node: N) => string);
  nodeColor?: Value<Color, N>;
  nodeVal?: Value<number, N>;
  nodeRelSize?: number;
  nodeShape?: Value<NonNullable<Marker['shape']>, N>;
  linkWidth?: Value<number, L>;
  linkColor?: Value<Color, L>;
  linkOpacity?: number;
  linkCurvature?: Value<number, L>;
  linkDirectionalArrowLength?: Value<number, L>;
  dagMode?: Direction;
  dagLevelDistance?: number;
  onDagError?: (ids: GraphId[]) => void;
  onNodeClick?: (node: N, event: MouseEvent) => void;
  onLinkClick?: (link: L, event: MouseEvent) => void;
  onBackgroundClick?: (event: MouseEvent) => void;
  onNodeHover?: (node: N | null) => void;
  onLinkHover?: (link: L | null) => void;
  onNodeDrag?: (node: N, position: Vec3) => void;
  onNodeDragEnd?: (node: N, position: Vec3) => void;
  workerFactory?: () => WorkerLike;
  enableNodeDrag?: boolean;
  cooldownTicks?: number;
  onEngineStop?: () => void;
  onError?: (error: Error) => void;
}
export interface ForceGraphHandle<L = unknown> {
  zoomToFit(): void;
  focus(id: GraphId): void;
  emitParticle(link: L | GraphId): boolean;
  pauseAnimation(): void;
  resumeAnimation(): void;
}
function value<V, I>(prop: Value<V, I> | undefined, item: I, fallback: V): V {
  return typeof prop === 'function' ? (prop as (item: I) => V)(item) : (prop ?? fallback);
}
const coords = (p: Vec3) => ({ x: p.x, y: p.y, z: p.z });
function fields(data: unknown, prefix = '') {
  const out: Partial<Vec3> = {};
  for (const axis of ['x', 'y', 'z'] as const) {
    const v = (data as Record<string, number>)[prefix + axis];
    if (typeof v === 'number' && Number.isFinite(v)) out[axis] = v;
  }
  return out;
}

function createSurface(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const size = new T.Vector2();
  let presented = false;
  let sync: CanvasRenderingContext2D | null = null;
  function present() {
    sync?.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
    presented = true;
  }
  return {
    canvas,
    resize(width: number, height: number, ratio: number) {
      renderer.getSize(size);
      if (size.x === width && size.y === height && ratio === renderer.getPixelRatio()) return;
      renderer.setDrawingBufferSize(width, height, ratio);
      // Windows WebKit can keep presenting a stale image after a live buffer resize.
      // Resolving one pixel after each draw refreshes its composited image.
      if (presented && !sync && navigator.platform === 'Win32' && navigator.vendor === 'Apple Computer, Inc.') {
        const pixel = canvas.ownerDocument.createElement('canvas');
        pixel.width = pixel.height = 1;
        sync = pixel.getContext('2d');
      }
    },
    render(scene: T.Scene, camera: T.Camera) {
      renderer.render(scene, camera);
      present();
    },
    clear() {
      renderer.clear();
      present();
    },
    dispose: () => renderer.dispose()
  };
}

function mount<N, L>(
  surface: ReturnType<typeof createSurface>,
  dimension: 2 | 3,
  latest: { current: ForceGraphProps<N, L> },
  saved: Map<GraphId, Vec3>,
  clock: PlaybackClock,
  report: (e: Error) => void
) {
  const { canvas } = surface;
  const props = latest.current;
  const graph = indexGraph(props.graphData, props);
  let ranks: Vec3[] | undefined;
  if (props.dagMode)
    try {
      ranks = rankGraph(graph, props.dagMode, props.dagLevelDistance);
    } catch (e) {
      if (!(e instanceof CycleError) || !props.onDagError) throw e;
      props.onDagError(e.cycle);
    }
  let simulation: ReturnType<typeof createSolver> | undefined;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000000);
  const target = new T.Vector3(),
    plane = new T.Plane(),
    ray = new T.Raycaster(),
    world = new T.Vector3();
  let layer: ReturnType<typeof createGraphLayer> | undefined;
  let drag: {
    hit: Hit | undefined;
    node: number | undefined;
    pointer: number;
    x: number;
    y: number;
    moved: boolean;
  } | undefined;
  let raf = 0,
    closed = false,
    dirty = true,
    span = 150,
    fitSpan = span,
    manualView = false,
    yaw = 0,
    pitch = 0,
    w = 0,
    h = 0,
    ratio = 0;
  const ticks = ranks ? 0 : (props.cooldownTicks ?? 300);
  const controller = new AbortController(),
    signal = controller.signal;
  const observer = new ResizeObserver(resize);
  const nodes: Marker[] = [],
    links: Stroke[] = [];
  function dispose() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    controller.abort();
    if (drag && canvas.hasPointerCapture(drag.pointer)) canvas.releasePointerCapture(drag.pointer);
    drag = undefined;
    observer.disconnect();
    canvas.title = '';
    canvas.style.cursor = '';
    layer?.dispose();
    simulation?.dispose();
  }
  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(devicePixelRatio, 2);
    if (w === width && h === height && ratio === dpr) return;
    w = width;
    h = height;
    ratio = dpr;
    // New graph layers need sizing even when the canvas already fits.
    surface.resize(w, h, dpr);
    layer!.resize(w, h, dpr);
    fit(manualView);
  }
  function view() {
    camera.left = (-span * w) / h;
    camera.right = -camera.left;
    camera.top = span;
    camera.bottom = -span;
    camera.position.setFromSphericalCoords(1000000, Math.PI / 2 - pitch, yaw).add(target);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function fit(preserveView = false) {
    // Bound the current projection, including the horizontal extent of a rotated 3D graph.
    const bounds = new T.Box3();
    const inverse = camera.quaternion.clone().invert();
    let padding = 0;
    for (const node of nodes) {
      bounds.expandByPoint(world.copy(node).applyQuaternion(inverse));
      padding = Math.max(padding, (node.radius ?? 4) + 4);
    }
    const scale = preserveView ? span / fitSpan : 1;
    manualView = preserveView;
    if (!preserveView) bounds.getCenter(target).applyQuaternion(camera.quaternion);
    bounds.getSize(world);
    const availableWidth = Math.max(w * 0.5, Math.min(w / 1.32, w - 2 * padding));
    const availableHeight = Math.max(h * 0.5, Math.min(h / 1.32, h - 2 * padding));
    fitSpan = Math.max(30, (world.y * h) / (2 * availableHeight), (world.x * h) / (2 * availableWidth));
    span = fitSpan * scale;
    view();
    request();
  }
  function request() {
    if (!raf && !closed) raf = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    raf = 0;
    if (closed) return;
    if (!clock.paused) void simulation!.step(ticks);
    if (dirty) {
      layer!.update();
      dirty = false;
    }
    const active = layer!.animate(clock.read(now));
    surface.render(scene, camera);
    if (active && !clock.paused) request();
  }
  function style() {
    const p = latest.current;
    const color = new T.Color();
    scene.background = new T.Color(p.backgroundColor ?? 0x0b101d);
    graph.nodes.forEach(({ data }, i) => {
      const n = nodes[i]!;
      n.color = color.set(value(p.nodeColor, data, 0xffb573)).getHex();
      n.radius = (p.nodeRelSize ?? 4) * Math.cbrt(Math.max(0, value(p.nodeVal, data, 1)));
      n.shape = value(p.nodeShape, data, 'circle');
    });
    graph.links.forEach(({ data }, i) => {
      const l = links[i]!;
      l.color = color.set(value(p.linkColor, data, 0x8dc1f5)).getHex();
      l.opacity = p.linkOpacity ?? 0.7;
      l.width = value(p.linkWidth, data, 1);
      l.arrow = value(p.linkDirectionalArrowLength, data, 0);
    });
    dirty = true;
    request();
  }
  try {
    simulation = createSolver(
      {
        nodes: graph.nodes.map(({ id, data }, i) => {
          const fixed = { ...ranks?.[i], ...fields(data, 'f') };
          return { id, data, initialPosition: { ...saved.get(id), ...fields(data), ...fixed }, fixed };
        }),
        links: graph.links.map(({ id, source, target, data }) => ({ id, source, target, data }))
      },
      dimension,
      props.workerFactory,
      () => {
        dirty = true;
        request();
      },
      report,
      () => latest.current.onEngineStop?.(),
      clock
    );
    for (const p of simulation.positions) nodes.push(p);
    for (const { from, to, lane, data } of graph.links) {
      links.push({
        from,
        to,
        bend: value(props.linkCurvature, data, lane * 0.22),
        loop: from === to ? 12 + lane * 6 : 0
      });
    }
    layer = createGraphLayer(T, nodes, links);
    scene.add(layer.group);
    style();
    resize();
    observer.observe(canvas);
    const position = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    function pick(e: MouseEvent) {
      const { x, y } = position(e);
      return layer!.pick(camera, x, y);
    }
    let hover: Hit | undefined;
    function hovered(hit?: Hit) {
      if (hover?.index === hit?.index && hover?.kind === hit?.kind) return;
      hover = hit;
      const p = latest.current;
      const node = hit?.kind === 'node' ? graph.nodes[hit.index] : undefined;
      p.onNodeHover?.(node?.data ?? null);
      p.onLinkHover?.(hit?.kind === 'link' ? graph.links[hit.index]!.data : null);
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      canvas.title = node
        ? String(
            typeof p.nodeLabel === 'function'
              ? p.nodeLabel(node.data)
              : (node.data[p.nodeLabel ?? ('name' as keyof N)] ?? node.id)
          )
        : '';
    }
    canvas.addEventListener('pointerleave', () => hovered(), { signal });
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (drag || e.button !== 0) return;
        const hit = pick(e);
        // Changing enableNodeDrag applies to the next gesture, including during capture.
        const node = hit?.kind === 'node' && latest.current.enableNodeDrag !== false ? hit.index : undefined;
        canvas.setPointerCapture(e.pointerId);
        drag = { hit, node, ...position(e), pointer: e.pointerId, moved: false };
        if (node !== undefined)
          plane.setFromNormalAndCoplanarPoint(
            camera.getWorldDirection(new T.Vector3()),
            world.copy(nodes[node]!)
          );
      },
      { signal }
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!drag) {
          hovered(pick(e));
          return;
        }
        if (e.pointerId !== drag.pointer) return;
        const { x, y } = position(e),
          dx = x - drag.x,
          dy = y - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        drag.x = x;
        drag.y = y;
        const { node } = drag;
        if (node !== undefined) {
          ray.setFromCamera(new T.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), camera);
          if (!ray.ray.intersectPlane(plane, world)) return;
        }
        drag.moved = true;
        if (node !== undefined) {
          const n = nodes[node]!;
          Object.assign(n, coords(world));
          if (dimension === 2) n.z = 0;
          simulation!.drag();
          dirty = true;
          latest.current.onNodeDrag?.(graph.nodes[node]!.data, coords(n));
        } else if (dimension === 3) {
          manualView = true;
          yaw -= dx * 0.009;
          pitch = T.MathUtils.clamp(pitch + dy * 0.009, -1.5, 1.5);
          view();
        } else {
          manualView = true;
          target.x -= (2 * span * dx) / h;
          target.y += (2 * span * dy) / h;
          view();
        }
        request();
      },
      { signal }
    );
    function finish(e: PointerEvent) {
      if (!drag || drag.pointer !== e.pointerId) return;
      const { hit, node, moved } = drag;
      drag = undefined;
      const p = latest.current;
      if (moved && node !== undefined) {
        const { data } = graph.nodes[node]!;
        simulation!.release(node, { ...ranks?.[node], ...fields(data, 'f') });
        p.onNodeDragEnd?.(data, coords(nodes[node]!));
      } else if (!moved && e.type === 'pointerup') {
        if (hit?.kind === 'node') p.onNodeClick?.(graph.nodes[hit.index]!.data, e);
        else if (hit) p.onLinkClick?.(graph.links[hit.index]!.data, e);
        else p.onBackgroundClick?.(e);
      }
    }
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      canvas.addEventListener(event, finish, { signal });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        manualView = true;
        span = T.MathUtils.clamp(span * Math.exp(e.deltaY * 0.001), 1, 100000);
        view();
        request();
      },
      { signal, passive: false }
    );
    const api: ForceGraphHandle<L> = {
      zoomToFit: fit,
      focus(id) {
        const point = saved.get(id);
        if (point) {
          manualView = true;
          target.copy(point);
          span = Math.min(span, 48);
          view();
          request();
        }
      },
      emitParticle(link) {
        const i = graph.links.findIndex((l) => l.data === link || l.id === link);
        const ok = layer!.emitParticle(i, clock.read(performance.now()));
        if (ok) request();
        return ok;
      },
      pauseAnimation() {
        clock.pause(performance.now());
        request();
      },
      resumeAnimation() {
        clock.resume(performance.now());
        request();
      }
    };
    saved.clear();
    graph.nodes.forEach(({ id }, i) => saved.set(id, nodes[i]!));
    return { dispose, api, style };
  } catch (error) {
    dispose();
    throw error;
  }
}
function component(dimension: 2 | 3) {
  function Graph<N, L>(props: ForceGraphProps<N, L>, ref: Ref<ForceGraphHandle<L>>) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const surface = useRef<ReturnType<typeof createSurface> | null>(null);
    const saved = useRef(new Map<GraphId, Vec3>());
    const [clock] = useState(() => new PlaybackClock());
    const latest = useRef(props);
    const instance = useRef<ReturnType<typeof mount<N, L>> | null>(null);
    const [error, setError] = useState('');
    useImperativeHandle(
      ref,
      () => ({
        zoomToFit: () => instance.current?.api.zoomToFit(),
        focus: (id) => instance.current?.api.focus(id),
        emitParticle: (link) => instance.current?.api.emitParticle(link) ?? false,
        pauseAnimation: () => instance.current?.api.pauseAnimation(),
        resumeAnimation: () => instance.current?.api.resumeAnimation()
      }),
      []
    );
    useEffect(() => {
      latest.current = props;
    });
    useEffect(() => {
      try {
        surface.current ??= createSurface(canvas.current!);
        const current = mount(surface.current, dimension, latest, saved.current, clock, (e) => {
          setError(e.message);
          latest.current.onError?.(e);
        });
        instance.current = current;
        setError('');
        return () => {
          current.dispose();
          instance.current = null;
        };
      } catch (e) {
        surface.current?.clear();
        const failure = e instanceof Error ? e : new Error(String(e));
        setError(failure.message);
        latest.current.onError?.(failure);
      }
    }, [
      clock,
      props.graphData,
      props.nodeId,
      props.linkId,
      props.linkSource,
      props.linkTarget,
      props.dagMode,
      props.dagLevelDistance,
      props.linkCurvature,
      props.cooldownTicks,
      props.workerFactory
    ]);
    useEffect(() => {
      return () => {
        surface.current?.dispose();
        surface.current = null;
      };
    }, []);
    useEffect(() => {
      instance.current?.style();
    }, [
      props.nodeColor,
      props.nodeShape,
      props.nodeVal,
      props.nodeRelSize,
      props.linkColor,
      props.linkDirectionalArrowLength,
      props.linkOpacity,
      props.linkWidth,
      props.backgroundColor
    ]);
    return createElement(
      'div',
      { style: { position: 'relative', width: props.width ?? '100%', height: props.height ?? 480 } },
      createElement('canvas', {
        ref: canvas,
        'aria-label': 'Force graph',
        style: { width: '100%', height: '100%', display: 'block', touchAction: 'none' }
      }),
      error
        ? createElement(
            'div',
            { role: 'alert', style: { position: 'absolute', top: 0, background: 'white', color: 'black' } },
            error
          )
        : null
    );
  }
  return forwardRef(Graph) as <N, L>(
    props: ForceGraphProps<N, L> & RefAttributes<ForceGraphHandle<L>>
  ) => ReactElement;
}
export const ForceGraph2D = component(2);
export const ForceGraph3D = component(3);
