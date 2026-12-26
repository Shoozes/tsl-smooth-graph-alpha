import { T, release } from './kit.js';
import { films } from './catalog.js';
import { planLabelVisibility } from '../../dist/labels/index.js';

const $ = (s) => document.querySelector(s),
  screen = $('#screen'),
  menu = $('dialog'),
  seek = $('#seek');
const query = new URLSearchParams(location.search);
const index = Math.max(
    0,
    films.findIndex((f) => f.slug === query.get('film'))
  ),
  film = films[index];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const pad = (n) => String(n).padStart(2, '0');
const set = (el, value) => {
  if (el.textContent !== value) el.textContent = value;
};
const link = (i) => './index.html?film=' + films[(i + films.length) % films.length].slug;
document.documentElement.style.setProperty('--accent', '#' + film.accent);
document.title = film.title + ' · ForceGraph TSL';
set($('h1'), film.title);
set($('#topic'), film.topic);
set($('#number'), pad(index + 1) + ' / 08');
$('#source').href = './' + film.slug + '.js';
set($('#action'), film.action);
for (const [i, f] of films.entries()) {
  const a = document.createElement('a'),
    img = document.createElement('img'),
    tag = document.createElement('span');
  a.href = link(i);
  if (i === index) a.setAttribute('aria-current', 'page');
  img.alt = '';
  img.loading = 'lazy';
  img.src = './stills/' + f.slug + '.webp';
  tag.className = 'tag';
  tag.textContent = pad(i + 1);
  a.append(img, tag, f.title);
  $('#chapters').append(a);
}
$('#menu').onclick = () => {
  menu.showModal();
  stop();
};
$('#close').onclick = () => menu.close();
$('#prev').onclick = () => location.assign(link(index - 1));
$('#next').onclick = () => location.assign(link(index + 1));
let running = !motion.matches && !query.has('time'),
  time = query.has('time') ? Math.min(12, Math.max(0, Number(query.get('time')) || 0)) : motion.matches ? 6 : 0;
let renderer,
  model,
  raf = 0,
  last = 0,
  w = 1,
  h = 1,
  ratio = 1,
  zoom = 1,
  yaw = 0,
  tilt = 0,
  dead = false;
let frames = 0,
  epoch = 0,
  slow = 0;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(38, 1, 0.05, 350);
const stack = $('#labels'),
  labels = [],
  p = new T.Vector3(),
  target = new T.Vector3();
