"""Real-browser release check. Run after pnpm run build:pages with Playwright installed."""
import argparse
import base64
import functools
import json
import subprocess
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        if len(args)>2 and str(args[2]).startswith(('4','5')):
            print('HTTP failure', self.path,flush=True)

    def translate_path(self, path):
        if not path.startswith('/project/'):
            return str(Path(self.directory) / '.missing')
        result = Path(super().translate_path(path[8:])).resolve()
        if not result.is_relative_to(Path(self.directory).resolve()):
            return str(Path(self.directory) / '.missing')
        return str(result)


def check_stations(page):
    canvas = page.locator('canvas')
    canvas.wait_for()
    page.wait_for_function("!!document.querySelector('canvas').getContext('webgl2')")
    box = canvas.bounding_box()
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    # Seven points are stations. A single point is the train on its own draw call.
    canvas.evaluate("""canvas => {
      const gl = canvas.getContext('webgl2'), draw = gl.drawArrays.bind(gl)
      canvas.trainFrames = 0
      gl.drawArrays = (mode, first, count) => {
        if (mode === gl.POINTS && count === 1) canvas.trainFrames++
        draw(mode, first, count)
      }
    }""")
    page.get_by_text('Pause', exact=True).click()
    page.get_by_text('Send train').click()
    # Stay paused for longer than the normal 800 ms journey.
    page.wait_for_timeout(950)
    before = canvas.evaluate('c => c.trainFrames')
    assert before <= 1, 'The paused renderer is still drawing trains'
    page.get_by_text('Resume', exact=True).click()
    page.wait_for_function("n => document.querySelector('canvas').trainFrames >= n + 3", arg=before)
    page.mouse.click(x, y)
    assert 'Park' in page.locator('output').inner_text()
    page.mouse.down()
    page.mouse.move(x+28, y+36, steps=4)
    page.get_by_text('Lock stations', exact=True).press('Enter')
    page.get_by_text('Unlock stations', exact=True).wait_for()
    assert 'enableNodeDrag={false}' in page.locator('pre').inner_text()
    page.mouse.up()
    assert 'Moved Park' in page.locator('output').inner_text()
    page.get_by_text('Send train').click()
    page.mouse.move(x+28, y+36)
    page.mouse.down()
    page.mouse.move(x+40, y+50)
    page.get_by_text('Unlock stations', exact=True).press('Enter')
    page.get_by_text('Lock stations', exact=True).wait_for()
    assert 'enableNodeDrag={true}' in page.locator('pre').inner_text()
    page.mouse.up()
    assert 'Harbor' in page.locator('output').inner_text(), 'Pan ended as a drag'
    page.get_by_text('Fit', exact=True).click()
    page.set_viewport_size({'width': 360, 'height': 755})
    page.wait_for_function("""() => {
      const c = document.querySelector('canvas')
      return c.width === c.clientWidth && document.documentElement.scrollWidth <= innerWidth
    }""")
    box = canvas.bounding_box()
    for label, side in [('Market', -1), ('Observatory', 1)]:
        page.mouse.move(box['x'] + box['width']*(0.5+side/2.64), box['y']+box['height']/2)
        assert canvas.get_attribute('title') == label, 'Station clipped on resize: ' + label
    page.set_viewport_size({'width': 1366, 'height': 768})


def check_visible_graph(page, style=None, selector='canvas'):
    # WebKit may draw to the GL buffer without presenting it. Read the composited screenshot.
    png = page.locator(selector).screenshot(scale='css', animations='disabled', style=style)
    lit = page.evaluate("""async png => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + png
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(image, 0, 0)
        const pixels = ctx.getImageData(5, 5, image.width - 10, image.height - 10).data
        let count = 0
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 180) count++
        return count
    }""", base64.b64encode(png).decode('ascii'))
    assert lit > 100, ('Missing graph pixels', lit)
    return png


