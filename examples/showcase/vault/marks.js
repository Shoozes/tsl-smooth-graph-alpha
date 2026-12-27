import { hex } from '../../theme/palettes.js';

const turn = Math.PI * 2;
const orbit = new Set(['launch', 'grid', 'color']);

export function paintSignal(ctx, view, a, b, t) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const x = a.x + dx*t, y = a.y + dy*t;
  if (view.id === 'flow' || orbit.has(view.id)) {
    const length = Math.hypot(dx, dy);
    if (length < a.r + b.r + 5) return;
    const tail = Math.min(24, length * t) / length;
    const trail = ctx.createLinearGradient(x - dx*tail, y - dy*tail, x, y);
    trail.addColorStop(0, b.color + '00');
    trail.addColorStop(1, b.color);
    ctx.strokeStyle = trail;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - dx*tail, y - dy*tail);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (view.id === 'flow') {
      const u = dx / length, v = dy / length;
      ctx.beginPath();
      ctx.moveTo(x + u*5, y + v*5);
      ctx.lineTo(x - u*4 - v*4, y - v*4 + u*4);
      ctx.lineTo(x - u*4 + v*4, y - v*4 - u*4);
      ctx.fill();
      return;
    }
  }
  ctx.beginPath();
  ctx.arc(x, y, 2.6, 0, turn);
  ctx.fill();
}

function halo(ctx, p, size, strength) {
  const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, size);
  gradient.addColorStop(0, p.color);
  gradient.addColorStop(.32, p.color + '8a');
  gradient.addColorStop(1, p.color + '00');
  ctx.globalAlpha = strength;
  ctx.fillStyle = gradient;
  ctx.fillRect(p.x - size, p.y - size, size*2, size*2);
  ctx.globalAlpha = 1;
}

function station(ctx, p, id, angle, active, theme) {
  const { x, y, color } = p;
  const r = Math.max(active ? 14 : 5, p.r * 1.55);
  halo(ctx, p, r * 2.4, active ? .76 : .43);
  ctx.strokeStyle = color;
  ctx.beginPath();
  if (id === 'grid') {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
  } else {
    ctx.ellipse(x, y, r * 1.18, r * .72, angle, 0, turn);
    if (id === 'launch') {
      ctx.moveTo(x + r * Math.cos(-angle), y + r * Math.sin(-angle));
      ctx.ellipse(x, y, r, r * .48, -angle, 0, turn);
    }
  }
  ctx.stroke();
  if (id === 'color') {
    for (const [k, tint] of [6, 0, 1].entries()) {
      ctx.strokeStyle = hex(theme.nodes[tint]);
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.18, r * .48, angle + k * turn / 6, 0, turn);
      ctx.stroke();
    }
  }
  if (active) {
    ctx.strokeStyle = hex(theme.text);
    ctx.beginPath();
    ctx.arc(x, y, r * 1.5, angle, angle + 1.9);
    ctx.stroke();
  }
}

// Screen-space accents stay attached to the projected data in either renderer.
// Bound the work even when an import contains tens of thousands of records.
export function paintMarks(ctx, id, layout, projected, current, paths, theme, amount, now) {
  if (current === undefined) return;
  const focus = projected[current];
  const { x, y } = focus;
  const r = Math.max(15, focus.r * 1.55 + 8);
  ctx.save();
  ctx.lineWidth = 1.4;
  if (orbit.has(id) || id === 'react' || id === 'flow' || id === 'expandable') {
    const stops = new Set([current]);
    for (const link of paths) stops.add(link.from === current ? link.to : link.from);
    if (projected.length < 50) projected.forEach((_, i) => stops.add(i));
    for (const i of stops) {
      const p = projected[i];
      if (i !== current && p.r < 3) continue;
      if (orbit.has(id)) {
        station(ctx, p, id, now / 1650 + i * 1.83, i === current, theme);
        continue;
      }
      ctx.strokeStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 3, 0, turn);
      ctx.stroke();
      if (id === 'react') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 6, 0, turn);
        ctx.stroke();
      }
    }
  } else if (id === 'bloom' && amount) {
    const dense = projected.length > 150;
    if (!theme.light && !dense) ctx.globalCompositeOperation = 'lighter';
    const stride = Math.max(1, Math.ceil(projected.length / 600));
    for (let i = 0; i < projected.length; i += stride) {
      const p = projected[i];
      halo(ctx, p, Math.min(170, p.r * 3 + (dense ? 6 : 12)), dense ? .28 : .58);
    }
    halo(ctx, focus, r * 2.5, .7);
  } else if (id === 'cinematic' || id === 'search-scan') {
    ctx.strokeStyle = hex(theme.selected);
    ctx.beginPath();
    for (const u of [-1, 1]) for (const v of [-1, 1]) {
      ctx.moveTo(x + u*r*.56, y + v*r);
      ctx.lineTo(x + u*r, y + v*r);
      ctx.lineTo(x + u*r, y + v*r*.56);
    }
    ctx.stroke();
    if (id === 'search-scan') {
      const angle = now / 540;
      ctx.strokeStyle = hex(theme.accent);
      ctx.beginPath();
      ctx.arc(x, y, r * 1.75, angle, angle + 1.65);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  } else if (id === 'dynamic' || id === 'clusters') {
    const phase = id === 'dynamic' ? now / 1800 % 1 : .25;
    ctx.strokeStyle = focus.color;
    ctx.globalAlpha = 1 - phase;
    ctx.beginPath();
    ctx.arc(x, y, r * (1 + phase * 1.8), 0, turn);
    ctx.stroke();
  } else if (id === 'pinned' || id === 'corpus') {
    ctx.strokeStyle = hex(theme.selected);
    ctx.beginPath();
    let count = 0;
    for (let i = 0; i < projected.length && count < 180; i++) {
      const { data } = layout.nodes[i];
      if (id === 'pinned' ? !data.anchored : !['folder', 'root'].includes(data.kind)) continue;
      const p = projected[i], d = p.r + 4;
      if (id === 'pinned') {
        ctx.moveTo(p.x, p.y - d);
        ctx.lineTo(p.x, p.y - d - 10);
        ctx.lineTo(p.x + 7, p.y - d - 7);
        ctx.lineTo(p.x, p.y - d - 4);
      } else ctx.rect(p.x-d, p.y-d*.8, 2*d, 1.6*d);
      count++;
    }
    ctx.stroke();
  }
  ctx.restore();
}
