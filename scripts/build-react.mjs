import { build } from 'esbuild';
import { mkdir, readFile, realpath, lstat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
export async function reactAssets() {
  const files = new Map();
  for (const file of ['index.html', 'stations.js']) {
    const input = path.join(root, 'examples/react', file);
    if ((await realpath(input)) !== input) throw Error('React example inputs must be local files.');
    files.set(file, await readFile(input));
  }
  const result = await build({
    entryPoints: [path.join(root, 'examples/react/stations.js')],
    write: false,
    bundle: true,
    format: 'esm',
    minify: true,
    legalComments: 'eof',
    define: { 'process.env.NODE_ENV': '"production"' }
  });
  files.set('app.js', result.outputFiles[0].contents);
  for (const name of ['react', 'react-dom', 'three'])
    files.set(name + '-LICENSE.txt', await readFile(path.join(root, 'node_modules', name, 'LICENSE')));
  const reactRequire = createRequire(await realpath(path.join(root, 'node_modules/react-dom/package.json')));
  const scheduler = reactRequire.resolve('scheduler');
  files.set('scheduler-LICENSE.txt', await readFile(path.join(path.dirname(scheduler), 'LICENSE')));
  return files;
}

export async function buildReactExample() {
  const output = path.join(root, '.artifacts/react');
  await mkdir(output, { recursive: true });
  if ((await realpath(output)) !== output) throw Error('React example output must stay in the build root.');
  for (const [file, bytes] of await reactAssets()) {
    const dest = path.join(output, file);
    const info = await lstat(dest).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (info && (!info.isFile() || info.nlink !== 1)) throw Error('Expected an unlinked React build output.');
    await writeFile(dest, bytes);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildReactExample();
