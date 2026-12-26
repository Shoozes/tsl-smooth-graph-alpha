export const width = 960,
  height = 540,
  origin = { x: 0, y: 0, z: 0 };
export const canvas = () => document.body.appendChild(document.createElement('canvas'));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())));
function pct(values, p) {
  return +values.sort((a, b) => a - b)[Math.ceil(p * values.length) - 1].toFixed(2);
}
export async function run(setup) {
  try {
    const params = new URLSearchParams(location.search),
      n = Number(params.get('n')),
      live = params.has('live');
    if (![1000, 10000, 50000].includes(n)) throw Error('Unknown fixture');
    let seed = 1337,
      draws = 0;
    const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const nodes = Array.from({ length: n }, (_, id) => ({
      id,
      x: rng() * 160 - 80,
      y: rng() * 100 - 50,
      z: rng() * 60 - 30
    }));
    const links = Array.from({ length: 3 * n }, (_, id) => ({
      id,
      source: id % n,
      target: (id + 1 + Math.floor(rng() * (n - 1))) % n
    }));
    const proto = WebGL2RenderingContext.prototype;
    for (const name of ['drawElements', 'drawArrays', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const original = proto[name];
      proto[name] = function (...args) {
        draws++;
        return original.apply(this, args);
      };
    }
    const start = performance.now();
    const step = await setup(nodes, links, live);
    const times = [],
      calls = [],
      input = [];
    let last = await frame(),
      first;
    const length = n === 50000 ? 36 : 72;
    for (let i = 0; i < length + 10; i++) {
      draws = 0;
      const angle = 0.4 * Math.sin(i * 0.058);
      const eventStart = performance.now();
      if (i % 3 === 0)
        document
          .querySelector('canvas')
          .dispatchEvent(
            new PointerEvent('pointermove', {
              clientX: 360 + i * 3,
              clientY: 245,
              bubbles: true,
              pointerType: 'mouse'
            })
          );
      await step({ x: 195 * Math.sin(angle), y: 0, z: 195 * Math.cos(angle) });
      const now = await frame();
      if (!first && draws > 0) first = now - start;
      if (i >= 10) {
        times.push(now - last);
        calls.push(draws);
        if (i % 3 === 0) input.push(now - eventStart);
      }
      last = now;
    }
    if (!first || !pct(calls, 0.5)) throw Error('No graph draws observed');
    window.result = {
      n,
      live,
      frames: length,
      firstMs: Math.round(first),
      p50: pct(times, 0.5),
      p95: pct(times, 0.95),
      pointerToRafP95: pct(input, 0.95),
      calls: pct(calls, 0.5),
      heapMiB: Math.round(performance.memory.usedJSHeapSize / 1048576)
    };
  } catch (error) {
    window.result = { error: String(error) };
  }
}