def check_layout_changes(page):
    canvas = page.locator('canvas').element_handle()
    try:
        for engine in ('Local', 'Worker'):
            page.get_by_text('Pause', exact=True).click()
            page.get_by_text('Layout ·').click()
            assert page.get_by_text('Resume', exact=True).is_visible()
            assert ('workerFactory={workerFactory}' in page.locator('pre').inner_text()) == (engine == 'Worker')
            assert canvas.evaluate('el => el === document.querySelector("canvas")')
            assert page.locator('canvas').count() == 1
            paused = check_visible_graph(page)
            page.get_by_text('Resume', exact=True).click()
            page.wait_for_function("engine=>document.querySelector('output').textContent===engine+' layout complete'",arg=engine)
            assert check_visible_graph(page) != paused, ('Frozen layout', engine)
    finally:
        canvas.dispose()
    for _ in range(7):
        page.get_by_text('Layout ·').click()
    assert not page.locator('[role=alert]').count()


def resize_stations(page, width, height):
    page.set_viewport_size({'width': width, 'height': height})
    page.wait_for_function("""() => {
        const c = document.querySelector('canvas')
        const ratio = Math.min(devicePixelRatio, 2)
        return c.width === Math.floor(c.clientWidth * ratio) && c.height === Math.floor(c.clientHeight * ratio)
    }""")
    check_visible_graph(page)


def check_replacements(browser, base, check_demo=False):
    # The fixture runs as a separate consumer. Only the test browser sees this bundle.
    bundle = subprocess.check_output(['node', '--input-type=module', '-e', """
        import { build } from 'esbuild'
        const result = await build({
            entryPoints: ['tests/browser/react-replacement.js'], bundle: true, write: false,
            format: 'esm', define: { 'process.env.NODE_ENV': '"development"' }
        })
        process.stdout.write(result.outputFiles[0].contents)
    """])
    page = browser.new_page(viewport={'width':390, 'height':844}, device_scale_factor=2, has_touch=True)
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)[:300]))
    try:
        if check_demo:
            page.goto(base+'react/index.html')
            page.get_by_text('Open 3D', exact=True).tap()
            assert 'ForceGraph3D' in page.locator('pre').inner_text()
            check_visible_graph(page)
            resize_stations(page, 568, 320)
            check_layout_changes(page)
            resize_stations(page, 390, 844)
        page.route(base+'react/app.js', lambda route: route.fulfill(content_type='application/javascript', body=bundle))
        page.goto(base+'react/index.html')
        page.wait_for_function('!!window.replacements')
        canvas = page.locator('canvas')
        for previous_workers, dimension in enumerate((2, 3)):
            def show(revision, layout='fixed'):
                page.evaluate('args => replacements.show(...args)', [dimension, revision, layout])
                page.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))')
            show('first')
            check_visible_graph(page)
            watch = canvas.evaluate_handle("""canvas => {
                let changes = 0
                const observer = new MutationObserver(records => changes += records.length)
                observer.observe(canvas, { attributeFilter: ['width', 'height'] })
                return { canvas, observer, get changes() { return changes } }
            }""")
            try:
                page.evaluate('replacements.pause()')
                show('reordered')
                check_visible_graph(page)
                assert canvas.evaluate('(el, watch) => el === watch.canvas', watch)
                assert watch.evaluate('w => w.changes') == 0, 'Same-size update reset the drawing buffer'
            finally:
                watch.evaluate('w => w.observer.disconnect()')
                watch.dispose()
            canvas.tap()
            assert page.evaluate('replacements.events.clicks.at(-1)') == ['reordered', 0, True]
            assert not page.evaluate("replacements.emit('first')")
            assert page.evaluate("replacements.emit('reordered')")
            show('invalid')
            assert 'Duplicate node' in page.get_by_role('alert').inner_text()
            assert not page.evaluate("replacements.emit('reordered')")
            show('recovered', 'worker')
            assert not page.get_by_role('alert').count()
            check_visible_graph(page)
            canvas.tap()
            assert page.evaluate('replacements.events.clicks.at(-1)') == ['recovered', 0, True]
            assert page.evaluate('replacements.events.started') == previous_workers
            page.evaluate('replacements.resume()')
            page.wait_for_function('replacements.events.started > replacements.events.terminated')
            if dimension == 2:
                show('fixed')
                check_visible_graph(page)
                assert page.evaluate('replacements.events.terminated') == 1
        page.evaluate('replacements.unmount()')
        events = page.evaluate('replacements.events')
        assert events['started'] == events['terminated'] == 2, events
        assert len(events['errors']) == 2 and all('Duplicate node' in e for e in events['errors']), events
        assert not canvas.count() and not errors, errors
        print('React 2D and 3D replacement, recovery, pause, Worker disposal and unmount passed', flush=True)
    finally:
        page.close()


