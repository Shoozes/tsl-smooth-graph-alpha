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
const networkSummary = `${network.nodes.length} stations · ${network.links.length} tracks`;
function stationHeight() {
  const { innerWidth: w, innerHeight: h } = window;
  return w > 900 ? Math.min(480, Math.max(340, h - 377)) : Math.min(360, Math.max(214, h - 380));
}
function observeViewport(resize) {
  window.addEventListener('resize', resize);
  return () => window.removeEventListener('resize', resize);
}

function ExampleCode({ flat, locked, engine }) {
  const component = flat ? 'ForceGraph2D' : 'ForceGraph3D';
  return h('aside', { 'aria-label': 'Current React configuration' },
    h('div', { className: 'file' },
      h('span', null, 'JSX'), h('a', { href: './stations.js' }, 'Example source ↗')
    ),
    h('pre', null,
      'import { ', h('b', null, component), ' }\nfrom ', h('em', null, "'@ours/forcegraph-tsl/react'"), '\n\n',
      '<', h('b', null, component), '\n',
      '  graphData={network}\n',
      '  nodeLabel=', h('em', null, '"name"'), '\n',
      '  enableNodeDrag={', h('em', null, String(!locked)), '}\n',
      '  cooldownTicks={', h('em', null, engine === 'Fixed' ? '0' : '80'), '}\n',
      engine === 'Worker' ? '  workerFactory={workerFactory}\n' : '',
      '  onNodeClick={selectStation}\n',
      '  onLinkClick={sendTrain}\n',
      '/>'
    )
  );
}

function Stations() {
  const graph = useRef(null);
  const height = useSyncExternalStore(observeViewport, stationHeight);
  const [engine, setEngine] = useState('Fixed');
  const [flat, setFlat] = useState(true);
  const [paused, setPaused] = useState(false);
  const [locked, setLocked] = useState(false);
  const [message, announce] = useState(networkSummary);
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
    announce(next === 'Fixed' ? networkSummary : next + ' layout selected');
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
      h('button', { onClick: () => setLocked(!locked), 'aria-pressed': locked }, locked ? 'Unlock stations' : 'Lock stations'),
      h('button', { className: 'send', onClick: () => selectStation(network.nodes[0]) }, 'Send train'),
      h('button', { onClick: togglePlayback, 'aria-pressed': paused }, paused ? 'Resume' : 'Pause')
    ),
    h(flat ? ForceGraph2D : ForceGraph3D, {
      graphData: network,
      ref: graph,
      enableNodeDrag: !locked,
      backgroundColor: '#101013',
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
    h('output', null, message),
    h(ExampleCode, { flat, locked, engine })
  );
}
createRoot(document.getElementById('app')).render(h(StrictMode, null, h(Stations)));
