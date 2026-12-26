import { createElement as h, StrictMode, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { ForceGraph2D, ForceGraph3D } from '@ours/forcegraph-tsl/react';

const network = {
  nodes: ['Harbor', 'Glassworks', 'Lantern', 'Market', 'Park', 'Observatory', 'Hill'].map((name, id) => ({
    id,
    name,
    x: ((id % 3) - 1) * 62,
    y: (1 - Math.floor(id / 3)) * 48,
    z: (id % 2) * 24
  })),
  links: [
    [0, 1],
    [1, 2],
    [2, 5],
    [5, 4],
    [4, 3],
    [3, 0],
    [4, 1],
    [1, 4],
    [6, 3],
    [4, 4]
  ].map(([source, target], id) => ({ id, source, target }))
};

const workerFactory = () =>
  new Worker(new URL('../dist/worker/force-worker-entry.js', location.href), { type: 'module' });
const stationColor = (n) => (n.id === 1 ? '#ff8751' : '#ffe6bf');
const stationHeight = () => Math.min(360, Math.floor(window.innerHeight * 0.8));
function observeViewport(resize) {
  window.addEventListener('resize', resize);
  return () => window.removeEventListener('resize', resize);
}

function Stations() {
  const graph = useRef(null);
  const height = useSyncExternalStore(observeViewport, stationHeight);
  const [engine, setEngine] = useState('Fixed');
  const [flat, setFlat] = useState(true);
  const [paused, setPaused] = useState(false);
  const [locked, setLocked] = useState(false);
  const [message, announce] = useState('Seven stations · Ten connections');
  function togglePlayback() {
    if (paused) graph.current.resumeAnimation();
    else graph.current.pauseAnimation();
    setPaused(!paused);
  }
  function sendTrain(route) {
    if (graph.current.emitParticle(route))
      announce(network.nodes[route.source].name + ' → ' + network.nodes[route.target].name);
    else announce('Train could not be added. Try again after a train arrives.');
  }
  function selectStation(node) {
    sendTrain(network.links.find((link) => link.source === node.id));
  }
  function switchView() {
    setFlat(!flat);
    setPaused(false);
  }
  function switchLayout() {
    const next = engine === 'Fixed' ? 'Local' : engine === 'Local' ? 'Worker' : 'Fixed';
    setEngine(next);
    setPaused(false);
    announce(next === 'Fixed' ? 'Seven stations · Ten connections' : next + ' layout running');
  }
  return h(
    'section',
    null,
    h(
      'nav',
      { 'aria-label': 'Station controls' },
      h('button', { onClick: switchView }, flat ? 'Open 3D' : 'Open 2D'),
      h('button', { onClick: () => graph.current.zoomToFit() }, 'Fit'),
      h('button', { onClick: switchLayout }, 'Layout · ' + engine),
      h('button', { onClick: () => setLocked(!locked) }, locked ? 'Unlock stations' : 'Lock stations'),
      h('button', { onClick: () => selectStation(network.nodes[0]) }, 'Send train'),
      h('button', { onClick: togglePlayback }, paused ? 'Resume' : 'Pause')
    ),
    h(flat ? ForceGraph2D : ForceGraph3D, {
      // Give each solver its own canvas. Reusing a disposed context can leave WebKit blank.
      key: engine,
      graphData: network,
      ref: graph,
      enableNodeDrag: !locked,
      height,
      cooldownTicks: engine === 'Fixed' ? 0 : 80,
      workerFactory: engine === 'Worker' ? workerFactory : undefined,
      onEngineStop: () => announce(engine + ' layout complete'),
      nodeRelSize: 10,
      nodeLabel: 'name',
      nodeColor: stationColor,
      linkWidth: 2,
      linkDirectionalArrowLength: 11,
      onNodeClick: selectStation,
      onLinkClick: sendTrain,
      onNodeDragEnd: (node) => announce('Moved ' + node.name)
    }),
    h('output', null, message)
  );
}
createRoot(document.getElementById('app')).render(h(StrictMode, null, h(Stations)));