def check_mobile_gallery(phone, base):
    for width, height in [(320, 568), (390, 844)]:
        phone.set_viewport_size({'width': width, 'height': height})
        phone.goto(base+'showcase/index.html?backend=webgl2')
        phone.wait_for_function('window.__forcegraphProof?.done')
        proof = phone.evaluate('window.__forcegraphProof')
        assert proof['status'] == 'passed', (width, proof.get('error'), proof.get('assertions'))
        presentation = proof['assertions']['presentation']
        assert presentation['noHorizontalOverflow'] and presentation['graphNotObscured']
        bounds = presentation['projectedBounds']
        canvas = phone.locator('#graph').bounding_box()
        assert 0 < bounds['minX'] < bounds['maxX'] < canvas['width'], (width, bounds)
        assert 0 < bounds['minY'] < bounds['maxY'] < canvas['height'], (height, bounds)
        clusters = phone.locator('[data-dataset="clusters"]')
        clusters.tap()
        assert clusters.get_attribute('aria-pressed') == 'true'
        phone.locator('#overview-button').tap()
        options = phone.locator('.options-panel summary')
        options.tap()
        phone.locator('.options-panel[open]').wait_for()
        phone.keyboard.press('Escape')
        assert not phone.locator('.options-panel[open]').count()
        assert options.evaluate('el => el === document.activeElement')


def check_landscape_controls(phone, base):
    phone.set_viewport_size({'width': 844, 'height': 390})
    phone.goto(base+'corpus/index.html?backend=webgl2')
    phone.wait_for_function('window.__forcegraphCorpusProof?.done')
    phone.locator('[data-control-group="view"] summary').tap()
    phone.locator('[data-overview]').tap()
    assert not phone.locator('[data-control-group][open]').count()

    for example in ('scale', 'bloom'):
        phone.goto(base+'showcase/examples/'+example+'/index.html?backend=webgl2')
        phone.wait_for_function('window.__forcegraphProof?.done')
        assert phone.evaluate('window.__forcegraphProof.status') == 'passed', example
        # Measure before Playwright can scroll an off-screen toolbar into view.
        rail = phone.locator('.example-rail').bounding_box()
        graph = phone.locator('#graph').bounding_box()
        bar = phone.locator('.interaction-bar').bounding_box()
        assert 0 <= rail['y'] and rail['y'] + rail['height'] <= graph['y']
        assert graph['y'] + graph['height'] <= bar['y'] and bar['y'] + bar['height'] <= 390
    assert phone.locator('[data-metric="backend"]').inner_text().startswith('WebGL2')
    settings = phone.locator('[data-action="settings"]')
    assert settings.get_attribute('aria-expanded') == 'false'
    settings.tap()
    strength = phone.locator('[data-bloom="strength"]')
    before = strength.input_value()
    strength.press('ArrowRight')
    assert strength.input_value() != before
    phone.keyboard.press('Escape')
    assert settings.get_attribute('aria-expanded') == 'false'
    assert settings.evaluate('button => document.activeElement === button')

    phone.set_viewport_size({'width': 568, 'height': 320})
    phone.goto(base+'showcase/examples/flow/index.html?backend=webgl2')
    phone.wait_for_function('window.__forcegraphProof?.done')
    inspector = phone.locator('[data-action="inspector"]')
    assert inspector.get_attribute('aria-expanded') == 'false'
    inspector.tap()
    assert phone.locator('[data-action="close-inspector"]').evaluate('button => document.activeElement === button')
    phone.keyboard.press('Escape')
    assert inspector.get_attribute('aria-expanded') == 'false'
    assert inspector.evaluate('button => document.activeElement === button')
    phone.goto(base+'react/index.html')
    phone.wait_for_function("document.querySelector('canvas')?.getContext('webgl2')")
    assert phone.locator('canvas').bounding_box()['height'] <= 320
    phone.locator('canvas').tap()
    assert 'Park' in phone.locator('output').inner_text()
    phone.goto(base+'showcase/examples/search-scan/index.html?backend=canvas2d')
    phone.wait_for_function('window.__searchScan?.inspect().renderedFrames > 0')
    search = phone.locator('.scan-search').bounding_box()
    controls = phone.locator('.scan-controls').bounding_box()
    assert search['y'] + search['height'] <= controls['y']
    assert controls['x'] + controls['width'] <= phone.locator('#scan-canvas').bounding_box()['x']
    phone.locator('#scan-query').fill('source')
    phone.locator('.scan-search [type=submit]').tap()
    assert phone.locator('[data-search-status]').inner_text().split()[0].isdigit()
    phone.locator('[data-action=reset]').tap()
    assert not phone.locator('#scan-query').input_value()


