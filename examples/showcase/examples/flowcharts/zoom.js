const stops = [2/3, 1, 1.5, 2.25, 3];
const names = ['Overview', 'Flow', 'Detail'];
const limit = (x, n) => Math.max(-n, Math.min(n, x));

// Reserve the first part of the zoom range for expanding the graph itself.
// Once all operations are visible, magnify that layout around the pointer.
export function lens(scale) {
  const level = scale < .84 ? 0 : scale >= 1.23 ? 2 : 1;
  const magnification = scale > 1.5 ? scale / 1.5 : level === 2 ? .7 + scale / 5 : Math.min(1, .55 + scale * .45);
  return { level, magnification };
}

export function zoomControls(stage, initial, change, orbit, probe, dive) {
  const minus = document.querySelector('#zoom-out'), plus = document.querySelector('#zoom-in');
  const center = document.querySelector('#zoom-reset');
  const pointers = new Map();
  let scale = initial === 'overview' ? stops[0] : initial === 'detail' ? stops[2] : 1;
  let view = { ...lens(scale), x: 0, y: 0 };
  let moved = false;
  function announce() {
    const label = names[view.level];
    stage.dataset.level = label.toLowerCase();
    stage.classList.toggle('panning', view.magnification > 1);
    minus.disabled = scale === stops[0];
    plus.disabled = scale === stops.at(-1) && !stage.classList.contains('drillable');
    center.textContent = label + ' ' + Math.round(scale * 100) + '%';
  }
  function apply(target, x = 0, y = 0, dx = 0, dy = 0) {
    const active = probe();
    if (active) {
      if (target !== scale) active.scroll(Math.log(target / scale) / Math.log(1.5), x, y);
      else active.orbit(dx * stage.clientWidth, dy * stage.clientHeight);
      return;
    }
    if (scale === stops.at(-1) && target > scale && dive(x, y)) return;
    const next = Math.max(stops[0], Math.min(stops.at(-1), target));
    if (next === scale && !dx && !dy) return;
    const previous = view;
    view = lens(next);
    const bound = Math.max(0, (view.magnification - 1) / 2);
    const ratio = view.magnification / previous.magnification;
    view.x = limit(x + (previous.x - x) * ratio + dx, bound);
    view.y = limit(y + (previous.y - y) * ratio + dy, bound);
    scale = next;
    announce();
    change(view, previous.level !== view.level);
  }
  const increase = () => probe() ? probe().go(1) : apply(stops.find(stop => stop > scale + .03) ?? scale * 1.5);
  const decrease = () => probe() ? probe().go(-1) : apply(stops.findLast(stop => stop < scale - .03) ?? stops[0]);
  function reset() {
    probe()?.exit();
    apply(1);
  }
  plus.onclick = increase;
  minus.onclick = decrease;
  center.onclick = reset;
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || e.repeat) return;
    if (e.key === '+' || e.key === '=') increase();
    else if (e.key === '-') decrease();
    else if (e.key === '0') reset();
    else if (e.key === 'Escape' && probe()) probe().go(-1);
    else return;
    e.preventDefault();
  });
  stage.addEventListener('wheel', e => {
    if (!e.deltaY || e.metaKey) return;
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? r.height : 1;
    const amount = limit(e.deltaY * unit * (e.ctrlKey ? .012 : .0041), Math.log(1.5));
    const target = scale * Math.exp(-amount);
    const snap = stops.find(stop => Math.abs(target - stop) < .005);
    apply(snap ?? target, (e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5);
  }, { passive: false });

  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) moved = false;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      moved = true;
      for (const id of pointers.keys()) stage.setPointerCapture(id);
    }
  });
  stage.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    if (!moved) stage.setPointerCapture(e.pointerId);
    moved = true;
    const r = stage.getBoundingClientRect();
    if (pointers.size === 2) {
      const other = [...pointers.values()].find(q => q !== p);
      const before = Math.max(1, Math.hypot(other.x - p.x, other.y - p.y));
      const after = Math.hypot(other.x - e.clientX, other.y - e.clientY);
      apply(scale * after / before, ((other.x + p.x) / 2 - r.left) / r.width - .5,
        ((other.y + p.y) / 2 - r.top) / r.height - .5, dx / (2*r.width), dy / (2*r.height));
    } else if (probe()) probe().orbit(dx, dy);
    else if (view.magnification > 1) {
      apply(scale, 0, 0, dx / r.width, dy / r.height);
    } else orbit(dx, dy);
    p.x = e.clientX;
    p.y = e.clientY;
  });
  const release = e => {
    if (e.type !== 'lostpointercapture' || e.target === stage) pointers.delete(e.pointerId);
  };
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(event, release);
  stage.addEventListener('pointerleave', e => {
    if (!stage.hasPointerCapture(e.pointerId)) release(e);
  });
  stage.addEventListener('click', e => {
    if (moved && e.detail) e.stopImmediatePropagation();
  }, true);
  announce();
  return { get view() { return view; }, reset, announce };
}
