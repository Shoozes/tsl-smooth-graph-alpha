# Move a React graph to ForceGraph TSL

Open the [station example](../examples/react/stations.js) with `pnpm run showcase` and follow the React guide link in Films. Use the same seven stations in 2D and 3D. Select a route to send a train, move a station, then switch between fixed coordinates, the local solver and a Worker.

## Start with one view

Use the local alpha.3 archive with React 18.2 or 19 and Three 0.185.0. The TypeScript example uses the matching React and Three declarations. Leave existing React installations in place. This ESM package keeps those libraries as optional peers.

```sh
npm install ./ours-forcegraph-tsl-0.3.0-alpha.3.tgz three@0.185.0
npm install -D @types/three@0.185.0
```

Replace the default import from `react-force-graph-3d` with a named import. For a flat view, choose `ForceGraph2D`. Both use WebGL2. Server rendering emits the container and canvas. The client mounts the graphics context.

```tsx
import { useRef } from 'react'
import { ForceGraph3D, type ForceGraphHandle } from '@ours/forcegraph-tsl/react'

const network = {
  nodes: [{ id: 1, name: 'Pier' }, { id: 2, name: 'Park' }],
  links: [{ id: 'local', source: 1, target: 2 }]
}

export function Route() {
  const ref = useRef<ForceGraphHandle<typeof network.links[number]>>(null)
  return <ForceGraph3D ref={ref} graphData={network} nodeLabel="name"
    nodeColor={() => '#ffb776'} linkCurvature={0.22}
    linkDirectionalArrowLength={9}
    onNodeClick={node => ref.current?.focus(node.id)}
    onLinkClick={link => ref.current?.emitParticle(link)} />
}
```

Keep the network reference stable until the topology changes. Supply a new graphData object to replace the graph. We preserve surviving positions by ID unless you supply new coordinates. A topology change resets the camera fit, outstanding pulses and layout run. Callbacks receive the original application records. Read the second drag callback argument for the current coordinates. Changing `enableNodeDrag` affects the next gesture. A drag already in progress still releases its node when the pointer is released or cancelled.

`pauseAnimation()` freezes the layout and the particle clock. You can resize, pan or call `zoomToFit()` while paused. Call `emitParticle()` to queue a train, then `resumeAnimation()` to see its full trip. A Worker step that finishes during a pause is held until resume.

Keep the component mounted when changing `graphData`, `cooldownTicks` or `workerFactory`. The view keeps its canvas, renderer and paused state. It retires the old solver and its Worker, clears pending particles and fits the new graph. A paused view starts the new solver on resume. Changing between `ForceGraph2D` and `ForceGraph3D` mounts a fresh view and starts a new clock.

## Compatibility map

| Existing workflow | How to migrate |
| --- | --- |
| IDs and endpoints | nodeId, linkId, linkSource and linkTarget accept a field name or function. Endpoint values can be IDs or node objects. Numeric 0 and string '0' remain distinct. Unique edges can omit IDs. Parallel edges need explicit IDs for identity across reorders. |
| Positions | x/y/z initialize the layout. fx/fy/fz pin axes. cooldownTicks={0} keeps the initial arrangement. |
| Node styling | nodeColor, nodeVal and nodeShape accept constants or functions. Use nodeColor={n => n.hue} to read a field. Shapes include circle, ring, hex, square and diamond. nodeRelSize is a CSS pixel radius. |
| Link styling | linkColor, linkWidth, linkOpacity, linkCurvature and linkDirectionalArrowLength. Widths and arrow lengths are CSS pixels. Automatic parallel lanes are replaced by explicit curvature. Self-links get a loop. |
| Directional particles | ref.current.emitParticle(link) or pass a link ID. Use the stage stream for custom timing and the managed renderer's link flow for a continuous effect. |
| Hierarchy | dagMode accepts td, bu, lr, rl, radialin and radialout. dagLevelDistance controls spacing. Cycles give an ordered ID path. Supply onDagError to use force layout instead of displaying an error. |
| Events | onNodeClick, onLinkClick, onBackgroundClick, onNodeHover, onLinkHover, onNodeDrag and onNodeDragEnd. Hover clears with null. |
| View | Drag empty space to pan in 2D or orbit in 3D. Wheel zooms. The ref exposes focus(id), zoomToFit(), pauseAnimation() and resumeAnimation(). Use host camera tools for path tweens. |
| Large live layouts | Pass a stable workerFactory that returns a fresh module Worker, for example createForceGraphLayoutWorker from the worker entry with a compatible bundler. Keep the worker module and its relative imports together. The mounted view owns the worker. |
| Drawing hooks | Canvas callbacks, HTML labels and arbitrary Three objects need adaptation. Inject an existing Three namespace into createGraphLayer and add meshes as siblings in the host scene. See Field Notes. |
| Force hooks and VR/AR | D3 and ngraph force callbacks, immersive renderers and AR markers are outside this release. Keep the old component for views that depend on them. |

