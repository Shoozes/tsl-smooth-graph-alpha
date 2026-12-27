import { hex } from '../../theme/palettes.js';

// All coordinates are in graph space so the scenery follows the camera in 3D.
// The decorations carry no graph relationships and never change the imported data.
const tau = Math.PI * 2;
const point = (x, y, z = 0) => ({ x, y, z });

function scenery(id, portrait) {
  const paths = [];
  const path = (points, tint = 0, strength = 1) => paths.push({ points, tint, strength });
  const curve = (fn, steps, tint, strength) =>
    path(Array.from({ length: steps + 1 }, (_, i) => fn(i / steps)), tint, strength);
  const ring = (x, y, r, z, tint, strength) =>
    curve(t => point(x + r * Math.cos(t * tau), y + r * Math.sin(t * tau), z), 48, tint, strength);
  switch (id) {
    case 'night-shift':
      // Parallel tracks and the raised arc of the Central bridge.
      for (let lane = -4; lane <= 4; lane++) {
        curve(t => {
          const x = (t - .5) * 516;
          const bridge = Math.exp(-Math.pow((x - 12) / 67, 2));
          return point(x, lane * 42 + 15 * Math.sin(x / 68), 42 * bridge);
        }, 48, lane === 0 ? 2 : 1, lane === 0 ? 1 : .48);
      }
      break;
    case 'glass-foundry':
      // Stacked hexagonal rings suggest the foundry's machined housings.
      for (let j = 0; j < 4; j++) {
        const x = (j - 1.5) * 123;
        for (let k = 0; k < 3; k++) {
          const vertices = Array.from({ length: 7 }, (_, i) => {
            const a = i * tau / 6 + Math.PI / 6;
            return point(x + 52 * Math.cos(a), 104 * Math.sin(a), -24 + k * 19);
          });
          path(vertices, k === 2 ? 0 : 1, k === 2 ? .8 : .35);
        }
      }
      break;
    case 'tidal-archive':
      // Layered current lines and concentric reef contours.
      for (let row = -5; row <= 5; row++) {
        curve(t => {
          const x = (t - .5) * 520;
          return point(x, row * 39 + 19 * Math.sin(x / 49 + row * .4),
            17 * Math.cos(x / 62 + row * .4) - 12);
        }, 48, row % 2 ? 0 : 1, .7);
      }
      break;
    case 'solar-weather':
      for (const r of [58, 96, 146, 201, 258]) ring(0, 0, r, -18, r === 58 ? 2 : 0, .75);
      for (let j = 0; j < 16; j++) {
        curve(t => {
          const a = j * tau / 16 + .48 * t, r = 48 + 210 * t;
          return point(r * Math.cos(a), r * Math.sin(a), 8 * Math.sin(t * tau) - 16);
        }, 24, 2, .48);
      }
      break;
    case 'switchboard':
      // Concentric paths with right-angle turns echo the original exchange.
      for (let j = -5; j <= 5; j++) {
        const y = j * 43, bend = (j % 2 ? 1 : -1) * 30;
        path([point(-256, y, -18), point(-84, y, -18), point(-84, y + bend, -18),
          point(72, y + bend, -18), point(72, y, -18), point(256, y, -18)], j % 2 ? 1 : 3, .55);
      }
      break;
    case 'field-notes':
      // Paired wing contours, mirrored around the specimen's thorax.
      for (const sign of [-1, 1]) {
        for (let j = 0; j < 5; j++) {
          curve(t => {
            const a = -1.18 + 2.36 * t, r = 89 + j * 39;
            return point(sign * r * Math.cos(a), r * Math.sin(a), -20 + j * 3);
          }, 32, j % 2 ? 3 : 0, .65);
        }
        for (let j = -3; j <= 3; j++) {
          curve(t => point(sign * (15 + 234 * t), j * 57 * t + 14 * Math.sin(t * Math.PI),
            -20 + 14 * t), 24, 3, .42);
        }
      }
      break;
    case 'paper-city':
      // Fine drafting grid and a river printed across the sheet.
      for (let i = -6; i <= 6; i++) {
        path([point(i * 40, -252, -26), point(i * 40, 252, -26)], 2, .5);
        path([point(-252, i * 40, -26), point(252, i * 40, -26)], 2, .5);
      }
      for (const offset of [-6, 6]) curve(t => {
        const x = (t - .5) * 504;
        return point(x, offset + 48 * Math.sin(x / 99), -22);
      }, 48, 5, 1);
      break;
    case 'crowd-test':
      for (const r of [56, 103, 151, 203, 256]) {
        curve(t => {
          const a = tau * t;
          return point(r * Math.cos(a), r * Math.sin(a), -25 + 12 * Math.sin(3 * a));
        }, 56, 1, .65);
      }
      break;
  }
  if (portrait) {
    // Keep the full composition inside the portrait camera's narrow axis.
    for (const { points } of paths) for (const p of points) [p.x, p.y] = [-p.y, p.x];
  }
  return paths;
}

