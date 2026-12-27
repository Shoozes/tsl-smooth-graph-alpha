import { symbol } from './marks.js';

function geometry(node, vertical) {
  const { shape } = node;
  if (shape === 'chip') return vertical ? [111, 70] : [144, 92];
  if (shape === 'decision') return vertical ? [136, 94] : [182, 152];
  if (shape === 'source' || shape === 'sink') return vertical ? [shape === 'sink' ? 110 : 148, 76] : [136, 136];
  if (shape === 'mixer') return vertical ? [136, 80] : [156, 126];
  if (shape === 'switch') return vertical ? [104, 92] : [166, 96];
  return vertical ? [104, 68] : [148, 84];
}

// Rotate the rank axis on phones. Leave room for branch ports on the short axis.
export function project(graph, ranks, width, height) {
  const vertical = height > width * .83;
  const depth = Math.max(...ranks.map(r => r.x)) - Math.min(...ranks.map(r => r.x));
  const extra = Math.max(0, depth - 4);
  const w = vertical ? 390 : 1200 + extra * 172;
  const h = vertical ? Math.max(568, Math.min(680, w * height / width)) + extra * 99 :
    Math.max(410, Math.min(650, w * height / width));
  const gap = (vertical ? h - 108 : w - 220) / depth;
  const boxes = graph.nodes.map(({ data }, i) => {
    const rank = ranks[i];
    const [bw, bh] = geometry(data, vertical);
    // Two terminal dials need extra clearance for their outer rings.
    const lane = data.shape === 'chip' ? (vertical ? 174 : 200) : vertical ? 125 : Math.max(data.shape === 'sink' ? 178 : 0, (h - 142) / 2);
    return {
      data, number: i + 1, step: rank.x + depth / 2, bw, bh,
      x: vertical ? w / 2 + rank.y * lane : w / 2 + rank.x * gap,
      y: vertical ? h / 2 + rank.x * gap : h / 2 + rank.y * lane
    };
  });
  return { w, h, boxes, vertical };
}

function port(box, other, outgoing, vertical) {
  const side = outgoing ? 1 : -1;
  let reach = (vertical ? box.bh : box.bw) / 2;
  const offset = (vertical ? other.x - box.x : other.y - box.y);
  const lane = offset === 0 ? 0 : Math.sign(offset) * (vertical ? 24 : 20);
  if (box.data.shape === 'decision') {
    reach *= 1 - Math.abs(lane) * 2 / (vertical ? box.bw : box.bh);
  } else if (box.data.shape === 'mixer' && !vertical) {
    reach -= Math.abs(lane) * 48 / box.bh;
  } else if (!vertical && ['source', 'sink'].includes(box.data.shape)) {
    reach = Math.sqrt(reach ** 2 - lane ** 2);
  }
  return vertical ? [box.x + lane, box.y + side * reach] : [box.x + side * reach, box.y + lane];
}

function trace({ from, to, data }, boxes, vertical) {
  const source = boxes[from], target = boxes[to];
  const [x, y] = port(source, target, true, vertical);
  const [u, v] = port(target, source, false, vertical);
  const dx = vertical ? 0 : (u - x) * .57;
  const dy = vertical ? (v - y) * .57 : 0;
  const circuit = source.data.shape === 'chip';
  const d = circuit
    ? (vertical ? `M${x} ${y}V${y+dy*.65}L${u} ${v-dy*.65}V${v}`
      : `M${x} ${y}H${x+dx*.65}L${u-dx*.65} ${v}H${u}`)
    : `M${x} ${y} C${x+dx} ${y+dy} ${u-dx} ${v-dy} ${u} ${v}`;
  const arrow = vertical ? 'M-5-12 0-5 5-12' : 'M-12-5-5 0-12 5';
  return `<g class="wire${data.enabled ? '' : ' off'}" data-from="${source.step}" style="color:${data.color}">
    <path class="halo" d="${d}"/>
    <path class="line" d="${d}"/>
    <g class="packet">
      <path class="flare" d="${d}" pathLength="100"/>
      <path class="tail" d="${d}" pathLength="100"/>
      <path class="head" d="${d}" pathLength="100"/>
    </g>
    <path d="${arrow}" transform="translate(${u} ${v})"/>
    <circle cx="${x}" cy="${y}" r="3" fill="currentColor"/>
  </g>`;
}

function caption(label, y, style = '') {
  return `<text class="${style}" text-anchor="middle" y="${y}">${label}</text>`;
}

function panel(w, h, cut) {
  const x = w/2, y = h/2;
  return `<path class="plate" d="M${-x+cut} ${-y}H${x}V${y-cut}l-${cut} ${cut}H${-x}V${-y+cut}Z"/>`;
}

