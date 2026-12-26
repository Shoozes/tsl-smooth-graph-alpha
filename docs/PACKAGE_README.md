# @ours/forcegraph-tsl

Deterministic graph state and layout, with an optional injected Three.js/TSL
renderer. The library is ESM TypeScript and MIT licensed.

The stage entry adds renderer-independent paths, particle timing, graph indexing and directed layouts. The optional React entry renders flat and 3D graphs using React 18.2 or 19 and Three r185. Install matching React and Three declarations for TypeScript.

```js
import { createParticleStream, sampleLink } from '@ours/forcegraph-tsl/stage'

const stream = createParticleStream({ limit: 64 })
stream.emitParticle(0, 0, 800)
stream.animate(400, (index, t) => {
  const point = sampleLink({x:0,y:0,z:0}, {x:4,y:0,z:0}, t, 0.2)
  console.log(index, point)
})
stream.clear()
```

Use a single host clock in milliseconds. The optional createGraphLayer takes an injected Three namespace, markers and indexed strokes. Its ShaderMaterial needs WebGLRenderer. The pure helpers work independently with an application's own projected overlay.

Install the reviewed local archive into a consumer:

```sh
npm install ./ours-forcegraph-tsl-0.3.0-alpha.3.tgz
```

The library declares Node `>=20.19.0`. Rendered consumers supply Three r185;
the DOM-free headless entry does not need Three or browser globals.

```js
import { createHeadlessForceGraph } from '@ours/forcegraph-tsl/headless';

const graph = createHeadlessForceGraph({
  layout: { seed: 1337, autoStart: false, dimensions: 3 }
});

try {
  graph.setData({
    nodes: [{ id: 'root' }, { id: 'child' }],
    links: [{ id: 'root-child', source: 'root', target: 'child' }]
  });
  graph.stepLayout(32);
  console.log(graph.graph.getNodePosition('child'));
} finally {
  graph.dispose();
}
```

The rendered root exports `createForceGraph3D` and `createThreePlatform`.
Inject the application's exact `three/webgpu` and `three/tsl` modules. Managed
mode owns its graph renderer; embedded mode borrows the host renderer, scene,
and camera. The host keeps camera controls, labels, post-processing, storage,
and application policy.

Public subpaths are `./headless`, `./core`, `./three`, `./layout`, `./labels`,
`./camera`, and `./worker`, plus the rendered root entry. The runtime package
contains ESM output, declarations, source maps and their TypeScript sources,
[LICENSE](LICENSE), and [third-party notices](THIRD_PARTY_NOTICES.md).

The source snapshot includes the interactive examples, standalone app menu,
and contributor tests. This archive is the library distribution. It is an
alpha with explicit ownership and seeded layout contracts; browser/GPU results
are scoped to the actual tested consumer and backend.
