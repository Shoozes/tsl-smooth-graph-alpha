import { createElement, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import Graph from 'react-force-graph-3d';
import { run, width, height, origin } from './run.js';
run(async (nodes, links, live) => {
  const ref = createRef(),
    root = createRoot(document.getElementById('root'));
  flushSync(() =>
    root.render(
      createElement(Graph, {
        width,
        height,
        ref,
        graphData: { nodes, links },
        nodeRelSize: 0.55,
        linkWidth: 0,
        linkOpacity: 0.15,
        cooldownTicks: live ? 200 : 0,
        showNavInfo: false
      })
    )
  );
  await new Promise(requestAnimationFrame);
  ref.current.camera().fov = 45;
  ref.current.camera().updateProjectionMatrix();
  return (position) => ref.current.cameraPosition(position, origin, 0);
});
