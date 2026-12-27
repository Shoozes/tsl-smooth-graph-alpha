import * as T from 'three/webgpu';

const $ = selector => document.querySelector(selector);
const number = i => String(i + 1).padStart(2, '0');
const address = i => 'G' + String(i + 1).padStart(4, '0');
const clamp = (x, max) => Math.max(-max, Math.min(max, x));
const labels = ['Die', 'Bank', 'Gates'];

function symbol(type) {
  const invert = type.startsWith('N') || type === 'XNOR';
  const and = type.endsWith('AND');
  const unary = type === 'NOT';
  const body = unary ? 'M11 2L36 14 11 26Z' : and ? 'M10 2H24A12 12 0 0 1 24 26H10Z'
    : 'M9 2Q28 2 36 14Q28 26 9 26Q19 14 9 2Z';
  return '<svg viewBox="0 0 52 28" aria-hidden="true"><path d="' + body + '"/>' +
    (type.startsWith('X') ? '<path d="M5 2Q15 14 5 26"/>' : '') +
    (invert ? '<circle cx="39" cy="14" r="3"/>' : '') +
    '<path d="M' + (invert ? 42 : 36) + ' 14H52' + (unary ? 'M0 14H11' :
      and ? 'M0 8H10M0 20H10' : 'M0 8H13M0 20H13') + '"/></svg>';
}