function nodeArt({ data, bw, bh, number }, vertical) {
  const { label, id, shape, enabled, toggle } = data;
  const x = bw / 2, y = bh / 2;
  if (shape === 'chip') {
    const pins = Array.from({ length: 7 }, (_, i) => {
      const u = Math.round(x * (i - 3) / 4), v = Math.round(y * (i - 3) / 4);
      return `M${u} ${-y}v-8M${u} ${y}v8M${-x} ${v}h-8M${x} ${v}h8`;
    }).join('');
    return `<path d="${pins}" stroke="#c99053" stroke-width="4"/>
      ${panel(bw, bh, 7)}
      <rect x="${-x+7}" y="${-y+7}" width="${bw-14}" height="${bh-14}" fill="none" stroke="currentColor" opacity=".35"/>
      <circle cx="${12-x}" cy="${12-y}" r="2" fill="currentColor"/>
      ${caption(label, 0, 'value')}${caption(toggle ? enabled ? 'ACTIVE' : 'SELECT' : 'U' + number, vertical ? 17 : 22, 'kicker')}`;
  }
  if (shape === 'decision') {
    return `<path class="plate" d="M-${x} 0 0 -${y} ${x} 0 0 ${y}Z"/>
      <path fill="none" stroke="currentColor" opacity=".32" d="M-${x-11} 0 0 -${y-9} ${x-11} 0 0 ${y-9}Z"/>
      ${caption(toggle ? 'FLIGHT' : 'INPUT', vertical ? -11 : -16, 'kicker')}
      ${caption(label, vertical ? 9 : 13, 'value')}
      ${toggle ? '<path d="M-9 0H9l-4-4M9 4H-9l4 4" transform="translate(0 '+(vertical ? 17 : 26)+')" fill="none" stroke="currentColor" stroke-width="1.8"/>' : ''}`;
  }
  if ((shape === 'sink' || shape === 'source') && !vertical) {
    return `<circle class="plate" r="${x}"/><circle class="dial" r="${x-8}"/>
      <circle class="orbit" r="${x+11}"/>${symbol(id, 56, -11)}${caption(label, 38, 'terminal')}`;
  }
  if (shape === 'mixer') {
    return `<path class="plate" d="M${-x+24} -${y}H${x-24}L${x} 0 ${x-24} ${y}H${-x+24}L${-x} 0Z"/>
      ${symbol(id, vertical ? 36 : 56, -12)}${caption(label, vertical ? 25 : 39)}`;
  }
  if (shape === 'switch') {
    return `${panel(bw, bh, 12)}${symbol(id, vertical ? 21 : 24, -25)}
      ${caption(label, 6)}
      <rect class="track" x="-25" y="15" width="50" height="20" rx="10"/>
      <circle class="thumb" cx="${enabled ? 14 : -14}" cy="25" r="7"/>
      <text class="toggle-text" text-anchor="middle" x="${enabled ? -7 : 8}" y="28">${enabled ? 'ON' : 'OFF'}</text>`;
  }
  const terminal = shape === 'sink' || shape === 'source';
  const plate = terminal ? `<rect class="plate" x="-${x}" y="-${y}" width="${bw}" height="${bh}" rx="${y}"/>` : panel(bw, bh, 11);
  return plate + symbol(id, terminal ? 34 : vertical ? 26 : 32, -11) + caption(label, vertical ? 22 : 26);
}

function block(box, vertical, settings) {
  const { data, step, x, y } = box;
  const { id, label, toggle, color, enabled, shape } = data;
  const pressed = toggle ? `aria-pressed="${data.choice === undefined ? settings[toggle] : enabled}"` : '';
  const group = data.members?.length > 1;
  const name = group ? 'Expand ' + label + ', ' + data.members.length + ' nodes' : id === 'gate' ? 'Flight decision, ' + label : toggle ? label : 'View step ' + (step + 1) + ', ' + label;
  return `<g class="node ${shape}${enabled ? '' : ' off'}" data-node="${id}" data-step="${step}"
    role="button" tabindex="0" ${pressed} aria-label="${name}"
    transform="translate(${x} ${y})" style="color:${color}">
    <ellipse class="light" rx="${box.bw}" ry="${box.bh}" fill="url(#light-${id})"/>
    ${nodeArt(box, vertical)}
    ${group ? `<g transform="translate(${box.bw*.38} ${-box.bh*.43})">
      <rect x="-16" y="-11" width="32" height="22" fill="#14151c" stroke="currentColor" rx="7"/>
      ${caption('×'+data.members.length, 5, 'kicker')}</g>` : ''}
  </g>`;
}

export function drawChart(svg, graph, ranks, settings) {
  const { w, h, boxes, vertical } = project(graph, ranks, svg.clientWidth, svg.clientHeight);
  svg.dataset.width = w;
  svg.dataset.height = h;
  svg.classList.toggle('vertical', vertical);
  // Labels, colors and IDs come exclusively from the built-in scenarios.
  svg.innerHTML = `<defs>${graph.nodes.map(({id, data}) =>
    `<radialGradient id="light-${id}"><stop stop-color="${data.color}" stop-opacity=".42"/>
    <stop offset="1" stop-color="${data.color}" stop-opacity="0"/></radialGradient>`
  ).join('')}</defs>
  ${graph.links.map(edge => trace(edge, boxes, vertical)).join('')}
  ${boxes.map(box => block(box, vertical, settings)).join('')}`;
}

export function zoomDiagram(svg, { magnification, x, y }) {
  const w = +svg.dataset.width, h = +svg.dataset.height;
  const fit = Math.min(svg.clientWidth / w, svg.clientHeight / h);
  if (!fit) return;
  const width = svg.clientWidth / fit / magnification, height = svg.clientHeight / fit / magnification;
  svg.setAttribute('viewBox', [(w - width) / 2 - x * width, (h - height) / 2 - y * height, width, height].join(' '));
}
