import { paintBoard, prepareBoard } from './circuit-hud.js';
import { paintFilm } from './film-style.js';
import { paintMarks, paintSignal } from './marks.js';
import { hex, tintColor } from '../../theme/palettes.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const zero = () => ({ x: 0, y: 0, z: 0 });
const dot = (p, v) => p.x * v.x + p.y * v.y + p.z * v.z;

export function createStage(select, pin, step) {
  const canvas = document.querySelector('#plot'), host = canvas.parentElement;
  const ctx = canvas.getContext('2d');
  const backend = document.querySelector('#backend');
  const dimension = document.querySelector('#dimension');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const requested = new URLSearchParams(location.search).get('backend');
  const pointers = new Map();
  let gpuCanvas = document.querySelector('#gpu');
  let gpu, initializing, version = 0, failed = false, flat = requested === 'canvas2d';
  let layout, view, selected, amount, projected, paths, labels = [];
  let theme, ink, boardFrame, ox, oy;
  function project(x, y, z) {
    return {
      x: ox + (x * right.x + y * right.y + z * right.z) * scale,
      y: oy - (x * up.x + y * up.y + z * up.z) * scale
    };
  }
  function setTheme(next) {
    theme = next;
    ink = Object.fromEntries(['link', 'panel', 'selected', 'text']
      .map(k => [k, hex(theme[k])]));
    if (!layout) return;
    if (flight?.drift) flight.drift = false;
    layout.nodes.forEach((n, i) => { projected[i].color = hex(tintColor(theme, n.data.tint)); });
    gpu?.setTheme(theme);
    invalidate();
  }
  let w, h, ratio, scale, right, up, focus = zero(), zoom = 1, yaw = 0, tilt = 0;
  let frame, dirty, flight, drag, moved, zoomTarget = 1, previousTime = 0;
  let impulse = 0, lastInput = 0, traced, spin = 0, lastDrag = 0;
  function request() {
    if (frame === undefined && layout && !document.hidden && !host.closest('[hidden]')) frame = requestAnimationFrame(draw);
  }
  function invalidate() { dirty = true; request(); }
  function resize() {
    w = host.clientWidth;
    h = host.clientHeight;
    if (!w || !h) return;
    ratio = Math.min(2, devicePixelRatio, Math.sqrt(2200000 / (w * h)));
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    gpu?.resize(w, h, ratio);
    invalidate();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  function fallback() {
    failed = true;
    gpu?.dispose();
    gpu = undefined;
    gpuCanvas.hidden = true;
    invalidate();
  }
  async function enable3D() {
    if (initializing || gpu || flat || failed) return;
    const id = ++version;
    initializing = true;
    try {
      const { openGpu } = await import('./gpu.js');
      if (version !== id) return;
      const renderer = await openGpu(gpuCanvas, requested === 'webgl2' ? 'webgl2' : 'auto',
        () => { if (id === version) fallback(); });
      if (id !== version || failed) return renderer.dispose();
      gpu = renderer;
      gpu.resize(w, h, ratio);
      gpu.setTheme(theme);
      gpu.set(layout, view.effect === 'finish' && !!amount);
    } catch {
      if (id === version) fallback();
    } finally {
      if (id === version) { initializing = false; invalidate(); }
    }
  }
  function set(next, preset, value, level, reset, transition) {
    const anchor = transition && projected?.[layout.visible.get(transition.anchor) ?? layout.visible.get(selected)];
    if (!transition) pointers.clear();
    drag = flight = undefined;
    impulse = spin = 0;
    layout = next;
    view = preset;
    selected = value;
    amount = level;
    projected = layout.nodes.map(n => ({ x: 0, y: 0, r: 0, color: hex(tintColor(theme, n.data.tint)) }));
    labels = [];
    if (reset) fit();
    if (w !== host.clientWidth || h !== host.clientHeight) resize();
    const animate = !motion.matches && !flat && gpu && transition?.points?.length;
    try { gpu?.set(layout, view.effect === 'finish' && !!amount, animate ? transition.points : null); }
    catch { fallback(); }
    traced = undefined;
    if (transition) {
      zoomTarget = 1;
      if (animate) {
        flight = { from: focus, target: zero(), start: performance.now(), zoom, magnification: 1, duration: 440, drift: true };
      } else if (!motion.matches && right && scale) {
        focus = zero();
        const inward = transition.direction > 0;
        zoom = inward ? .32 : 1.62;
        // Fly out from the original selection, keeping the user's orbit.
        if (inward && anchor) {
          const dx = clamp(w / 2 - anchor.x, -w / 3, w / 3);
          const dy = clamp(anchor.y - h / 2, -h / 3, h / 3);
          for (const axis of ['x','y','z']) focus[axis] = (dx * right[axis] + dy * up[axis]) / (baseScale() * zoom);
        }
        flight = { from: focus, target: zero(), start: performance.now(), zoom, magnification: 1, duration: 395 };
      } else {
        focus = zero();
        zoom = 1;
      }
    }
    enable3D();
    invalidate();
  }
  function fit() {
    zoomTarget = zoom = 1;
    impulse = spin = 0;
    focus = zero();
    yaw = layout.board ? .22 : 0;
    tilt = layout.board ? -.36 : view?.effect === 'stack' && amount ? .68 : .13;
    flight = undefined;
    invalidate();
  }
  function choose(id, fly = false) {
    selected = id;
    const index = layout.visible.get(id);
    if (fly && index !== undefined) {
      const { initialPosition: target, data } = layout.nodes[index];
      const magnification = layout.board ? clamp(55 / (baseScale() * data.radius), 1.6, 14)
        : clamp(26 / data.radius, 2.6, 10);
      zoomTarget = magnification;
      if (motion.matches) { focus = { ...target }; zoom = magnification; }
      else flight = { from: focus, target, start: performance.now(), zoom, magnification };
    }
    invalidate();
  }
  function baseScale() {
    const margin = layout.depth === undefined ? 82 : 106;
    const region = h - Math.min(margin, h * .28);
    if (layout.board) return .94 * Math.min(w / layout.board.width, region / layout.board.height);
    return Math.min(w, region) / 676;
  }
  function draw(now) {
    frame = undefined;
    if (!layout || !w || !h || host.closest('[hidden]')) return;
    const dt = clamp(now - previousTime, 0, 48);
    previousTime = now;
    let progress = 1;
    if (flight) {
      const t = motion.matches ? 1 : clamp((now - flight.start) / (flight.duration || 520), 0, 1);
      const k = t * t * (3 - 2 * t);
      if (flight.drift) progress = k;
      const mix = (a, b) => a + (b - a) * k;
      focus = { ...flight.from };
      for (const axis of ['x', 'y', 'z']) focus[axis] = mix(focus[axis], flight.target[axis]);
      zoom = mix(flight.zoom, flight.magnification);
      if (t === 1) flight = undefined;
      dirty = true;
    } else if (zoom !== zoomTarget) {
      zoom += (zoomTarget - zoom) * (1 - Math.exp(-dt / 68));
      if (motion.matches || Math.abs(zoomTarget - zoom) < .001) zoom = zoomTarget;
      dirty = true;
    }
    if (spin && !pointers.size) {
      spin *= Math.exp(-dt / 135);
      if (motion.matches || Math.abs(spin) < .000025) spin = 0;
      yaw += spin * dt;
      dirty = true;
    }
    const spatial = gpu && !flat;
    if (dirty) {
      if (layout.board) {
        yaw = clamp(yaw, -.97, .97);
        tilt = clamp(tilt, -1, .88);
      }
      const sy = spatial ? Math.sin(yaw) : 0, cy = spatial ? Math.cos(yaw) : 1;
      const st = spatial ? Math.sin(tilt) : 0, ct = spatial ? Math.cos(tilt) : 1;
      right = { x: cy, y: 0, z: -sy };
      up = { x: -sy * st, y: ct, z: -cy * st };
      scale = baseScale() * zoom;
      ox = w / 2 - dot(focus, right) * scale;
      oy = h / 2 + dot(focus, up) * scale;
      layout.nodes.forEach((n, i) => {
        const q = projected[i];
        q.x = ox + dot(n.initialPosition, right) * scale;
        q.y = oy - dot(n.initialPosition, up) * scale;
        q.r = Math.max(1, n.data.radius * scale);
      });
      const moving = spatial && progress < 1;
      if (moving || canvas.style.opacity) {
        // Reveal labels and highlighted connections only as their targets arrive.
        canvas.style.opacity = moving ? String(clamp((progress - .7) / .3, 0, 1)) : '';
      }
      gpuCanvas.hidden = !spatial;
      let device = failed ? 'Canvas · 3D unavailable' : initializing ? 'Preparing 3D…' : 'Canvas 2D';
      if (spatial) {
        try {
          const info = gpu.draw(w, h, scale, focus, { x: sy * ct, y: st, z: cy * ct }, progress);
          device = info.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';
          if (+gpuCanvas.dataset.nodes !== info.nodeCount) gpuCanvas.dataset.nodes = info.nodeCount;
          if (+gpuCanvas.dataset.links !== info.linkCount) gpuCanvas.dataset.links = info.linkCount;
          if (+gpuCanvas.dataset.draws !== info.drawCalls) gpuCanvas.dataset.draws = info.drawCalls;
        } catch { fallback(); return; }
      }
      if (backend.textContent !== device) backend.textContent = device;
      const label = flat || failed ? '3D' : '2D';
      if (dimension.textContent !== label) dimension.textContent = label;
      dimension.disabled = failed;
      if (traced !== selected) {
        traced = selected;
        paths = [];
        const current = layout.visible.get(selected);
        for (const edge of layout.links) {
          if (edge.from === current || edge.to === current) {
            paths.push(edge);
            if (paths.length >= 56) break;
          }
        }
      }
      boardFrame = layout.board ? prepareBoard(canvas, layout, project, scale, ratio, theme, paths, spatial, boardFrame) : undefined;
      dirty = false;
    }
    ctx.clearRect(0, 0, w, h);
    if (spatial && progress < .7) {
      labels.length = 0;
      request();
      return;
    }
    const current = layout.visible.get(selected);
    const pulse = !motion.matches && paths.length > 0 &&
      (!!boardFrame || layout.nodes.length <= 3500 && layout.links.length <= 6000);
    if (boardFrame) {
      paintBoard(ctx, boardFrame, layout, projected, project, scale, ratio, theme, current, labels, now, pulse);
      if (flight || pulse || spin || zoomTarget !== zoom) request();
      return;
    }
    const line = ({ from, to }) => {
      const p = projected[from], q = projected[to];
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    };
    if (!spatial) {
      ctx.strokeStyle = ink.link;
      ctx.globalAlpha = layout.opacity;
      ctx.lineWidth = 1;
      ctx.beginPath();
      layout.links.forEach(line);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const accent = ink.selected;
    ctx.strokeStyle = accent;
    ctx.lineWidth = paths.length > 28 ? 1 : 1.6;
    ctx.globalAlpha = paths.length > 28 ? .65 : .94;
    ctx.beginPath();
    paths.forEach(line);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (pulse) {
      ctx.fillStyle = ink.text;
      paths.forEach(({ from, to }, i) => {
        const p = projected[from], q = projected[to], t = (now / 1900 + i * .23) % 1;
        paintSignal(ctx, view, p, q, t);
      });
    }
    const names = [];
    if (!spatial) {
      projected.forEach((p, i) => {
        if (p.x < -p.r || p.y < -p.r || p.x > w + p.r || p.y > h + p.r) return;

        ctx.fillStyle = p.color;
        if (view.effect === 'finish' && !amount) {
          const gradient = ctx.createRadialGradient(p.x - p.r * .3, p.y - p.r * .3, 0, p.x, p.y, p.r);
          gradient.addColorStop(0, '#fff');
          gradient.addColorStop(.4, p.color);
          gradient.addColorStop(1, ink.link);
          ctx.fillStyle = gradient;
        }
        if (view.effect === 'stack' && amount) {
          const height = layout.nodes[i].initialPosition.z * scale * .6;
          ctx.fillRect(p.x - p.r / 2, p.y - height, p.r, height);
        }
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      });
    }
    if (layout.film) paintFilm(ctx, layout, projected, theme, scale, project);
    else paintMarks(ctx, view.id, layout, projected, current, paths, theme, amount, pulse ? now : 0);
    if (layout.label) {
      // Subtle halos distinguish the active topic and the two member types.
      for (const p of projected) {
        if (p.r < 3 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
        ctx.fillStyle = p.color + '23';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (current !== undefined) {
      const q = projected[current];
      ctx.strokeStyle = accent; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(9, q.r * 1.32 + 5), 0, Math.PI * 2); ctx.stroke();
      names.push(current);
      for (const edge of paths) names.push(edge.from === current ? edge.to : edge.from);
    }
    if (layout.label) for (let i = 0; i < projected.length; i++) names.push(i);
    ctx.font = '600 12px system-ui';
    ctx.textAlign = 'center';
    const drawn = labels;
    drawn.length = 0;
    for (const i of new Set(names)) {
      const p = projected[i], data = layout.nodes[i].data;
      const label = p.text ??= data.label.slice(0, 25) + (data.total ? ' · ' + data.total : '');
      const half = p.half ??= ctx.measureText(label).width / 2 + 8;
      const offset = p.r + 24;
      const x = clamp(p.x, half + 4, w - half - 4);
      const y = p.y + offset > h - 69 ? p.y - offset : p.y + offset;
      if (y < (layout.depth !== undefined ? 55 : 12) || y > h - 12 || p.y < 0 || p.y > h || p.x < 0 || p.x > w || drawn.some(a => Math.abs(x-a.x) < a.half + half && Math.abs(y-a.y) < 25)) continue;
      drawn.push({ x, y, half, id: layout.nodes[i].id });
      ctx.fillStyle = ink.panel + 'f5'; ctx.fillRect(x - half, y - 12, 2*half, 24);
      ctx.fillStyle = i === current ? accent : layout.depth === 3 ? p.color : ink.text;
      ctx.fillText(label, x, y + 4);
      if (drawn.length >= (w < 520 ? 7 : layout.label ? 18 : 11)) break;
    }
    if (flight || pulse || spin || zoomTarget !== zoom) request();
  }
  function magnify(factor, point, discrete = false) {
    if (!layout || factor === 1) return;
    const now = performance.now();
    const direction = factor > 1 ? 1 : -1;
    if (layout.depth !== undefined && (direction > 0 ? layout.depth < 3 : zoomTarget <= 1.02 && layout.depth > 0)) {
      if (now - lastInput > 300 || Math.sign(impulse) !== direction) impulse = 0;
      lastInput = now;
      impulse += Math.log(factor);
      if (!discrete && Math.abs(impulse) < .32) return;
      impulse = 0;
      // A pinch follows the selected branch. Its moving midpoint may cross
      // dozens of unrelated pages, particularly on a phone.
      const target = direction > 0 && point && !flight && !pointers.size ? hit(point, true) : undefined;
      if (step(direction, target)) return;
    }
    flight = undefined;
    zoomTarget = clamp(zoomTarget * factor, layout.depth === undefined ? .45 : 1, 14);
    if (motion.matches || layout.depth === undefined) zoom = zoomTarget;
    invalidate();
  }
  function hit(e, exact = false) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (!exact) {
      const label = labels.find(l => Math.abs(l.x - x) < l.half && Math.abs(l.y - y) < 12);
      if (label) return label.id;
    }
    if (layout.board) {
      // Invert the projected top face before testing nearby socket LEDs.
      for (const i of layout.board.primary) {
        const chip = layout.board.chips[i], p = projected[i];
        const dx = (x - p.x) / (right.x * scale);
        const dy = ((p.y - y) / scale - dx * up.x) / up.y;
        if (Math.abs(dx) < chip.w/2 && Math.abs(dy) < chip.h/2) return layout.nodes[i].id;
      }
    }
    let nearest = Infinity, id;
    projected.forEach((p, i) => {
      if (layout.board?.chips[i].main) return;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < nearest && d < Math.max(exact ? 3 : 15, p.r * (exact ? 1 : 1.6))) { nearest = d; id = layout.nodes[i].id; }
    });
    return id;
  }
  canvas.onpointerdown = e => {
    if (!layout || !right || pointers.size >= 2 || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      spin = impulse = 0;
      lastDrag = e.timeStamp;
      drag = hit(e);
      moved = false;
    } else { moved = true; drag = undefined; }
  };
  canvas.onpointermove = e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    if (pointers.size === 2) {
      const q = [...pointers.values()].find(a => a !== p);
      const distance = Math.max(1, Math.hypot(e.clientX-q.x, e.clientY-q.y));
      magnify(distance / Math.max(1, Math.hypot(p.x-q.x, p.y-q.y)));
    } else if (drag && view.effect === 'pin' && !layout.label) {
      const pos = layout.nodes[layout.visible.get(drag)].initialPosition;
      for (const a of ['x', 'y', 'z']) pos[a] += (right[a]*dx - up[a]*dy) / scale;
      layout.nodes[layout.visible.get(drag)].data.anchored = true;
      pin(drag, pos);
      if (gpu) gpu.move(drag, pos);
    } else if (e.shiftKey || flat || failed || zoom > 1.3) {
      flight = undefined;
      for (const a of ['x', 'y', 'z']) focus[a] -= (right[a]*dx - up[a]*dy) / scale;
    } else {
      yaw -= dx * .007; tilt = clamp(tilt + dy * .006, -1.3, 1.3);
      if (layout.depth !== undefined) spin = clamp(-dx * .007 / Math.max(8, e.timeStamp - lastDrag), -.003, .003);
      lastDrag = e.timeStamp;
    }
    p.x = e.clientX; p.y = e.clientY;
    invalidate();
  };
  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && !moved && drag) select(drag);
    if (e.timeStamp - lastDrag > 70 || e.type !== 'pointerup') spin = 0;
    if (spin) request();
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  canvas.onwheel = e => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? h : 1;
    const speed = layout.depth === undefined ? .0015 : e.ctrlKey ? .012 : .0035;
    magnify(Math.exp(clamp(-e.deltaY * unit * speed, -.55, .55)), e);
  };
  canvas.onkeydown = e => {
    if (e.key === 'Home') fit();
    else if (e.key === 'Escape' && layout?.depth !== undefined) step(-1);
    else if (['+', '=', '-'].includes(e.key)) magnify(e.key === '-' ? .77 : 1.3, null, true);
    else return;
    e.preventDefault();
  };
  document.querySelector('#plus').onclick = () => magnify(1.36, null, true);
  document.querySelector('#minus').onclick = () => magnify(1/1.36, null, true);
  document.querySelector('#fit').onclick = fit;
  dimension.onclick = () => {
    flat = !flat;
    if (!flat) enable3D();
    invalidate();
  };
  document.addEventListener('visibilitychange', request);
  motion.addEventListener('change', invalidate);
  function clear() {
    version++;
    initializing = false;
    failed = false;
    pointers.clear();
    cancelAnimationFrame(frame);
    releaseGpu();
    frame = gpu = selected = undefined;
    ctx.clearRect(0, 0, w, h);
    layout = projected = paths = flight = drag = traced = boardFrame = undefined;
    labels = [];
    impulse = spin = 0;
    backend.textContent = '';
  }
  function releaseGpu() {
    gpu?.dispose();
    const fresh = document.createElement('canvas');
    fresh.id = 'gpu';
    fresh.setAttribute('aria-hidden', 'true');
    gpuCanvas.replaceWith(fresh);
    gpuCanvas = fresh;
  }
  return { set, setTheme, choose, clear, fit, request };
}
