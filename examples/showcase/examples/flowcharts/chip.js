// Package coordinates are in board space. Both the authored flowchart and
// arbitrary Vault layouts stamp the same contacts, passives and die stack.
export function chipPackage(add, x, y, width, height, scale, vertical, tint = 0xffffff) {
  const gold = 0xd49b55, dark = 0x151c26;
  const top = 21 * scale;
  add(x, y, -4, width + 28 * scale, height + 28 * scale, 1, 0x245356);
  add(x, y, -2, width + 23 * scale, height + 23 * scale, 2, 0x102229);
  for (const sign of [-1, 1]) {
    for (let i = -6; i <= 6; i++) {
      add(x + sign * width/2, y + i * height/15, 0, 23 * scale, 3 * scale, 6, gold);
      add(x + i * width/15, y + sign * height/2, 0, 3 * scale, 23 * scale, 6, gold);
    }
    // Banks of surface-mount capacitors just outside the bus lanes.
    for (let i = -2; i <= 2; i++) {
      const u = vertical ? x + sign * (width/2 + 16) : x + i * 17;
      const v = vertical ? y + i * 10 : y + sign * (height/2 + 26);
      add(u, v, -2, 11 * scale, 6 * scale, 5, 0xb6b6ae);
      add(u, v, 0, 7 * scale, 7 * scale, 6, 0x302833);
    }
  }
  add(x, y, top/2, width, height, top, dark);
  add(x, y, top, width - 5, height - 5, 2, 0x455166);
  add(x, y, top + 2, width - 9, height - 9, 3, 0x222b3a);
  add(x, y, top + 4, width * .8, height * .74, 2, 0x101521);
  const strip = add(x, y + height * .33, top + 6, width * .63, 2, 1, tint);
  add(x - width * .34, y - height * .31, top + 6, 4, 4, 2, gold);
  return strip;
}
