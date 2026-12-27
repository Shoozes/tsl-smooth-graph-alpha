import * as T from 'three/webgpu';
import * as TSL from 'three/tsl';
import { createForceGraph3D, createThreePlatform } from '@ours/forcegraph-tsl';
import { createDie } from './die.js';
import { microscope } from './microscope.js';
import { motherboard } from './board.js';
import { network } from './network.js';
import { ornaments } from './orbit.js';
import { symbol } from './marks.js';

const $ = selector => document.querySelector(selector);
const clamp = (v, max) => Math.max(-max, Math.min(max, v));
// Graph color attributes take linear components packed into a 24-bit integer.
const rgb = value => new T.Color(value).getHex(T.LinearSRGBColorSpace);

function buttons(stations, indexed, settings) {
  const root = $('#labels');
  const focused = document.activeElement?.dataset.node;
  const items = stations.map(({ id, step }, i) => {
    const { label, toggle, enabled, color, shape, choice } = indexed.nodes[i].data;
    const button = document.createElement('button');
    button.dataset.node = id;
    button.dataset.step = step;
    button.className = 'beacon' + (enabled ? '' : ' off');
    button.style.setProperty('--tint', enabled || toggle ? color : '#919bb2');
    if (toggle) button.setAttribute('aria-pressed', choice === undefined ? settings[toggle] : enabled);
    const name = id === 'gate' ? 'Flight ' + label : label;
    const state = toggle && id !== 'gate' ? '<b>' + (enabled ? 'ON' : 'OFF') + '</b>' : '';
    const icon = id === 'gate' ? '<em aria-hidden="true">⇄</em>' :
      '<svg viewBox="-24 -24 48 48" aria-hidden="true">' + symbol(id, 48, 0) + '</svg>';
    const count = indexed.nodes[i].data.members?.length;
    const tally = count > 1 ? '<small class="tally">×' + count + '</small>' : '';
    if (tally) button.setAttribute('aria-label', 'Expand ' + name + ', ' + count + ' nodes');
    button.innerHTML = '<span>' + (shape === 'chip' ? name : icon + name + state) + tally + '</span>';
    return button;
  });
  root.replaceChildren(...items);
  if (focused) items.find(button => button.dataset.node === focused)?.focus({ preventScroll: true });
  return items;
}