def check_inspector_resize(page):
    panel = page.locator('.node-inspector')
    toggle = page.locator('[aria-controls="' + panel.get_attribute('id') + '"]')
    assert toggle.get_attribute('aria-expanded') == 'true'
    assert page.locator('#graph').evaluate("""canvas => canvas.getBoundingClientRect().right <=
        document.querySelector('.node-inspector').getBoundingClientRect().left""")
    panel.locator('button, input').first.focus()
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_function("""() => {
        const tab = document.querySelector('.rail-links [aria-current]').getBoundingClientRect()
        return document.querySelector('.node-inspector').inert &&
            tab.left >= document.querySelector('.rail-links').getBoundingClientRect().left && tab.right <= innerWidth
    }""")
    assert toggle.evaluate("button => button === document.activeElement && button.ariaExpanded === 'false'")
    toggle.click()
    page.set_viewport_size({'width': 390, 'height': 760})
    page.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))')
    assert toggle.get_attribute('aria-expanded') == 'true', 'Resizing a compact view dismissed a user-opened panel'
    page.keyboard.press('Escape')
    page.set_viewport_size({'width': 1440, 'height': 900})


def check_film_navigation(page, links):
    reel = page.locator('#reel a')
    assert reel.evaluate_all('items=>items.map(el=>el.href)') == links
    canvas = page.locator('#screen').element_handle()
    def ready(index):
        slug = links[index].split('film=')[-1]
        page.wait_for_function("""slug => document.querySelector('#source').href.endsWith('/'+slug+'.js')
            && document.querySelector('#story').textContent""", arg=slug)
        assert reel.nth(index).get_attribute('aria-current') == 'page'
        assert page.locator('#play').get_attribute('aria-label') == 'Play'
        assert canvas.evaluate("c => c === document.querySelector('#screen')")
    try:
        # Home only fires an input event once playback has left zero.
        page.wait_for_function("Number(document.querySelector('#seek').value) > 0")
        page.locator('#seek').press('Home')
        reel.nth(1).click()
        ready(1)
        page.go_back()
        ready(0)
        page.evaluate("() => { for (const i of [4, 6, 7]) document.querySelectorAll('#reel a')[i].click() }")
        ready(7)
        page.locator('#next').click()
        ready(0)
        for control in ('#dismiss', '#target'):
            page.locator('summary').click()
            page.locator(control).press('Escape')
            assert page.locator('summary').evaluate('el => document.activeElement === el && !el.parentElement.open')
        page.keyboard.press('f')
        assert page.locator('#play').is_visible() and not page.locator('#reel').is_visible()
        page.keyboard.press('Space')
        page.wait_for_function("document.querySelector('#play').ariaLabel==='Pause'")
        page.keyboard.press('Escape')
        assert page.locator('#focus').evaluate('el => document.activeElement === el && el.ariaPressed === "false"')
    finally:
        canvas.dispose()


