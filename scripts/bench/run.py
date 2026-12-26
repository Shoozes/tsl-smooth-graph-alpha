"""Optional, isolated Chromium comparison. See docs/BENCHMARKS.md."""
import argparse, functools, json, threading
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

args=argparse.ArgumentParser()
args.add_argument('--variants',nargs='+',default=['original','stage','upstream'],choices=['original','stage','upstream'])
args.add_argument('--modes',nargs='+',default=['fixed','live'],choices=['fixed','live'])
args.add_argument('--sizes',nargs='+',default=[1000,10000,50000],type=int,choices=[1000,10000,50000])
options=args.parse_args()
with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory='.artifacts/bench')) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(channel='chromium',args=['--enable-gpu','--use-angle=d3d11','--enable-precise-memory-info'])
    try:
        for mode in options.modes:
            live='&live' if mode=='live' else ''
            for size in options.sizes:
                for variant in options.variants:
                    page=browser.new_page(viewport={'width':960,'height':540})
                    errors=[]
                    page.on('pageerror',lambda e:errors.append(str(e)[:180]))
                    page.on('console',lambda msg:errors.append(msg.text[:180]) if msg.type=='error' else None)
                    try:
                        page.goto(f'http://127.0.0.1:{server.server_port}/{variant}.html?n={size}{live}',wait_until='commit')
                        page.wait_for_function('window.result',timeout=90000)
                        result=page.evaluate('window.result')
                        result['gpu']=page.evaluate("""()=>{let gl=document.querySelector('canvas')?.getContext('webgl2');return gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}""")
                    except Exception as e:
                        result={'error':str(e)[:180]}
                    finally:
                        page.close()
                    print(json.dumps(dict(variant=variant,size=size,mode='live' if live else 'fixed',browser=browser.version,errors=errors[:2],**result)),flush=True)
    finally:
        browser.close()
        server.shutdown()