function controls() {
  set($('#play'), running ? 'Ⅱ' : '▶');
  $('#play').setAttribute('aria-label', running ? 'Pause' : 'Play');
}
function stop() {
  if (renderer && !dead) set($('#stats'), 'WebGL2 · ' + renderer.info.render.calls + ' draws · Paused');
  running = false;
  last = epoch = frames = 0;
  controls();
  cancelAnimationFrame(raf);
  raf = 0;
}
function request() {
  if (!raf && running && !document.hidden && !dead) raf = requestAnimationFrame(tick);
}
function play() {
  if (dead) return;
  running = true;
  last = 0;
  controls();
  request();
}
function tick(now) {
  raf = 0;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  time = (time + dt) % 12;
  if (!epoch) epoch = now;
  frames++;
  if (now - epoch > 1000) {
    const fps = Math.round((1000 * frames) / (now - epoch));
    slow = fps < 40 ? slow + 1 : 0;
    if (slow >= 2 && ratio > 1) {
      ratio = Math.max(1, ratio - 0.25);
      resize(false);
      slow = 0;
    }
    set($('#stats'), fps + ' fps · WebGL2 · ' + renderer.info.render.calls + ' draws · ' + ratio.toFixed(2) + '×');
    frames = 0;
    epoch = now;
  }
  render();
  request();
}
function layoutLabels(items) {
  const candidates = [];
  for (const [i, item] of items.entries()) {
    p.copy(item).project(camera);
    const x = ((1 + p.x) * w) / 2 + 6,
      y = ((1 - p.y) * h) / 2 - 20;
    const width = item.text.length * 7.8 + 27;
    if (
      (w > 850 && x < w * 0.57 && y > h * 0.54) ||
      x < 8 ||
      x + width > w - 8 ||
      y < 72 ||
      y > h - (w <= 850 ? 248 : 150) ||
      Math.abs(p.z) > 1
    )
      continue;
    candidates.push({ id: i, bounds: { x, y, width, height: 19 }, priority: items.length - i });
  }
  const decisions = planLabelVisibility(candidates, {
    viewport: { x: 0, y: 0, width: w, height: h },
    maximumVisible: w < 600 ? 3 : 7
  });
  let n = 0;
  for (const item of decisions) {
    if (!item.visible) continue;
    const { x, y } = candidates.find((c) => c.id === item.id).bounds;
    if (!labels[n]) {
      labels[n] = document.createElement('span');
      stack.append(labels[n]);
    }
    const el = labels[n++];
    el.hidden = false;
    set(el, items[item.id].text);
    el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  }
  for (let i = n; i < labels.length; i++) labels[i].hidden = true;
}
function render() {
  if (!model || dead) return;
  try {
    const frame = model.frame(time, motion.matches, w / h);
    const mobile = w / h < 0.95;
    const distance = frame.distance * zoom * (mobile ? Math.min(1.95, 0.92 / (w / h)) : 1);
    target.copy(frame.target ?? { x: 0, y: 0, z: 0 });
    const alpha = (frame.orbit ?? 0) + yaw,
      beta = T.MathUtils.clamp((frame.tilt ?? 0) + tilt, -1.38, 1.38);
    camera.position
      .set(Math.sin(alpha) * Math.cos(beta), -Math.sin(beta), Math.cos(alpha) * Math.cos(beta))
      .multiplyScalar(distance)
      .add(target);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    camera.setViewOffset(w, h, 0, Math.round(h * (mobile ? 0.105 : 0.035)), w, h);
    camera.updateMatrixWorld();
    model.layer?.resize(w, h, ratio);
    renderer.render(scene, camera);
    layoutLabels(frame.labels ?? []);
    set($('#story'), frame.story);
    set($('#action'), frame.action ?? film.action);
    seek.value = time;
    seek.style.setProperty('--time', (time / 12) * 100 + '%');
    set($('#time'), '00:' + pad(Math.floor(time)));
  } catch (error) {
    failure(error);
  }
}
function resize(reset = true) {
  if (!renderer || dead) return;
  w = screen.clientWidth;
  h = screen.clientHeight;
  if (!w || !h) return;
  if (reset) ratio = Math.min(devicePixelRatio, 2, Math.max(1, Math.sqrt(3200000 / (w * h))));
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  render();
}
function reset() {
  zoom = 1;
  yaw = tilt = 0;
  render();
}
function action(hit) {
  if (dead || !model) return;
  const next = model.act?.(hit, time, motion.matches);
  if (typeof next === 'number') {
    time = next;
    if (!motion.matches) play();
  } else stop();
  render();
}
function failure(error) {
  stop();
  dead = true;
  const notice = $('#notice');
  notice.hidden = false;
  notice.textContent = 'Scene unavailable. ' + error.message + ' ';
  const fallback = document.createElement('a');
  fallback.href = '../examples/search-scan/index.html?backend=canvas2d';
  fallback.textContent = 'Open Search scan →';
  notice.append(fallback);
  for (const el of [seek, $('#play'), $('#action'), $('#reset')]) el.disabled = true;
  screen.style.visibility = 'hidden';
  screen.parentElement.style.background = 'center / cover url("./stills/' + film.slug + '.webp")';
}
$('#play').onclick = () => (running ? stop() : play());
$('#reset').onclick = () => {
  model?.reset?.();
  time = motion.matches ? 6 : 0;
  reset();
  if (!motion.matches) play();
};
$('#action').onclick = () => action();
seek.oninput = () => {
  stop();
  time = Number(seek.value);
  render();
};
screen.onkeydown = (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home', 'Enter'].includes(e.key)) {
    e.preventDefault();
    stop();
    if (e.key === 'Home') reset();
    if (e.key === 'Enter') action();
    yaw += e.key === 'ArrowLeft' ? 0.12 : e.key === 'ArrowRight' ? -0.12 : 0;
    tilt += e.key === 'ArrowUp' ? 0.12 : e.key === 'ArrowDown' ? -0.12 : 0;
    zoom = T.MathUtils.clamp(zoom * (e.key === '-' ? 1.15 : ['+', '='].includes(e.key) ? 0.87 : 1), 0.38, 2.6);
    render();
  }
};
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !menu.open && !['BUTTON', 'INPUT', 'SUMMARY', 'A'].includes(e.target.tagName)) {
    e.preventDefault();
    $('#play').click();
  }
});
screen.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    stop();
    zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.38, 2.6);
    render();
  },
  { passive: false }
);
const pointers = new Map();
const separation = () => {
  const [a, b] = pointers.values();
  return Math.hypot(a.x - b.x, a.y - b.y);
};
screen.onpointerdown = (e) => {
  if (!model || dead) return;
  const hit = model.layer?.pick(camera, e.offsetX, e.offsetY, e.pointerType === 'touch' ? 10 : 5);
  screen.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY, hit, moved: false });
  if (pointers.size > 1) for (const finger of pointers.values()) finger.moved = true;
  stop();
};
screen.onpointermove = (e) => {
  const f = pointers.get(e.pointerId);
  if (!f) return;
  const dx = e.offsetX - f.x,
    dy = e.offsetY - f.y;
  if (!f.moved && Math.hypot(dx, dy) < 4) return;
  const before = pointers.size === 2 ? separation() : 0;
  f.x = e.offsetX;
  f.y = e.offsetY;
  f.moved = true;
  if (before) zoom = T.MathUtils.clamp((zoom * before) / Math.max(1, separation()), 0.38, 2.6);
  else if (!model.drag?.(f.hit, dx, dy, camera, w, h)) {
    yaw -= dx * 0.007;
    tilt = T.MathUtils.clamp(tilt + dy * 0.006, -1.3, 1.3);
  }
  render();
};
screen.onpointerup = (e) => {
  const f = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (f && !f.moved && f.hit) action(f.hit);
};
screen.onpointercancel = screen.onlostpointercapture = (e) => pointers.delete(e.pointerId);
motion.onchange = () => {
  if (motion.matches) {
    stop();
    time = 6;
    reset();
  }
};
document.addEventListener('visibilitychange', () => {
  last = epoch = frames = 0;
  if (document.hidden) {
    cancelAnimationFrame(raf);
    raf = 0;
  } else request();
});
addEventListener('resize', () => resize());
addEventListener('pagehide', (e) => {
  if (e.persisted) return;
  stop();
  dead = true;
  model?.layer?.dispose();
  release(scene);
  renderer?.dispose();
});
try {
  controls();
  renderer = new T.WebGLRenderer({ canvas: screen, antialias: true, powerPreference: 'high-performance' });
  renderer.debug.onShaderError = (gl, program, vs, fs) =>
    failure(new Error(gl.getShaderInfoLog(vs) || gl.getShaderInfoLog(fs) || 'Shader compilation failed.'));
  screen.addEventListener('webglcontextlost', () => failure(new Error('Graphics context lost. Reload to retry.')));
  const { create } = await film.load();
  model = create(scene);
  for (const [id, title] of model.targets.entries()) $('#target').add(new Option(title, String(id)));
  $('#apply').onclick = () => {
    const i = Number($('#target').value);
    action({ kind: 'node', index: model.targetIndex?.(i) ?? i });
    $('details').open = false;
    screen.focus();
  };
  $('#notice').hidden = true;
  resize();
  request();
} catch (e) {
  failure(e);
}