def check_flowcharts(page, base, touch=False, backend='auto'):
    def press(selector):
        button = page.locator(selector)
        button.tap() if touch else button.click()

    def diagram(count, spatial=True, size=1000):
        selector = '#labels .beacon span' if spatial else '#chart .plate'
        page.wait_for_function("""([selector, count]) => {
            const nodes = [...document.querySelectorAll(selector)]
            return nodes.length === count && document.documentElement.scrollWidth <= innerWidth &&
                nodes.every(el => {
                    const r = el.getBoundingClientRect()
                    return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth + 1
                })
        }""", arg=[selector, count])
        if spatial:
            # The DOM labels can change before the next rendered frame updates
            # the GPU counters, particularly when leaving a 4,096-gate die.
            canvas = page.locator(f'#space[data-nodes="{size}"]')
            canvas.wait_for(state='visible')
            data = canvas.evaluate('el => ({...el.dataset})')
            assert int(data['nodes']) == size and int(data['links']) > size, data
            assert data['path'] == 'tsl' and data['draws'] == '2', data
            check_visible_graph(page, '#labels { visibility: hidden !important }')

    url = base+'showcase/examples/flowcharts/index.html'
    page.goto(url+'?backend='+backend)
    diagram(9)
    play = page.locator('#play')
    if not touch:
        page.wait_for_function("parseInt(document.querySelector('#fps').textContent) > 0")
        press('#play')
    assert play.get_attribute('aria-label') == 'Play'
    assert page.inner_text('#fps') == 'Paused'
    press('[data-node=gate]')
    assert page.inner_text('#result') == 'Launch on hold'
    assert page.locator('[data-node=orbit].off').count() == 1
    press('#step')
    assert 'standby' in page.inner_text('#caption')
    page.locator('[data-node=gate]').press('Enter')
    assert page.locator('[data-node=gate][aria-pressed=true]').evaluate('node => document.activeElement === node')
    press('nav a[href="#color"]')
    diagram(6)
    press('[data-node=green]')
    assert page.inner_text('#result') == '#FFFFFF'
    press('nav a[href="#grid"]')
    diagram(7)
    press('[data-node=mains]')
    assert page.inner_text('#result') == 'Hospital only'
    press('[data-node=battery]')
    assert page.inner_text('#result') == 'Blackout'
    press('#flat')
    diagram(7, False)
    assert not page.locator('.wire:not(.off)').count()
    press('#reset')
    assert page.inner_text('#result') == 'City online'
    press('nav a[href="#board"]')
    diagram(8, False)
    press('[data-node=igpu]')
    assert page.inner_text('#result') == 'iGPU active'
    before = page.inner_text('#count')
    press('#spatial')
    diagram(8)
    assert page.inner_text('#result') == 'iGPU active' and page.inner_text('#count') == before
    press('#scale')
    diagram(8, size=10000)
    if not touch:
        chip = page.locator('[data-node=gpu]')
        start = chip.bounding_box()
        area = page.locator('#field').bounding_box()
        x, y = area['x']+40, area['y']+35
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+160, y+62, steps=5)
        page.mouse.up()
        page.wait_for_function("""x => Math.abs(document.querySelector('[data-node=gpu]').getBoundingClientRect().x-x)>3""", arg=start['x'])
        press('#home')
        page.wait_for_function("""x => Math.abs(document.querySelector('[data-node=gpu]').getBoundingClientRect().x-x)<1""", arg=start['x'])
    press('[data-node=gpu]')
    assert page.inner_text('#result') == 'GPU active'
    press('#scale')
    page.go_back()
    diagram(7)
    assert page.locator('nav [aria-current]').inner_text() == 'Power grid'
    assert play.get_attribute('aria-label') == 'Play'
    page.goto(url+'?view=2d&backend='+backend+'#board')
    diagram(8, False)
    assert page.evaluate("""!performance.getEntriesByType('resource').some(e =>
        e.name.includes('three.webgpu.js') || e.name.endsWith('/space.js'))""")
    if not touch:
        page.wait_for_function("parseFloat(document.querySelector('#chart').style.getPropertyValue('--offset')) < 0")
    press('[data-node=igpu]')
    press('#zoom-out')
    diagram(4, False)
    assert page.locator('[data-node=ram]').get_attribute('aria-label') == 'Expand Inputs, 3 nodes'
    press('[data-node=ram]')
    diagram(8, False)
    press('#zoom-in')
    diagram(12, False)
    assert page.locator('[data-node=detail-cpu-gpu].off').count() == 1
    assert page.inner_text('#result') == 'iGPU active'
    press('#spatial')
    diagram(12)
    assert page.inner_text('#result') == 'iGPU active'
    if touch:
        press('#zoom-out')
        press('#zoom-out')
    else:
        page.locator('#space').hover(force=True)
        page.mouse.wheel(0, 120)
        page.wait_for_selector('.stage[data-level=flow]')
        page.mouse.wheel(0, 120)
    diagram(4)
    press('#zoom-reset')
    diagram(8)
    for slug, grouped, normal, detailed in [('launch', 3, 9, 14), ('color', 5, 6, 10), ('grid', 4, 7, 12)]:
        press('nav a[href="#'+slug+'"]')
        page.wait_for_selector('nav [aria-current][href="#'+slug+'"]')
        press('#zoom-out')
        diagram(grouped)
        press('#flat')
        diagram(grouped, False)
        press('#zoom-in')
        diagram(normal, False)
        press('#zoom-in')
        diagram(detailed, False)
        press('#spatial')
        diagram(detailed)
        press('#zoom-reset')
        diagram(normal)

    # Inspect a real gate, change its output and follow a wire back to its source.
    press('nav a[href="#board"]')
    press('[data-node=cpu]')
    page.wait_for_selector('main[data-depth=die] .target')
    page.wait_for_selector('#space[data-nodes="4096"]')
    assert int(page.get_attribute('#space', 'data-links')) > 6000
    assert page.get_attribute('#space', 'data-draws') == '2'
    assert page.get_attribute('#space', 'data-path') == 'tsl'
    assert page.locator('#labels .target').count() == 16
    page.wait_for_function("Number(document.querySelector('#labels').style.opacity) === 1")
    check_visible_graph(page, '#labels { visibility:hidden !important }')
    press('.target[data-index="0"]')
    page.wait_for_selector('main[data-depth=bank]')
    press('.target[data-index="0"]')
    page.wait_for_selector('main[data-depth=gates]')
    assert page.inner_text('#probe').startswith('G0001 · XOR')
    assert page.locator('.target[data-index="0"]').get_attribute('data-bit') == '1'
    press('#bit-b')
    assert page.locator('.target[data-index="0"]').get_attribute('data-bit') == '0'
    press('.target[data-index="4"]')
    assert page.locator('.target.driver').count() == 2
    press('#probe button:first-of-type')
    assert page.inner_text('#probe').startswith('G0001 · XOR')
    press('#zoom-out')
    assert page.locator('main[data-depth=bank]').count() == 1
    press('#zoom-out')
    assert page.locator('main[data-depth=die]').count() == 1
    press('#path button:first-child')
    diagram(8)
    assert page.inner_text('#result') == 'GPU active'

    # Inspecting HDMI must leave the paused CPU step intact on the next zoom.
    press('#steps button:nth-child(2)')
    caption = page.inner_text('#caption')
    assert 'CPU' in caption
    page.locator('[data-node=hdmi]').press('Enter')
    assert page.locator('.target[data-index="0"]:focus').count() == 1
    page.locator('.target[data-index="5"]').press('Enter')
    assert page.locator('.target[data-index="80"]:focus').count() == 1
    page.locator('.target[data-index="86"]').press('Enter')
    assert page.locator('.target[data-index="1376"]:focus').count() == 1
    for target in ['.target[data-index="86"]', '.target[data-index="5"]', '[data-node=hdmi]']:
        page.keyboard.press('Escape')
        assert page.locator(target + ':focus').count() == 1
    press('#zoom-in')
    diagram(12)
    assert page.inner_text('#caption') == caption
    page.locator('#inspect').press('Enter')
    assert page.locator('.target[data-index="0"]:focus').count() == 1
    page.locator('#path button:first-child').press('Enter')
    assert page.locator('#inspect:focus').count() == 1

    page.goto(url+'?backend='+backend+'&chip=gpu&gate=4096#board')
    page.wait_for_selector('main[data-depth=gates] .target[aria-pressed="true"]')
    assert page.inner_text('#probe').startswith('G4096')
    press('#flat')
    diagram(8, False)
    assert page.locator('#inputs').is_hidden()
    press('#spatial')
    diagram(8)


