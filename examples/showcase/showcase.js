import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { createForceGraph3D, createThreePlatform, NodeFlags } from '../dist/index.js';
import { planPerspectiveCameraFocus, planPerspectiveCameraFrame, sampleCameraPoseTween } from '../dist/camera/index.js';
import {
  datasets,
  metallicNodeSurface,
  paletteColor,
  paletteNodeColor,
  paletteState
} from './showcase-model.js';
import { mountTheme } from '../theme/picker.js';
import { hex, paletteLinear } from '../theme/palettes.js';
import { showcaseExamples } from './examples/manifest.js';
import { createNodeSpawnMotion, parentRelativePosition } from './examples/runtime/node-spawn-motion.js';
import { createResponsiveFramer } from './examples/runtime/responsive-framing.js';

const gallery = document.querySelector('[data-example-gallery]');
if (gallery) {
  gallery.innerHTML = showcaseExamples.map((example) => `
    <a class="example-card" href="./examples/${example.slug}/index.html">
      ${example.slug === 'search-scan' ? '<img src="./examples/search-scan/media/search-scan-overview.jpg" alt="">' :
        '<canvas width="600" height="276" aria-hidden="true"></canvas>'}
      <span>${example.index}</span><strong>${example.title}</strong><small>${example.summary}</small>
    </a>`).join('');
}

