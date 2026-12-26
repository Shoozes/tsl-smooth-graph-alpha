# ForceGraph TSL performance notes

At 50,000 nodes and 150,000 straight links the new stage used two WebGL draws and had a median frame interval of **16.7 ms** in the fixed-position camera sweep. With a live 3D solver step every frame, its median was **221.4 ms**. For large interactive views, start from stored coordinates or move the layout off the UI thread.

These are short local measurements from one workstation. They measure a specific view and implementation. They do not predict performance on another GPU or on a phone.

## Camera sweep with fixed positions

| Nodes | Path | First draw ms | Median ms | p95 ms | Pointer p95 ms | GL calls | Heap MiB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1k | Original managed | 276 | 16.7 | 16.9 | 16.8 | 3 | 12 |
| 1k | Optimized managed | 286 | 16.7 | 17 | 17 | 3 | 12 |
| 1k | Stage | 253 | 16.7 | 16.8 | 16.8 | 2 | 6 |
| 1k | React Force Graph | 110 | 16.1 | 25.4 | 29.1 | 4000 | 24 |
| 10k | Original managed | 167 | 16.7 | 17 | 17 | 3 | 32 |
| 10k | Optimized managed | 157 | 16.7 | 17 | 17 | 3 | 33 |
| 10k | Stage | 38 | 16.7 | 17 | 16.7 | 2 | 10 |
| 10k | React Force Graph | 866 | 152.3 | 208.2 | 200.1 | 40000 | 187 |
| 50k | Original managed | 515 | 16.6 | 17.1 | 16.8 | 3 | 112 |
| 50k | Optimized managed | 365 | 16.7 | 17 | 16.7 | 3 | 134 |
| 50k | Stage | 122 | 16.7 | 17 | 16.9 | 2 | 29 |
| 50k | React Force Graph | 4524 | 734.4 | 772.3 | 761.2 | 200000 | 785 |

## Camera sweep with live simulation

| Nodes | Path | First draw ms | Median ms | p95 ms | Pointer p95 ms | GL calls | Heap MiB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1k | Original managed | 1664 | 16.7 | 21 | 21 | 3 | 52 |
| 1k | Optimized managed | 132 | 16.7 | 16.9 | 16.8 | 3 | 17 |
| 1k | Stage | 46 | 16.7 | 16.9 | 16.9 | 2 | 9 |
| 1k | React Force Graph | 93 | 16.6 | 19.9 | 18.1 | 2119 | 34 |
| 10k | Original managed | 382 | 345 | 414.9 | 423.2 | 3 | 144 |
| 10k | Optimized managed | 228 | 29.6 | 38.4 | 38 | 3 | 40 |
| 10k | Stage | 123 | 31.5 | 43.7 | 44.3 | 2 | 42 |
| 10k | React Force Graph | 836 | 220.5 | 242.6 | 233.9 | 14334 | 141 |
| 50k | Original managed | Timeout | — | — | — | — | — |
| 50k | Optimized managed | 636 | 227.3 | 269.3 | 255.4 | 3 | 217 |
| 50k | Stage | 569 | 221.4 | 261.5 | 261.5 | 2 | 145 |
| 50k | React Force Graph | 4155 | 370.7 | 494.4 | 407 | 72732 | 775 |

The managed renderer's median at 10k live fell from 345 to 29.6 ms. The managed path was slightly faster than the new layer at that size. All three 50k live runs that completed exceeded a 16.7 ms frame budget. Even at 1k, frame intervals occasionally exceeded it. The original 50k live run exceeded the 90-second cutoff, as did the prototype stage before optimizing the shared solver.

## What was measured

- Windows, Chromium 145.0.7632.6, NVIDIA GeForce RTX 4090 via ANGLE D3D11, WebGL2, 960 × 540 CSS pixels at pixel ratio 1. Three 0.185.0. React 19.2.4 and react-force-graph-3d 1.30.0 for the comparison. A fresh page per case shared the browser and GPU process. No network assets.
- Original managed uses the snapshot renderer and solver before the optimization. Optimized managed uses the same renderer and the packed Barnes–Hut traversal. Stage uses the new WebGL2 graph layer directly with the headless solver. React Force Graph uses its public React component. The new React wrapper was tested separately. This does not isolate React overhead.
- Identical deterministic starting positions and directed endpoints with seed 1337. Each node supplies three links. The camera sweeps an arc each frame. The upstream implementation draws spheres and line primitives. The stage uses screen-facing markers and instanced strips. The managed path uses TSL. The images, materials, camera projections and solver algorithms differ. Live simulations diverge, affecting culling and visible geometry. Fixed results best isolate the rendering workload.
- First draw is elapsed time from setup through the first animation callback that observed a GL draw. It excludes download, module parsing and fixture generation and is a proxy for readiness. It is sensitive to shader caching and run order. It does not measure time to a completed user action.
- Discard ten frames and sample 72 intervals at 1k and 10k, 36 at 50k. Median and p95 are nearest-rank requestAnimationFrame intervals in milliseconds. Every third frame dispatches a synthetic pointer move. Pointer p95 measures dispatch through the next animation callback, including the simulation and camera update. It does not measure hardware input latency or display scanout.
- GL calls count WebGL2 draw methods across the frame including supporting passes. The original managed scale example reports two graph draws separately. Heap is a single Chromium JavaScript heap sample, excluding GPU memory. Collection timing affects comparisons.
- The baseline and upstream ran before the solver change. The two candidate paths ran together after the change. The initial baseline page logged a missing favicon. The benchmark fixture now uses an inline favicon. No runtime exceptions occurred in the completed candidate cases.

## Repeat locally

Use a checkout with the locked development tools, Python Playwright, its Chromium browser and a working WebGL2 device. The reference library installs into a separate ignored folder. The shipping library and gallery have no dependency on it.

```sh
pnpm run build
npm install --prefix .artifacts/compare --ignore-scripts --no-audit --no-fund --save-exact react-force-graph-3d@1.30.0 react@19.2.4 react-dom@19.2.4 three@0.185.0
node scripts/bench/build.mjs
python scripts/bench/run.py
```

Use `--variants stage --modes fixed --sizes 10000` for a focused run. The runner uses the name `original` for the managed path in the current build. On alpha.2 that includes the new solver. The historical pre-change timings require the original alpha.1 engine. The harness serves only generated comparison assets over loopback and closes the browser and server on exit.

## Solver correctness

The solver stores cells in traversal order and skips whole accepted subtrees. It preserves summation order, the opening decision near the numerical boundary, fixed axes and the bounded collocated-node rule. A separate Node comparison against the original compiled engine matched complete layout snapshots, including velocities, after 24 steps at 1k and six steps at 10k in both 2D and 3D.
