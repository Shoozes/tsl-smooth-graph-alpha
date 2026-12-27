import { hex } from '../../theme/palettes.js';
import { drawBoard2D } from './circuit.js';

function outline(ctx, p, project, pad = 0) {
  const { x, y, z } = p, w = p.w/2 + pad, h = p.h/2 + pad;
  const a = project(x-w, y-h, z), b = project(x+w, y-h, z);
  const c = project(x+w, y+h, z), d = project(x-w, y+h, z);
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
}

// Project once per camera change. Even on a large board only a bounded
// selection of actual incident tracks carries a moving signal.
function signal(board, link, project) {
  const points = [];
  let length = 0;
  for (let i = link.track; i < link.track + 12; i += 2) {
    const p = project(board.tracks[i], board.tracks[i+1], board.base - 2.8);
    const prev = points.at(-1);
    if (prev) {
      const d = Math.hypot(p.x - prev.x, p.y - prev.y);
      if (d < .01) continue;
      length += d;
    }
    points.push({ ...p, length });
  }
  return { points, length, from: link.from, to: link.to };
}

export function prepareBoard(canvas, layout, project, scale, ratio, theme, paths, spatial, previous) {
  const { board } = layout;
  let layer;
  if (!spatial) {
    layer = previous?.layer ?? document.createElement('canvas');
    if (layer.width !== canvas.width) layer.width = canvas.width;
    if (layer.height !== canvas.height) layer.height = canvas.height;
    const ctx = layer.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, layer.width/ratio, layer.height/ratio);
    const origin = project(0, 0, 0);
    drawBoard2D(ctx, layout, theme, scale, origin.x, origin.y);
  }
  const mask = new Path2D();
  mask.rect(0, 0, canvas.width / ratio, canvas.height / ratio);
  for (const i of board.primary) outline(mask, board.chips[i], project);
  const wires = paths.slice(0, 36).map(link => signal(board, link, project));
  return { layer, mask, wires };
}

function lettering(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  const n = Math.floor(width / ctx.measureText('M').width);
  return n < 4 ? '' : text.slice(0, n - 1) + '…';
}

export function paintBoard(ctx, state, layout, projected, project, scale, ratio, theme, current, labels, now, pulse) {
  const { layer, wires, mask } = state, { chips, primary } = layout.board;
  if (layer) ctx.drawImage(layer, 0, 0, layer.width / ratio, layer.height / ratio);
  ctx.save();
  ctx.clip(mask, 'evenodd');
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const lanes = wires.length <= 12 && scale > .46;
  wires.forEach(({ points, from, to, length }, i) => {
    if (!length) return;
    const color = theme.light ? '#fff1b7' : projected[from === current ? to : from].color;
    ctx.strokeStyle = color;
    ctx.globalAlpha = lanes ? .92 : .72;
    ctx.lineWidth = lanes ? 1.65 : 1.22;
    ctx.beginPath();
    const step = Math.min(4, 3.7 * scale);
    for (let lane = lanes ? -1 : 0; lane <= (lanes ? 1 : 0); lane++) {
      for (const p of points) {
        const x = p.x + lane * step, y = p.y + lane * step;
        if (p.length) ctx.lineTo(x,y); else ctx.moveTo(x,y);
      }
    }
    ctx.stroke();
    if (!pulse) return;
    const distance = (now / 2100 + i * .381966) % 1 * length;
    let k = 1;
    while (points[k].length < distance) k++;
    const a = points[k-1], b = points[k], t = (distance - a.length) / (b.length - a.length);
    const x = a.x + (b.x-a.x)*t, y = a.y + (b.y-a.y)*t;
    const r = lanes ? 3.4 : 2;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 6);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(.24, color);
    glow.addColorStop(1, color + '00');
    ctx.fillStyle = glow;
    ctx.globalAlpha = .88;
    ctx.fillRect(x - r*6, y - r*6, r*12, r*12);
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI*2);
    ctx.fill();
  });
  ctx.restore();
  if (current === undefined) return;
  ctx.save();
  const active = chips[current], selected = projected[current];
  const accent = theme.light ? '#fff4ba' : hex(theme.selected);
  ctx.strokeStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 9;
  ctx.lineWidth = 2;
  ctx.beginPath();
  outline(ctx, active, project, 3 / scale);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  labels.length = 0;
  let identified = false;
  for (const i of primary) {
    const chip = chips[i], p = projected[i];
    const width = Math.abs(project(chip.x + chip.w, chip.y, chip.z).x - p.x);
    const height = Math.abs(project(chip.x, chip.y + chip.h, chip.z).y - p.y);
    if (width < 28 || height < 15) continue;
    const label = layout.nodes[i].data.label;
    let size = Math.max(9, Math.min(16, Math.floor(width * .16), Math.floor(height * .39)));
    ctx.font = '700 ' + size + 'px Consolas, monospace';
    if (size > 11 && ctx.measureText(label).width > width * .83) {
      size = Math.max(11, Math.floor(size * width * .83 / ctx.measureText(label).width));
      ctx.font = '700 ' + size + 'px Consolas, monospace';
    }
    const text = lettering(ctx, label, width * .83);
    if (i === current && text === label) identified = true;
    if (!text) continue;
    ctx.fillStyle = i === current ? accent : theme.light ? '#eefbff' : p.color;
    ctx.fillText(text, p.x, p.y);
    labels.push({ x: p.x, y: p.y, half: ctx.measureText(text).width / 2, id: layout.nodes[i].id });
  }
  const data = layout.nodes[current].data;
  const label = data.qualified || data.label;
  if (!identified || data.total) {
    ctx.font = '600 12px system-ui';
    const text = lettering(ctx, label + (data.total ? ' · ' + data.total : ''), ctx.canvas.width/ratio - 24);
    const half = ctx.measureText(text).width/2 + 8;
    const x = Math.max(half + 4, Math.min(ctx.canvas.width/ratio - half - 4, selected.x));
    const y = selected.y > ctx.canvas.height/ratio / 2 ? selected.y - selected.r - 20 : selected.y + selected.r + 20;
    ctx.fillStyle = hex(theme.panel);
    ctx.fillRect(x-half, y-12, half*2, 24);
    ctx.fillStyle = hex(theme.selected);
    ctx.fillText(text, x, y);
    labels.unshift({ x, y, half, id: layout.nodes[current].id });
  }
  ctx.restore();
}
