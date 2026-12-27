import { validateCorpusManifest } from '../../corpus/corpus-model.js';

// All inputs are explicitly selected browser Files. No URLs are fetched and
// note bodies exist only while extracting links and tags.
const limits = Object.freeze({ files: 20000, nodes: 20000, links: 60000, path: 1024,
  note: 1024 * 1024, markdown: 32 * 1024 * 1024, json: 32 * 1024 * 1024 });
const markdown = /\.(?:md|markdown)$/i;
const privateName = /^(?:secrets?|credentials?|private|passwords?|id_rsa|id_ed25519)(?:\.|$)/i;
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const basename = path => path.slice(path.lastIndexOf('/') + 1);
const dirname = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
const stem = path => basename(path).replace(markdown, '');
const cleanText = (value, fallback = '') => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 160) || fallback : fallback;
const fail = message => { throw new Error(message); };
const checkAbort = signal => { if (signal?.aborted) throw new DOMException('Vault import cancelled', 'AbortError'); };

function filePath(file) {
  const path = file.webkitRelativePath || file.name;
  if (typeof path !== 'string' || !path || path.length > limits.path ||
      /[\\\u0000-\u001f\u007f]/u.test(path) || path.startsWith('/') ||
      path.split('/').some(part => !part || part === '.' || part === '..')) fail('Unsafe or invalid file path.');
  return path;
}
function hidden(path) {
  return path.split('/').some(part => part.startsWith('.') || privateName.test(part));
}
function graphBuilder(name) {
  const nodes = [], links = [], warnings = [];
  const nodeKeys = new Map(), edgeKeys = new Set();
  function node(key, data) {
    if (nodeKeys.has(key)) return nodeKeys.get(key);
    if (nodes.length >= limits.nodes) fail('Vault exceeds the 20,000 node limit.');
    const id = 'n' + nodes.length;
    nodes.push({ id, data });
    nodeKeys.set(key, id);
    return id;
  }
  function edge(source, target, kind, parallel = false) {
    const key = JSON.stringify([source, target, kind]);
    if (!parallel && edgeKeys.has(key)) return;
    if (links.length >= limits.links) fail('Vault exceeds the 60,000 link limit.');
    edgeKeys.add(key);
    links.push({ id: 'e' + links.length, source, target, data: { kind } });
  }
  function warn(message) {
    if (warnings.length < 100) warnings.push(message);
    else if (warnings.length === 100) warnings.push('Additional warnings omitted.');
  }
  return { node, edge, warn, result: () => ({ name, nodes, links, warnings }) };
}
function data(label, path, kind, group = '', size = 0) {
  return { label: cleanText(label, 'Untitled'), path, kind, group, size };
}
function resolveRelative(base, target) {
  const parts = base ? base.split('/') : [];
  for (const part of target.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) return null; parts.pop(); }
    else parts.push(part);
  }
  return parts.join('/');
}
function decode(value) {
  try { return decodeURIComponent(value); } catch { return ''; }
}
function references(body) {
  const refs = [];
  let skipped = false;
  function add(kind, value) {
    if (value.length > limits.path) { skipped = true; return; }
    if (refs.length >= limits.links) fail('A note exceeds the link limit.');
    refs.push({ kind, target: value });
  }
  const front = body.match(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/)?.[0];
  if (front) {
    const lines = front.split(/\r?\n/);
    for (let n = 1; n < lines.length; n++) {
      const match = lines[n].match(/^tags:[ \t]*(.*)$/i);
      if (!match) continue;
      const values = [match[1]];
      if (!match[1].trim()) {
        while (n + 1 < lines.length) {
          const item = lines[n + 1].match(/^[ \t]+-[ \t]+(.*)$/);
          if (!item) break;
          values.push(item[1]); n++;
        }
      }
      for (const value of values) {
        for (const tag of value.matchAll(/[\p{L}\p{N}_][\p{L}\p{N}_/-]*/gu)) add('tag', tag[0]);
      }
    }
  }
  const content = front ? body.slice(front.length) : body;
  const tick = String.fromCharCode(96);
  let fence = '', comment = false;
  for (const line of content.split(/\r?\n/)) {
    const marker = line.match(/^[ \t]{0,3}(\x60{3,}|~{3,})/);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length &&
          !line.slice(marker[0].length).trim()) fence = '';
      continue;
    }
    if (!comment && marker) { fence = marker[1]; continue; }
    for (let i = 0; i < line.length;) {
      if (comment) {
        const end = line.indexOf('-->', i);
        if (end < 0) break;
        comment = false; i = end + 3; continue;
      }
      if (line.startsWith('<!--', i)) { comment = true; i += 4; continue; }
      if (line[i] === tick) {
        let end = i + 1;
        while (line[end] === tick) end++;
        const close = line.indexOf(line.slice(i, end), end);
        i = close < 0 ? end : close + end - i;
        continue;
      }
      if (line[i] === '[') {
        const wiki = line[i + 1] === '[';
        const start = i + (wiki ? 2 : 1);
        let end = start;
        while (end < line.length && end - start <= limits.path &&
               line[end] !== '[' && line[end] !== ']') end++;
        if (end - start > limits.path) skipped = true;
        if (line[end] === ']' && (!wiki || line[end + 1] === ']')) {
          let target = '', next = end + (wiki ? 2 : 1);
          if (wiki) target = line.slice(start, end);
          else if (line[next] === '(') {
            const dest = next + 1;
            let stop = dest;
            while (stop < line.length && stop - dest <= limits.path &&
                   !/[\s)]/.test(line[stop])) stop++;
            if (stop - dest > limits.path) skipped = true;
            if (stop - dest <= limits.path) {
              let close = stop;
              while (close < line.length && close - stop <= limits.path && line[close] !== ')') close++;
              if (line[close] === ')' && close - stop <= limits.path) {
                target = line.slice(dest, stop); next = close + 1;
              }
            }
          }
          target = target.split('|')[0].split('#')[0].split('^')[0].trim();
          if (target && !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) {
            const decoded = decode(target);
            if (decoded.length > limits.path) skipped = true;
            else if (decoded && !decoded.includes('\\') && !decoded.includes('\0')) add(wiki ? 'wiki' : 'relative', decoded);
          }
          i = next; continue;
        }
      }
      if (line[i] === '#' && (i === 0 || /[\s(]/.test(line[i - 1]))) {
        const tag = /^#[\p{L}\p{N}_][\p{L}\p{N}_/-]*/u.exec(line.slice(i));
        if (tag) { add('tag', tag[0].slice(1)); i += tag[0].length; continue; }
      }
      i++;
    }
  }
  return { refs, skipped };
}
async function readText(file, signal) {
  checkAbort(signal);
  const body = await file.text();
  checkAbort(signal);
  return body;
}

