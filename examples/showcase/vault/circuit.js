import { chipPackage } from '../examples/flowcharts/chip.js';
import { hex, tintColor } from '../../theme/palettes.js';

// Small graphs get a package per node. On dense boards the selected node
// and the busiest hubs get large packages. Every other record occupies a
// separate socket in the surrounding banks, with its own label and hit target.
export function placeCircuit(layout, portrait, selected) {
  const { nodes, links } = layout;
  const width = portrait ? 556 : 804, height = 472;
  const dense = nodes.length > 72;
  const count = dense ? (portrait ? 9 : 8) : nodes.length;
  const cols = dense ? (portrait ? 3 : 4)
    : Math.min(count, Math.max(1, Math.round(Math.sqrt(count * (portrait ? .94 : 1.36)))));
  const rows = Math.ceil(count / cols);
  const dx = (width - 64) / cols, dy = (height - 70) / rows;
  const degree = new Uint32Array(nodes.length);
  for (const { from, to } of links) { degree[from]++; degree[to]++; }
  const focus = layout.visible.get(selected);
  const anchor = layout.label && layout.depth !== 0 ? 0 : focus;
  const order = nodes.map((_, i) => i);
  order.sort((a, b) => Number(b === anchor) - Number(a === anchor) ||
    Number(b === focus) - Number(a === focus) || degree[b] - degree[a] || a - b);
  const primary = order.slice(0, count);
  const slots = primary.map((_, i) => {
    const length = Math.min(cols, count - Math.floor(i / cols) * cols);
    return { x: (i % cols - (length - 1) / 2) * dx, y: ((rows - 1) / 2 - Math.floor(i / cols)) * dy };
  });
  slots.sort((a, b) => a.x*a.x + a.y*a.y - b.x*b.x - b.y*b.y);
  const chips = new Array(nodes.length);
  let base = 0;
  function socket(i, x, y, w, h, main) {
    const elevation = main ? Math.min(w / 126, h / 94) : 0;
    if (nodes.length === 1) base = -27 * elevation;
    const z = main ? base + 27 * elevation : Math.min(3.5, w * .46);
    const chip = chips[i] = { x, y, z, w, h, main, elevation };
    const node = nodes[i];
    node.initialPosition = { x, y, z };
    node.data.radius = Math.min(w * .48, h * .62);
    node.data.lamp = Math.min(w, h) * (main ? .05 : .31);
    chip.lamp = { x: x + (main ? .335 * w : 0), y: y - (main ? .31 * h : 0), z: z + node.data.lamp * .4 };
  }
  primary.forEach((i, k) => {
    const { x, y } = slots[k];
    const w = Math.min(nodes.length < 4 ? 208 : 151, dx * .68);
    const h = Math.min(w * (k === 0 ? .85 : .72), dy * (dense ? .36 : .56));
    socket(i, x, y, w, h, true);
  });
  if (dense) {
    const perBank = Math.ceil((nodes.length - count) / (count * 2));
    const columns = Math.ceil(Math.sqrt(perBank * dx * .76 / (dy * .17)));
    const pitch = Math.min(dx * .76 / columns, dy * .17 / Math.ceil(perBank / columns));
    const small = order.slice(count).sort((a, b) => (Number(nodes[a].data.tint) || 0) - (Number(nodes[b].data.tint) || 0) || a - b);
    small.forEach((i, j) => {
      const bank = Math.floor(j / perBank);
      const { x, y } = slots[Math.floor(bank / 2)];
      const row = Math.floor(j % perBank / columns);
      const px = x + (j % perBank % columns - (columns - 1) / 2) * pitch;
      const py = y + (bank % 2 ? 1 : -1) * (dy * .31 + (row + .5) * pitch);
      socket(i, px, py, pitch * .79, pitch * .67, false);
    });
  }
  // Each original link owns one polyline. A self-edge wraps around its package.
  const tracks = new Float32Array(links.length * 12);
  links.forEach((link, i) => {
    const a = chips[link.from], b = chips[link.to];
    const offset = ((i * 17 % 13) - 6) * .022;
    const x = a.x, y = a.y, u = b.x, v = b.y;
    const horizontal = Math.abs(x - u) > Math.abs(y - v);
    const X = (x + u) / 2 + dx * offset, Y = (y + v) / 2 + dy * offset;
    const mx = x + a.w * .66, my = y + a.h * .72;
    link.track = i * 12;
    tracks.set(a === b ? [x,y, mx,y, mx,my, x,my, x,y, x,y]
      : horizontal ? [x,y, x,y+a.h*offset, X,y+a.h*offset, X,v+b.h*offset, u,v+b.h*offset, u,v]
      : [x,y, x+a.w*offset,y, x+a.w*offset,Y, u+b.w*offset,Y, u+b.w*offset,v, u,v], link.track);
  });
  layout.board = { width, height, primary, chips, base, tracks };
  return layout;
}

