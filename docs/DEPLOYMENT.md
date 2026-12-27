# Static demo deployment

The showcase is a static website. It serves the built library, local Three.js
modules, two used addons, and synthetic example assets from one origin. There
is no runtime CDN, application server, remote corpus, or npm install fallback.

## Build and verify

Use Node 24 and the pinned pnpm 11.19.0 from [package.json](../package.json):

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run check
node scripts/build-pages.mjs
```

The last command writes `.artifacts/pages/`. It copies the three public example
trees, JavaScript build output and source maps, corresponding TypeScript
sources, four Three build modules, OrbitControls, BloomNode, and license
notices. It neither installs dependencies nor builds TypeScript. Missing build
output or a Three version that differs from the development pin stops export.
Inputs cannot contain symlinks. Existing output is replaced only when it has a
generated Pages manifest; failures during copying preserve the previous build.

`pages-manifest.json` records every emitted file's size and SHA-256, the lockfile
hash, and a combined inventory fingerprint. It contains no timestamp or local
machine path. The manifest excludes itself to avoid a circular hash. It is a
static build receipt, separate from `PUBLIC_MANIFEST.json` and npm release
qualification.

The [Pages tests](../tests/tooling/pages-build.test.mjs) traverse every demo's
actual JavaScript import graph and CSS references, resolve Worker and source
map paths, verify served MIME types, and check all inventory bytes beneath
`/tsl-smooth-graph-alpha/`. They also check deterministic rebuilds and failure
preservation. These checks prove static routing, not GPU execution.

## GitHub Pages

The [workflow](../.github/workflows/pages.yml) runs checks, builds, and uploads
the static artifact on `main` pushes or manual dispatch. A read-only Pages API
preflight then checks the publishing source. A missing site (HTTP 404) or
legacy branch source writes an exact owner action to the workflow summary and
skips deployment. Unauthorized, failed, or malformed API responses fail the
preflight rather than being treated as a disabled site. Only a verified
`build_type: workflow` permits the deploy job. Deployment uses GitHub's Pages
artifact flow and the `github-pages` environment. A dispatch from another
branch may build an artifact but does not deploy it.

One repository setting is required: **Settings → Pages → Build and deployment
→ Source → GitHub Actions**. The workflow uses the normal `GITHUB_TOKEN`; it
does not attempt to enable Pages with administrator credentials. Repository
or environment rules may require an owner to enable Actions or approve a
deployment. A successful build alone does not mean the site is live: the
`deploy` job must succeed and its environment URL must load.

After selecting the publishing source, run **Actions → Demo Pages → Run
workflow** on `main`. The next workflow run reads the setting again; no extra
repository variable or token is needed.

The [public showcase](https://shoozes.github.io/tsl-smooth-graph-alpha/) loads
scripts, styles and navigation relative to the project prefix. The share cards
on the root and film viewer use absolute URLs for this site and its preview
image. To share a different deployment, update `site` in the
[Pages builder](../scripts/build-pages.mjs) and its [preview test](../tests/tooling/pages-build.test.mjs).

| Route after the site prefix | Content |
| --- | --- |
| `index.html` | Redirect to the film viewer and links to the original showcase |
| `showcase/films/index.html` | Interactive film viewer with a scene selector and static previews |
| `react/index.html` | Bundled React migration example and accompanying licenses |
| `showcase/index.html` | Gallery and main GPU graph |
| `showcase/vault/index.html?example=three` | Three.js documentation graph. Add `&view=board` for the motherboard or `&view=expandable` to explore one hop at a time. |
| `showcase/vault/index.html?view=board` | Local [Vault viewer](../README.md#explore-your-own-vault) with the motherboard preset. The URL selects a view. Each visitor opens their own files. Add `&backend=canvas2d` for 2D or `&backend=webgl2` to request WebGL2. |
| `showcase/examples/flowcharts/index.html` | 3D and SVG flowcharts with direct links via `#launch`, `#color`, `#grid` and `#board`. Use `?view=2d#board` to open the SVG motherboard without loading Three.js. |
| `showcase/examples/flowcharts/index.html?chip=cpu&gate=1#board` | Start inside the simulated CPU at its first XOR gate. Omit `gate` to see the whole die. Chip IDs are `ram`, `nvme`, `cpu`, `gpu`, `igpu`, `mux`, `panel` and `hdmi`. Gate numbers run from 1 to 4096. SVG fallback opens the board. |
| `showcase/examples/search-scan/index.html` | Search scan with GPU and explicit Canvas2D fallback |
| `corpus/index.html` | Synthetic Corpus Atlas |
| `pages-manifest.json` | Static artifact inventory and fingerprint |

