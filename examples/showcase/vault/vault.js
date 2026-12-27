import { mountTheme } from '../../theme/picker.js';
import { readVault } from './import.js';
import { indexVault, projectVault, placeVault, placeDetail, views } from './views.js';
import { createStage } from './stage.js';
import { buildDetail, traceDepth } from './detail.js';
import { placeCircuit } from './circuit.js';
import { styleFilm } from './film-style.js';

const $ = id => document.getElementById(id);
const count = (n, noun) => n.toLocaleString() + ' ' + noun + (n === 1 ? '' : 's');
const shown = (n, total, noun) => (n === total ? '' : n.toLocaleString() + ' of ') + count(total, noun);
const params = new URLSearchParams(location.search);
const presets = new Map(views.map(v => [v.id, v]));
let view = presets.get(params.get('view')) || views[0];
let model, chosen, slice, layout, pending, portrait, amount = 0;
let detail, page, depth = 1;
const levels = [...$('levels').children];
const record = id => model.records.get(id) || detail?.symbols.get(id);
const pins = new Map();
const stage = createStage(select, (id, pos) => {
  const changed = chosen !== id || !pins.has(id);
  pins.set(id, pos);
  if (!changed) return;
  chosen = id;
  stage.choose(id);
  inspect();
}, zoomStep);
let palette;
mountTheme($('appearance'), theme => {
  palette = theme;
  stage.setTheme(theme);
});

function zoomStep(direction, target) {
  if (!detail || depth + direction < 0 || depth + direction > 3) return false;
  const id = target || chosen;
  return navigate(depth + direction, id);
}
function navigate(next, id = chosen) {
  const target = detail.resolve(id, page);
  if (next === 3 && !detail.byPage.has(target)) return false;
  const transition = { direction: next - depth, anchor: id, previous: layout };
  page = target;
  depth = next;
  chosen = depth === 0 ? detail.owner.get(page).id
    : depth === 3 && detail.symbols.has(id) ? id : page;
  $('results').hidden = true;
  $('edges').scrollTop = 0;
  render(false, transition);
  $('edges').parentElement.scrollTop = 0;
  updateRoute();
  return true;
}
levels.forEach((button, index) => {
  button.onclick = () => { if (depth !== index) navigate(index); };
});
$('deeper').onclick = () => navigate(3);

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
  $('stage').dataset.view = view.id;
  $('view').value = view.id;
  $('scene').textContent = 'Vault  /  ' + view.title;
  $('back').href = view.url;
  document.title = view.title + ' · Vault · ForceGraph TSL';
  amount = view.effect === 'glow' ? 1 : 0;
  if (model && !$('workspace').hidden) render(true);
}
function updateRoute() {
  const url = new URL(location.href);
  url.searchParams.set('view', view.id);
  if (model?.graph.entry) url.searchParams.set('example', 'three');
  else url.searchParams.delete('example');
  if (detail && depth !== 1) {
    url.searchParams.set('depth', levels[depth].dataset.level);
    url.searchParams.set('node', depth === 0 ? page : chosen);
  } else {
    url.searchParams.delete('depth');
    url.searchParams.delete('node');
  }
  if (url.href !== location.href) history.replaceState(null, '', url);
}
$('view').onchange = () => {
  setView(presets.get($('view').value));
  updateRoute();
};
setView(view);