export async function readVault(files, mode, { signal, onProgress } = {}) {
  checkAbort(signal);
  if (!['folder', 'markdown', 'json'].includes(mode)) fail('Unknown vault import mode.');
  const selected = Array.from(files ?? []);
  if (!selected.length) fail('Select at least one file.');
  if (selected.length > limits.files) fail('Vault exceeds the 20,000 file limit.');
  if (mode === 'json') {
    if (selected.length !== 1) fail('Select one JSON file.');
    const file = selected[0];
    if (hidden(filePath(file))) fail('Hidden or private files cannot be imported.');
    if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > limits.json) fail('JSON exceeds the 32 MiB limit.');
    let value;
    const body = await readText(file, signal);
    try { value = JSON.parse(body); } catch { fail('Invalid JSON.'); }
    const result = jsonGraph(value, cleanText(file.name?.replace(/\.json$/i, ''), 'Graph'));
    onProgress?.(1, 1);
    return result;
  }
  const paths = selected.map(file => ({ file, path: filePath(file) })).filter(({ path }) => !hidden(path));
  // Strip the browser's selected folder wrapper when it is shared by all files.
  const wrapper = mode === 'folder' && paths.length && paths.every(({ path }) => path.includes('/') && path.split('/')[0] === paths[0].path.split('/')[0])
    ? paths[0].path.split('/')[0] : '';
  const entries = paths.map(({ file, path }) => ({ file, path: wrapper ? path.slice(wrapper.length + 1) : path }))
    .filter(({ path }) => mode === 'folder' || markdown.test(path))
    .sort((a, b) => compare(a.path, b.path));
  if (!entries.length) fail('No visible files to import.');
  let total = 0;
  const seen = new Set();
  for (const { file, path } of entries) {
    if (seen.has(path)) fail('Duplicate file path: ' + path);
    seen.add(path);
    if (!Number.isSafeInteger(file.size) || file.size < 0) fail('Invalid file size.');
    if (markdown.test(path)) {
      if (file.size > limits.note) fail('Note exceeds the 1 MiB limit: ' + path);
      total += file.size;
      if (total > limits.markdown) fail('Markdown exceeds the 32 MiB limit.');
    }
  }
  const graph = graphBuilder(cleanText(wrapper || (mode === 'markdown' ? 'Markdown vault' : 'Local folder')));
  const folders = new Map(), notes = new Map(), allFiles = new Map(), byName = new Map();
  const root = graph.node('root', data(wrapper || 'Vault', '', 'root'));
  function folder(path) {
    if (!path) return root;
    if (folders.has(path)) return folders.get(path);
    const parent = folder(dirname(path));
    const id = graph.node('folder:' + path, data(basename(path), path, 'folder', dirname(path)));
    folders.set(path, id);
    graph.edge(parent, id, 'hierarchy');
    return id;
  }
  for (const { file, path } of entries) {
    checkAbort(signal);
    const isNote = markdown.test(path);
    const id = graph.node('file:' + path, data(isNote ? stem(path) : basename(path), path, isNote ? 'note' : 'file', dirname(path), file.size));
    allFiles.set(path, id);
    graph.edge(folder(dirname(path)), id, 'hierarchy');
    if (isNote) {
      notes.set(path, id);
      const key = stem(path).toLocaleLowerCase('en-US');
      const candidates = byName.get(key) ?? [];
      candidates.push(path);
      byName.set(key, candidates);
    }
  }
  let done = 0;
  for (const { file, path } of entries) {
    checkAbort(signal);
    if (notes.has(path)) {
      const { refs, skipped } = references(await readText(file, signal));
      if (skipped) graph.warn('Overlong link or tag in ' + path);
      const reported = new Set();
      const warnOnce = (kind, target) => {
        const key = kind + ':' + target;
        if (!reported.has(key)) { reported.add(key); graph.warn(kind + ' link in ' + path + ': ' + target); }
      };
      for (const { kind, target } of refs) {
        if (kind === 'tag') {
          const tag = target.toLocaleLowerCase('en-US');
          graph.edge(notes.get(path), graph.node('tag:' + tag, data('#' + tag, tag, 'tag', 'Tags')), 'tag');
          continue;
        }
        const absolute = target.startsWith('/');
        const raw = absolute ? target.slice(1) : target;
        const relative = resolveRelative(absolute ? '' : dirname(path), raw);
        const candidates = relative ? [relative, relative + '.md', relative + '.markdown'] : [];
        if (kind === 'wiki' && !absolute && raw.includes('/') && !raw.startsWith('.')) {
          candidates.push(raw, raw + '.md', raw + '.markdown');
        }
        let match = candidates.find(p => allFiles.has(p));
        let ambiguous = false;
        if (!match && kind === 'wiki' && !absolute && !raw.includes('/')) {
          const found = byName.get(raw.replace(markdown, '').toLocaleLowerCase('en-US')) ?? [];
          if (found.length === 1) match = found[0];
          else if (found.length > 1) { warnOnce('Ambiguous', target); ambiguous = true; }
        }
        if (match) graph.edge(notes.get(path), allFiles.get(match), 'reference');
        else if (!ambiguous) warnOnce('Unresolved', target);
      }
    }
    onProgress?.(++done, entries.length);
  }
  checkAbort(signal);
  return graph.result();
}

