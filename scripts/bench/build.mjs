import { build } from 'esbuild';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const dir = '.artifacts/bench';
await mkdir(dir, { recursive: true });
const compare = path.resolve('.artifacts/compare/node_modules');
for (const variant of ['stage', 'original', 'upstream']) {
  await build({
    entryPoints: ['scripts/bench/' + variant + '.js'],
    bundle: true,
    format: 'esm',
    outfile: dir + '/' + variant + '.js',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    nodePaths: [compare],
    alias:
      variant === 'upstream'
        ? Object.fromEntries(['react', 'react-dom'].map((name) => [name, path.join(compare, name)]))
        : {}
  });
  await writeFile(
    dir + '/' + variant + '.html',
    '<!doctype html><link rel="icon" href="data:,"><style>*{margin:0}canvas{display:block;width:960px;height:540px}</style><div id="root"></div><script type="module" src="./' +
      variant +
      '.js"></script>'
  );
}
