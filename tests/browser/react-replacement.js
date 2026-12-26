// Bundled in memory by verify-films.py. Exercise the public API without the station demo.
import { createElement, createRef, StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ForceGraph2D, ForceGraph3D } from '@ours/forcegraph-tsl/react';

const root = createRoot(document.querySelector('#app'));
const ref = createRef();
const events = { started: 0, terminated: 0, clicks: [], errors: [] };

function workerFactory() {
  const worker = new Worker(new URL('../dist/worker/force-worker-entry.js', location.href), { type: 'module' });
  events.started++;
  const terminate = worker.terminate.bind(worker);
  worker.terminate = () => {
    events.terminated++;
    terminate();
  };
  return worker;
}

function show(dimension, revision, layout = 'fixed') {
  const nodes = [-1, 0, 1].map(id => Object.freeze(revision === 'first'
    ? { id, x: id * 50, y: 0, z: 0 }
    : { id }));
  if (revision !== 'first') nodes.reverse();
  if (revision === 'invalid') nodes.push(nodes[0]);
  const link = Object.freeze({ id: revision, source: -1, target: 1 });
  const graphData = { nodes: Object.freeze(nodes), links: Object.freeze([link]) };
  const props = {
    ref, graphData, nodeRelSize: 10, height: 280,
    cooldownTicks: layout === 'fixed' ? 0 : 10,
    workerFactory: layout === 'worker' ? workerFactory : undefined,
    onNodeClick: node => events.clicks.push([revision, node.id, nodes.includes(node)]),
    onError: error => events.errors.push(error.message)
  };
  const component = dimension === 2 ? ForceGraph2D : ForceGraph3D;
  flushSync(() => root.render(createElement(StrictMode, null, createElement(component, props))));
}

window.replacements = {
  show, events,
  pause: () => ref.current.pauseAnimation(),
  resume: () => ref.current.resumeAnimation(),
  emit: id => ref.current.emitParticle(id),
  unmount: () => root.unmount()
};
