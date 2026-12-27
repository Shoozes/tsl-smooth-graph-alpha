const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const zero = () => ({ x: 0, y: 0, z: 0 });
const dot = (p, v) => p.x * v.x + p.y * v.y + p.z * v.z;
const css = n => '#' + n.toString(16).padStart(6, '0');

export function createStage(select, pin) {
  const canvas = document.querySelector('#plot'), host = canvas.parentElement;
  const ctx = canvas.getContext('2d');
  const backend = document.querySelector('#backend');
  const dimension = document.querySelector('#dimension');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const requested = new URLSearchParams(location.search).get('backend');
  const pointers = new Map();
  let gpuCanvas = document.querySelector('#gpu');
  let gpu, initializing, version = 0, failed = false, flat = requested === 'canvas2d';
  let layout, view, selected, amount, projected, paths;
  let w, h, ratio, scale, right, up, focus = zero(), zoom = 1, yaw = 0, tilt = 0;
  let frame, dirty, flight, drag, moved;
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
      gpu.set(layout, view.effect === 'finish' && !!amount);
    } catch {
      if (id === version) fallback();
    } finally {
      if (id === version) { initializing = false; invalidate(); }
    }
  }
  function set(next, preset, value, level, reset) {
    pointers.clear();
    drag = flight = undefined;
    layout = next;
    view = preset;
    selected = value;
    amount = level;
    projected = layout.nodes.map(n => ({ x: 0, y: 0, r: 0, color: css(n.data.color) }));
    if (reset) fit();
    if (w !== host.clientWidth || h !== host.clientHeight) resize();
    try { gpu?.set(layout, view.effect === 'finish' && !!amount); }
    catch { fallback(); }
    enable3D();
    invalidate();
  }
  function fit() {
    zoom = 1;
    focus = zero();
    yaw = 0;
    tilt = view?.effect === 'stack' && amount ? .68 : .13;
    flight = undefined;
    invalidate();
  }
  function choose(id, fly = false) {
    selected = id;
    const index = layout.visible.get(id);
    if (fly && index !== undefined) {
      const { initialPosition: target, data } = layout.nodes[index];
      const magnification = clamp(26 / data.radius, 2.6, 10);
      if (motion.matches) { focus = { ...target }; zoom = magnification; }
      else flight = { from: focus, target, start: performance.now(), zoom, magnification };
    }
    invalidate();
  }
  function draw(now) {
    frame = undefined;
    if (!layout || !w || !h || host.closest('[hidden]')) return;
    if (flight) {
      const t = Math.min(1, (now - flight.start) / 520);
      const k = t * t * (3 - 2 * t);
      const mix = (a, b) => a + (b - a) * k;
      focus = { ...flight.from };
      for (const axis of ['x', 'y', 'z']) focus[axis] = mix(focus[axis], flight.target[axis]);
      zoom = mix(flight.zoom, flight.magnification);
      if (t === 1) flight = undefined;
      dirty = true;
    }
    const spatial = gpu && !flat;
    if (dirty) {
      const sy = spatial ? Math.sin(yaw) : 0, cy = spatial ? Math.cos(yaw) : 1;
      const st = spatial ? Math.sin(tilt) : 0, ct = spatial ? Math.cos(tilt) : 1;
      right = { x: cy, y: 0, z: -sy };
      up = { x: -sy * st, y: ct, z: -cy * st };
      scale = Math.min(w, h - Math.min(82, h * .22)) / 676 * zoom;
      const ox = w / 2 - dot(focus, right) * scale, oy = h / 2 + dot(focus, up) * scale;
      layout.nodes.forEach((n, i) => {
        const q = projected[i];
        q.x = ox + dot(n.initialPosition, right) * scale;
        q.y = oy - dot(n.initialPosition, up) * scale;
        q.r = Math.max(1, n.data.radius * scale);
      });
      gpuCanvas.hidden = !spatial;
      let device = failed ? 'Canvas · 3D unavailable' : initializing ? 'Preparing 3D…' : 'Canvas 2D';
      if (spatial) {
        try {
          const info = gpu.draw(w, h, scale, focus, { x: sy * ct, y: st, z: cy * ct });
          device = info.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';
          gpuCanvas.dataset.nodes = info.nodeCount;
          gpuCanvas.dataset.links = info.linkCount;
          gpuCanvas.dataset.draws = info.drawCalls;
        } catch { fallback(); return; }
      }
      backend.textContent = device;
      dimension.textContent = flat || failed ? '3D' : '2D';
      dimension.disabled = failed;
      paths = [];
      const current = layout.visible.get(selected);
      for (const edge of layout.links) {
        if (edge.from === current || edge.to === current) {
          paths.push(edge);
          if (paths.length >= 56) break;
        }
      }
      dirty = false;
    }
    ctx.clearRect(0, 0, w, h);
    const line = ({ from, to }) => {
      const p = projected[from], q = projected[to];
      ctx.moveTo(p.x, p.y);
      if (view.id === 'board') {
        const x = (p.x + q.x) / 2;
        ctx.lineTo(x, p.y); ctx.lineTo(x, q.y);
      }
      ctx.lineTo(q.x, q.y);
    };
    if (!spatial || view.id === 'board') {
      ctx.strokeStyle = '#688bb7';
      ctx.globalAlpha = layout.opacity;
      ctx.lineWidth = 1;
      ctx.beginPath();
      layout.links.forEach(line);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const accent = '#' + view.accent;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    paths.forEach(line);
    ctx.stroke();
    const pulse = !motion.matches && layout.nodes.length <= 3500 && layout.links.length <= 6000 && paths.length > 0;
    if (pulse) {
      ctx.fillStyle = '#ffecd4';
      paths.forEach(({ from, to }, i) => {
        const p = projected[from], q = projected[to], t = (now / 1900 + i * .23) % 1;
        const board = view.id === 'board';
        const x = board ? t < .33 ? t * 1.5 : t < .67 ? .5 : 1 - (1 - t) * 1.5 : t;
        const y = board ? clamp((t - .33) / .34, 0, 1) : t;
        ctx.beginPath(); ctx.arc(p.x + (q.x - p.x) * x, p.y + (q.y - p.y) * y, 2.6, 0, 2 * Math.PI); ctx.fill();
      });
    }
    const glow = view.effect === 'glow' && amount;
    const board = view.id === 'board';
    const current = layout.visible.get(selected);
    const names = [];
    if (!spatial || glow || board) {
      projected.forEach((p, i) => {
        if (p.x < -p.r || p.y < -p.r || p.x > w + p.r || p.y > h + p.r) return;
        if (board && p.r > 5) {
          const r = Math.min(24, p.r * 1.5);
          ctx.fillStyle = '#d7a560';
          for (let pin = -2; pin <= 2; pin++) ctx.fillRect(p.x - r * 1.24, p.y + pin * r / 4, r * 2.48, 1.4);
          ctx.fillStyle = '#101627'; ctx.strokeStyle = p.color;
          ctx.fillRect(p.x - r, p.y - .8*r, r*2, 1.6*r);
          ctx.strokeRect(p.x - r, p.y - .8*r, r*2, 1.6*r);
          ctx.fillStyle = p.color; ctx.fillRect(p.x - .6*r, p.y - .5*r, r * 1.2, 2);
        } else if (!spatial || glow) {
          ctx.fillStyle = p.color;
          if (!spatial && view.effect === 'finish' && !amount) {
            const gradient = ctx.createRadialGradient(p.x - p.r * .3, p.y - p.r * .3, 0, p.x, p.y, p.r);
            gradient.addColorStop(0, '#fff');
            gradient.addColorStop(.4, p.color);
            gradient.addColorStop(1, '#284461');
            ctx.fillStyle = gradient;
          }
          if (!spatial && view.effect === 'stack' && amount) {
            const height = layout.nodes[i].initialPosition.z * scale * .6;
            ctx.fillRect(p.x - p.r / 2, p.y - height, p.r, height);
          }
          if (glow && i < 600) { ctx.shadowBlur = 17; ctx.shadowColor = p.color; }
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
        }
      });
    }
    if (current !== undefined) {
      const q = projected[current];
      ctx.strokeStyle = accent; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(9, q.r * (board ? 1.9 : 1.32) + 5), 0, Math.PI * 2); ctx.stroke();
      names.push(current);
      for (const edge of paths) names.push(edge.from === current ? edge.to : edge.from);
    }
    ctx.font = '600 12px system-ui';
    ctx.textAlign = 'center';
    const drawn = [];
    for (const i of new Set(names)) {
      const p = projected[i], label = layout.nodes[i].data.label.slice(0, 25);
      const half = ctx.measureText(label).width / 2 + 8;
      const offset = p.r * (board ? 1.7 : 1) + 24;
      const x = clamp(p.x, half + 4, w - half - 4);
      const y = p.y + offset > h - 69 ? p.y - offset : p.y + offset;
      if (y < 12 || y > h - 12 || p.y < 0 || p.y > h || p.x < 0 || p.x > w || drawn.some(a => Math.abs(x-a.x) < a.half + half && Math.abs(y-a.y) < 25)) continue;
      drawn.push({ x, y, half });
      ctx.fillStyle = '#090c13eb'; ctx.fillRect(x - half, y - 12, 2*half, 24);
      ctx.fillStyle = i === current ? accent : '#d4def0'; ctx.fillText(label, x, y + 4);
      if (drawn.length > 10) break;
    }
    if (flight || pulse) request();
  }
  function magnify(factor) {
    flight = undefined;
    zoom = clamp(zoom * factor, .45, 14);
    invalidate();
  }
  function hit(e) {
    const rect = canvas.getBoundingClientRect();
    let nearest = Infinity, id;
    projected.forEach((p, i) => {
      const d = Math.hypot(p.x + rect.left - e.clientX, p.y + rect.top - e.clientY);
      if (d < nearest && d < Math.max(15, p.r * 1.6)) { nearest = d; id = layout.nodes[i].id; }
    });
    return id;
  }
  canvas.onpointerdown = e => {
    if (!layout || !right || pointers.size >= 2 || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      drag = hit(e);
      moved = false;
    } else { moved = true; drag = undefined; }
  };
  canvas.onpointermove = e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true; flight = undefined;
    if (pointers.size === 2) {
      const q = [...pointers.values()].find(a => a !== p);
      magnify(Math.hypot(e.clientX-q.x, e.clientY-q.y) / Math.max(1, Math.hypot(p.x-q.x, p.y-q.y)));
    } else if (drag && view.effect === 'pin') {
      const pos = layout.nodes[layout.visible.get(drag)].initialPosition;
      for (const a of ['x', 'y', 'z']) pos[a] += (right[a]*dx - up[a]*dy) / scale;
      pin(drag, pos);
      if (gpu) gpu.move(drag, pos);
    } else if (e.shiftKey || flat || failed || zoom > 1.3) {
      for (const a of ['x', 'y', 'z']) focus[a] -= (right[a]*dx - up[a]*dy) / scale;
    } else {
      yaw -= dx * .007; tilt = clamp(tilt + dy * .006, -1.3, 1.3);
    }
    p.x = e.clientX; p.y = e.clientY;
    invalidate();
  };
  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && !moved && drag) select(drag);
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  canvas.onwheel = e => { e.preventDefault(); magnify(Math.exp(-e.deltaY * .0015)); };
  canvas.onkeydown = e => {
    if (e.key === 'Home') fit();
    else if (['+', '=', '-'].includes(e.key)) magnify(e.key === '-' ? .77 : 1.3);
    else return;
    e.preventDefault();
  };
  document.querySelector('#plus').onclick = () => magnify(1.36);
  document.querySelector('#minus').onclick = () => magnify(1/1.36);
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
    layout = projected = paths = flight = drag = undefined;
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
  return { set, choose, clear, fit, request };
}
