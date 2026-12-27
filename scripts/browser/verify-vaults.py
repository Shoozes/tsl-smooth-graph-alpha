"""Run after pnpm run build:pages with Chromium and Python Playwright installed."""
import functools
import json
import runpy
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

checks = runpy.run_path(str(Path(__file__).with_name('verify-films.py')))
route = 'showcase/vault/index.html'


class NavigationHandler(checks['Handler']):
    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            # Navigating to the next demo cancels pending preview downloads.
            pass


def payload(name, data):
    if isinstance(data, str):
        return dict(name=name, mimeType='text/markdown', buffer=data.encode())
    return dict(name=name, mimeType='application/json', buffer=json.dumps(data).encode())


def inspect(browser, base, touch):
    page = browser.new_page(viewport=dict(width=390, height=844) if touch else dict(width=1366, height=800),
                            has_touch=touch, is_mobile=touch, reduced_motion='reduce' if touch else 'no-preference')
    page.set_default_timeout(10000)
    errors, requests = [], []
    page.on('pageerror', lambda error: errors.append(str(error)[:300]))
    page.goto(base + route + '?view=board' + ('&backend=webgl2' if touch else ''))
    page.on('request', lambda req: requests.append((req.method, req.url)))

    def activate(selector):
        locator = page.locator(selector).first
        locator.tap() if touch else locator.click()

    def upload(kind, files):
        with page.expect_file_chooser() as picker:
            activate('[data-open=' + kind + ']')
        picker.value.set_files(files)

    def ready():
        page.wait_for_function("['WebGPU','WebGL2'].includes(document.querySelector('#backend').textContent)")
        page.evaluate('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')

    nodes = [dict(id=i, name='Station ' + str(i), group=i % 3) for i in range(24)]
    links = [dict(source=(i-1)//2, target=i, kind='reports') for i in range(1, 24)]
    upload('json', payload('LocalProbe.json', dict(name='LocalProbe', nodes=nodes, links=links)))
    ready()
    backend = page.inner_text('#backend')
    if touch:
        assert backend == 'WebGL2'
    options = page.locator('#view option').evaluate_all('o => o.map(el => el.value)')
    assert len(set(options)) == len(options) == 26
    routes = {}
    for slug in options:
        page.select_option('#view', slug)
        ready()
        assert page.inner_text('#name') == 'LocalProbe'
        assert page.inner_text('#label') == 'Station 1', slug
        assert page.inner_text('#backend') == backend, slug
        routes[slug] = page.locator('#back').evaluate('el => el.href')
        assert 'LocalProbe' not in page.url and 'view=' + slug in page.url
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert int(page.get_attribute('#gpu', 'data-draws')) == 2
        assert int(page.get_attribute('#gpu', 'data-links')) > 0
        assert int(page.get_attribute('#gpu', 'data-nodes')) >= 4
        if slug in ('gallery', 'board', 'night-shift'):
            checks['check_visible_graph'](page, '#plot,.camera,#backend{visibility:hidden!important}', '#gpu')
        activate('#action')
        ready()
        assert page.inner_text('#backend') == backend, slug
        if slug == 'board':
            assert '4 of 24 nodes' in page.inner_text('#counts')
        elif slug == 'flow':
            assert page.inner_text('#label') == 'Station 3'
        elif slug == 'pinned':
            assert page.inner_text('#action') == 'Unpin'
        activate('#reset')
    print(backend, '26 views and actions', flush=True)
    page.select_option('#view', 'board')
    page.fill('#query', 'Station 23')
    activate('#results button')
    assert page.inner_text('#label') == 'Station 23'
    activate('#edges button')
    assert page.inner_text('#label') == 'Station 11'
    for button in ('#focus', '#plus', '#minus', '#fit', '#dimension'):
        activate(button)
    page.wait_for_function("document.querySelector('#backend').textContent === 'Canvas 2D'")
    checks['check_visible_graph'](page, '.camera,#backend{visibility:hidden!important}', '#plot')
    activate('#dimension')
    ready()
    activate('#replace')
    upload('json', payload('bad.json', dict(nodes=[dict(id=1)], links=[dict(source=1, target=2)])))
    page.get_by_text('Graph link references a missing node.', exact=True).wait_for()
    activate('#cancel')
    assert page.inner_text('#label') == 'Station 11'
    # Keep a read pending until after cancellation, then let the stale result arrive.
    page.evaluate("""() => {
        const read = File.prototype.text
        File.prototype.text = function() {
            File.prototype.text = read
            return new Promise(resolve => { window.finishRead = () => resolve('#late') })
        }
    }""")
    activate('#replace')
    upload('markdown', payload('late.md', '#late'))
    page.wait_for_function('!!window.finishRead')
    activate('#cancel')
    page.evaluate('() => window.finishRead()')
    ready()
    assert page.inner_text('#name') == 'LocalProbe'
    activate('#replace')
    upload('markdown', [payload('LocalProbe.md', '[[Beta|test]] #sky [[Missing]]'), payload('Beta.md', '[[LocalProbe]]')])
    ready()
    assert page.inner_text('#counts') == '4 nodes · 5 links'
    assert 'Missing' in page.text_content('#warnings')
    page.fill('#query', '#sky')
    page.locator('#query').press('Enter')
    assert page.inner_text('#label') == '#sky'
    activate('#replace')
    with tempfile.TemporaryDirectory(prefix='LocalProbe') as folder:
        root = Path(folder)
        (root / 'Maps').mkdir()
        (root / 'Maps' / 'Alpha.md').write_text('[[Beta]] [image](../picture.png)', encoding='utf8')
        (root / 'Beta.md').write_text('#sky', encoding='utf8')
        (root / 'picture.png').write_bytes(b'not decoded')
        (root / '.hidden.md').write_text('#excluded', encoding='utf8')
        upload('folder', str(root.resolve()))
        ready()
        assert page.inner_text('#counts') == '6 nodes · 7 links', page.inner_text('body')
        page.fill('#query', 'Maps/Alpha')
        activate('#results button')
        assert page.inner_text('#label') == 'Alpha'
        assert 'Beta' in page.inner_text('#edges') and 'picture.png' in page.inner_text('#edges')
    activate('#replace')
    upload('json', str(Path('examples/corpus/sample-manifest.json').resolve()))
    ready()
    assert page.inner_text('#counts') == '89 nodes · 88 links'
    activate('#clear')
    assert page.is_visible('#start')
    assert not page.text_content('#label') and not page.text_content('#edges') and not page.input_value('#query')
    assert not page.get_attribute('#gpu', 'data-nodes')
    assert page.evaluate('localStorage.length + sessionStorage.length') == 0
    assert all(method == 'GET' and url.startswith(base) and 'LocalProbe' not in url for method, url in requests)
    assert not errors, errors[:3]
    print(backend, 'JSON, Markdown, directory, corpus, recovery and clear', flush=True)
    activate('#three')
    ready()
    assert 'example=three' in page.url
    assert page.inner_text('#name') == 'Three.js documentation'
    assert page.inner_text('#label') == 'Mesh'
    assert page.get_attribute('#source', 'href').endswith('/docs/pages/Mesh.html.md')
    for slug in options:
        page.select_option('#view', slug)
        ready()
        assert page.inner_text('#backend') == backend, slug
        assert page.inner_text('#label') == 'Mesh', slug
        assert 'example=three' in page.url and 'view=' + slug in page.url
        expected = (979, 2160)
        if slug in ('expandable', 'solar-weather'):
            expected = (33, 80)  # Mesh and its distinct one-hop neighbors
        elif slug in ('dynamic', 'tidal-archive', 'crowd-test'):
            expected = (245, 795)
        actual = tuple(int(page.get_attribute('#gpu', key)) for key in ('data-nodes', 'data-links'))
        assert actual == expected, (slug, actual)
        activate('#action')
        ready()
        activate('#reset')
    page.select_option('#view', 'gallery')
    page.reload()
    ready()
    assert page.get_attribute('#gpu', 'data-nodes') == '979'
    assert page.get_attribute('#gpu', 'data-links') == '2160'
    checks['check_visible_graph'](page, '#plot,.camera,#backend{visibility:hidden!important}', '#gpu')
    activate('[data-topic="tsl/introduction/architecture.md"]')
    assert page.inner_text('#label') == 'Architecture'
    activate('[data-topic="api/WebGPURenderer.md"]')
    assert page.inner_text('#location') == 'api/WebGPURenderer.md'
    page.fill('#query', 'api/Mesh.md')
    activate('#results button')
    assert page.inner_text('#label') == 'Mesh'
    activate('#replace')
    upload('json', payload('LocalProbe.json', dict(nodes=nodes, links=links)))
    ready()
    assert 'example=' not in page.url and page.is_hidden('#topics') and not page.get_attribute('#source', 'href')
    assert all(method == 'GET' and url.startswith(base) and 'LocalProbe' not in url for method, url in requests)
    assert not errors, errors[:3]
    print(backend, 'Three.js in 26 views, deep link, search, topics and local replacement', flush=True)
    for slug, original in routes.items():
        page.goto(original)
        link = page.locator('[data-vault]')
        link.wait_for()
        expected = base + route + '?view=' + slug
        page.wait_for_function("url => document.querySelector('[data-vault]').href === url", arg=expected)
        assert link.count() == 1 and link.is_visible(), slug
    activate('[data-vault]')
    page.wait_for_url(expected)
    assert page.input_value('#view') == slug
    assert not errors, errors[:3]
    print(backend, '26 original links', flush=True)
    page.close()


def check_fallback(browser, base):
    page = browser.new_page(viewport=dict(width=320, height=568))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""Object.defineProperty(navigator, 'gpu', {value: undefined})
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(k,...args) {
        return k.startsWith('webgl') ? null : get.call(this,k,...args)
      }""")
    page.goto(base + route + '?view=expandable')
    graph = dict(nodes=[dict(id=1, label='<img src="missing">')], links=[])
    page.set_input_files('#json', payload('single.json', graph))
    page.get_by_text('Canvas · 3D unavailable', exact=True).wait_for(timeout=10000)
    assert page.inner_text('#counts') == '1 node · 0 links'
    assert page.inner_text('#label') == graph['nodes'][0]['label']
    assert not page.locator('img').count() and page.is_disabled('#action')
    page.click('#focus')
    checks['check_visible_graph'](page, '.camera,#backend{visibility:hidden!important}', '#plot')
    page.reload()
    assert page.is_visible('#start') and not page.text_content('#label')
    assert not errors, errors
    page.close()
    print('No GPU, isolated node, text labels and refresh passed')


if __name__ == '__main__':
    directory = Path('.artifacts/pages')
    assert (directory / 'pages-manifest.json').is_file()
    handler = functools.partial(NavigationHandler, directory=directory)
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(channel='chromium', args=['--enable-gpu', '--use-angle=d3d11'])
        try:
            for touch in (False, True):
                inspect(browser, f'http://127.0.0.1:{server.server_port}/project/', touch)
            check_fallback(browser, f'http://127.0.0.1:{server.server_port}/project/')
            print('Chromium', browser.version, 'desktop and touch emulation passed')
        finally:
            browser.close()
            server.shutdown()
