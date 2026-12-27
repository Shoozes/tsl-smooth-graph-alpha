import { readVault } from './import.js';
import { indexVault, projectVault, placeVault, views } from './views.js';
import { createStage } from './stage.js';

const $ = id => document.getElementById(id);
const count = (n, noun) => n.toLocaleString() + ' ' + noun + (n === 1 ? '' : 's');
const shown = (n, total, noun) => (n === total ? '' : n.toLocaleString() + ' of ') + count(total, noun);
const params = new URLSearchParams(location.search);
const presets = new Map(views.map(v => [v.id, v]));
let view = presets.get(params.get('view')) || views[0];
let model, chosen, slice, layout, pending, portrait, amount = 0;
const pins = new Map();
const stage = createStage(select, (id, pos) => {
  const changed = chosen !== id || !pins.has(id);
  pins.set(id, pos);
  if (!changed) return;
  chosen = id;
  stage.choose(id);
  inspect();
});

const groups = new Map();
for (const preset of views) {
  if (!groups.has(preset.section)) {
    const group = document.createElement('optgroup');
    group.label = preset.section;
    groups.set(preset.section, group);
    $('view').append(group);
  }
  groups.get(preset.section).append(new Option(preset.title, preset.id));
}
function setView(next) {
  view = next;
  $('view').value = view.id;
  $('scene').textContent = 'Vault  /  ' + view.title;
  $('back').href = view.url;
  document.title = view.title + ' · Vault · ForceGraph TSL';
  document.documentElement.style.setProperty('--accent', '#' + view.accent);
  amount = view.effect === 'glow' ? 1 : 0;
  if (model && !$('workspace').hidden) render(true);
}
function updateRoute() {
  const url = new URL(location.href);
  url.searchParams.set('view', view.id);
  if (model?.graph.entry) url.searchParams.set('example', 'three');
  else url.searchParams.delete('example');
  if (url.href !== location.href) history.replaceState(null, '', url);
}
$('view').onchange = () => {
  setView(presets.get($('view').value));
  updateRoute();
};
setView(view);

function option(id, detail) {
  const node = model.records.get(id);
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = node.data.label;
  const sub = document.createElement('small');
  sub.textContent = detail;
  button.append(sub);
  button.title = node.data.path || node.data.label;
  button.onclick = () => select(id, true);
  return button;
}
function matches() {
  const q = $('query').value.trim().toLowerCase();
  return q ? model.ranked.filter(n => n.text.includes(q)) : model.ranked;
}
function search() {
  const box = $('results');
  box.hidden = !$('query').value.trim();
  box.replaceChildren();
  if (box.hidden) return;
  const hits = matches();
  box.append(count(hits.length, 'result'));
  list(box, hits, n => option(n.id, n.data.path || n.group));
}
function list(container, records, item) {
  let cursor = 0;
  function more() {
    const next = Math.min(records.length, cursor + 24);
    while (cursor < next) container.append(item(records[cursor++]));
    if (cursor < records.length) {
      const button = document.createElement('button');
      button.textContent = 'Show more';
      button.onclick = () => { button.remove(); more(); };
      container.append(button);
    }
  }
  more();
}
$('query').oninput = search;
$('query').onkeydown = e => {
  if (e.key === 'Escape') { $('query').value = ''; search(); }
  if (e.key === 'Enter') {
    const first = matches()[0];
    if (first) select(first.id, true);
  }
};
function select(id, focus = false) {
  if (!model || !model.records.has(id)) return;
  if (view.effect === 'expand' && chosen !== id) amount = 0;
  chosen = id;
  $('results').hidden = true;
  if (!layout.visible.has(id) || view.effect === 'expand' ||
      amount && ['ego', 'group', 'component'].includes(view.effect)) {
    render(false);
  } else inspect();
  stage.choose(id, focus || view.id === 'cinematic');
  $('edges').scrollTop = 0;
}
function inspect() {
  const node = model.records.get(chosen);
  const { kind, path, label, size, group } = node.data;
  $('kind').textContent = [view.effect === 'pin' && pins.has(chosen) ? 'Pinned' : '', kind, group, size > 0 ? size.toLocaleString() + ' B' : ''].filter(Boolean).join(' · ');
  $('label').textContent = label;
  $('location').textContent = path !== label ? path : '';
  $('source').hidden = !node.data.source;
  if (node.data.source) $('source').href = node.data.source;
  else $('source').removeAttribute('href');
  $('relations').textContent = count(node.edges.length, 'connection') + ' in vault';
  $('edges').replaceChildren();
  list($('edges'), node.edges, e => option(e.id, (e.out ? '→ ' : '← ') + e.kind));
  const action = $('action');
  action.textContent = view.action;
  action.disabled = false;
  action.removeAttribute('aria-pressed');
  const effect = view.effect;
  if (effect === 'follow') action.disabled = !node.edges.some(edge => edge.id !== chosen);
  else if (effect === 'pin') {
    action.textContent = pins.has(chosen) ? 'Unpin' : view.action;
    action.setAttribute('aria-pressed', pins.has(chosen));
  } else if (effect === 'grow' || effect === 'expand') {
    const more = effect === 'expand' ? slice.canExpand : slice.nodes.length < model.graph.nodes.length;
    if (!more && amount) action.textContent = 'Collapse';
    else if (!more) action.disabled = true;
    else if (amount && effect === 'expand') action.textContent = 'Expand again';
  } else if (effect !== 'match') action.setAttribute('aria-pressed', !!amount);
  const notes = {
    follow: 'Follow an outgoing link, or return along an incoming link at a dead end.',
    pin: 'Drag a node to pin it. Unpin to restore its original position.',
    match: 'Search by name, path, group or tag. Step through the matches.',
    expand: 'Expand one hop at a time from the selected node.',
    hierarchy: 'Show only folder relationships. Search still covers the entire vault.',
    grow: 'Reveal a quarter of the network at a time, starting with hubs.',
    stack: 'Height shows how many links each node has.'
  };
  $('hint').textContent = notes[effect] || 'Select a node to trace its links. Zoom in and drag to pan.';
}
function render(reset) {
  slice = projectVault(model, view, chosen, amount);
  portrait = $('stage').clientHeight > $('stage').clientWidth;
  layout = placeVault(model, slice, view, amount, portrait, view.effect === 'pin' ? pins : new Map());
  $('counts').textContent = shown(slice.nodes.length, model.graph.nodes.length, 'node') + ' · ' +
    shown(slice.links.length, model.graph.links.length, 'link');
  stage.set(layout, view, chosen, amount, reset);
  inspect();
}
$('focus').onclick = () => stage.choose(chosen, true);
$('reset').onclick = () => {
  pins.clear();
  chosen = model.start.id;
  $('query').value = '';
  search();
  setView(view);
};
$('action').onclick = () => {
  const node = model.records.get(chosen);
  const effect = view.effect;
  if (effect === 'follow') {
    const edge = node.edges.find(e => e.out && e.id !== chosen) || node.edges.find(e => e.id !== chosen);
    if (edge) select(edge.id, true);
    return;
  }
  if (effect === 'match') {
    const hits = matches();
    const index = hits.findIndex(n => n.id === chosen);
    if (hits.length) select(hits[(index + 1) % hits.length].id, true);
    else $('hint').textContent = 'No matching nodes.';
    return;
  }
  if (effect === 'pin') {
    if (!pins.delete(chosen)) pins.set(chosen, { ...layout.nodes[layout.visible.get(chosen)].initialPosition });
  } else if (effect === 'expand' || effect === 'grow') {
    const more = effect === 'expand' ? slice.canExpand : slice.nodes.length < model.graph.nodes.length;
    amount = more ? amount + 1 : 0;
  } else amount = amount ? 0 : 1;
  render(effect !== 'pin');
};
new ResizeObserver(() => {
  if (model && !$('workspace').hidden && portrait !== ($('stage').clientHeight > $('stage').clientWidth)) render(true);
}).observe($('stage'));

