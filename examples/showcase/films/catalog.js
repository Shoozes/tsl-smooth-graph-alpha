export const films = [
  ['night-shift', 'Night Shift', 'Transit', 'ffb578', 'Close a bridge', () => import('./night-shift.js')],
  [
    'glass-foundry',
    'Glass Foundry',
    'Dependencies',
    '9bf3dc',
    'Sort the layers',
    () => import('./glass-foundry.js')
  ],
  ['tidal-archive', 'Tidal Archive', 'Time series', 'ff98af', 'Grow the reef', () => import('./tidal-archive.js')],
  [
    'solar-weather',
    'Solar Weather',
    'Propagation',
    'ffc570',
    'Launch a flare',
    () => import('./solar-weather.js')
  ],
  ['switchboard', 'Switchboard', 'Multigraph', 'beadff', 'Isolate a call', () => import('./switchboard.js')],
  ['field-notes', 'Field Notes', 'Classification', 'd1ed83', 'Inspect a wing', () => import('./field-notes.js')],
  ['paper-city', 'Paper City', 'Dimensions', 'ffc88a', 'Fold the city', () => import('./paper-city.js')],
  ['crowd-test', 'Crowd Test', 'Scale', '8de7ff', 'Grow network', () => import('./crowd-test.js')]
].map(([slug, title, topic, accent, action, load]) => ({ slug, title, topic, accent, action, load }));