function jsonGraph(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected a graph or corpus manifest.');
  if (value.schema === 'forcegraph_local_corpus_manifest_v1') {
    if (!Array.isArray(value.records) || value.records.length > limits.nodes) fail('Corpus exceeds the 20,000 record limit.');
    validateCorpusManifest(value);
    const graph = graphBuilder(cleanText(value.archive, name));
    const root = graph.node('root', data(value.archive, '', 'root'));
    const folders = new Map();
    function folder(path) {
      if (!path) return root;
      if (folders.has(path)) return folders.get(path);
      if (path.length > limits.path) fail('Corpus path exceeds the limit.');
      const parent = folder(dirname(path));
      const id = graph.node('folder:' + path, data(basename(path), path, 'folder', dirname(path)));
      folders.set(path, id);
      graph.edge(parent, id, 'hierarchy');
      return id;
    }
    for (const record of value.records) {
      if (record.path.length > limits.path) fail('Corpus path exceeds the limit.');
      if (hidden(record.path)) continue;
      if (record.kind === 'directory') folder(record.path);
      else graph.edge(folder(dirname(record.path)), graph.node('file:' + record.path,
        data(basename(record.path), record.path, 'file', dirname(record.path), record.size)), 'hierarchy');
    }
    return graph.result();
  }
  if (!Array.isArray(value.nodes) || !Array.isArray(value.links)) fail('Graph JSON needs nodes and links arrays.');
  if (!value.nodes.length) fail('Graph JSON must contain at least one node.');
  if (value.nodes.length > limits.nodes || value.links.length > limits.links) fail('Graph exceeds the node or link limit.');
  const graph = graphBuilder(cleanText(value.name, name)), ids = new Map();
  function key(id) {
    if (id && typeof id === 'object') id = id.id;
    if ((typeof id !== 'string' || !id || id.length > 1024) && !Number.isSafeInteger(id)) fail('Graph IDs must be strings or safe integers.');
    return typeof id + ':' + id;
  }
  for (const node of value.nodes) {
    if (!node || typeof node !== 'object') fail('Invalid graph node.');
    const id = key(node.id), d = node.data && typeof node.data === 'object' ? node.data : node;
    if (ids.has(id)) fail('Duplicate graph node ID.');
    const group = Number.isFinite(d.group) ? String(d.group) : cleanText(d.group);
    const label = cleanText(d.label, cleanText(d.name, cleanText(node.label, cleanText(node.name, String(node.id)))));
    ids.set(id, graph.node(id, data(label, cleanText(d.path), cleanText(d.kind, 'node'), group,
      Number.isSafeInteger(d.size) && d.size >= 0 ? d.size : 0)));
  }
  for (const link of value.links) {
    if (!link || typeof link !== 'object') fail('Invalid graph link.');
    const source = ids.get(key(link.source)), target = ids.get(key(link.target));
    if (source === undefined || target === undefined) fail('Graph link references a missing node.');
    graph.edge(source, target, cleanText(link.data?.kind, cleanText(link.kind, 'reference')), true);
  }
  return graph.result();
}
