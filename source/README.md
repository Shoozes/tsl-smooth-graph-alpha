# Source map

- `core/` — public contracts, error codes, events, and `GraphController`.
- `data/` — immutable-input normalization plus typed-array graph storage.
- `layout/` — deterministic fixed-step solver, Barnes–Hut charge force, and
  local/worker bridges.
- `platform/three/` — application-owned Three/TSL platform and managed or
  embedded host ownership.
- `render/` — shared instanced node and link layers; no default object or
  material per graph element.
- `interaction/` — optional DOM pointer adapter that emits graph IDs only.
- `labels/` — deterministic screen-space visibility planner with no Three,
  glyph, texture, or DOM ownership.
- `camera/` — pure perspective frame/focus and typed direct/arc tween sampling;
  host cameras, controls, scheduling, and cancellation remain untouched.
- `worker/` — separate worker entry and protocol surface.
- [stage/](stage/index.ts) — graph indexing, ranked layouts, link sampling,
  particles and an optional WebGL layer using the caller's Three namespace.
- [react/](react/index.ts) — optional 2D and 3D views with a
  [solver](react/solver.ts) and [playback clock](react/playback.ts).

The main renderer uses the injected platform. The React entry imports its
optional Three peer directly. Keep `core/`, `data/` and `layout/` free of
runtime Three imports.
