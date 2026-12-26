import { createElement, createRef } from 'react';
import { ForceGraph2D, ForceGraph3D, type ForceGraphHandle } from '@ours/forcegraph-tsl/react';
import { createGraphLayer, createParticleStream, sampleLink } from '@ours/forcegraph-tsl/stage';
import * as Three from 'three';
const network = {
  nodes: [
    { id: 1, name: 'a' },
    { id: 2, name: 'b' }
  ],
  links: [{ source: 1, target: 2 }]
};
const ref = createRef<ForceGraphHandle<(typeof network.links)[number]>>();
const props = { ref, graphData: network, nodeLabel: 'name' as const };
createElement(ForceGraph3D<(typeof network.nodes)[number], (typeof network.links)[number]>, props);
ForceGraph2D({ ...props, onNodeClick: (node) => node.name.toUpperCase() });
const layer = createGraphLayer(Three, [{ x: 0, y: 0, z: 0 }], [{ from: 0, to: 0 }]);
const stream = createParticleStream({ limit: 20 });
stream.emitParticle(0, 0);
stream.animate(10, (_index, t) => sampleLink({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, t));
layer.dispose();
