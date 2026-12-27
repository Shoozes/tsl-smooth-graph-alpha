/**
 * Three levels of the same directed flow. Overview members identify the original
 * stations a group represents. Detail parents identify the original station
 * responsible for each additional operation.
 */
const plans = {
  pad: {
    groups: [
      ['pad', 'Preflight', ['pad', 'radar', 'cloud', 'fuel']],
      ['gate', 'GO', ['gate']],
      ['orbit', 'Flight', ['ignite', 'standby', 'orbit', 'clock']]
    ],
    captions: steps => [steps[1], steps[2], steps[4]],
    cuts: {
      0: { radar: 'Radio lock', cloud: 'Cloud scan', fuel: 'Pressure' },
      2: { ignite: 'Start cycle', standby: 'Hold cycle' }
    },
    after: {
      0: () => 'Radio, cloud and tank pressure checks run.',
      2: base => base.result === 'Go for launch' ? 'The start cycle prepares ignition.' : 'The hold cycle keeps ignition locked.'
    }
  },
  prism: {
    groups: [
      ['prism', 'Prism', ['prism']],
      ['red', 'Red', ['red']],
      ['green', 'Green', ['green']],
      ['blue', 'Blue', ['blue']],
      ['mix', 'Output', ['mix', 'screen']]
    ],
    captions: steps => [steps[0], steps[1], steps[3]],
    cuts: {
      0: { red: 'R band', green: 'G band', blue: 'B band' },
      2: { screen: 'RGB bus' }
    },
    after: {
      0: () => 'Each wavelength band reaches its channel switch.',
      2: base => base.result === '#000000' ? 'The RGB bus carries no light.' : 'The RGB bus carries the mixed light.'
    }
  },
  mains: {
    groups: [
      ['mains', 'Sources', ['mains']],
      ['battery', 'Backup', ['battery']],
      ['transfer', 'Grid', ['transfer', 'convert']],
      ['hospital', 'City', ['train', 'hospital', 'home']]
    ],
    captions: steps => [steps[0], steps[1] + ' ' + steps[2], steps[3]],
    cuts: {
      0: { 'mains:transfer': 'AC bus', 'battery:transfer': 'DC bus' },
      2: { train: 'Rail feed', hospital: 'Care feed', home: 'Home feed' }
    },
    after: {
      0: base => base.result === 'Blackout' ? 'Both input buses are dark.' : 'The live input bus reaches the transfer switch.',
      2: base => base.result === 'Blackout' ? 'The outgoing feeders have no power.' : 'Power travels along the active outgoing feeders.'
    }
  },
  ram: {
    groups: [
      ['ram', 'Inputs', ['ram', 'nvme', 'cpu']],
      ['gpu', 'GPU', ['gpu']],
      ['igpu', 'iGPU', ['igpu']],
      ['mux', 'Displays', ['mux', 'panel', 'hdmi']]
    ],
    captions: steps => [steps[0], steps[2], steps[4]],
    cuts: {
      1: { gpu: 'Queue A', igpu: 'Queue B' },
      3: { panel: 'eDP', hdmi: 'HDMI TX' }
    },
    after: {
      1: base => base.result === 'GPU active' ? 'Queue A delivers commands to the dedicated GPU.' : 'Queue B delivers commands to the integrated GPU.',
      3: () => 'The eDP and HDMI links carry the selected video signal.'
    }
  }
};

function overview(base, plan) {
  const original = new Map(base.nodes.map(node => [node.id, node]));
  const owner = new Map();
  const nodes = plan.groups.map(([id, label, members]) => {
    const node = original.get(id);
    for (const member of members) owner.set(member, id);
    return {
      ...node, label: node.toggle ? node.label : label, members,
      enabled: node.toggle ? node.enabled : members.some(member => original.get(member).enabled)
    };
  });
  const pairs = new Map();
  for (const link of base.links) {
    const source = owner.get(link.source), target = owner.get(link.target);
    if (source === target) continue;
    const key = source + ':' + target;
    const previous = pairs.get(key);
    if (previous) {
      if (!previous.enabled && link.enabled) previous.color = link.color;
      previous.enabled ||= link.enabled;
    } else pairs.set(key, { ...link, source, target });
  }
  return { ...base, nodes, links: [...pairs.values()], steps: plan.captions(base.steps) };
}

function detail(base, plan) {
  const operations = Object.assign({}, ...Object.values(plan.cuts));
  const nodes = base.nodes.map(node => ({ ...node, parent: node.id }));
  const links = [];
  for (const link of base.links) {
    const label = operations[link.source + ':' + link.target] ?? operations[link.target];
    if (!label) {
      links.push({ ...link });
      continue;
    }
    const id = 'detail-' + link.source + '-' + link.target;
    const parent = base.nodes.find(node => node.id === link.target);
    nodes.push({
      id, label, parent: parent.id, color: link.color,
      shape: parent.shape === 'chip' ? 'chip' : 'process',
      enabled: link.enabled
    });
    links.push({ ...link, target: id }, { ...link, source: id });
  }
  const steps = base.steps.flatMap((caption, i) => plan.after[i] ? [caption, plan.after[i](base)] : [caption]);
  return { ...base, nodes, links, steps };
}

/** Level 0 groups stations, level 1 preserves the original, level 2 reveals buses. */
export function zoomChart(base, level) {
  if (level === 1) return base;
  const plan = plans[base.nodes[0]?.id];
  if (!plan) throw new Error('Unknown flowchart');
  if (level === 0) return overview(base, plan);
  if (level === 2) return detail(base, plan);
  throw new RangeError('Zoom level must be 0, 1 or 2');
}