export function styleFilm(layout, view, amount = 0, portrait = false) {
  if (view.section !== 'Films' || layout.film) return layout;
  const id = view.id;
  const n = layout.nodes.length;
  layout.film = { id, paths: n > 1 ? scenery(id, portrait) : [] };
  // Deform the existing layout so the actual graph's local structure survives.
  // Limit displacement near the boundary to retain the camera's framing.
  for (let i = 0; i < n; i++) {
    const node = layout.nodes[i], p = node.initialPosition;
    if (n === 1) { p.x = p.y = p.z = 0; continue; }
    const x = p.x / 280, y = p.y / 280;
    const edge = Math.max(0, 1 - Math.min(1, x*x + y*y));
    let dx = 0, dy = 0, dz = 0;
    switch (id) {
      case 'night-shift':
        dx = .07 * Math.sin(y * 4); dy = .19 * Math.sin(x * 4);
        dz = .22 * Math.exp(-x*x * 12); break;
      case 'glass-foundry':
        dx = .09 * Math.sin(y * 6); dy = -.07 * Math.sin(x * 6);
        dz = .14 * Math.cos(x * 9) * Math.cos(y * 7); break;
      case 'tidal-archive':
        dy = .2 * Math.sin(x * 5 + y * 2); dz = .2 * Math.cos(x * 5 + y * 2); break;
      case 'solar-weather': {
        const angle = Math.hypot(x, y) * .65;
        dx = x * (Math.cos(angle) - 1) - y * Math.sin(angle);
        dy = y * (Math.cos(angle) - 1) + x * Math.sin(angle);
        dz = .12 * Math.cos(Math.hypot(x, y) * 9); break;
      }
      case 'switchboard':
        dx = .09 * Math.sin(y * 8); dz = .14 * Math.cos(y * 8); break;
      case 'field-notes':
        dy = .12 * Math.sin(x * 5); dz = .18 * Math.cos(x * 5) * Math.cos(y * 3); break;
      case 'paper-city':
        dz = .13 * Math.sin(x * 8) * Math.cos(y * 8) + .05 * Math.abs(x); break;
      case 'crowd-test':
        dz = .18 * Math.sin(Math.hypot(x, y) * 12); break;
    }
    if (portrait) [dx, dy] = [dy, -dx];
    p.x += 280 * dx * edge;
    p.y += 280 * dy * edge;
    p.z += 280 * dz * edge;
    if (id === 'paper-city' && amount) p.z += Math.min(48, 3 * amount) * (i % 5) / 5;
  }
  return layout;
}

// Draw the projected scenery in a few batched strokes. Glyphs remain legible
// at larger zoom levels and stop at a fixed budget on very large vaults.
export function paintFilm(ctx, layout, projected, theme, scale, project) {
  const film = layout.film;
  if (!film || !project) return;
  const inks = [theme.nodes[0], theme.nodes[1], theme.selected, theme.nodes[3], theme.link, theme.nodes[5]].map(hex);
  ctx.save();
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  for (const { points, tint, strength } of film.paths) {
    ctx.strokeStyle = inks[tint];
    ctx.globalAlpha = .23 * strength;
    ctx.beginPath();
    points.forEach((p, i) => {
      const q = project(p.x, p.y, p.z);
      if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
    });
    ctx.stroke();
  }
  const stride = Math.max(1, Math.ceil(projected.length / 240));
  ctx.globalAlpha = .74;
  for (let i = 0; i < projected.length; i += stride) {
    const p = projected[i], r = Math.max(4, p.r * 1.65 + 2);
    if (p.r < 2.2 || r > 55) continue;
    ctx.strokeStyle = p.color;
    ctx.beginPath();
    switch (film.id) {
      case 'glass-foundry':
        for (let j = 0; j <= 6; j++) {
          const a = j * tau / 6;
          const x = p.x + r * Math.cos(a), y = p.y + r * Math.sin(a);
          if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        break;
      case 'switchboard':
        ctx.rect(p.x - r, p.y - r * .68, 2*r, r * 1.36); break;
      case 'paper-city':
        ctx.moveTo(p.x, p.y-r); ctx.lineTo(p.x+r, p.y-r*.45);
        ctx.lineTo(p.x+r, p.y+r*.55); ctx.lineTo(p.x, p.y+r);
        ctx.lineTo(p.x-r, p.y+r*.55); ctx.lineTo(p.x-r, p.y-r*.45);
        ctx.lineTo(p.x, p.y-r); ctx.moveTo(p.x-r, p.y-r*.45);
        ctx.lineTo(p.x, p.y); ctx.lineTo(p.x+r, p.y-r*.45);
        ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y+r); break;
      case 'field-notes':
        ctx.ellipse(p.x-r*.62, p.y-r*.22, r*.72, r*.42, -.5, 0, tau);
        ctx.moveTo(p.x+r*1.3, p.y-r*.22);
        ctx.ellipse(p.x+r*.62, p.y-r*.22, r*.72, r*.42, .5, 0, tau); break;
      case 'night-shift':
        ctx.arc(p.x, p.y, r, Math.PI * .1, Math.PI * .9);
        ctx.moveTo(p.x-r, p.y); ctx.lineTo(p.x+r, p.y); break;
      default:
        ctx.arc(p.x, p.y, r, 0, tau);
        if (film.id === 'solar-weather') {
          ctx.moveTo(p.x+r+2, p.y); ctx.lineTo(p.x+r+5, p.y);
        }
    }
    ctx.stroke();
  }
  ctx.restore();
}