const substrate = {
  aurora: [0x103538, 0x347871, 0xdba45c],
  ember: [0x3c201c, 0x8b4e33, 0xffba67],
  iris: [0x211c43, 0x595186, 0xd49769],
  daylight: [0x376065, 0x59928d, 0xffcc79]
};

export function boardColors(theme) {
  return substrate[theme.id];
}

// The same physical parts feed an instanced box batch and the flat fallback.
// Negative z is the substrate, with copper routes below the raised packages.
export function boardParts(layout, theme, add, traces) {
  const { width, height, base, chips } = layout.board;
  const [pcb, etch, gold] = boardColors(theme);
  add(0, 0, base - 16, width + 2, height + 2, 2, gold);
  add(0, 0, base - 10, width, height, 12, pcb);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      add(s * (width/2 - 6 - i*4), 0, base - 3.6, .95, height - 64 - i*10, .5, etch);
      add(0, s * (height/2 - 6 - i*4), base - 3.6, width - 64 - i*10, .95, .5, etch);
    }
    for (const t of [-1, 1]) {
      const x = s * (width/2 - 16), y = t * (height/2 - 16);
      add(x, y, base - 3, 13, 13, 3, gold);
      add(x, y, base - 1, 8, 8, 2, 0x14212a);
      add(x, y, base + 1, 6, 1, 2, 0xbcb6a2);
      for (let j = 0; j < 6; j++) {
        const px = x - s * (25 + j * 7), py = y - t * (9 + j * 2);
        add(px - s * 21, py, base - 3.6, 42, 1, .5, etch);
        add(px, py, base - 3, 2.5, 2.5, 1, gold);
      }
    }
  }
  for (let i = -15; i <= 15; i++) if (i % 8) {
    add(i * 11, -height/2 + 8, base - 3, 8, 16, 2, gold);
  }
  traces?.();
  for (let i = 0; i < chips.length; i++) {
    const { x, y, z, w, h, main, elevation } = chips[i];
    if (!main) {
      add(x, y, (z - 4) / 2, w, h, z + 4, 0x091821);
      continue;
    }
    const tint = tintColor(theme, layout.nodes[i].data.tint);
    chipPackage((u, v, depth, a, b, d, color) => {
      add(x + u * w/126, y + v * h/94, z + (depth - 27) * elevation,
        a * w/126, b * h/94, d * elevation, color === 0xd49b55 ? gold : color);
    }, 0, 0, 126, 94, 1, false, tint);
  }
}

// Flat drawing is cached during signal animation. Pan and zoom invalidate it.
export function drawBoard2D(ctx, layout, theme, scale, ox, oy) {
  const { tracks, chips } = layout.board;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, -scale);
  boardParts(layout, theme, (x, y, z, w, h, d, color) => {
    ctx.fillStyle = hex(color);
    ctx.fillRect(x - w/2, y - h/2, w, h);
  }, () => {
    ctx.strokeStyle = hex(theme.nodes[0]);
    ctx.lineWidth = Math.max(.65, .8 / scale);
    ctx.globalAlpha = layout.links.length > 150 ? .19 : .54;
    ctx.beginPath();
    for (let j = 0; j < tracks.length; j += 12) {
      ctx.moveTo(tracks[j], tracks[j+1]);
      for (let k = 2; k < 12; k += 2) ctx.lineTo(tracks[j+k], tracks[j+k+1]);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  });
  chips.forEach(({ lamp }, i) => {
    ctx.fillStyle = hex(tintColor(theme, layout.nodes[i].data.tint));
    const r = layout.nodes[i].data.lamp;
    ctx.fillRect(lamp.x - r, lamp.y - r, r * 2, r * 2);
  });
  ctx.restore();
}