def inspect(browser, base):
    reports = []
    errors = []
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    page.on('pageerror', lambda error: errors.append(str(error)[:300]))
    page.on('console', lambda msg: errors.append((msg.text+str(msg.location))[:350]) if msg.type == 'error' else None)
    page.set_default_timeout(12000)
    page.goto(base+'index.html')
    page.wait_for_url('**/showcase/films/index.html')
    page.wait_for_function("document.querySelector('#story').textContent")
    page.locator('#menu').click()
    links = page.locator('#chapters a').evaluate_all('items=>items.map(el=>el.href)')
    assert len(set(links)) == 8
    page.wait_for_function("Array.from(document.querySelectorAll('#chapters img')).every(el=>el.naturalWidth>0)")
    page.keyboard.press('Escape')
    check_film_navigation(page, links)
    print('Filmstrip, history, rapid selection, focus mode and keyboard playback passed', flush=True)
    for url in links:
        page.goto(url+'&time=6')
        page.wait_for_function("document.querySelector('#story').textContent")
        assert page.locator('#notice').is_hidden(), page.locator('#notice').inner_text()
        page.locator('#screen').press('ArrowLeft')
        page.locator('#screen').press('Home')
        page.locator('#seek').press('End')
        assert float(page.locator('#seek').input_value()) == 12
        page.locator('#seek').press('Home')
        page.locator('#play').click()
        page.wait_for_function("Number(document.querySelector('#seek').value)>0.05")
        page.locator('#play').click()
        page.locator('#action').click()
        if 'crowd-test' in url:
            page.locator('#action').click()
            assert '50,000' in page.locator('#story').inner_text()
        page.locator('summary').click()
        page.locator('#target').select_option(index=1)
        page.locator('#apply').click()
        page.emulate_media(reduced_motion='reduce')
        page.wait_for_function("document.querySelector('#play').ariaLabel==='Play'")
        page.locator('#reset').click()
        assert float(page.locator('#seek').input_value()) == 6
        for w, h in [(390,844),(320,568),(480,320),(844,390),(1366,768)]:
            page.set_viewport_size({'width':w,'height':h})
            assert page.evaluate("""()=> document.documentElement.scrollWidth <= innerWidth && document.querySelector('footer').getBoundingClientRect().bottom<=innerHeight+1 &&
            ['#action','#seek','h1','#story','#menu'].every(sel=>{
              const r=document.querySelector(sel).getBoundingClientRect()
              return r.left>=0&&r.right<=innerWidth+1&&r.width>0
            })"""), (url, w, h)
        page.emulate_media(reduced_motion='no-preference')
        reports.append(url.split('=')[-1])
        print('Film', reports[-1], flush=True)
    page.goto(base+'react/index.html')
    check_stations(page)
    for _ in range(4):
        page.locator('button').first.click()
        page.get_by_text('Send train').click()
    check_layout_changes(page)
    print('React paused train, gestures and same-canvas solver switches passed',flush=True)
    reports.append('react')
    routes=['showcase/index.html','corpus/index.html']
    routes.extend('showcase/examples/'+name+'/index.html' for name in
                  'basic clusters expandable materials flow cinematic scale bloom pinned dynamic search-scan'.split())
    page.set_viewport_size({'width':1440, 'height':900})
    for path in routes:
        page.goto(base+path+'?backend=webgl2')
        if 'search-scan' in path:
            page.wait_for_function('!!window.__searchScan')
        else:
            key='__forcegraphCorpusProof' if path.startswith('corpus') else '__forcegraphProof'
            page.wait_for_function('key=>window[key]?.done',arg=key)
            proof=page.evaluate('key=>window[key]',key)
            assert proof['status']=='passed',(path,proof.get('error'),proof.get('assertions'))
            if '/flow/' in path or '/bloom/' in path:
                check_inspector_resize(page)
        reports.append(path)
        print('Original',path,flush=True)
    check_flowcharts(page, base)
    reports.append('flowcharts')
    print('3D and SVG launch, color, grid and motherboard flowcharts passed', flush=True)
    page.goto(base+'showcase/examples/search-scan/index.html?backend=canvas2d')
    page.wait_for_function('!!window.__searchScan')
    page.close()
    assert not errors,errors[:4]
    phone=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,
                           device_scale_factor=2,reduced_motion='reduce')
    phone.on('pageerror', lambda error: errors.append(str(error)[:300]))
    check_landscape_controls(phone, base)
    check_mobile_gallery(phone, base)
    check_flowcharts(phone, base, touch=True)
    phone.goto(links[0])
    phone.wait_for_function("document.querySelector('#story').textContent")
    phone.locator('#action').tap()
    phone.locator('#menu').tap()
    phone.locator('#chapters a').nth(1).tap()
    phone.wait_for_function("document.querySelector('h1').textContent==='Glass Foundry'")
    phone.locator('#action').tap()
    assert 'Cycle blocked' in phone.locator('#story').inner_text()
    phone.emulate_media(forced_colors='active')
    phone.locator('#reset').tap()
    phone.close()
    assert not errors,errors[:4]
    fallback=browser.new_page()
    fallback.add_init_script("""const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(k,...args){return k.startsWith('webgl')?null:get.call(this,k,...args)}""")
    fallback.goto(links[0])
    fallback.locator('#notice a').wait_for()
    assert fallback.locator('#action').is_disabled()
    fallback.locator('#notice a').click()
    fallback.wait_for_function('!!window.__searchScan')
    fallback.goto(base+'showcase/examples/flowcharts/index.html?backend=webgl2#board')
    fallback.locator('#chart [data-node=igpu]').click()
    assert fallback.inner_text('#result') == 'iGPU active'
    assert '3D unavailable' in fallback.inner_text('#hint')
    fallback.close()
    print(json.dumps(dict(browser=browser.version,passed=len(reports),fallback=True,touchEmulation=True,errors=errors)))


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--react', choices=['chromium', 'webkit', 'firefox'], help='Run only React lifecycle checks')
    args = parser.parse_args()
    directory=Path('.artifacts/pages')
    assert (directory/'pages-manifest.json').is_file()
    with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=directory)) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        engine = args.react or 'chromium'
        options = dict(channel='chromium', args=['--enable-gpu','--use-angle=d3d11']) if engine == 'chromium' else {}
        browser = getattr(pw, engine).launch(**options)
        try:
            base = f'http://127.0.0.1:{server.server_port}/project/'
            check_replacements(browser, base, check_demo=bool(args.react))
            if args.react:
                print(engine, browser.version, 'passed', flush=True)
            else:
                inspect(browser, base)
        finally:
            browser.close()
            server.shutdown()
