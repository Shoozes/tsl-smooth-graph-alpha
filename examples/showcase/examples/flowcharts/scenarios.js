const orange = '#ff9058', cyan = '#54e5ff', mint = '#67f6bc', violet = '#bf9aff', pink = '#ff789a';

function node(id, label, color, shape = 'process', enabled = true, toggle) {
  return { id, label, color, shape, enabled, toggle };
}

function wire(source, target, color, enabled = true) {
  return { source, target, color, enabled };
}

export const scenarios = {
  launch: { title: 'Orbital launch', initial: { clear: true }, build: launch },
  color: { title: 'Color mixer', initial: { red: true, green: false, blue: true }, build: color },
  board: { title: 'Motherboard', initial: { dedicated: true }, build: board },
  grid: { title: 'Power grid', initial: { mains: true, battery: true }, build: grid }
};

function launch({ clear }) {
  const signal = clear ? mint : pink;
  return {
    hint: 'Tap the flight decision to launch or hold the rocket.',
    result: clear ? 'Go for launch' : 'Launch on hold',
    accent: signal,
    nodes: [
      node('pad', 'Launchpad', orange, 'source'),
      node('radar', 'Telemetry', cyan), node('cloud', 'Weather', violet), node('fuel', 'Fuel', orange),
      node('gate', clear ? 'GO' : 'HOLD', signal, 'decision', true, 'clear'),
      node('ignite', 'Ignition', mint, 'process', clear),
      node('standby', 'Stand by', pink, 'process', !clear),
      node('orbit', 'Orbit', mint, 'sink', clear),
      node('clock', 'Next window', pink, 'sink', !clear)
    ],
    links: [
      ...[['radar', cyan], ['cloud', violet], ['fuel', orange]].flatMap(([id, tint]) =>
        [wire('pad', id, tint), wire(id, 'gate', tint)]),
      wire('gate', 'ignite', mint, clear), wire('gate', 'standby', pink, !clear),
      wire('ignite', 'orbit', mint, clear), wire('standby', 'clock', pink, !clear)
    ],
    steps: [
      'The launchpad starts three checks in parallel.',
      'Telemetry, weather and fuel reports reach flight control.',
      clear ? 'Flight control clears the rocket for liftoff.' : 'Flight control blocks ignition.',
      clear ? 'Engine ignition sends the rocket into flight.' : 'The ground crew puts the rocket on standby.',
      clear ? 'The payload reaches low Earth orbit.' : 'The crew waits for the next launch window.'
    ]
  };
}

function color(state) {
  const channels = [
    ['red', 'Red', '#ff5268'], ['green', 'Green', '#54f79e'], ['blue', 'Blue', '#638fff']
  ];
  const hex = '#' + channels.map(([id]) => state[id] ? 'FF' : '00').join('');
  const light = hex !== '#000000';
  const tint = light ? hex : '#acabb9';
  const active = channels.filter(([id]) => state[id]).map(([, name]) => name.toLowerCase());
  return {
    hint: 'Switch red, green and blue channels on or off to mix light.',
    result: hex,
    accent: tint,
    nodes: [
      node('prism', 'Prism', '#fbf7ff', 'source'),
      ...channels.map(([id, label, c]) => node(id, label, c, 'switch', state[id], id)),
      node('mix', 'Combine', tint, 'mixer', light),
      node('screen', 'Output', tint, 'sink', light)
    ],
    links: [
      ...channels.flatMap(([id, , c]) => [wire('prism', id, c), wire(id, 'mix', c, state[id])]),
      wire('mix', 'screen', tint, light)
    ],
    steps: [
      'A prism separates white light into three channels.',
      light ? 'Open channels pass ' + active.join(' + ') + ' light.' : 'All three filters block their channels.',
      light ? 'The mixer adds the selected RGB values.' : 'The mixer receives no light.',
      light ? 'The output lights up with ' + hex + '.' : 'The output is black. Open a channel to add light.'
    ]
  };
}

function grid({ mains, battery }) {
  const backup = !mains && battery;
  const powered = mains || battery;
  const feed = mains ? cyan : backup ? orange : pink;
  return {
    hint: 'Cut the mains, then switch the battery to test backup power.',
    result: mains ? 'City online' : backup ? 'Hospital only' : 'Blackout',
    accent: feed,
    nodes: [
      node('mains', 'Mains', cyan, 'switch', mains, 'mains'),
      node('battery', 'Battery', orange, 'switch', battery, 'battery'),
      node('transfer', mains ? 'AC' : backup ? 'DC' : 'OFF', feed, 'decision', powered),
      node('convert', 'Substation', feed, 'mixer', powered),
      node('train', 'Transit', violet, 'process', mains),
      node('hospital', 'Hospital', mint, 'process', powered),
      node('home', 'Homes', orange, 'process', mains)
    ],
    links: [
      wire('mains', 'transfer', cyan, mains), wire('battery', 'transfer', orange, backup),
      wire('transfer', 'convert', feed, powered),
      wire('convert', 'train', violet, mains), wire('convert', 'hospital', mint, powered),
      wire('convert', 'home', orange, mains)
    ],
    steps: [
      mains ? (battery ? 'The mains supply power. The battery is on standby.' : 'The mains supply power without backup.') :
        backup ? 'The mains are down. The battery takes over.' : 'Both power sources are disconnected.',
      mains ? 'The transfer switch selects the mains.' : backup ? 'The transfer switch selects the battery.' : 'The transfer switch has no live input.',
      mains ? 'The substation feeds all three circuits.' : backup ? 'Backup power goes to the critical circuit.' : 'The substation shuts down.',
      mains ? 'Transit, the hospital and homes have power.' : backup ? 'Only the hospital stays online.' : 'All circuits are dark. Switch a source back on.'
    ]
  };
}

function board({ dedicated }) {
  const tint = dedicated ? mint : violet;
  const chip = (id, label, color) => node(id, label, color, 'chip');
  const gpu = (id, label, color, choice) => ({
    ...chip(id, label, color), enabled: choice === dedicated, toggle: 'dedicated', choice
  });
  return {
    hint: 'Pick the integrated iGPU or dedicated GPU to render a frame.',
    result: dedicated ? 'GPU active' : 'iGPU active',
    accent: tint,
    nodes: [
      chip('ram', 'RAM', cyan), chip('nvme', 'NVMe', orange), chip('cpu', 'CPU', '#ffbe65'),
      gpu('gpu', 'GPU', mint, true), gpu('igpu', 'iGPU', violet, false),
      chip('mux', 'MUX', tint), chip('panel', 'Panel', cyan), chip('hdmi', 'HDMI', orange)
    ],
    links: [
      wire('ram', 'cpu', cyan), wire('nvme', 'cpu', orange),
      wire('cpu', 'gpu', mint, dedicated), wire('cpu', 'igpu', violet, !dedicated),
      wire('gpu', 'mux', mint, dedicated), wire('igpu', 'mux', violet, !dedicated),
      wire('mux', 'panel', cyan), wire('mux', 'hdmi', orange)
    ],
    steps: [
      'The application reads assets from storage and memory.',
      'The CPU submits work to the selected graphics chip.',
      dedicated ? 'The dedicated GPU renders the frame using video memory.' : 'The integrated GPU renders the frame using shared memory.',
      'The display multiplexer selects the active video signal.',
      'The panel and HDMI display show the same frame.'
    ]
  };
}