function importing(active, message = '') {
  $('status').textContent = message;
  $('cancel').hidden = !active && !model;
  for (const button of $('choices').children) button.disabled = active;
}
function picker() {
  $('workspace').hidden = true;
  $('start').hidden = false;
  $('replace').hidden = true;
  importing(false);
}
function show() {
  $('workspace').hidden = false;
  $('start').hidden = true;
  $('replace').hidden = $('clear').hidden = false;
  $('name').textContent = model.graph.name;
  $('topics').hidden = !model.graph.entry;
  const warnings = model.graph.warnings;
  $('warnings').hidden = !warnings.length;
  $('warnings').open = false;
  $('warnings').querySelector('summary').textContent = count(warnings.length, 'import notice');
  $('warnings').querySelector('ul').replaceChildren(...warnings.map(text => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
  render(true);
}
function clear() {
  pending?.abort();
  pending = undefined;
  stage.clear();
  pins.clear();
  model = chosen = slice = layout = undefined;
  for (const id of ['name', 'counts', 'label', 'kind', 'location', 'edges', 'results', 'relations', 'hint']) $(id).replaceChildren();
  $('warnings').querySelector('ul').replaceChildren();
  $('warnings').querySelector('summary').textContent = '';
  $('warnings').hidden = true;
  $('topics').hidden = $('source').hidden = true;
  $('source').removeAttribute('href');
  $('query').value = '';
  $('results').hidden = $('clear').hidden = true;
  picker();
}
async function load(read, message = 'Reading locally…') {
  pending?.abort();
  const job = pending = new AbortController();
  importing(true, message);
  try {
    const data = await read({
      signal: job.signal,
      onProgress(n, total) { if (n % 40 === 0) importing(true, 'Reading ' + n + ' of ' + total + ' files…'); }
    });
    if (job.signal.aborted) return;
    const next = indexVault(data);
    pending = undefined;
    clear();
    model = next;
    chosen = model.start.id;
    setView(view);
    show();
    updateRoute();
  } catch (error) {
    if (!job.signal.aborted) importing(false, error.message || 'Could not open this vault.');
  } finally {
    if (pending === job) pending = undefined;
  }
}
for (const button of document.querySelectorAll('[data-open]')) {
  const input = $(button.dataset.open);
  if (input.id === 'folder' && !('webkitdirectory' in input)) button.hidden = true;
  button.onclick = () => input.click();
  input.onchange = () => {
    const files = Array.from(input.files);
    input.value = '';
    if (files.length) load(options => readVault(files, input.id, options));
  };
}
$('replace').onclick = picker;
$('cancel').onclick = () => {
  pending?.abort();
  pending = undefined;
  importing(false);
  if (model) show();
};
$('clear').onclick = () => { clear(); updateRoute(); };
window.addEventListener('pagehide', clear);
for (const button of $('topics').children) {
  button.onclick = () => {
    $('query').value = '';
    select(button.dataset.topic, true);
  };
}
function openThree() {
  return load(async ({ signal }) => {
    const { threeVault } = await import('./three.js');
    if (!signal.aborted) return threeVault();
  }, 'Opening Three.js documentation…');
}
$('three').onclick = openThree;
if (params.get('example') === 'three') openThree();
