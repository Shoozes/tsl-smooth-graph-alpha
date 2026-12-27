import * as T from 'three/webgpu';
import * as TSL from 'three/tsl';
import { createForceGraph3D, createThreePlatform } from '../../dist/index.js';
import { themes, tintColor, paletteLinear } from '../../theme/palettes.js';
import { createDrift } from './drift.js';
import { hardware } from './hardware.js';

const linear = paletteLinear(T);
export async function openGpu(canvas, backend, lost) {
  const renderer = new T.WebGPURenderer({ canvas, alpha: true, antialias: true, forceWebGL: backend === 'webgl2' });
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
  const scene = new T.Scene();
  const events = new AbortController();
  let engine, drift, surface, warmup, board, opacity = .54;
  let theme = themes[0];
  const color = node => linear(tintColor(theme, node.data.tint));
  function dispose() {
    events.abort();
    clearTimeout(warmup);
    drift?.dispose();
    board?.dispose();
    engine?.dispose();
    if (renderer.initialized) renderer.dispose();
  }
  try {
    await renderer.init();
    renderer.setClearColor(0, 0);
    camera.position.z = 1400;
    engine = await createForceGraph3D({
      platform: createThreePlatform({ THREE: T, TSL }),
      host: { mode: 'embedded', renderer, camera, scene },
      renderer: { backend, frameLoop: 'external', nodeSurface: { profile: 'metallic' } },
      layout: { backend: 'local', autoStart: false, dimensions: 3 },
      nodes: { radius: n => n.data.lamp ?? n.data.radius, color },
      links: { width: 1.1, color: linear(theme.link), opacity }
    });
    engine.on('device-lost', lost);
    canvas.addEventListener('webglcontextlost', lost, { signal: events.signal });
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    dispose,
    setTheme(next) {
      if (theme === next) return;
      theme = next;
      board?.setTheme(theme);
      engine.setNodeStyle({ color });
      engine.setLinkStyle({ color: linear(theme.link) });
    },
    move(id, position) { engine.setNodeFixed(id, position); },
    resize(w, h, ratio) { renderer.setDrawingBufferSize(w, h, ratio); },
    set(layout, flat, points) {
      board?.dispose();
      board = layout.board ? hardware(scene, layout, theme) : undefined;
      if (points?.length) {
        if (!drift || drift.capacity < points.length || drift.chip !== !!board) {
          drift?.dispose();
          drift = createDrift(Math.max(1024, points.length), !!board);
        }
        drift.set(points);
      }
      // Compile the transition pipeline after the first paint, before the
      // first wheel/pinch event. The ordinary render path also works if the
      // driver cannot precompile, or if the user zooms immediately.
      if (!drift && !warmup && layout.depth !== undefined && renderer.backend.isWebGPUBackend &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        warmup = setTimeout(() => {
          if (drift) return;
          drift = createDrift(1024, !!board);
          renderer.compileAsync(drift.sample(1), camera).catch(() => { /* compile on first draw */ });
        }, 40);
      }
      // The board routes wires below the packages, using real link endpoints.
      const next = layout.board ? 0 : layout.opacity;
      if (opacity !== next) {
        engine.setLinkStyle({ opacity: next });
        opacity = next;
      }
      const desired = flat ? 'flat' : layout.label ? 'detail' : 'metallic';
      if (surface !== desired) {
        engine.setNodeSurface(desired === 'detail'
          ? { profile: 'metallic', metalness: .74, emissive: .18, roughness: .23 }
          : { profile: desired, emissive: .38, roughness: .28 });
        surface = desired;
      }
      const nodes = board ? layout.nodes.map((node, i) =>
        ({ ...node, initialPosition: layout.board.chips[i].lamp })) : layout.nodes;
      engine.setData({ nodes, links: layout.links });
    },
    draw(width, height, scale, center, direction, progress) {
      camera.left = -width / (2 * scale);
      camera.right = -camera.left;
      camera.top = height / (2 * scale);
      camera.bottom = -camera.top;
      camera.position.set(direction.x, direction.y, direction.z).multiplyScalar(1400).add(center);
      camera.lookAt(center.x, center.y, center.z);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      engine.render();
      renderer.render(drift && progress < 1 ? drift.sample(progress) : scene, camera);
      return engine.getDiagnostics();
    }
  };
}