// The three focus distances share one scene. Only the 16 targets at the
// current depth have DOM controls. Gate addresses are stable across jumps.
export function microscope(die, chip, camera, redraw, evaluate, close, start, gate) {
  const root = $('#labels'), path = $('#path'), readout = $('#probe');
  const opener = document.activeElement;
  const main = $('main');
  const previous = [$('#hint').textContent, $('#result').textContent];
  const events = new AbortController();
  const bits = [1, 0];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const origin = new T.Vector3(0, 0, 11);
  const center = origin.clone(), point = origin.clone();
  let depth = 0, bank = 0, cell = 0, selected = 0;
  let yaw = .13, pitch = -.28, width, height, dirty = true;
  let dots = [], positions = [], target = origin, span = 955, size = span;
  let tween, delta = 0, last = 0, high = 0;
  const bit = index => index < 0 ? bits[-index - 1] : die.values[index];

  function button(label, run) {
    const el = document.createElement('button');
    el.textContent = label;
    el.onclick = run;
    return el;
  }
  function describe() {
    $('#bit-a').textContent = 'A ' + bits[0];
    $('#bit-b').textContent = 'B ' + bits[1];
    $('#bit-a').setAttribute('aria-pressed', !!bits[0]);
    $('#bit-b').setAttribute('aria-pressed', !!bits[1]);
    die.trace(depth === 2 ? selected : undefined);
    if (depth < 2) {
      readout.textContent = high.toLocaleString('en-US') + ' high · ' + (4096 - high).toLocaleString('en-US') +
        ' low · Toggle A or B to change the circuit.';
      return;
    }
    const { type, a, b } = die.gates[selected];
    dots.forEach((dot, i) => {
      const id = cell * 16 + i;
      dot.classList.toggle('driver', id === a || id === b);
      dot.setAttribute('aria-pressed', id === selected);
      dot.setAttribute('aria-label', address(id) + ' ' + die.gates[id].type + ', output ' + bit(id));
      dot.dataset.bit = bit(id);
      dot.lastChild.textContent = bit(id);
    });
    readout.replaceChildren(address(selected) + ' · ' + type + ' ');
    for (const input of [a, b]) {
      if (input === null) continue;
      if (input < 0) readout.append(' ' + (input === -1 ? 'A' : 'B') + '=' + bit(input));
      else {
        const source = button(address(input) + '=' + bit(input), () => jump(input));
        source.title = 'Follow input to ' + address(input);
        readout.append(source);
      }
    }
    readout.append(' → ' + bit(selected));
    redraw();
  }
  function input(i) {
    bits[i] ^= 1;
    die.evaluate(...bits);
    evaluate();
    count();
    describe();
    redraw();
  }
  function count() {
    high = die.values.reduce((sum, value) => sum + value, 0);
  }
  function jump(id) {
    const next = id >> 4;
    selected = id;
    if (depth === 2 && cell === next) describe();
    else {
      cell = next;
      bank = cell >> 4;
      focus(2);
    }
    dots[id % 16].focus({ preventScroll: true });
  }
  function focus(next) {
    // Move focus with controls that are about to be replaced or hidden.
    const current = document.activeElement;
    const follow = root.contains(current) || path.contains(current) || readout.contains(current) ||
      current === $('#inspect') || (next === 2 && current === $('#zoom-in'));
    const index = next < depth ? (next === 0 ? bank : cell % 16) : 0;
    depth = next;
    target = [origin, die.banksAt[bank], die.cellsAt[cell]][depth];
    span = [955, 222, 48][depth];
    if (start && !depth) {
      size = span * 2.6;
      center.set(-start.x * size, start.y * size, 11);
    }
    start = null;
    tween = motion.matches ? undefined : { at: performance.now(), size, from: center.clone() };
    if (!tween) { size = span; center.copy(target); }
    dirty = true;
    main.dataset.depth = labels[depth].toLowerCase();
    $('.gesture').textContent = 'Drag to orbit';
    $('#zoom-reset').textContent = labels[depth];
    $('#zoom-in').disabled = depth === 2;
    $('#zoom-out').disabled = false;
    $('#hint').textContent = [
      die.title + ' · Select a bank to explore this simulated chip.',
      'Select a cell to see its 16 logic gates.',
      'Select a gate. Tap an input below to trace it back.'
    ][depth];
    path.replaceChildren(button('‹ Board', exit), button(chip.label, () => focus(0)));
    if (depth) path.append(button(die.banks[bank], () => focus(1)));
    if (depth === 2) path.append(button(die.cells[cell], () => focus(2)));
    path.lastChild.setAttribute('aria-current', 'location');
    positions = [];
    dots = Array.from({ length: 16 }, (_, i) => {
      const id = depth === 0 ? i : depth === 1 ? bank * 16 + i : cell * 16 + i;
      const label = depth === 0 ? die.banks[id] : depth === 1 ? die.cells[id] : die.gates[id].type;
      const dot = button('', () => select(i));
      dot.className = 'target';
      dot.dataset.index = id;
      if (depth === 2) dot.innerHTML = symbol(label) + '<span>' + label + '</span><b></b>';
      else {
        dot.setAttribute('aria-label', 'Open ' + label);
        dot.innerHTML = '<span>' + label.slice(0, -3) + ' </span><b>' + number(i) + '</b>';
      }
      positions.push(depth === 0 ? die.banksAt[id] : depth === 1 ? die.cellsAt[id] : die.nodes[id].initialPosition);
      return dot;
    });
    root.replaceChildren(...dots);
    describe();
    if (follow) dots[depth === 2 ? selected % 16 : index].focus({ preventScroll: true });
    redraw();
  }
  function select(i) {
    if (depth === 2) return jump(cell * 16 + i);
    if (!depth) bank = i;
    else {
      cell = bank * 16 + i;
      selected = cell * 16;
    }
    focus(depth + 1);
  }
  function pick(p) {
    const reach = [95, 21, 4.5][depth];
    const index = positions.findIndex(q => Math.abs(q.x - p.x) <= reach && Math.abs(q.y - p.y) <= reach);
    if (index >= 0) select(index);
  }
  function go(direction, x = 0, y = 0) {
    if (direction < 0) return depth ? focus(depth - 1) : exit();
    if (depth === 2) return;
    let best = Infinity, index = 5;
    for (let i = 0; i < dots.length; i++) {
      const distance = Math.hypot(dots[i].u - x, dots[i].v - y);
      if (distance < best) { best = distance; index = i; }
    }
    select(index);
  }
  function scroll(amount, x, y) {
    const now = performance.now();
    if (now - last > 900 || delta * amount < 0) delta = 0;
    last = now;
    delta += amount;
    if (Math.abs(delta) < .81) return;
    delta = 0;
    go(Math.sign(amount), x, y);
  }
  function orbit(dx, dy) {
    yaw = clamp(yaw - dx * .003, .38);
    pitch = clamp(pitch + dy * .003, .49);
    dirty = true;
    redraw();
  }
  function paint(w, h) {
    if (!dirty && w === width && h === height) return;
    width = w;
    height = h;
    if (tween) {
      const t = Math.min(1, (performance.now() - tween.at) / 420);
      const k = t * t * (3 - 2 * t);
      // Interpolate framing in screen space, with constant relative zoom.
      size = tween.size * (span / tween.size) ** k;
      const weight = span < tween.size ? 1 - size * (1 - k) / tween.size : size * k / span;
      center.lerpVectors(tween.from, target, weight);
      if (t === 1) tween = undefined;
      else redraw();
    }
    dirty = !!tween;
    const aspect = w / h;
    camera.clearViewOffset();
    camera.aspect = aspect / Math.max(.83, Math.min(1.55, aspect));
    camera.fov = 18;
    const distance = size / (2 * Math.tan(Math.PI / 20) * Math.min(1, camera.aspect));
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - pitch, yaw).add(center);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const visibility = Math.min(size / span, span / size);
    root.style.opacity = String(Math.max(0, (visibility - .65) / .35));
    dots.forEach((dot, i) => {
      point.copy(positions[i]).project(camera);
      dot.u = point.x / 2;
      dot.v = -point.y / 2;
      dot.style.transform = 'translate(' + (dot.u + .5) * w + 'px,' + (dot.v + .5) * h + 'px) translate(-50%,-50%)';
    });
  }
  function home() {
    yaw = .13;
    pitch = -.28;
    orbit(0, 0);
  }
  function exit() {
    close();
    if (opener?.matches('.beacon, #inspect')) opener.focus({ preventScroll: true });
  }
  function dispose() {
    events.abort();
    delete main.dataset.depth;
    $('.gesture').textContent = $('.stage').classList.contains('panning') ? 'Drag to pan' : 'Drag to orbit';
    root.style.removeProperty('opacity');
    path.replaceChildren();
    readout.replaceChildren();
    path.hidden = readout.hidden = $('#inputs').hidden = true;
    $('#hint').textContent = previous[0];
    $('#result').textContent = previous[1];
  }

  path.hidden = readout.hidden = $('#inputs').hidden = false;
  $('#result').textContent = '4,096 gates';
  $('#bit-a').addEventListener('click', () => input(0), { signal: events.signal });
  $('#bit-b').addEventListener('click', () => input(1), { signal: events.signal });
  count();
  if (gate !== undefined) jump(gate);
  else focus(0);
  return { go, scroll, pick, paint, orbit, home, exit, dispose };
}
