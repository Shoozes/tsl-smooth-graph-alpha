# Verification

Run checks from the source root after explicit locked setup:

```sh
pnpm run typecheck
pnpm run check
```

`check` compiles the runtime and TypeScript product tests, then runs Node's
built-in test runner against the selected suites. The tests cover graph
input/patch/snapshot behavior, deterministic layout, Worker protocol/failure
handling, owned/borrowed resources, rendering adapter invariants, public exports,
camera/label math, animation clock/cancellation, and the example model/server/menu boundaries. Example/server
checks are HTTP and model tests; they do not launch a GPU browser. Documentation
checks reject missing local links.

`pnpm run test:examples` runs the bounded example/server/menu lane after building.
`node examples/headless.mjs` exercises the built package's headless entry point.
Generated test output goes under ignored `.artifacts/test-dist/`.

The Corpus position-motion regression can run without a renderer or build:
`node --test tests/browser/node-position-motion.test.mjs tests/browser/node-spawn-motion.test.mjs tests/browser/corpus-navigation.test.mjs`.
It checks immediate reduced-motion settling, cancelled frame callbacks, the
actual motion toggle and selection breathing, and existing scale/navigation behavior. These controlled
scheduler tests do not establish visual quality. Verify a mid-build switch to
reduced motion in a real browser before claiming that example qualified.
The example uses demand rendering; measure graph draw calls separately from
Three's internal clock, which can continue requesting frames while visible.

With Python Playwright and Chromium installed, run `pnpm run build:pages` followed by `python scripts/browser/verify-films.py`. This optional browser check serves the export under a path prefix and exercises all films, the React example, original routes and a simulated unavailable WebGL context.

Run [`python scripts/browser/verify-vaults.py`](../scripts/browser/verify-vaults.py) against the same export to exercise each demo’s Vault link and preset in Chromium on desktop and with touch emulation. The check selects test files through browser file pickers, inspects rendered pixels, follows links, switches dimensions and verifies recovery after invalid input. It uses a disposable folder, generated notes and graph JSON, and the checked-in sample manifest. It also opens the Three.js example in every preset, reloads its direct link, visits TSL and WebGPU topics and switches back to local data. Theme checks switch all four palettes with a method selected, verify the URL and saved palette, and check keyboard dismissal and focus return. The zoom checks cover topics, classes, methods and properties, including wheel, keyboard and two-contact pinch input, exact signatures, navigation to a base class and member URL reload. Touch emulation exercises browser input and layout. Frame rates on physical phones require a separate device run. No personal vault is required.

- Vault checks inspect the Motherboard's copper contacts and circuit board with the 3D labels hidden. They also check the flat board, an isolated record without GPU support, and a selected method through changes of scene.
- The film checks cover rapid scene changes, browser history, focus mode, paused playback, Escape from the target picker and controls at 480 × 320.
- Flowchart checks cover launch outcomes, RGB mixing, power loss and motherboard routing. They inspect composited graph pixels with HTML labels hidden, verify two TSL graph draws at both loads, orbit and reset the camera, and switch between SVG and 3D with the same selected GPU and playback step. The direct SVG route must skip the 3D runtime.
- The zoom checks count grouped, standard and detailed nodes across all four diagrams in both renderers. The motherboard must retain the chosen graphics route as the user zooms, and the unavailable WebGL test must still allow SVG routing.
- The chip checks enter the CPU, verify 4,096 graph nodes and composited pixels, toggle the first XOR output, follow a driver and open GPU gate 4096 directly. The Node tests check every gate against its truth table for all four input combinations on each chip.
- Data Flow and Bloom resize from desktop to portrait. The active example must stay visible and the inspector must release focus to its toggle when it loses its side column. A panel opened on a phone stays open as the available height changes.
- The station test checks the live JSX sample, inspects particle draws after a pause longer than a train journey, changes drag permissions during pointer capture and picks both edge stations after a narrow resize.

For a focused React check after the same build, run `python scripts/browser/verify-films.py --react webkit`. Choose `chromium`, `firefox` or `webkit` from the installed Playwright browsers. This runs the station demo and a [separate React consumer](../tests/browser/react-replacement.js) bundled in memory. It checks visible graph pixels across portrait and landscape sizes, compares paused and completed layouts, and exercises same-size data replacement, recovery after invalid input and Worker disposal. Touch and viewport emulation leave physical phone testing open.

For presentation changes, start `pnpm run showcase` and use an actual local
browser. Record browser version, viewport, renderer backend, selected route,
and synthetic fixture. Check startup, loading/failure messages, empty states,
repeated/interrupted actions, responsive layout, keyboard focus, and readable
text. Public screenshots must come from synthetic data and be inspected before
release. A passing Node test does not prove visual quality or GPU support.

For a video-inspired example, use the [video-reference workflow](VIDEO_REFERENCE_WORKFLOW.md)
to preserve source timestamps, turn observations into a temporal contract, and
compare the implementation at matching dimensions. Review reuse and token savings
need their own evidence; contact-sheet analysis alone does not establish them.

The reviewed release is the exact inventory in `PUBLIC_MANIFEST.json`. Its
fingerprint binds the ordered file table. `public-source.json` records ancestry.
Verify the assembled source, final package, browser journeys, and media before
issuing a new snapshot fingerprint.

The [comparison protocol](BENCHMARKS.md) reports short, device-specific measurements. The 1,000-node example is an inspectable demonstration.
Security scans are scoped to the reviewed source inventory.