// Small static projections share the demo seeds and avoid a WebGL context per preview.
function drawExample(preview, { slug, dataset }, theme) {
  const ctx = preview.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, preview.width, preview.height);
  ctx.shadowBlur = 0;
  ctx.translate(preview.width / 2, preview.height / 2);
  if (slug === 'flowcharts') {
    drawFlowchartPreview(ctx, theme);
    return;
  }
  if (slug === 'materials') {
    for (const [x, original] of [[-130, '#72dfb8'], [0, '#a686fe'], [130, '#ff9462']]) {
      const color = hex(paletteColor(parseInt(original.slice(1), 16), theme));
      const surface = ctx.createRadialGradient(x - 18, -25, 1, x, 0, 55);
      surface.addColorStop(0, '#fff');
      surface.addColorStop(.32, color);
      surface.addColorStop(.9, '#212737');
      surface.addColorStop(1, color);
      ctx.fillStyle = surface;
      ctx.beginPath();
      ctx.arc(x, 0, 55, 0, 2 * Math.PI);
      ctx.fill();
    }
    return;
  }
  const { nodes, links } = datasets[dataset]();
  const projected = new Map();
  const factor = { basic: 1.42, flow: 3.2, scale: 1, observatory: 1.6, dynamic: 1, expandable: 1 }[dataset]
    ?? 1;
  const scale = slug === 'cinematic' ? 4 : factor;
  for (const node of nodes) {
    const { x, y, z } = node.initialPosition;
    projected.set(node.id, [(x + z * .65) * scale, (z * .22 - y) * scale]);
  }
  ctx.beginPath();
  for (const edge of links) {
    ctx.moveTo(...projected.get(edge.source));
    ctx.lineTo(...projected.get(edge.target));
  }
  ctx.lineWidth = nodes.length > 50 ? 1 : 2;
  ctx.strokeStyle = hex(theme.link) + (nodes.length > 500 ? '24' : 'a0');
  ctx.stroke();
  if (slug === 'bloom') ctx.shadowBlur = 24;
  for (const node of nodes) {
    const [x, y] = projected.get(node.id);
    const color = hex(paletteNodeColor(node, theme));
    const r = node.id === 'core' ? 14 : nodes.length > 500 ? 2.8 : nodes.length > 50 ? 5 : 8;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.shadowColor = color;
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.strokeStyle = hex(theme.selected);
  ctx.lineWidth = 3;
  if (slug === 'expandable' || slug === 'dynamic') {
    for (let i = 0; i < (slug === 'dynamic' ? 18 : 6); i++) {
      const angle = i * Math.PI / 3 + Math.floor(i / 6) * .32;
      const x = Math.cos(angle) * (70 + 6 * i), y = Math.sin(angle) * (60 + i * 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(x, y);
      ctx.strokeStyle = hex(theme.selected) + '78';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fillStyle = hex(i < 6 ? theme.selected : theme.nodes[1]);
      ctx.fill();
    }
  } else if (slug === 'pinned') {
    ctx.beginPath();
    ctx.arc(...projected.get('core'), 19, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawFlowchartPreview(ctx, theme) {
  const color = value => hex(paletteColor(parseInt(value.slice(1), 16), theme));
  const orange = color('#ff9257');
  const violet = color('#b39aff');
  const teal = color('#60dbc9');
  ctx.save();
  ctx.fillStyle = '#8796ad30';
  for (let x = -280; x <= 280; x += 20) {
    for (let y = -120; y <= 120; y += 20) {
      ctx.beginPath();
      ctx.arc(x, y, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function route(points, color) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
    const [x, y] = points[points.length - 1];
    const [px, py] = points[points.length - 2];
    const angle = Math.atan2(y - py, x - px);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 10 * Math.cos(angle - .48), y - 10 * Math.sin(angle - .48));
    ctx.lineTo(x - 10 * Math.cos(angle + .48), y - 10 * Math.sin(angle + .48));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  route([[-190, 0], [-143, 0]], orange);
  route([[-63, 0], [-24, 0]], orange);
  route([[20, -28], [20, -78], [109, -78]], violet);
  route([[20, 28], [20, 78], [109, 78]], teal);
  route([[191, -78], [226, -78], [226, -18]], violet);
  route([[191, 78], [226, 78], [226, 18]], teal);
  function box(x, y, w, h, color, radius) {
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, radius);
    ctx.fillStyle = '#20242e';
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.lineWidth = 2.5;
    ctx.fill();
    ctx.stroke();
  }
  box(-227, 0, 74, 40, orange, 20);
  box(-103, 0, 80, 42, orange, 8);
  ctx.beginPath();
  ctx.moveTo(20, -32);
  ctx.lineTo(60, 0);
  ctx.lineTo(20, 32);
  ctx.lineTo(-20, 0);
  ctx.closePath();
  ctx.fillStyle = '#39281f';
  ctx.strokeStyle = orange;
  ctx.shadowColor = orange;
  ctx.fill();
  ctx.stroke();
  box(150, -78, 80, 36, violet, 8);
  box(150, 78, 80, 36, teal, 8);
  box(242, 0, 52, 36, teal, 18);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f8e4d5';
  ctx.font = '600 12px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [label, x, y] of [['START', -227, 0], ['STEP', -103, 0], ['?', 20, 0], ['YES', 150, -78], ['NO', 150, 78], ['END', 242, 0]]) {
    ctx.fillText(label, x, y);
  }
  ctx.restore();
}

const options = document.querySelector('.options-panel');
document.addEventListener('pointerdown', (event) => {
  if (options.open && !options.contains(event.target)) options.open = false;
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && options.open) {
    options.open = false;
    options.querySelector('summary').focus();
  }
});

const canvas = document.querySelector('#graph');
const status = document.querySelector('#runtime-status');
const requestedBackend = new URLSearchParams(location.search).get('backend') === 'webgl2' ? 'webgl2' : 'auto';
const controls = document.querySelectorAll('[data-dataset]');
const metrics = {
  backend: document.querySelector('#metric-backend'),
  size: document.querySelector('#metric-size'),
  draws: document.querySelector('#metric-draws'),
  transform: document.querySelector('#metric-transform'),
  surface: document.querySelector('#metric-surface')
};
const focusButton = document.querySelector('#focus-button');
const overviewButton = document.querySelector('#overview-button');
const themeButton = document.querySelector('#theme-button');
const surfaceButton = document.querySelector('#surface-button');
const layoutButton = document.querySelector('#layout-button');
const expandButton = document.querySelector('#expand-button');
let graph;
let activeDataset = 'basic';
let focused = false;
let focusedNodeId = 'core';
let warmTheme = false;
let activeTheme;
let metallicSurface = true;
let layoutRunning = true;
let activeNodeIds = [];
let expansionCount = 0;
let cameraTweenFrame;
let cameraTweenToken = 0;
let cameraTweenDestination;
let nodeMotion;
let metricsTimer;
let responsiveFramer;

const linear = paletteLinear(THREE);
function nodeColor(node) {
  const color = paletteNodeColor(node, activeTheme);
  return activeTheme.id === 'aurora' ? color : linear(color);
}

const setTheme = mountTheme(document.querySelector('[data-theme-mount]'), theme => {
  activeTheme = theme;
  warmTheme = theme.id === 'ember';
  themeButton.setAttribute('aria-pressed', String(warmTheme));
  if (graph) applyTheme();
  if (gallery) Array.from(gallery.children).forEach((card, i) => {
    const preview = card.querySelector('canvas');
    if (preview) drawExample(preview, showcaseExamples[i], theme);
  });
});

const cameraMotion = Object.freeze({
  durationMs: 760,
  easing: 'cubic-in-out',
  verticalFovDegrees: 50,
  focusPadding: 2.75,
  focusMinimumDistance: 26,
  overviewPadding: 1.12,
  overviewMinimumDistance: 18,
  shoulder: Object.freeze({ x: 12, y: 8, z: 0 })
});

window.__forcegraphProof = { schema: 'forcegraph_showcase_browser_fixture_v1', status: 'running', done: false };

void start();

async function start() {
  try {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Showcase canvas is unavailable.');
    graph = await createForceGraph3D({
      platform: createThreePlatform({ THREE, TSL }),
      host: { mode: 'managed', canvas },
      renderer: {
        backend: requestedBackend,
        frameLoop: 'continuous',
        pixelRatio: { minimum: 1, maximum: 2 },
        nodeSurface: metallicNodeSurface
      },
      layout: { backend: 'local', autoStart: true, seed: 20260822, minimumNodeDistance: 12, separationStrength: 0.72, separationIterations: 2, topologyReheatAlpha: 0.35, alphaDecay: 0.025, alphaMinimum: 0.002 },
      nodes: { radius: (node) => (node.id === 'core' ? 11 : 6) * (nodeMotion?.scale(node.id) ?? 1), color: nodeColor },
      links: { opacity: 0.56, color: linear(activeTheme.link) },
      interaction: { hover: true, selection: 'single', dragNodes: { enabled: true, releaseBehavior: 'keep-pinned' } }
    });
    nodeMotion = createNodeSpawnMotion({
      refreshNodeStyles: (ids) => graph.refreshNodeStyles(ids),
      reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
      onError: (error) => setStatus(error instanceof Error ? error.message : String(error), 'error')
    });
    graph.on('node-hover', ({ nodeId }) => setStatus(nodeId === undefined ? 'Move across the graph' : `Hovering ${String(nodeId)}`, 'ready'));
    graph.on('node-click', ({ nodeId }) => {
      if (nodeId === undefined) {
        clearFocus();
        setStatus('Selection cleared', 'ready');
        return;
      }
      responsiveFramer?.markUserInteraction();
      focusNode(nodeId);
      setStatus(`Focused ${String(nodeId)}`, 'ready');
    });
    graph.on('error', ({ error }) => setStatus(error.message, 'error'));
    loadDataset(activeDataset);
    responsiveFramer = createResponsiveFramer({
      canvas,
      isReady: () => Boolean(graph && activeNodeIds.length),
      subscribeSettled: (listener) => graph.on('layout-settled', listener),
      isFocused: () => focused,
      frame: ({ animate }) => restoreCameraOverview({ animate })
    });
    bindControls();
    window.__forcegraphShowcaseExercise = exerciseShowcase;
    if (metricsTimer === undefined) metricsTimer = window.setInterval(updateMetrics, 300);
    updateMetrics();
    setStatus(matchMedia('(pointer: coarse)').matches ? 'Tap a node to focus or drag to move it' : 'Hover, click, or drag nodes', 'ready');
    await waitForShowcaseSettle();
    const initialPresentation = inspectShowcasePresentation();
    const assertions = {
      managedCanvas: graph.getDiagnostics().hostMode === 'managed',
      graphLoaded: graph.getDiagnostics().nodeCount > 0 && graph.getDiagnostics().linkCount > 0,
      scenarioControls: controls.length === 4,
      primaryControlsVisible: [layoutButton, overviewButton].every((control) => control instanceof HTMLButtonElement && control.getBoundingClientRect().width > 0),
      optionsDisclosure: document.querySelector('.options-panel') instanceof HTMLDetailsElement,
      optionsPanelUnclipped: initialPresentation.optionsPanelUnclipped,
      presentation: initialPresentation,
      sceneOccupancy: initialPresentation.graphOccupancy.x >= 0.4 && initialPresentation.graphOccupancy.y >= 0.3,
      projectedTargetFloor: initialPresentation.minimumProjectedRadius >= 3,
      vectorRelayTheme: initialPresentation.vectorRelayTheme,
      controlTargetFloor: initialPresentation.minimumControlHeight >= 44,
      requestedBackendObserved: requestedBackend !== 'webgl2' || graph.getDiagnostics().backend === 'webgl2'
    };
    window.__forcegraphProof = {
      schema: 'forcegraph_showcase_browser_fixture_v1',
      status: Object.values(assertions).every(Boolean) ? 'passed' : 'failed',
      done: true,
      diagnostics: graph.getDiagnostics(),
      assertions
    };
  } catch (error) {
    setStatus('Graph preview unavailable. Browse examples below.', 'error');
    document.querySelector('.renderer-unavailable').hidden = false;
    for (const control of document.querySelectorAll('.control-dock button')) control.disabled = true;
    window.__forcegraphProof = { schema: 'forcegraph_showcase_browser_fixture_v1', status: 'failed', done: true, error: String(error) };
  }
}

function bindControls() {
  const markManual = () => responsiveFramer?.markUserInteraction();
  canvas.addEventListener('pointerdown', markManual, { passive: true });
  canvas.addEventListener('wheel', markManual, { passive: true });
  for (const control of controls) {
    control.addEventListener('click', () => {
      activeDataset = control.dataset.dataset ?? 'basic';
      for (const candidate of controls) candidate.setAttribute('aria-pressed', String(candidate === control));
      clearFocus(false);
      loadDataset(activeDataset);
      updateMetrics();
      setStatus(`${labelFor(activeDataset)} loaded`, 'ready');
    });
  }
  focusButton.addEventListener('click', () => {
    if (focused && focusedNodeId === 'core') clearFocus(); else focusNode('core');
  });
  overviewButton.addEventListener('click', () => {
    responsiveFramer?.reset({ schedule: false });
    clearFocus();
    setStatus('Restoring overview', 'ready');
  });
  themeButton.addEventListener('click', () => {
    setTheme(warmTheme ? 'aurora' : 'ember');
    updateMetrics();
  });
  surfaceButton.addEventListener('click', () => {
    metallicSurface = !metallicSurface;
    surfaceButton.setAttribute('aria-pressed', String(metallicSurface));
    surfaceButton.textContent = metallicSurface ? 'Metallic surface' : 'Flat surface';
    applySurface();
    updateMetrics();
  });
  layoutButton.addEventListener('click', () => {
    layoutRunning = !layoutRunning;
    layoutButton.setAttribute('aria-pressed', String(layoutRunning));
    layoutButton.textContent = layoutRunning ? 'Pause' : 'Play';
    if (layoutRunning) graph.restartLayout(); else graph.stopLayout();
    updateMetrics();
  });
  expandButton.addEventListener('click', () => {
    const source = focused ? focusedNodeId : 'core';
    const id = `branch-${++expansionCount}`;
    const color = 0x78c9ff;
    graph.applyPatch({
      nodes: { upsert: [{ id, data: { color }, initialPosition: parentRelativePosition(graph.getNodePosition(source), source, id, { distance: 2.4, seed: 20260822 }) }] },
      links: { upsert: [{ id: `link-${id}`, source, target: id }] }
    });
    if (!layoutRunning) graph.stopLayout();
    activeNodeIds.push(id);
    if (focused && id !== focusedNodeId) graph.setNodeFlags(id, NodeFlags.Dimmed);
    nodeMotion.animate(id);
    graph.render();
    updateMetrics();
    setStatus(`Expanded ${String(source)} with ${id}`, 'ready');
  });
  window.addEventListener('beforeunload', () => {
    canvas.removeEventListener('pointerdown', markManual);
    canvas.removeEventListener('wheel', markManual);
    if (metricsTimer !== undefined) window.clearInterval(metricsTimer);
    metricsTimer = undefined;
    cancelCameraTween();
    cancelNodePopTweens();
    nodeMotion?.dispose();
    responsiveFramer?.dispose();
    graph?.dispose();
  }, { once: true });
}

function loadDataset(name) {
  cancelNodePopTweens();
  const data = datasets[name]();
  activeNodeIds = data.nodes.map((node) => node.id);
  expansionCount = 0;
  focusedNodeId = 'core';
  graph.setData(data);
  if (layoutRunning) graph.restartLayout();
  applyTheme();
  graph.render();
  responsiveFramer?.reset();
}

function focusNode(nodeId) {
  responsiveFramer?.markUserInteraction();
  if (!activeNodeIds.includes(nodeId)) return;
  focused = true;
  focusedNodeId = nodeId;
  focusButton.setAttribute('aria-pressed', 'true');
  focusButton.textContent = nodeId === 'core' ? 'Clear focus' : `Clear ${String(nodeId)}`;
  graph.setNodeFlagsMany(activeNodeIds.filter((id) => id !== nodeId), NodeFlags.Dimmed, NodeFlags.Focused);
  graph.setNodeFlags(nodeId, NodeFlags.Focused, NodeFlags.Dimmed);
  graph.setSelection([nodeId]);
  focusCameraOnNode(nodeId);
  graph.render();
  updateMetrics();
}

function clearFocus(restoreOverview = true) {
  focused = false;
  focusedNodeId = 'core';
  focusButton.setAttribute('aria-pressed', 'false');
  focusButton.textContent = 'Focus core';
  cancelCameraTween();
  if (!graph) return;
  graph.setNodeFlagsMany(activeNodeIds, 0, NodeFlags.Dimmed | NodeFlags.Focused);
  graph.setSelection([]);
  if (restoreOverview) restoreCameraOverview();
  graph.render();
  updateMetrics();
}

function applyTheme() {
  graph.setNodeStyle({ color: nodeColor });
  graph.setLinkStyle({ color: linear(activeTheme.link) });
  graph.setStateTheme(paletteState(activeTheme, linear));
  applySurface();
}

function applySurface() {
  graph.setNodeSurface({
    ...metallicNodeSurface,
    profile: metallicSurface ? 'metallic' : 'flat',
    selectionEffect: { ...metallicNodeSurface.selectionEffect, color: linear(activeTheme.selected) }
  });
  graph.render();
}

function updateMetrics() {
  if (!graph) return;
  const diagnostics = graph.getDiagnostics();
  metrics.backend.textContent = diagnostics.backend;
  metrics.size.textContent = `${diagnostics.nodeCount} / ${diagnostics.linkCount}`;
  metrics.draws.textContent = String(diagnostics.drawCalls);
  metrics.transform.textContent = diagnostics.transformPath;
  metrics.surface.textContent = metallicSurface ? 'metallic' : 'flat';
}

function setStatus(message, state) {
  status.textContent = message;
  status.dataset.state = state;
}

function inspectShowcasePresentation() {
  const stageElement = document.querySelector('.stage');
  const stage = stageElement?.getBoundingClientRect();
  const graphRect = canvas?.getBoundingClientRect();
  const dockRect = document.querySelector('.control-dock')?.getBoundingClientRect();
  const options = document.querySelector('.options-panel');
  const camera = graph?.getCameraPose();
  const points = camera ? activeNodeIds.map((id) => {
    const position = graph.getNodePosition(id);
    const projected = position ? projectShowcasePoint(position, camera) : undefined;
    if (!projected) return undefined;
    return { id, ...projected, radius: projectShowcaseRadius(id, position, camera) };
  }).filter(Boolean) : [];
  const bounds = projectedBounds(points);
  const width = canvas?.clientWidth ?? 0;
  const height = canvas?.clientHeight ?? 0;
  const visibleControls = [...document.querySelectorAll('button, select, summary')]
    .filter((control) => control.getClientRects().length > 0)
    .map((control) => control.getBoundingClientRect().height);
  const themeStyle = getComputedStyle(document.body);
  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
    primaryControlsVisible: [layoutButton, overviewButton].every((control) => control instanceof HTMLButtonElement && control.getBoundingClientRect().width > 0),
    optionsDisclosure: options instanceof HTMLDetailsElement,
    optionsPanelUnclipped: stageElement ? getComputedStyle(stageElement).overflow === 'visible' : false,
    sceneWithinStage: Boolean(stage && graphRect && graphRect.top >= stage.top && graphRect.bottom <= stage.bottom),
    graphNotObscured: Boolean(graphRect && dockRect && dockRect.top >= graphRect.bottom - 1),
    vectorRelayTheme: document.body.dataset.uiTheme === 'vector-relay' && themeStyle.getPropertyValue('--vr-teal').trim() === '#55e6d4',
    minimumControlHeight: visibleControls.length > 0 ? Math.min(...visibleControls) : 0,
    graphOccupancy: { x: width > 0 ? (bounds.maxX - bounds.minX) / width : 0, y: height > 0 ? (bounds.maxY - bounds.minY) / height : 0, count: points.length },
    minimumProjectedRadius: points.length > 0 ? Math.min(...points.map((point) => point.radius)) : 0,
    projectedBounds: bounds
  };
}

function projectedBounds(points) {
  const bounds = { count: points.length, minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const point of points) {
    bounds.minX = Math.min(bounds.minX, point.x);
    bounds.maxX = Math.max(bounds.maxX, point.x);
    bounds.minY = Math.min(bounds.minY, point.y);
    bounds.maxY = Math.max(bounds.maxY, point.y);
  }
  return bounds;
}

function projectShowcasePoint(point, camera) {
  const forward = normalizeShowcaseVector(subtractShowcaseVector(camera.target, camera.position));
  let right = normalizeShowcaseVector(crossShowcaseVector(forward, { x: 0, y: 1, z: 0 }));
  if (Math.hypot(right.x, right.y, right.z) < 0.001) right = { x: 1, y: 0, z: 0 };
  const up = normalizeShowcaseVector(crossShowcaseVector(right, forward));
  const relative = subtractShowcaseVector(point, camera.position);
  const depth = dotShowcaseVector(relative, forward);
  if (!(depth > 0)) return undefined;
  const scale = 1 / Math.tan(50 * Math.PI / 360);
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const ndcX = dotShowcaseVector(relative, right) * scale / (depth * aspect);
  const ndcY = dotShowcaseVector(relative, up) * scale / depth;
  return { x: (ndcX * 0.5 + 0.5) * canvas.clientWidth, y: (0.5 - ndcY * 0.5) * canvas.clientHeight, depth };
}

function projectShowcaseRadius(id, point, camera) {
  const projected = projectShowcasePoint(point, camera);
  if (!projected) return 0;
  const worldRadius = id === 'core' ? 11 : 6;
  return worldRadius * (1 / Math.tan(50 * Math.PI / 360)) * canvas.clientHeight / (2 * projected.depth);
}

function subtractShowcaseVector(left, right) { return { x: left.x - right.x, y: left.y - right.y, z: left.z - right.z }; }
function crossShowcaseVector(left, right) { return { x: left.y * right.z - left.z * right.y, y: left.z * right.x - left.x * right.z, z: left.x * right.y - left.y * right.x }; }
function dotShowcaseVector(left, right) { return left.x * right.x + left.y * right.y + left.z * right.z; }
function normalizeShowcaseVector(value) { const length = Math.hypot(value.x, value.y, value.z); return length > 0.0001 ? { x: value.x / length, y: value.y / length, z: value.z / length } : { x: 0, y: 0, z: 0 }; }

window.__forcegraphShowcaseInspect = inspectShowcasePresentation;

async function exerciseShowcase() {
  const presentation = {};
  document.querySelector('[data-dataset="basic"]')?.click();
  await waitForShowcaseSettle();
  presentation.basic = inspectShowcasePresentation();
  document.querySelector('[data-dataset="scale"]')?.click();
  await waitForShowcaseSettle();
  const scaleDiagnostics = graph.getDiagnostics();
  const scaleVerified = scaleDiagnostics.nodeCount === 1_000 && scaleDiagnostics.linkCount === 3_000;
  document.querySelector('[data-dataset="clusters"]')?.click();
  await waitForShowcaseSettle();
  presentation.clusters = inspectShowcasePresentation();
  document.querySelector('[data-dataset="flow"]')?.click();
  await waitForShowcaseSettle();
  presentation.flow = inspectShowcasePresentation();
  document.querySelector('[data-dataset="clusters"]')?.click();
  await waitForShowcaseSettle();
  focusButton.click();
  const cameraTweenScheduled = cameraTweenFrame !== undefined;
  const cameraTweenSettled = settleCameraTweenImmediately();
  setTheme('ember', { persist: false });
  surfaceButton.click();
  const flatSurfaceSelected = !metallicSurface;
  surfaceButton.click();
  const metallicSurfaceRestored = metallicSurface;
  layoutButton.click();
  expandButton.click();
  const nodePopScheduled = nodeMotion.activeCount === 1;
  const nodePopImmediate = nodeMotion.activeCount === 0 && nodeMotion.scale(`branch-${expansionCount}`) === 1;
  const nodePopSettled = nodePopScheduled ? settleNodePopTweensImmediately() : nodePopImmediate;
  await new Promise((resolve) => requestAnimationFrame(() => resolve()));
  updateMetrics();
  const diagnostics = graph.getDiagnostics();
  const presentationPassed = Object.values(presentation).every((state) => state.graphOccupancy.x >= 0.35 && state.graphOccupancy.y >= 0.3 && state.minimumProjectedRadius >= 3);
  return {
    passed: scaleVerified
      && diagnostics.nodeCount === 35
      && diagnostics.linkCount === 34
      && focused
      && warmTheme
      && !layoutRunning
      && diagnostics.layoutRunning === false
      && cameraTweenScheduled
      && cameraTweenSettled
      && cameraTweenFrame === undefined
      && flatSurfaceSelected
      && metallicSurfaceRestored
      && (nodePopScheduled || nodePopImmediate)
      && nodePopSettled
      && nodeMotion.activeCount === 0
      && presentationPassed,
    diagnostics,
    presentation,
    presentationPassed,
    controls: {
      focused,
      warmTheme,
      metallicSurface,
      layoutRunning,
      scaleVerified,
      cameraTweenScheduled,
      cameraTweenSettled,
      flatSurfaceSelected,
      metallicSurfaceRestored,
      nodePopScheduled,
      nodePopImmediate,
      nodePopSettled
    }
  };
}

async function waitForShowcaseSettle(timeoutMs = 2000) {
  const deadline = performance.now() + timeoutMs;
  while (graph?.getDiagnostics().layoutRunning && performance.now() < deadline) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

function focusCameraOnNode(nodeId) {
  const target = graph.getNodePosition(nodeId);
  const from = graph.getCameraPose();
  if (!target || !from) return;
  const frame = planPerspectiveCameraFocus(target, focusRadiusFor(nodeId), {
    aspect: canvas.clientWidth / Math.max(1, canvas.clientHeight),
    verticalFovDegrees: cameraMotion.verticalFovDegrees,
    direction: cinematicDirection(from.position, target),
    padding: cameraMotion.focusPadding,
    minimumDistance: cameraMotion.focusMinimumDistance
  });
  animateCamera(frame);
}

function restoreCameraOverview({ animate = true } = {}) {
  const bounds = graph.getGraphBounds();
  const from = graph.getCameraPose();
  if (!bounds || !from) return;
  const target = {
    x: (bounds.min.x + bounds.max.x) * 0.5,
    y: (bounds.min.y + bounds.max.y) * 0.5,
    z: (bounds.min.z + bounds.max.z) * 0.5
  };
  const frame = planPerspectiveCameraFrame(bounds, {
    aspect: canvas.clientWidth / Math.max(1, canvas.clientHeight),
    verticalFovDegrees: cameraMotion.verticalFovDegrees,
    direction: cinematicDirection(from.position, target),
    padding: cameraMotion.overviewPadding,
    minimumDistance: cameraMotion.overviewMinimumDistance
  });
  if (animate) animateCamera(frame); else graph.setCameraPose(frame);
}

function animateCamera(frame) {
  const from = graph.getCameraPose();
  if (!from) return;
  cancelCameraTween();
  const token = ++cameraTweenToken;
  let startedAt;
  cameraTweenDestination = frame;
  const tick = (timestamp) => {
    if (token !== cameraTweenToken || !graph || graph.isDisposed) return;
    startedAt ??= timestamp;
    const sample = sampleCameraPoseTween({
      from,
      to: frame,
      durationMs: cameraMotion.durationMs,
      easing: cameraMotion.easing
    }, timestamp - startedAt);
    graph.setCameraPose(sample);
    if (sample.complete) {
      cameraTweenFrame = undefined;
      cameraTweenDestination = undefined;
      updateMetrics();
      return;
    }
    cameraTweenFrame = requestAnimationFrame(tick);
  };
  cameraTweenFrame = requestAnimationFrame(tick);
}

function cancelCameraTween() {
  cameraTweenToken += 1;
  if (cameraTweenFrame !== undefined) cancelAnimationFrame(cameraTweenFrame);
  cameraTweenFrame = undefined;
  cameraTweenDestination = undefined;
}

/** Browser proof settles the host-owned animation synchronously; live clicks retain the requestAnimationFrame tween. */
function settleCameraTweenImmediately() {
  const destination = cameraTweenDestination;
  if (!destination || !graph || graph.isDisposed) return false;
  cancelCameraTween();
  graph.setCameraPose(destination);
  return true;
}

function cancelNodePopTweens() {
  nodeMotion?.cancelAll(false);
}

/** Browser proof settles the visual pop synchronously; live expansion retains requestAnimationFrame timing. */
function settleNodePopTweensImmediately() {
  if (!graph || graph.isDisposed || nodeMotion.activeCount === 0) return false;
  nodeMotion.cancelAll(true);
  return true;
}

function cinematicDirection(from, target) {
  return normalize({
    x: from.x - target.x + cameraMotion.shoulder.x,
    y: from.y - target.y + cameraMotion.shoulder.y,
    z: from.z - target.z + cameraMotion.shoulder.z
  });
}

function focusRadiusFor(nodeId) {
  return nodeId === 'core' ? 11 : 6;
}

function normalize(vector) {
  const length = Math.hypot(vector.x, vector.y, vector.z);
  return length > 0.0001 ? { x: vector.x / length, y: vector.y / length, z: vector.z / length } : { x: 0, y: 0, z: 1 };
}

function labelFor(name) { return name[0].toUpperCase() + name.slice(1); }
