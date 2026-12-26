/** Bounded one-shot events in the host's millisecond clock. No renderer, timers or RAF. */
export function createParticleStream({ limit = 512 }: { limit?: number } = {}) {
  if (!Number.isInteger(limit) || limit < 0 || limit > 65536)
    throw new RangeError('Particle limit must be an integer from 0 to 65536.');
  const events: { index: number; start: number; duration: number; color: number; radius: number }[] = [];
  function emitParticle(index: number, start: number, duration = 800, color = 0xffffff, radius = 4) {
    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      !(duration > 0) ||
      !Number.isFinite(start) ||
      !Number.isFinite(start + duration) ||
      !Number.isInteger(color) ||
      color < 0 ||
      color > 0xffffff ||
      !(radius > 0) ||
      !Number.isFinite(radius) ||
      events.length >= limit
    )
      return false;
    events.push({ index, start, duration, color, radius });
    return true;
  }
  let visiting = false;
  let cancelled = false;
  function animate(now: number, visit: (index: number, t: number, color: number, radius: number) => void) {
    if (!Number.isFinite(now)) throw new RangeError('Animation time must be finite.');
    if (visiting) throw new Error('Particle stream is already sampling.');
    let keep = 0;
    for (const event of events) if (now < event.start + event.duration) events[keep++] = event;
    events.length = keep;
    visiting = true;
    cancelled = false;
    try {
      // A visitor can clear and refill the queue. New events belong to the next sample.
      for (let i = 0; i < keep && !cancelled; i++) {
        const e = events[i]!;
        if (now >= e.start) visit(e.index, (now - e.start) / e.duration, e.color, e.radius);
      }
    } finally {
      visiting = false;
    }
    return events.length;
  }
  function clear() {
    if (visiting) cancelled = true;
    events.length = 0;
  }
  return { emitParticle, animate, clear };
}