For the complete comparison reference see [react-force-graph](https://github.com/vasturiano/react-force-graph). Unsupported props have no emulation guarantee. Keep application selection in state keyed by ID. Configure error handling with onError and preserve a non-graph navigation path on unsupported devices.

## Draw in an existing scene

The [stage layer](../source/stage/index.ts) accepts the host's Three namespace. It uses WebGLRenderer shader materials. A straight path uses one segment. A curve uses 24 by default. Create a fresh layer when endpoints, counts or straight/curve classifications change. Update marker positions or stroke styles in place and call update(). Call resize with the CSS viewport and renderer pixel ratio after a resize. Use pick(camera, x, y) with canvas-local CSS coordinates. Dispose the layer when replacing it. The host retains its scene, camera and renderer.

```js
import { createGraphLayer } from '@ours/forcegraph-tsl/stage'

const layer = createGraphLayer(THREE, [
  { x: -2, y: 0, z: 0, shape: 'hex' }, { x: 2, y: 0, z: 0 }
], [{ from: 0, to: 1, bend: 0.22, lift: 1, arrow: 9 }])
scene.add(layer.group)
layer.resize(canvas.clientWidth, canvas.clientHeight, renderer.getPixelRatio())
layer.emitParticle(0, performance.now())
function draw(now) {
  const pending = layer.animate(now)
  renderer.render(scene, camera)
  if (pending) requestAnimationFrame(draw)
}
requestAnimationFrame(draw)
```

## Use the same geometry with WebGPU or WebGL2

Keep createForceGraph3D and the existing camera. The stage module imports no runtime renderer. Use sampleLink and createParticleStream with the application's own overlay. Project the returned point with the exact same view and projection matrices used to draw the graph. Update endpoints from getGraphView().getNodePosition(id) as nodes move. Draw a curved polyline by sampling the same function at equal parameter intervals. Remove duplicate straight strokes in the host if needed.

```ts
import { createParticleStream, sampleLink } from '@ours/forcegraph-tsl/stage'

const stream = createParticleStream({ limit: 256 })
stream.emitParticle(0, performance.now(), 800, 0xffbc60, 4)
// Inside the application's frame callback, using the same clock
const pending = stream.animate(now, (index, t, color, radius) => {
  const edge = links[index]
  const point = sampleLink(edge.a, edge.b, t, edge.bend, edge.lift, edge.loop)
  drawProjectedPoint(point, color, radius)
})
```

The event interval includes the start and excludes the end. Future events count toward pending. An invalid emission or a full queue returns false. Call clear() before rewinding, replacing link indices or tearing down the view. Rebuild desired events from the replay clock after seeking. Clearing the stream inside a visitor ends that sample. Events added by the visitor are eligible on the next call to `animate`. A disposed graph layer rejects emissions. The stream does no scheduling. Pass a paused application clock if pulses should freeze while hidden.

For t from 0 to 1, bend is a signed fraction of the perpendicular XY displacement at the midpoint. Lift adds world-space height along Z. A positive loop radius selects a circle tangent to the source. A final optional output vector avoids allocating a new point per sample. The parameter traces the curve with parameter time, so speed varies with curvature.