Flowchart links accept `?zoom=overview` for groups or `?zoom=detail` for individual operations before any scene fragment. For example, `?view=2d&zoom=detail#board` opens the expanded SVG motherboard. The default is the standard 3D diagram, with SVG fallback when GPU rendering is unavailable.

Open individual example pages through the gallery. JavaScript modules require
HTTP(S); opening exported HTML directly as `file://` is not a supported run
method. The local example server can exercise project-relative routes before
deployment:

```sh
FORCEGRAPH_BASE_PATH=/tsl-smooth-graph-alpha node scripts/showcase-server.mjs
```

This environment-variable syntax is for POSIX shells. In PowerShell, set
`$env:FORCEGRAPH_BASE_PATH = '/tsl-smooth-graph-alpha'`, then run the same Node
command. The server prints the full URLs.

## Three.js example vault

The viewer loads a [compact index](../examples/showcase/vault/three-index.js) when someone selects **Explore Three.js** or visits the example URL. It covers 829 API pages, 82 TSL sections and 10 manual chapters from [Three.js at the pinned revision](https://github.com/mrdoob/three.js/tree/1a1c86699f9c38d4bef1cf51652e5f0e0680d745) under the [Three.js MIT license](licenses/three-MIT.txt). The document map adds 58 grouping nodes. At the widest zoom, 55 topics group the pages and combine the links between groups. Zooming in isolates a topic and then the selected class. The [member index](../examples/showcase/vault/three-members.js) contains 3,742 methods and 3,241 properties declared on 762 API pages. The viewer loads both indexes only for this example. A copied member URL includes the page and declaration index for this revision. It distinguishes hierarchy, inheritance and links between included pages. The original pages open on GitHub only when a visitor follows a source link.

For maintainers with the reviewed Three.js documentation pack from RAG Method Alpha, run `node scripts/build-three-vault.mjs <path-to-threejs-docs.pack.json> --check` to verify both indexes. Omit `--check` to regenerate them. The generator verifies the pack and document digests before extracting metadata. The static build uses the checked-in indexes and requires no external vault, document bodies or network access.

## Rendering and release boundary

Most examples require a working WebGPU or WebGL2 context. The gallery keeps
its navigation available if renderer initialization fails, disables the
unusable graph controls, and links to Search scan. Search scan's Canvas2D
fallback approximates its shader halo and does not prove TSL/GPU parity.
Search scan also restarts once in Compatibility mode when GPU initialization,
a renderer-reported shader error, or device loss fails after capability probing.
Its visible Compatibility mode link can be used when a device reports no error
but still produces an empty scene. Renderer setup and shader execution are
separate from successful static deployment.
Browser/backend evidence must name which renderer actually ran.

Publishing this website does not publish the npm package or qualify a new
library release. The package's reviewed inventory and packaging checks remain
separate. Do not describe a live Canvas demo as a GPU performance result.

## Workflow sources

Actions are pinned to commit SHAs in the workflow. Pins were resolved against
the official repositories; update them deliberately with renewed checks.

- [GitHub Pages custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Selecting a Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [Pages configuration REST API](https://docs.github.com/en/rest/pages/pages#get-a-github-pages-site)
- [Node setup action](https://github.com/actions/setup-node/tree/48b55a011bda9f5d6aeb4c2d9c7362e8dae4041e)
- [pnpm setup action](https://github.com/pnpm/action-setup/tree/fdbc4fdcf7d143a5d0a39e9a02e103b13e309024)
- [Pages configuration action](https://github.com/actions/configure-pages/tree/983d7736d9b0ae728b81ab479565c72886d7745b)
- [Pages artifact action](https://github.com/actions/upload-pages-artifact/tree/7b1f4a764d45c48632c6b24a0339c27f5614fb0b)
- [Pages deployment action](https://github.com/actions/deploy-pages/tree/d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e)
