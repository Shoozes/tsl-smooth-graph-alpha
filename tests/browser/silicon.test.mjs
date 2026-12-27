import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSilicon } from '../../examples/showcase/examples/flowcharts/silicon.js';

const chips = ['ram', 'nvme', 'cpu', 'gpu', 'igpu', 'mux', 'panel', 'hdmi'];
const truth = {
  AND: [0, 0, 0, 1], OR: [0, 1, 1, 1], XOR: [0, 1, 1, 0],
  NOT: [1, 1, 0, 0], NAND: [1, 1, 1, 0], NOR: [1, 0, 0, 0], XNOR: [1, 0, 0, 1]
};

test('every chip has 16 banks, 256 cells and 4096 ordered gates', () => {
  const signatures = new Set();
  for (const chip of chips) {
    const { title, banks, cells, gates, values } = createSilicon(chip);
    assert.ok(title);
    assert.equal(new Set(banks).size, 16);
    assert.equal(banks.length, 16);
    assert.equal(cells.length, 256);
    assert.ok(cells.every(name => typeof name === 'string' && name.length));
    assert.equal(gates.length, 4096);
    assert.ok(values instanceof Uint8Array);
    assert.equal(values.length, 4096);
    assert.deepEqual([...new Set(gates.map(g => g.type))].sort(), Object.keys(truth).sort());
    let crossCell = 0, crossBank = 0;
    for (const [i, gate] of gates.entries()) {
      for (const input of [gate.a, gate.b]) {
        if (input === null) continue;
        assert.ok(Number.isInteger(input) && input >= -2 && input < i, chip + ' gate ' + i);
        if (input >= 0 && Math.floor(input / 16) !== Math.floor(i / 16)) crossCell++;
        if (input >= 0 && Math.floor(input / 256) !== Math.floor(i / 256)) crossBank++;
      }
      assert.equal(gate.b === null, gate.type === 'NOT');
    }
    assert.ok(crossCell > 100 && crossBank > 0, chip);
    signatures.add(gates.map(g => g.type).join(','));
  }
  assert.equal(signatures.size, chips.length);
  assert.throws(() => createSilicon('unknown'), RangeError);
});

test('every gate follows its truth table for all four input states', () => {
  for (const chip of chips) {
    const model = createSilicon(chip);
    const { gates, values } = model;
    const states = [];
    for (let a = 0; a <= 1; a++) for (let b = 0; b <= 1; b++) {
      assert.equal(model.evaluate(a, b), values);
      const read = i => i === -1 ? a : i === -2 ? b : values[i];
      for (const [i, gate] of gates.entries()) {
        const left = read(gate.a), right = gate.b === null ? 0 : read(gate.b);
        assert.equal(values[i], truth[gate.type][2 * left + right], chip + ' gate ' + i);
      }
      states.push(values.slice());
    }
    const changing = states[0].reduce((n, bit, i) => n + Number(states.some(s => s[i] !== bit)), 0);
    assert.ok(changing > 1000, chip + ' has too few responsive gates');
    assert.deepEqual(model.evaluate(1, 0), states[2]);
    assert.deepEqual(createSilicon(chip).values, states[2]);
    assert.throws(() => model.evaluate(2, 0), RangeError);
    assert.throws(() => model.evaluate(0, null), RangeError);
  }
});
