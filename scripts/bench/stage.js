import * as T from 'three';
import { createGraphLayer } from '../../dist/stage/index.js';
import { createHeadlessForceGraph } from '../../dist/headless/index.js';
import { run, canvas, width, height } from './run.js';
run((nodes, links, live) => {
  const renderer = new T.WebGLRenderer({ canvas: canvas(), antialias: true });
  renderer.setSize(width, height);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, width / height, 0.1, 2000);
  const layer = createGraphLayer(
    T,
    nodes.map((n) => Object.assign(n, { radius: 2 })),
    links.map((l) => ({ from: l.source, to: l.target, opacity: 0.15 }))
  );
  scene.add(layer.group);
  layer.resize(width, height);
  const layout = createHeadlessForceGraph();
  if (live)
    layout.setData({
      nodes: nodes.map((n) => ({ id: n.id, initialPosition: { x: n.x, y: n.y, z: n.z } })),
      links
    });
  renderer.domElement.onpointermove = (e) => layer.pick(camera, e.clientX, e.clientY);
  return (pos) => {
    if (live) {
      const { positions: p } = layout.stepLayout().snapshot;
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].x = p[3 * i];
        nodes[i].y = p[3 * i + 1];
        nodes[i].z = p[3 * i + 2];
      }
      layer.update();
    }
    camera.position.copy(pos);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };
});
