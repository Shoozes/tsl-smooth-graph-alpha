import type { GraphData, LayoutSnapshot, WorkerLike, Vec3 } from '../core/types.js';
import { GraphStore } from '../data/GraphStore.js';
import { LocalLayoutBridge, WorkerLayoutBridge, type LayoutBridge } from '../layout/LayoutBridge.js';

/** Coalesce drag updates. Only one operation owns transferable buffers at a time. */
export function createSolver(
  data: GraphData,
  dimensions: 2 | 3,
  workerFactory: (() => WorkerLike) | undefined,
  update: () => void,
  fail: (error: Error) => void,
  done: () => void,
  clock: { readonly paused: boolean }
) {
  const store = new GraphStore({ seed: 1337 });
  store.setData(data);
  const positions = data.nodes.map((n) => store.getNodePosition(n.id)!);
  if (dimensions === 2) for (const p of positions) p.z = 0;
  let bridge: LayoutBridge | undefined;
  let closed = false,
    pending = false,
    replace = true,
    dragging = false,
    failed = false,
    stepping = false,
    settled = false;
  let steps = 0;
  type Frame = Pick<LayoutSnapshot, 'positions' | 'settled'>;
  let deferred: Frame | undefined;
  function onError(error: Error) {
    if (closed || failed) return;
    failed = true;
    bridge?.dispose();
    fail(error);
  }
  function onSnapshot(snapshot: LayoutSnapshot) {
    if (closed || failed || dragging || replace || !stepping) return;
    if (clock.paused) {
      // The bridge reclaims transferred buffers when this callback returns.
      deferred = { positions: snapshot.positions.slice(), settled: snapshot.settled };
      return;
    }
    apply(snapshot);
  }
  function apply(snapshot: Frame) {
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i]!;
      p.x = snapshot.positions[i * 3]!;
      p.y = snapshot.positions[i * 3 + 1]!;
      p.z = snapshot.positions[i * 3 + 2]!;
    }
    settled = snapshot.settled;
  }
  async function step(limit: number) {
    if (clock.paused || pending || dragging || closed || failed || steps >= limit || settled || !positions.length) return;
    pending = true;
    try {
      const callbacks = { onSnapshot, onError };
      if (!bridge)
        bridge = workerFactory
          ? new WorkerLayoutBridge(workerFactory(), callbacks, { configuration: { dimensions } })
          : new LocalLayoutBridge({ dimensions }, callbacks);
      if (replace) {
        const input = store.createLayoutInput();
        positions.forEach(({ x, y, z }, i) => {
          input.positions[i * 3] = x;
          input.positions[i * 3 + 1] = y;
          input.positions[i * 3 + 2] = z;
        });
        replace = false;
        await bridge.replaceAsync(input);
      }
      if (closed || failed || dragging || clock.paused) return;
      if (!replace) {
        if (!deferred) {
          stepping = true;
          await bridge.step(1);
          stepping = false;
        }
        if (closed || failed || dragging) return;
        if (deferred) {
          if (clock.paused) return;
          apply(deferred);
          deferred = undefined;
        }
        if (!replace && (++steps >= limit || settled)) done();
      }
      update();
    } catch (e) {
      onError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      pending = false;
    }
  }
  return {
    positions,
    step,
    drag() {
      deferred = undefined;
      dragging = true;
    },
    release(index: number, fixed: Partial<Vec3>) {
      Object.assign(positions[index]!, fixed);
      dragging = false;
      replace = true;
      steps = 0;
      settled = false;
      update();
    },
    dispose() {
      closed = true;
      deferred = undefined;
      bridge?.dispose();
      store.release();
    }
  };
}