export async function openSpace(backend, redraw, fallback) {
  const canvas = $('#space');
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 1, 5000);
  const renderer = new T.WebGPURenderer({ canvas, antialias: true, alpha: true, forceWebGL: backend === 'webgl2' });
  // Windows WebKit can keep presenting an empty WebGL surface after a resize.
  // Use the film viewer's one-pixel presentation barrier on that platform.
  let barrier;
  if (navigator.platform === 'Win32' && navigator.vendor === 'Apple Computer, Inc.') {
    const pixel = document.createElement('canvas');
    pixel.width = pixel.height = 1;
    barrier = pixel.getContext('2d');
  }
  const events = new AbortController();
  const options = { signal: events.signal };
  let engine, accents, board, indexed, layout, labels, settings, ranks;
  let wideLoad = false, vertical, width, height, lastStep;
  let yaw = .22, pitch = -.12, dirty = true, frames = 0, since;
  let colors, edgeColors, report, lens, die, probe, lastPaint;
  const styles = {
    radius: ({ data }) => data.radius,
    color: ({ data }) => data.gate !== undefined ? die.color(data.gate) : data.station === undefined ? edgeColors[data.edge].speck : colors[data.station]
  };
  function dispose() {
    events.abort();
    probe?.dispose();
    die?.dispose();
    engine?.dispose();
    accents?.dispose();
    board?.dispose();
    if (renderer.initialized) renderer.dispose();
  }
  try {
    await renderer.init();
    renderer.setClearColor(0x000000, 0);
    engine = await createForceGraph3D({
      platform: createThreePlatform({ THREE: T, TSL }),
      host: { mode: 'embedded', renderer, scene, camera },
      renderer: {
        backend: backend === 'webgl2' ? 'webgl2' : 'auto', frameLoop: 'external',
        nodeSurface: { profile: 'metallic', metalness: .81, roughness: .24, emissive: .12 }
      },
      layout: { backend: 'local', autoStart: false, dimensions: 3 },
      nodes: styles,
      links: {
        width: ({ data }) => data.gate !== undefined ? (data.local ? .38 : data.remote ? .035 : .18) : layout.board ? (vertical ? 1.4 : 2.5) : (vertical ? 1.6 : 2.8) * (data.strength === 1 ? 1 : .32),
        color: ({ data }) => data.gate !== undefined ? die.color(data.gate, true) : edgeColors[data.edge][data.strength === 1 || layout.board ? 'core' : 'strand']
      }
    });
    engine.on('device-lost', () => fallback(new Error('Graphics device lost')));
    accents = ornaments(scene);
    canvas.addEventListener('webglcontextlost', fallback, options);
  } catch (error) {
    dispose();
    throw error;
  }

  function populate() {
    layout = network(indexed, ranks, vertical, wideLoad);
    board?.dispose();
    board = layout.board ? motherboard(scene, layout) : undefined;
    board?.update(indexed);
    engine.setData({ nodes: layout.nodes, links: layout.links });
    report = true;
    frames = 0;
    since = undefined;
    dirty = true;
  }
  function resize() {
    if (width === canvas.clientWidth && height === canvas.clientHeight) return false;
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const portrait = height > width * .83;
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2400000 / (width * height)));
    renderer.setDrawingBufferSize(width, height, ratio);
    if (vertical !== portrait) {
      vertical = portrait;
      if (indexed && !die) populate();
    }
    dirty = true;
    return true;
  }
  function set(next, nextRanks, nextSettings) {
    const replace = indexed?.nodes.length !== next.nodes.length ||
      indexed.nodes.some(({ id }, i) => id !== next.nodes[i].id);
    indexed = next;
    settings = nextSettings;
    ranks = nextRanks;
    colors = next.nodes.map(({ data }) => data.enabled ? rgb(data.color) : 0x0d1019);
    edgeColors = next.links.map(({ data }) => {
      const c = new T.Color(data.color);
      return data.enabled
        ? { core: rgb(c), speck: rgb(c.multiplyScalar(.92)), strand: rgb(c.multiplyScalar(wideLoad ? .075 : .25)) }
        : { core: 0x0a0d15, speck: 0x070913, strand: 0x020309 };
    });
    if (replace || layout.nodes.length !== (wideLoad ? 10000 : 1000)) populate();
    // All style callbacks close over the new palette. The setter refreshes both
    // style caches without rebuilding the topology when a switch changes.
    else {
      engine.setNodeStyle(styles);
      board?.update(indexed);
    }
    labels = buttons(layout.stations, indexed, settings);
    lastStep = undefined;
    dirty = true;
  }

  const point = new T.Vector3();
  function project() {
    const distance = vertical ? 1200 : 2000;
    camera.aspect = width / height;
    let extent = Math.max(layout.height, layout.width / camera.aspect);
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - pitch + (board ? .25 : 0), yaw);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    // Leave the caption below each sphere inside the field, even at a steep angle.
    for (const { at, radius } of layout.stations) {
      point.copy(at).applyMatrix4(camera.matrixWorldInverse);
      const scale = distance / -point.z;
      const edge = width < 700 ? 48 : 62;
      const baseline = height <= 250 ? 28 : height <= 410 ? 39 : 35;
      extent = Math.max(extent,
        Math.abs(point.x) * scale * height / Math.max(1, width / 2 - edge),
        (point.y + radius * 1.65) * scale * 2,
        (-point.y + radius * 1.24) * scale * height / Math.max(1, height / 2 - baseline));
    }
    if (board) {
      const halfW = vertical ? 179 : layout.width / 2 - 32, halfH = vertical ? layout.height / 2 - 9 : 220;
      for (const x of [-halfW, halfW]) for (const y of [-halfH, halfH]) {
        point.set(x, y, -18).applyMatrix4(camera.matrixWorldInverse);
        extent = Math.max(extent, 2 * distance / -point.z * Math.max(Math.abs(point.x) / camera.aspect, Math.abs(point.y)));
      }
    }
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(extent / (distance * 2)));
    camera.zoom = lens.magnification;
    camera.setViewOffset(width, height, -lens.x * width, -lens.y * height, width, height);
    for (let i = 0; i < labels.length; i++) {
      const { at, radius } = layout.stations[i];
      point.copy(at);
      if (board) point.z = vertical ? 19 : 26;
      point.applyMatrix4(camera.matrixWorldInverse);
      const r = radius * height / extent * distance / -point.z * camera.zoom;
      point.applyMatrix4(camera.projectionMatrix);
      const x = (1 + point.x) * width * .5;
      const y = (1 - point.y) * height * .5;
      const label = labels[i];
      label.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)';
      label.style.setProperty('--r', Math.max(16, r * 1.22) + 'px');
    }
    dirty = false;
  }

  function draw(step, fraction, turn, playing) {
    if (probe) {
      const time = performance.now();
      if (playing && lastPaint !== undefined) die.signals.advance(Math.min(50, time - lastPaint));
      lastPaint = playing ? time : undefined;
      probe.paint(width, height);
    } else {
      if (dirty) project();
      if (lastStep !== step) {
        labels.forEach((label, i) => label.classList.toggle('lit', layout.stations[i].step === step));
        lastStep = step;
      }
      accents.animate(camera, layout, indexed, step, fraction, turn);
    }
    engine.render();
    renderer.render(scene, camera);
    barrier?.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
    if (report) {
      const info = engine.getDiagnostics();
      $('#device').textContent = info.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';
      $('#size').textContent = info.nodeCount.toLocaleString('en-US') + ' nodes';
      canvas.dataset.nodes = info.nodeCount;
      canvas.dataset.links = info.linkCount;
      canvas.dataset.path = info.transformPath;
      canvas.dataset.draws = info.drawCalls;
      report = false;
    }
    const now = performance.now();
    if (!playing || document.hidden) {
      $('#fps').textContent = 'Paused';
      frames = 0;
      since = undefined;
    } else if (since === undefined) {
      since = now;
      $('#fps').textContent = '– fps';
    } else {
      frames++;
      if (now - since < 600) return;
      $('#fps').textContent = Math.round(1000 * frames / (now - since)) + ' fps';
      frames = 0;
      since = now;
    }
  }
  // Intersect the package plane so its entire face responds, even when tilted.
  function pick(x, y) {
    if (!board) return;
    const r = canvas.getBoundingClientRect();
    const ndc = new T.Vector2(2 * (x - r.left) / r.width - 1, 1 - 2 * (y - r.top) / r.height);
    const ray = new T.Raycaster();
    ray.setFromCamera(ndc, camera);
    const z = probe ? 11.5 : vertical ? 19 : 26;
    if (!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), -z), point)) return;
    if (probe) return probe.pick(point);
    const index = layout.stations.findIndex(({ id, at }) => {
      const large = id === 'cpu' || id === 'mux' || layout.stations.length === 4;
      return Math.abs(at.x - point.x) <= (vertical ? large ? 56 : 45 : 63) &&
        Math.abs(at.y - point.y) <= (vertical ? 29 : large ? 64 : 47);
    });
    return labels[index];
  }
  function explore(chip, exit, gate) {
    const index = layout.stations.findIndex(s => s.id === chip.id);
    const box = canvas.getBoundingClientRect();
    const source = labels[index]?.getBoundingClientRect();
    const start = source && {
      x: (source.left + source.width / 2 - box.left) / box.width - .5,
      y: (source.top + source.height / 2 - box.top) / box.height - .5
    };
    board.show(false);
    accents.hide();
    die = createDie(scene, chip.id);
    engine.setData({ nodes: die.nodes, links: die.links });
    report = true;
    frames = 0;
    since = undefined;
    lastPaint = undefined;
    probe = microscope(die, chip, camera, redraw, () => {
      die.signals.update();
      engine.setNodeStyle(styles);
    }, exit, start, gate);
  }
  function leave() {
    if (!probe) return;
    probe.dispose();
    die.dispose();
    die = probe = undefined;
    if (layout.vertical !== vertical) populate();
    else {
      engine.setData({ nodes: layout.nodes, links: layout.links });
      board.show(true);
    }
    $('#labels').replaceChildren(...labels);
    since = undefined;
    frames = 0;
    dirty = report = true;
    redraw();
  }
  function orbit(dx, dy) {
    yaw = clamp(yaw - dx * .004, vertical ? .5 : .82);
    pitch = clamp(pitch + dy * .004, vertical ? .48 : .38);
    dirty = true;
    redraw();
  }
  function zoom(view) {
    lens = view;
    dirty = true;
    redraw();
  }
  $('#home').addEventListener('click', () => {
    if (probe) return probe.home();
    yaw = .22;
    pitch = -.12;
    dirty = true;
    redraw();
  }, options);
  $('#scale').addEventListener('click', () => {
    wideLoad = !wideLoad;
    $('#scale').setAttribute('aria-pressed', wideLoad);
    set(indexed, ranks, settings);
    redraw();
  }, options);
  return { set, resize, draw, orbit, zoom, dispose, explore, leave, pick, get probe() { return probe; } };
}
