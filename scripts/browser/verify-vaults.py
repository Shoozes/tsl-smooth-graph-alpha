"""Run after pnpm run build:pages with Chromium and Python Playwright installed."""
import base64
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


def check_board(page, flat=False, warm=False):
    # Hide labels, controls and pulses. Require actual copper contacts and
    # the green substrate, so an ordinary grid of spheres cannot pass.
    hide = '.camera,#levels,#context,#backend' + ('' if flat else ',#plot')
    image = page.locator('#plot' if flat else '#gpu').screenshot(
        scale='css', style=hide + '{visibility:hidden!important}')
    counts = page.evaluate("""async ([png,warm]) => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + png
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(image, 0, 0)
        const pixels = ctx.getImageData(0, 0, image.width, image.height).data
        let gold = 0, pcb = 0
        for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i], g = pixels[i+1], b = pixels[i+2]
            if (r > 105 && r > g * 1.21 && g > b * 1.3) gold++
            if (warm ? r > 40 && r < 85 && r > g * 1.23 && g > b
                     : g > 34 && g > r * 1.24 && Math.abs(g-b) < 12) pcb++
        }
        return [gold, pcb]
    }""", [base64.b64encode(image).decode('ascii'), warm])
    assert counts[0] > 80 and counts[1] > 1000, ('Missing board parts', counts)


def check_depth(page, touch, backend):
    def level(name, nodes):
        page.wait_for_function("""([name,nodes]) =>
            document.querySelector('#stage').dataset.depth === name &&
            Number(document.querySelector('#gpu').dataset.nodes) === nodes &&
            document.querySelector('#plot').style.opacity === ''""", arg=[name, nodes])
        assert page.inner_text('#backend') == backend
        assert page.get_attribute('[data-level=' + name + ']', 'aria-pressed') == 'true'
        assert page.get_attribute('#gpu', 'data-draws') == '2'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    box = page.locator('#plot').bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    if touch:
        # Send real browser touch events, with both contacts active through the level change.
        session = page.context.new_cdp_session(page)
        def pinch(start, end):
            for i in range(7):
                radius = start + (end-start)*i/6
                fingers = [dict(x=x+side*radius, y=y, id=j) for j, side in enumerate((-1, 1))]
                session.send('Input.dispatchTouchEvent', dict(type='touchStart' if not i else 'touchMove', touchPoints=fingers))
            session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        pinch(82, 52)
        level('topics', 55)
        pinch(52, 82)
        level('map', 979)
        page.tap('#plus')
        level('classes', 29)
        pinch(52, 82)
        session.detach()
    else:
        page.mouse.move(x, y)
        page.mouse.wheel(0, 120)
        level('topics', 55)
        page.locator('#plot').press('+')
        level('map', 979)
        page.locator('#plot').press('+')
        level('classes', 29)
        page.mouse.wheel(0, -120)
    level('members', 11)
    checks['check_visible_graph'](page, '#plot,.camera,#backend,#levels,#context{visibility:hidden!important}', '#gpu')
    assert page.inner_text('#methods') == '4 methods' and page.inner_text('#properties') == '6 properties'
    page.fill('#query', 'Mesh.raycast')
    page.press('#query', 'Enter')
    assert 'raycaster : Raycaster' in page.inner_text('#signature')
    assert 'depth=members' in page.url and 'raycast' not in page.url
    page.reload()
    level('members', 11)
    assert page.inner_text('#label') == 'Mesh.raycast()'
    activate = page.tap if touch else page.click
    trigger = '[data-theme-button]'
    activate(trigger)
    page.locator('#theme-options').wait_for()
    page.keyboard.press('Escape')
    page.locator('#theme-options').wait_for(state='hidden')
    assert page.locator(trigger).evaluate('button => button === document.activeElement')
    for theme in ('ember', 'iris', 'daylight', 'aurora'):
        activate(trigger)
        activate('[data-theme-option=' + theme + ']')
        assert page.get_attribute('html', 'data-palette') == theme
        assert 'theme=' + theme in page.url and 'depth=members' in page.url
        assert page.inner_text('#label') == 'Mesh.raycast()'
        assert 'raycaster : Raycaster' in page.inner_text('#signature')
        level('members', 11)
    assert page.evaluate('Object.values(localStorage)') == ['aurora']
    print(backend, 'four palettes, keyboard dismissal and member state retained', flush=True)
    for preset in ('board', 'night-shift', 'color', 'gallery'):
        page.select_option('#view', preset)
        level('members', 11)
        assert page.get_attribute('#stage', 'data-view') == preset
        assert page.inner_text('#label') == 'Mesh.raycast()'
        if preset == 'board':
            check_board(page)
            # A palette change must reach the instanced hardware without a
            # second render from orbiting or toggling the dimension.
            for theme in ('ember', 'aurora'):
                activate(trigger)
                activate('[data-theme-option=' + theme + ']')
                check_board(page, warm=theme == 'ember')
            activate('#dimension')
            page.get_by_text('Canvas 2D', exact=True).wait_for()
            check_board(page, flat=True)
            activate('#dimension')
            page.get_by_text(backend, exact=True).wait_for()
    print(backend, 'member retained through board, flat board, film and flowchart', flush=True)
    page.fill('#query', 'Mesh.geometry')
    page.locator('#results button').first.click()
    assert page.inner_text('#signature') == '.geometry : BufferGeometry'
    page.locator('#plot').press('Escape')
    level('classes', 29)
    assert page.inner_text('#label') == 'Mesh'
    page.click('[data-level=members]')
    page.locator('#edges button').filter(has_text='base class').click()
    level('members', 82)
    assert page.inner_text('#label') == 'Object3D'
    page.fill('#query', 'Object3D.position')
    page.press('#query', 'Enter')
    assert page.inner_text('#signature') == '.position : Vector3'
    page.click('#reset')
    level('map', 979)
    assert 'depth=' not in page.url and 'node=' not in page.url
    print(backend, 'semantic zoom, members, signatures, base class, reload and reset', flush=True)


def inspect(browser, base, touch):
    page = browser.new_page(viewport=dict(width=390, height=844) if touch else dict(width=1366, height=800),
                            has_touch=touch, is_mobile=touch, reduced_motion='reduce' if touch else 'no-preference')
    page.set_default_timeout(10000)
    errors, requests = [], []
    page.on('pageerror', lambda error: errors.append(str(error)[:300]))
    page.on('console', lambda m: errors.append(m.text[:300])
            if m.type == 'error' or 'GPUValidationError' in m.text else None)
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
        if slug == 'board':
            check_board(page)
        elif slug in ('gallery', 'night-shift'):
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
        if slug == 'board':
            check_board(page)
        activate('#action')
        ready()
        activate('#reset')
    page.select_option('#view', 'gallery')
    page.reload()
    ready()
    assert page.get_attribute('#gpu', 'data-nodes') == '979'
    assert page.get_attribute('#gpu', 'data-links') == '2160'
    checks['check_visible_graph'](page, '#plot,.camera,#backend{visibility:hidden!important}', '#gpu')
    check_depth(page, touch, backend)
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
    page.select_option('#view', 'board')
    check_board(page, flat=True)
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
