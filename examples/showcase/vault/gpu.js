import * as T from 'three/webgpu';
import * as TSL from 'three/tsl';
import { createForceGraph3D, createThreePlatform } from '../../dist/index.js';

const tint = new T.Color();
const linear = hex => tint.set(hex).getHex(T.LinearSRGBColorSpace);
export async function openGpu(canvas, backend, lost) {
  const renderer = new T.WebGPURenderer({ canvas, alpha: true, antialias: true, forceWebGL: backend === 'webgl2' });
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
  const scene = new T.Scene();
  const events = new AbortController();
  let engine, opacity = .54;
  function dispose() {
    events.abort();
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
      nodes: { radius: n => n.data.radius, color: n => linear(n.data.color) },
      links: { width: 1.1, color: linear(0x6388ac), opacity }
    });
    engine.on('device-lost', lost);
    canvas.addEventListener('webglcontextlost', lost, { signal: events.signal });
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    dispose,
    move(id, position) { engine.setNodeFixed(id, position); },
    resize(w, h, ratio) { renderer.setDrawingBufferSize(w, h, ratio); },
    set(layout, flat) {
      // The board overlay routes the traces at right angles.
      const next = layout.board ? 0 : layout.opacity;
      if (opacity !== next) {
        engine.setLinkStyle({ opacity: next });
        opacity = next;
      }
      engine.setNodeSurface({ profile: flat ? 'flat' : 'metallic', emissive: .38, roughness: .28 });
      engine.setData({ nodes: layout.nodes, links: layout.links });
    },
    draw(width, height, scale, center, direction) {
      camera.left = -width / (2 * scale);
      camera.right = -camera.left;
      camera.top = height / (2 * scale);
      camera.bottom = -camera.top;
      camera.position.set(direction.x, direction.y, direction.z).multiplyScalar(1400).add(center);
      camera.lookAt(center.x, center.y, center.z);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      engine.render();
      renderer.render(scene, camera);
      return engine.getDiagnostics();
    }
  };
}
