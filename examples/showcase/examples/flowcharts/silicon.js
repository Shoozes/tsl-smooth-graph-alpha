// An illustrative combinational circuit, with a topologically ordered gate list.
// These structures are teaching examples and do not describe commercial chips.
const profiles = {
  ram:   { title: 'Memory array', bank: 'Memory bank', cell: 'Word', stages: ['NAND NOR XOR NOT', 'AND XOR XNOR OR', 'NOR NAND AND XOR', 'OR XNOR NAND AND'] },
  nvme:  { title: 'Storage controller', bank: 'Channel', cell: 'Page', stages: ['XOR NAND OR AND', 'NOR XNOR AND NOT', 'XOR OR NAND NOR', 'AND XOR OR XNOR'] },
  cpu:   { title: 'Processor core', bank: 'Core block', cell: 'ALU slice', stages: ['XOR AND NOT NAND', 'AND XOR OR NOR', 'XNOR NAND XOR AND', 'OR NOR XNOR XOR'] },
  gpu:   { title: 'Graphics processor', bank: 'Compute bank', cell: 'Shader', stages: ['AND XOR NAND OR', 'XOR NOR AND XNOR', 'OR XNOR XOR NAND', 'NAND AND NOT XOR'] },
  igpu:  { title: 'Integrated graphics', bank: 'Render block', cell: 'Lane', stages: ['NOR XOR AND NOT', 'OR XNOR NAND AND', 'XOR AND NOR OR', 'XNOR NAND OR XOR'] },
  mux:   { title: 'Display multiplexer', bank: 'Route bank', cell: 'Switch', stages: ['NOT NAND AND OR', 'AND NOR XOR NAND', 'OR NAND XNOR AND', 'NOR XOR AND OR'] },
  panel: { title: 'Panel controller', bank: 'Timing block', cell: 'Pixel lane', stages: ['XOR OR NOR NOT', 'XNOR AND XOR NAND', 'AND NOR OR XOR', 'OR NAND XNOR AND'] },
  hdmi:  { title: 'HDMI transmitter', bank: 'Signal lane', cell: 'Encoder', stages: ['XOR NAND XNOR OR', 'NOR XOR AND NOT', 'XNOR OR NAND XOR', 'AND XNOR NOR XOR'] }
};

const logic = {
  AND: (a, b) => a & b,
  OR: (a, b) => a | b,
  XOR: (a, b) => a ^ b,
  NOT: a => 1 ^ a,
  NAND: (a, b) => 1 ^ (a & b),
  NOR: (a, b) => 1 ^ (a | b),
  XNOR: (a, b) => 1 ^ (a ^ b)
};
const number = n => String(n + 1).padStart(2, '0');

export function createSilicon(chip) {
  if (!Object.hasOwn(profiles, chip)) throw new RangeError('Unknown chip: ' + chip);
  const profile = profiles[chip];
  const stages = profile.stages.map(stage => stage.split(' '));
  const banks = Array.from({ length: 16 }, (_, i) => profile.bank + ' ' + number(i));
  const cells = Array.from({ length: 256 }, (_, i) => profile.cell + ' ' + number(i % 16));
  const gates = [];
  for (let bank = 0; bank < 16; bank++) {
    for (let cell = 0; cell < 16; cell++) {
      const base = bank * 256 + cell * 16;
      for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
          // Each column feeds the next. Cell outputs feed the next cell, and
          // each bank also receives signals from the preceding bank.
          const lane = (row + 1 + (bank + cell) % 3) % 4;
          const a = column ? base + (column - 1) * 4 + row
            : row === 0 ? -1 : cell ? base - 16 + 12 + row : bank ? bank * 256 - 4 + row : -1;
          const b = column ? base + (column - 1) * 4 + lane
            : row === 1 && bank ? (bank - 1) * 256 + 255 - row : -2;
          const type = stages[column][(row + (bank + cell) % 4) % 4];
          gates.push({ type, a, b: type === 'NOT' ? null : b });
        }
      }
    }
  }
  const values = new Uint8Array(gates.length);
  function evaluate(a, b) {
    if ((a !== 0 && a !== 1) || (b !== 0 && b !== 1)) throw new RangeError('Inputs must be bits');
    const read = i => i === -1 ? a : i === -2 ? b : values[i];
    for (let i = 0; i < gates.length; i++) {
      const gate = gates[i];
      values[i] = logic[gate.type](read(gate.a), gate.b === null ? 0 : read(gate.b));
    }
    return values;
  }
  evaluate(1, 0);
  return { title: profile.title, banks, cells, gates, values, evaluate };
}
