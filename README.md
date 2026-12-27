# ForceGraph TSL

[Watch the eight interactive films](https://shoozes.github.io/tsl-smooth-graph-alpha/) · [React migration](docs/MIGRATION.md) · [Measured performance](docs/BENCHMARKS.md) · [Launch materials](docs/LAUNCH.md)

![Night Shift, with two express tracks arching over the closed Central bridge](examples/showcase/films/stills/poster.webp)

Run `pnpm run showcase` after the locked install below and open the **ForceGraph films** URL. The interactive examples require HTTP. Pick a crossing, drag the view, or scrub the timeline. Switch scenes with the filmstrip or **Films**. Press **F** for focus mode, **Space** on the scene to play or pause, and **Esc** to return. **Info** has keyboard selection and performance details.

Deterministic graph layout and batched Three.js rendering for applications that
own their scene. The package is `@ours/forcegraph-tsl`; this source snapshot is
an MIT-licensed alpha.

- Use optional [React components](source/react/index.ts) with immutable data and familiar graph events.
- Render curves, parallel paths, loops, arrows and one-shot particles with the stage layer.
- Run graph state, patches, snapshots, and seeded 2D/3D layout in Node without a DOM or Three dependency.
- Inject the application's exact Three.js and TSL modules for a managed canvas or an existing scene.
- Render shared node/link layers, with selection, dragging, metallic surfaces, and directional flow.
- Keep camera controls, labels, post-processing, storage, and application policy with the host.

[Explore the showcase](examples/showcase/) · [Open a vault](#explore-your-own-vault) · [Corpus Atlas](examples/corpus/) · [API and ownership](docs/API.md)

![ForceGraph TSL showcase with the synthetic community fixture](examples/showcase/media/showcase-overview.png)

## Run the examples

Use Node.js 22.13 or newer and the pinned `pnpm` version in
[package.json](package.json). The package runtime declares Node `>=20.19.0`;
the contributor tools have their own Node requirements.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run showcase
```

Open the localhost URLs printed by the server. Ctrl+C stops it. Dependency
installation is a separate, explicit step; running a demo never installs packages.

For the app menu on Windows, run `scripts/app.ps1` in Windows PowerShell 5.1
or PowerShell 7. `node run.mjs` and `run.cmd` are convenience entry points.
The menu offers setup, showcase, headless example, build, and checks. Commands
can also be selected directly:

```sh
node run.mjs --task run
node run.mjs --task test
node run.mjs --task setup --dry-run
```

PowerShell also accepts `./scripts/app.ps1 -Task run` and
`./scripts/app.ps1 -Task test`. Stable task IDs such as `forcegraph.check`
work alongside the short aliases. The menu checks for the pinned pnpm version
and fails if it is missing; it never provisions that toolchain. `PROJECT_PNPM`
can point to an already installed `pnpm.cjs` when needed.

The single portable command registry lives in [project.tasks.json](project.tasks.json).
The menu dispatches those product commands. `--dry-run` prints the selected
commands without executing them.

## Try the headless API

After building, `node examples/headless.mjs` runs a complete Node example:

```js
import { createHeadlessForceGraph } from '@ours/forcegraph-tsl/headless';

const graph = createHeadlessForceGraph({
  layout: { seed: 1337, autoStart: false, dimensions: 3 }
});

graph.setData({
  nodes: [{ id: 'root' }, { id: 'child' }],
  links: [{ id: 'root-child', source: 'root', target: 'child' }]
});
graph.stepLayout(32);
console.log(graph.graph.getNodePosition('child'));
graph.dispose();
```

The headless declaration graph uses `ES2022` without DOM, browser Worker, or
Three types. `./labels` and `./camera` are also independent pure planners.

## Add a managed canvas

Install Three r185 in the consumer. The rendered entry points use an optional
`three` peer; the headless entry does not need it. With a canvas in your page:

```js
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { createForceGraph3D, createThreePlatform } from '@ours/forcegraph-tsl';

const canvas = document.querySelector('canvas');
if (!canvas) throw new Error('Add a canvas to the page.');

const graph = await createForceGraph3D({
  platform: createThreePlatform({ THREE, TSL }),
  host: { mode: 'managed', canvas },
  layout: { backend: 'worker', seed: 1337 },
  renderer: { backend: 'auto', frameLoop: 'demand' }
});

await graph.setDataAsync({
  nodes: [{ id: 'root' }, { id: 'child' }],
  links: [{ id: 'root-child', source: 'root', target: 'child' }]
});

// Call graph.dispose() when the canvas is removed.
```

For an existing renderer/scene/camera, use the embedded recipe in
[API.md](docs/API.md). Embedded resources remain borrowed.

## Public examples

The [gallery](examples/showcase/) demonstrates basic layout, communities,
immutable expansion, materials, flow, camera travel, a 1,000-node scene,
host-owned Bloom, pin/release behavior, and Worker-backed dynamic patches.

Choose [Flowcharts](examples/showcase/examples/flowcharts/index.html) in the film menu. Route a video frame through a motherboard, clear a launch, mix RGB light or test a city's backup power. Tap a chip or switch to change the route. Use the arrow keys to trace the signal step by step.

Try [Motherboard in 3D](https://shoozes.github.io/tsl-smooth-graph-alpha/showcase/examples/flowcharts/index.html#board) or [the grouped 2D view](https://shoozes.github.io/tsl-smooth-graph-alpha/showcase/examples/flowcharts/index.html?view=2d&zoom=overview#board). Scroll, pinch or use **−** and **+** over a diagram. Zoom out to group connected steps, tap a numbered group to open it, or zoom in to reveal individual operations such as GPU queues and display links. Drag to pan at high magnification. Press **0** to return to the standard view.

In **3D**, tap a motherboard chip to explore its simulated circuitry. Tap an inactive GPU to switch routes, then tap it again to go inside. Select a bank and a cell, or keep zooming until the logic symbols appear. Each of the eight chip models has 16 banks × 16 cells × 16 gates. Toggle **A** and **B** to recompute all 4,096 outputs. Select a gate to highlight its input wires and follow a numbered input back to its source. **Esc** goes up one level. **Board** returns to your previous view. These are illustrative circuits, independent of any commercial chip design.

Drag to orbit and choose **10k nodes** on the board to increase the number of samples along the paths from 1,000 total nodes to 10,000. The viewer reports the backend and frame rate on your device. These fixed layouts exercise graph rendering, with two graph draws plus separate scene details. They don't measure force simulation throughput. Switch to **2D** for a simple SVG view that keeps your choices and playback position.

[Search scan](examples/showcase/examples/search-scan/README.md) adds a reusable
clustered search replay: deterministic seeking, travelling scanner filaments,
progressive labels, and camera handoffs, with an explicit Canvas fallback.
[The video-reference workflow](docs/VIDEO_REFERENCE_WORKFLOW.md) records the
contact-sheet, timestamp, reconstruction, and verification lessons behind it.
[Corpus Atlas](examples/corpus/) explores a checked-in synthetic metadata
manifest through search, focus, and camera replay. Both examples retain the
Vector Relay presentation.

## Switch themes

Open the three-color button in the graph playground, the examples from Basic through Dynamic, or any Vault view. Pick **Aurora**, **Ember**, **Iris** or **Daylight**. A switch keeps the camera and selection in place. The **Warm theme** shortcut toggles Ember and Aurora. Bloom keeps a dark graph background so the glow remains visible.

The browser remembers the palette name when storage is available. The URL also records your choice, so you can open a link with `?theme=daylight` or add `&theme=iris` to the Three.js example. A link takes precedence over a saved preference. Local file contents stay in the browser.

## Explore your own vault

**[Try the Three.js documentation vault](https://shoozes.github.io/tsl-smooth-graph-alpha/showcase/vault/index.html?example=three)** without choosing files. Scroll, pinch or use **−** and **+** to change levels. Drag to orbit in 3D. Use **Fit** to recenter and **Escape** on the graph to go up one level.

- **Topics** groups 921 pages into 55 topics. Select a topic to open its pages.
- **Map** shows the documentation in the current demo preset. Start at Mesh, follow a reference or switch views.
- **Classes** isolates one topic. Select a class to see its declared members.
- **Members** distinguishes methods and properties by color. The legend follows the selected theme. Select one to read its signature. Follow the base class to explore inherited behavior.

Try searching for `Mesh.raycast` or `Object3D.position` from any level. Copy the URL to reopen a member. **View on GitHub** opens the original page at the pinned revision.

Run `pnpm run showcase` and open the **Vault** URL, or choose **Vault** in
any demo. Pick a folder, select Markdown notes, or load graph JSON. Use the
view menu to explore the same import across all 26 presets. Search for a file
or tag, select a connection to follow it, and choose **Focus** to zoom in.
**Original demo** returns to the scripted scene and releases the import.
For example, Motherboard draws your records as chips and traces their links.
The gate simulator stays in the original demo.

- **Folders** show the directory tree and file metadata. Only Markdown file
  bodies are read. Dot-prefixed paths and common private filenames are skipped.
- **Markdown** resolves Obsidian wikilinks, aliases in links, local Markdown
  links, inline tags and frontmatter tags. Choose a folder to keep relative
  paths. Missing and ambiguous targets appear in the import notices.
- **Graph JSON** accepts string or integer node IDs and matching link endpoints.
  A [Corpus Atlas manifest](examples/corpus/sample-manifest.json) also works.

```json
{
  "name": "Reading list",
  "nodes": [{"id": 1, "name": "Notes", "group": "Writing"}, {"id": 2, "name": "Sources"}],
  "links": [{"source": 1, "target": 2, "kind": "cites"}]
}
```

The [Vault viewer](examples/showcase/vault/) processes files in the browser.
It does not upload or save them. **Clear**, refresh or leave to discard the
graph. Choose only the files you want to explore. The limits are 20,000
selected files, 20,000 nodes including folders and tags, 60,000 links, 1 MiB
per note and 32 MiB of Markdown or JSON in total. On devices without a folder
picker, use **Choose notes** or **Load graph JSON**.

## Static showcase

`pnpm run build:pages` produces a self-contained static demo artifact using
the installed Three version. [Deployment](docs/DEPLOYMENT.md) covers local
preview, GitHub Pages setup, project-subpath routing, and backend limitations.

The graph is a reusable math/layout/rendering library. Retrieval, language
contracts, document ingestion, and knowledge-exploration application behavior
belong to the separate RAG Method project.

## Build, test, and package

```sh
pnpm run typecheck
pnpm run check
npm run pack:release -- --output ../forcegraph-package
```

Install the resulting `.tgz` in a consumer with npm or pnpm. The package
contains ESM output, declarations, source maps and their TypeScript sources,
the project license, and dependency notices. `pack:release` requires a current
reviewed `PUBLIC_MANIFEST.json`, stages the actual npm file inventory, replaces
only the staged README with the consumer guide, and writes a fingerprint-bound
archive receipt beside the output. Run `pnpm run build` first. Output stays
outside the source tree and existing archives are preserved. Registry
publication remains a separate release action.

Verify the actual archive from an isolated consumer:

```sh
pnpm run verify:package -- ../forcegraph-package/ours-forcegraph-tsl-0.3.0-alpha.3.tgz
```

See [package exports and publication](docs/PACKAGE_EXPORTS.md) for the ten
entry points, consumer checks, and the remaining registry setup.

The checks cover public API ownership and bounded Node example and server tests.
For the [station demo](examples/react/stations.js), run the
[browser checks](scripts/browser/verify-films.py) described in
[verification](docs/VERIFICATION.md). The source fingerprint and exact inventory
are recorded in `PUBLIC_MANIFEST.json` for the reviewed snapshot.

See [CONTRIBUTING.md](CONTRIBUTING.md), [architecture](docs/ARCHITECTURE.md), and
[third-party notices](THIRD_PARTY_NOTICES.md). Redistribution follows
[LICENSE](LICENSE).
