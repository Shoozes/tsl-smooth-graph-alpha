"""Real-browser release check. Run after pnpm run build:pages with Playwright installed."""
import functools
import json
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
    page.mouse.up()
    assert 'Moved Park' in page.locator('output').inner_text()
    page.get_by_text('Send train').click()
    page.mouse.move(x+28, y+36)
    page.mouse.down()
    page.mouse.move(x+40, y+50)
    page.get_by_text('Unlock stations', exact=True).press('Enter')
    page.get_by_text('Lock stations', exact=True).wait_for()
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
        for w, h in [(390,844),(320,568),(844,390),(1366,768)]:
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
    for engine in ('Local','Worker'):
        previous = page.locator('canvas').element_handle()
        page.get_by_text('Layout ·').click()
        page.wait_for_function("engine=>document.querySelector('output').textContent===engine+' layout complete'",arg=engine)
        assert previous.evaluate('canvas => !canvas.isConnected'), 'Solver reused a disposed canvas'
        previous.dispose()
        assert page.locator('canvas').count() == 1
    for _ in range(7):
        page.get_by_text('Layout ·').click()
    assert not page.locator('[role=alert]').count()
    print('React paused train, gesture changes, local, Worker and remount passed',flush=True)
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
        reports.append(path)
        print('Original',path,flush=True)
    page.goto(base+'showcase/examples/search-scan/index.html?backend=canvas2d')
    page.wait_for_function('!!window.__searchScan')
    page.close()
    assert not errors,errors[:4]
    phone=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,
                           device_scale_factor=2,reduced_motion='reduce')
    phone.on('pageerror', lambda error: errors.append(str(error)[:300]))
    check_landscape_controls(phone, base)
    check_mobile_gallery(phone, base)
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
    fallback.close()
    print(json.dumps(dict(browser=browser.version,passed=len(reports),fallback=True,touchEmulation=True,errors=errors)))


if __name__=='__main__':
    directory=Path('.artifacts/pages')
    assert (directory/'pages-manifest.json').is_file()
    with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=directory)) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(channel='chromium',args=['--enable-gpu','--use-angle=d3d11'])
        try:
            inspect(browser,f'http://127.0.0.1:{server.server_port}/project/')
        finally:
            browser.close()
            server.shutdown()
