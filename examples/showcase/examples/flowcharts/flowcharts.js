import { scenarios } from './scenarios.js';
import { drawChart, zoomDiagram } from './diagram.js';
import { zoomChart } from './detail.js';
import { zoomControls } from './zoom.js';

const $ = selector => document.querySelector(selector);
const svg = $('#chart');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const links = [...document.querySelectorAll('nav a')];
const speeds = [1, 1.5, 2, 0.5];
const duration = 1750;
let scenario, settings, chart, graph, ranks, zoom, anchor;
let step = 0, fraction = 0, speedIndex = 0, playing = !motion.matches;
let frame, last, space, cached, pending, reveal;
let flatReason = '';
const field = $('#field');
const tools = $('#tools');
const params = new URLSearchParams(location.search);
const backend = params.get('backend');
const spatial = $('#spatial'), flat = $('#flat');

function schedule() {
  if (playing && frame === undefined && !document.hidden) frame = requestAnimationFrame(tick);
}
function stopFrame() {
  cancelAnimationFrame(frame);
  frame = last = undefined;
}
function play(active) {
  playing = active;
  $('#play').setAttribute('aria-label', active ? 'Pause' : 'Play');
  if (active) schedule();
  else stopFrame();
  if (chart && space && !active) move();
}
function tick(now) {
  frame = undefined;
  const dt = last === undefined ? 0 : Math.min(100, now - last);
  last = now;
  if (space?.probe) {
    move();
    schedule();
    return;
  }
  fraction += dt * speeds[speedIndex] / duration;
  if (fraction >= 1) {
    anchor = undefined;
    step = (step + 1) % chart.steps.length;
    fraction -= 1;
    showStep();
  } else if (!motion.matches) move();
  schedule();
}
function move() {
  const progress = motion.matches ? .5 : Math.min(1, Math.max(0, (fraction - .04) / .9));
  if (space) {
    try {
      space.draw(step, progress, motion.matches ? 0 : (step + fraction) / chart.steps.length * Math.PI * 2, playing);
      return;
    } catch (error) {
      fallback(error);
      return;
    }
  }
  svg.style.setProperty('--offset', String(12 - 112 * progress));
  svg.style.setProperty('--turn', ((step + fraction) / chart.steps.length * 360) + 'deg');
}
function showStep() {
  $('#count').textContent = [step + 1, chart.steps.length].map(n => String(n).padStart(2, '0')).join(' / ');
  $('#caption').textContent = chart.steps[step];
  if (!space) {
    for (const node of svg.querySelectorAll('.node')) node.classList.toggle('current', +node.dataset.step === step);
    for (const wire of svg.querySelectorAll('.wire')) wire.classList.toggle('sending', +wire.dataset.from === step);
  }
  Array.from($('#steps').children).forEach((button, i) => {
    button.classList.toggle('done', i < step);
    if (i === step) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  move();
}
function seek(index) {
  anchor = undefined;
  play(false);
  step = (index + chart.steps.length) % chart.steps.length;
  fraction = .45;
  showStep();
}
// WebKit can drop the initial paused frame if the canvas just became visible.
// Schedule one paint after layout and coalesce drag events while paused.
function requestPaint() {
  if (space && (!playing || motion.matches) && pending === undefined) {
    pending = requestAnimationFrame(() => {
      pending = undefined;
      if (space && !document.hidden) move();
    });
  }
}
function fitSpace() {
  space.resize();
  cancelAnimationFrame(reveal);
  if (!playing || motion.matches) reveal = requestAnimationFrame(requestPaint);
}
function display(view, reason = '') {
  if (space?.probe && cached) leaveChip();
  space = view;
  field.hidden = !space;
  tools.hidden = false;
  svg.toggleAttribute('hidden', !!space);
  $('main').classList.toggle('flat', !space);
  spatial.setAttribute('aria-pressed', !!space);
  flat.setAttribute('aria-pressed', !space);
  flatReason = reason;
  if (space) {
    svg.replaceChildren();
    space.zoom(zoom.view);
    fitSpace();
  } else $('#labels').replaceChildren();
  zoom.announce();
  if (chart) {
    $('#hint').textContent = flatReason + chart.hint;
    redraw();
  }
}
function fallback(error) {
  console.warn('3D flowcharts unavailable', error);
  cached?.dispose();
  cached = undefined;
  display(undefined, '3D unavailable. Showing 2D. ');
}
async function chooseView(use3D) {
  flat.disabled = spatial.disabled = true;
  try {
    if (use3D && !cached) {
      $('#hint').textContent = 'Preparing 3D…';
      const { openSpace } = await import('./space.js');
      cached = await openSpace(backend, requestPaint, fallback);
    }
    display(use3D ? cached : undefined);
  } catch (error) {
    fallback(error);
  } finally {
    flat.disabled = spatial.disabled = false;
  }
}
function leaveChip() {
  space.leave();
  zoom.announce();
}
function inspect(chip, gate) {
  if (!space || space.probe || scenario !== scenarios.board) return;
  try {
    space.explore(chip, leaveChip, gate);
  } catch (error) {
    fallback(error);
  }
}
function dive(x, y) {
  if (!space || scenario !== scenarios.board) return false;
  const field = $('#space').getBoundingClientRect();
  const distance = label => {
    const box = label.getBoundingClientRect();
    return Math.hypot(box.x + box.width / 2 - field.x - (x + .5) * field.width,
      box.y + box.height / 2 - field.y - (y + .5) * field.height);
  };
  const closest = [...$('#labels').children].sort((a, b) => distance(a) - distance(b))[0];
  const item = graph.nodes.find(({ id }) => id === closest.dataset.node).data;
  inspect(scenarios.board.build(settings).nodes.find(n => n.id === (item.parent ?? item.id)));
  return true;
}
function redraw() {
  const board = !!space && scenario === scenarios.board;
  $('.stage').classList.toggle('drillable', board);
  $('#inspect').hidden = !board;
  if (board) {
    const gpu = chart.nodes.find(n => n.toggle && n.enabled);
    $('#inspect').textContent = 'Explore ' + gpu.label + ' ↗';
    $('#inspect').onclick = () => inspect(gpu);
  }
  $('#hint').textContent = board
    ? 'Tap a chip to explore its logic gates. Tap the other GPU to switch routes.'
    : flatReason + chart.hint;
  zoom.announce();
  if (space) {
    space.set(graph, ranks, settings);
    showStep();
    return;
  }
  const focused = document.activeElement?.dataset.node;
  drawChart(svg, graph, ranks, settings);
  zoomDiagram(svg, zoom.view);
  showStep();
  if (focused) svg.querySelector('[data-node="' + focused + '"]')?.focus({ preventScroll: true });
}

async function start() {
  const { indexGraph, rankGraph } = await import('@ours/forcegraph-tsl/stage');
  const simple = params.get('view') === '2d' || backend === 'svg' || matchMedia('(forced-colors: active)').matches;
  const stage = $('.stage');
  zoom = zoomControls(stage, params.get('zoom'), (view, changed) => {
    if (!chart) return;
    if (space) space.zoom(view);
    $('.gesture').textContent = view.magnification > 1 ? 'Drag to pan' : 'Drag to orbit';
    if (changed) {
      const current = graph.nodes.filter((_, i) => ranks[i].x + (chart.steps.length - 1) / 2 === step);
      anchor ??= (current.find(node => node.data.enabled) ?? current[0]).id;
      build(anchor);
      if (!motion.matches) stage.animate([{ opacity: .58 }, { opacity: 1 }], { duration: 180 });
    } else if (!space) zoomDiagram(svg, view);
  }, (dx, dy) => space?.orbit(dx, dy), () => space?.probe, dive);
  await chooseView(!simple);
  spatial.onclick = () => { if (!space) chooseView(true); };
  flat.onclick = () => { if (space) chooseView(false); };
  function build(focus) {
    const base = scenario.build(settings);
    chart = zoomChart(base, zoom.view.level);
    graph = indexGraph(chart);
    ranks = rankGraph(graph, 'lr', 1);
    if (focus) {
      let index = graph.nodes.findIndex(n => n.id === focus);
      if (index < 0) {
        const parent = zoomChart(base, 2).nodes.find(n => n.id === focus)?.parent;
        index = graph.nodes.findIndex(n => n.id === parent || n.data.members?.includes(parent));
      }
      if (index >= 0) step = ranks[index].x + (chart.steps.length - 1) / 2;
    }
    if ($('#steps').childElementCount !== chart.steps.length) {
      $('#steps').replaceChildren(...chart.steps.map((_, i) => {
        const button = document.createElement('button');
        button.onclick = () => seek(i);
        return button;
      }));
    }
    $('#result').textContent = chart.result;
    document.documentElement.style.setProperty('--signal', chart.accent);
    Array.from($('#steps').children).forEach((button, i) => {
      button.title = chart.steps[i];
      button.setAttribute('aria-label', 'Step ' + (i + 1) + '. ' + chart.steps[i]);
    });
    redraw();
  }
  function activate(node) {
    const item = graph.nodes.find(({ id }) => id === node.dataset.node).data;
    if (item.members?.length > 1) {
      anchor = item.id;
      zoom.reset();
      return;
    }
    if (space && scenario === scenarios.board && (!item.toggle || item.enabled)) {
      const chip = scenario.build(settings).nodes.find(n => n.id === (item.parent ?? item.id));
      return inspect(chip);
    }
    anchor = item.id;
    if (!item.toggle) {
      if (scenario === scenarios.launch && !item.enabled && !item.id.startsWith('detail-')) {
        settings.clear = !settings.clear;
        build();
      }
      return seek(+node.dataset.step);
    }
    settings[item.toggle] = item.choice ?? !settings[item.toggle];
    step = +node.dataset.step;
    fraction = playing ? 0 : .45;
    build();
  }
  function reset() {
    anchor = undefined;
    settings = { ...scenario.initial };
    step = fraction = 0;
    build();
  }
  function load() {
    if (space?.probe) leaveChip();
    const key = location.hash.slice(1);
    scenario = Object.hasOwn(scenarios, key) ? scenarios[key] : scenarios.launch;
    const vault = $('#vault');
    if (vault) vault.href = '../../vault/index.html?view=' + (Object.hasOwn(scenarios, key) ? key : 'launch');
    $('.stage').classList.toggle('board', scenario === scenarios.board);
    const initial = scenario.build(scenario.initial);
    $('#title').textContent = scenario.title;
    $('#hint').textContent = flatReason + initial.hint;
    document.title = scenario.title + ' · Flowcharts · ForceGraph TSL';
    for (const link of links) {
      const id = link.hash.slice(1);
      if (scenarios[id] === scenario) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    reset();
  }

  load();
  if (space && scenario === scenarios.board && params.has('chip')) {
    const chip = scenario.build(settings).nodes.find(n => n.id === params.get('chip'));
    const gate = Number(params.get('gate'));
    if (chip) inspect(chip, Number.isInteger(gate) && gate >= 1 && gate <= 4096 ? gate - 1 : undefined);
  }
  window.addEventListener('hashchange', load);
  $('.stage').onclick = event => {
    if (event.target.closest('.target')) return;
    const node = event.target.closest('[data-node]') ?? space?.pick(event.clientX, event.clientY);
    if (node) activate(node);
  };
  document.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
    const node = event.target.closest('[data-node]');
    if (node && !space && (event.key === 'Enter' || event.code === 'Space')) {
      event.preventDefault();
      if (!event.repeat) activate(node);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      if (space?.probe) space.probe.go(direction);
      else seek(step + direction);
    } else if (event.code === 'Space' && !event.target.closest('button, a')) {
      event.preventDefault();
      if (!event.repeat) play(!playing);
    }
  });
  $('#play').onclick = () => play(!playing);
  $('#step').onclick = () => seek(step + 1);
  $('#reset').onclick = reset;
  $('#speed').onclick = () => {
    speedIndex = (speedIndex + 1) % speeds.length;
    $('#speed').textContent = speeds[speedIndex] + '×';
  };
  for (const button of document.querySelectorAll('.transport button')) button.disabled = false;
  // The controls and stage share a grid. Let it settle before resizing
  // the backing buffer or updating readouts that can affect that grid.
  let resizeFrame;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (space) {
        fitSpace();
        move();
      } else redraw();
    });
  });
  observer.observe($('.stage'));
  motion.onchange = () => {
    if (motion.matches) play(false);
    move();
  };
  document.addEventListener('visibilitychange', () => document.hidden ? stopFrame() : schedule());
  window.addEventListener('pagehide', event => {
    if (!event.persisted) cached?.dispose();
    cancelAnimationFrame(reveal);
    cancelAnimationFrame(pending);
    cancelAnimationFrame(resizeFrame);
    pending = undefined;
    observer.disconnect();
    stopFrame();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      observer.observe($('.stage'));
      requestPaint();
      schedule();
    }
  });
  play(playing);
}

start().catch(error => {
  $('#hint').textContent = 'Could not load the flowchart. Reload the page to retry.';
  $('#hint').setAttribute('role', 'alert');
  console.error(error);
});