function option(id, detail) {
  const node = record(id);
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = node.data.label;
  const sub = document.createElement('small');
  sub.textContent = detail;
  button.append(sub);
  button.title = node.data.signature || node.data.path || node.data.label;
  button.dataset.kind = node.data.kind;
  if (chosen === id) button.setAttribute('aria-current', 'true');
  button.onclick = () => select(id, true);
  return button;
}
function matches() {
  const q = $('query').value.trim().toLowerCase();
  if (!q) return model.ranked;
  const hits = model.ranked.filter(n => n.text.includes(q));
  if (detail) {
    const key = q.replace('#', '.');
    for (const symbol of detail.symbols.values()) if (symbol.text.includes(key)) hits.push(symbol);
    const rank = n => {
      const label = (n.data.qualified || n.data.label).toLowerCase();
      return label === key || label === key + '()' ? 0 : label.startsWith(key) ? 1 : 2;
    };
    hits.sort((a, b) => rank(a) - rank(b));
  }
  return hits;
}
function search() {
  const box = $('results');
  box.hidden = !$('query').value.trim();
  box.replaceChildren();
  if (box.hidden) return;
  const hits = matches();
  box.append(count(hits.length, 'result'));
  list(box, hits, n => option(n.id, n.page ? n.data.group + ' · ' + n.data.kind : n.data.path || n.group));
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
  if (!model || !record(id)) return;
  if (detail) {
    const symbol = detail.symbols.get(id);
    if (symbol && (depth !== 3 || page !== symbol.page)) return navigate(3, id);
    if (depth === 0) return navigate(2, id);
    if (depth === 2 && detail.topics.has(id)) return navigate(0, id);
    if (depth === 2 && (!layout.visible.has(id) || !focus && detail.byPage.has(id))) {
      return navigate(detail.byPage.has(id) ? 3 : 2, id);
    }
    if (depth === 3 && !symbol && id !== page) return navigate(2, id);
    page = detail.resolve(id, page);
    if (depth !== 1) {
      chosen = id;
      $('results').hidden = true;
      stage.choose(chosen, focus && depth === 3);
      inspect();
      $('edges').parentElement.scrollTop = 0;
      updateRoute();
      return;
    }
  }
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
  const node = record(chosen);
  const { kind, path, label, size, group } = node.data;
  $('kind').textContent = [depth === 1 && view.effect === 'pin' && pins.has(chosen) ? 'Pinned' : '', kind,
    depth !== 0 ? group : '', size > 0 ? size.toLocaleString() + ' B' : ''].filter(Boolean).join(' · ');
  $('label').textContent = node.data.qualified || label;
  $('signature').hidden = !node.data.signature;
  $('signature').textContent = node.data.signature || '';
  $('signature').dataset.kind = kind;
  $('location').textContent = path !== label ? path : '';
  $('source').hidden = !node.data.source;
  if (node.data.source) $('source').href = node.data.source;
  else $('source').removeAttribute('href');
  $('edges').replaceChildren();
  const action = $('action');
  action.textContent = view.action;
  action.disabled = false;
  action.removeAttribute('aria-pressed');
  if (detail) {
    page = detail.resolve(chosen, page);
    const entries = detail.byPage.get(page);
    $('stage').dataset.depth = levels[depth].dataset.level;
    levels.forEach((button, i) => button.setAttribute('aria-pressed', i === depth));
    levels[3].disabled = !entries;
    $('deeper').hidden = depth !== 1 || !entries || chosen !== page;
    $('deeper').textContent = count(entries?.length || 0, 'member') + ' ↗';
    $('legend').hidden = depth !== 3;
    if (depth !== 1) {
      inspectDetail(action, entries);
      return;
    }
  }
  $('relations').textContent = count(node.edges.length, 'connection') + ' in vault';
  list($('edges'), node.edges, e => option(e.id, (e.out ? '→ ' : '← ') + e.kind));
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
  $('hint').textContent = view.id === 'board' ?
    'Select a chip to light its connections. Trace chip isolates its neighbors. Drag to orbit.' :
    notes[effect] || (detail ? 'Zoom out for topics. Zoom in to explore a class and its members.' :
    'Select a node to trace its links. Zoom in and drag to pan.');
}
function inspectDetail(action, entries) {
  const topic = detail.owner.get(page);
  const items = depth === 3 ? entries : topic.pages.map(record);
  action.disabled = depth === 2 && !entries;
  action.textContent = depth === 0 ? 'Open topic' : depth === 2 ? (entries ? 'Show members' : 'Page only') : 'Back to classes';
  const title = depth === 3 ? record(page).data.label : topic.data.label;
  $('context').textContent = title + '  /  ' + count(items.length, depth === 3 ? 'member' : 'page');
  $('relations').textContent = depth === 3 ? 'Declared by ' + title : 'Pages in ' + title;
  $('hint').textContent = depth === 0 ? 'Select a topic to open its pages. Each number is a page count.'
    : depth === 2 ? (entries ? 'Tap a class or zoom in to inspect declared methods and properties.' : 'No members declared here. Choose another page or open the source.')
    : 'Select a member to see its signature. Zoom out to return to the class list.';
  if (depth === 3) {
    const methods = entries.filter(n => n.data.kind === 'method').length;
    $('methods').textContent = count(methods, 'method');
    $('properties').textContent = (items.length - methods) + (items.length - methods === 1 ? ' property' : ' properties');
    const parent = record(page).edges.find(e => e.out && e.kind === 'extends');
    if (parent) {
      const button = option(parent.id, 'base class');
      button.onclick = () => navigate(detail.byPage.has(parent.id) ? 3 : 2, parent.id);
      $('edges').append(button);
    }
  }
  list($('edges'), items, n => {
    const members = detail.byPage.get(n.id);
    const button = option(n.id, members ? count(members.length, 'member') : n.data.kind);
    if (depth === 2 && members) button.onclick = () => navigate(3, n.id);
    return button;
  });
}
function render(reset, transition) {
  $('context').hidden = depth === 1;
  portrait = $('stage').clientHeight > $('stage').clientWidth;
  if (detail && depth !== 1) {
    // The topic layout is cached. Preset geometry must never leak back into it.
    layout = depth === 0 ? {
      ...detail.overview,
      nodes: detail.overview.nodes.map(n => ({ ...n, data: { ...n.data }, initialPosition: { ...n.initialPosition } })),
      links: detail.overview.links.map(link => ({ ...link }))
    } : depth === 2 ? detail.classes(page) : detail.members(page);
    layout.depth = depth;
    placeDetail(layout, view, portrait);
    $('counts').textContent = depth === 0 ? count(layout.nodes.length, 'topic') + ' · ' + count(detail.owner.size, 'page')
      : depth === 2 ? count(layout.nodes.length - 1, 'page') + ' · ' + layout.label
      : layout.label + ' · ' + count(layout.nodes.length - 1, 'member');
    setStage(reset, transition);
    return;
  }
  slice = projectVault(model, view, chosen, amount);
  layout = placeVault(model, slice, view, amount, portrait, view.effect === 'pin' ? pins : new Map());
  if (detail) layout.depth = depth;
  $('counts').textContent = shown(slice.nodes.length, model.graph.nodes.length, 'node') + ' · ' +
    shown(slice.links.length, model.graph.links.length, 'link');
  setStage(reset, transition);
}
function setStage(reset, transition) {
  if (view.id === 'board') placeCircuit(layout, portrait, chosen);
  if (view.section === 'Films') styleFilm(layout, view, amount, portrait);
  if (transition?.direction) {
    transition.points = traceDepth(transition.previous, layout, detail, page, palette);
  }
  stage.set(layout, view, chosen, amount, reset, transition);
  inspect();
}
$('focus').onclick = () => stage.choose(chosen, true);
$('reset').onclick = () => {
  pins.clear();
  depth = 1;
  chosen = model.start.id;
  $('query').value = '';
  search();
  setView(view);
  updateRoute();
};
$('action').onclick = () => {
  if (detail && depth !== 1) return navigate(depth === 2 ? 3 : 2);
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
  $('levels').hidden = !detail;
  $('query').placeholder = detail ? 'Search classes and members' : 'Search nodes, paths and tags';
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
  model = chosen = slice = layout = detail = page = undefined;
  depth = 1;
  delete $('stage').dataset.depth;
  for (const id of ['levels','context','legend','signature','deeper']) $(id).hidden = true;
  $('signature').textContent = '';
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
    const explorer = data.declarations && buildDetail(next, data.declarations);
    pending = undefined;
    clear();
    model = next;
    detail = explorer;
    chosen = model.start.id;
    setView(view);
    if (detail) {
      page = chosen;
      const url = new URL(location.href);
      const level = levels.findIndex(button => button.dataset.level === url.searchParams.get('depth'));
      const id = url.searchParams.get('node');
      if (level >= 0 && level !== 1 && record(id)) {
        page = detail.resolve(id);
        if (level !== 3 || detail.byPage.has(page)) {
          depth = level;
          chosen = level === 0 ? detail.owner.get(page).id : level === 3 && detail.symbols.has(id) ? id : page;
        }
      }
    }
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
    const [{ threeVault }, { members }] = await Promise.all([import('./three.js'), import('./three-members.js')]);
    if (!signal.aborted) return { ...threeVault(), declarations: members };
  }, 'Opening Three.js documentation…');
}
$('three').onclick = openThree;
if (params.get('example') === 'three') openThree();
