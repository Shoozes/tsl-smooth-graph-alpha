import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { createThreePlatform, createForceGraph3D } from '../../dist/index.js';
import { run, canvas, origin, width, height } from './run.js';
run(async (nodes, links, live) => {
  const surface = canvas();
  surface.width = width;
  surface.height = height;
  const graph = await createForceGraph3D({
    platform: createThreePlatform({ THREE, TSL }),
    host: { mode: 'managed', canvas: surface },
    renderer: { backend: 'webgl2', frameLoop: 'external', linkWidthUnit: 'pixel' },
    layout: { autoStart: false, backend: 'local' },
    nodes: { radius: 0.55 },
    links: { width: 1, opacity: 0.15 },
    interaction: { hover: true }
  });
  graph.setData({ nodes: nodes.map(({ id, x, y, z }) => ({ id, initialPosition: { x, y, z } })), links });
  return async (position) => {
    if (live) await graph.stepLayout(1);
    graph.setCameraPose({ position, target: origin });
    graph.render();
  };
});
