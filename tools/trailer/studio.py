"""Loopback-only director for offline renders. Run from the game checkout."""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlsplit, unquote
from pathlib import Path
from datetime import datetime
import argparse, mimetypes, os, re, secrets
ROOT = Path(__file__).resolve().parents[2]
OUT = Path(os.environ.get('FALCON_TRAILER_DIR') or ROOT / 'build' / 'trailer')
HOST = "127.0.0.1:8763"
KEY = secrets.token_hex(16)
page = """<!doctype html><html><meta charset=utf-8><meta name=key content="%s"><title>F-16 Fighting Falcon • Trailer studio</title><style>
@font-face{font-family:Cond;src:url('/dist/fonts/barlow-condensed-latin-600-normal.woff2');font-weight:600}
body{margin:0;background:#050b10;color:white;font:15px system-ui}canvas{width:100vw;height:100vh;display:block;object-fit:contain}canvas[hidden]{display:none}output{position:fixed;bottom:8px;left:16px;white-space:pre-wrap;background:#111b;padding:4px}
</style><base href="/dist/"><canvas id=scene></canvas><canvas hidden id=logo></canvas><output>Preparing the North Coast</output><aside hidden id="telemetry"><pre id="perfData"></pre></aside>
<script type=module src="/tools/trailer/studio.js"></script></html>""" % KEY
NORTHSTAR = os.environ.get('NORTHSTAR') == '1'
if NORTHSTAR:
    page=page.replace('trailer/studio.js','trailer/northstar.js')
def log(line):
    with (OUT/'director.log').open('a') as f:
        print(datetime.now().isoformat(timespec='seconds'),line,file=f,flush=True)
class Studio(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*args): pass
    def send(self,body=b'',kind='text/plain'):
        self.send_response(200)
        self.send_header('Content-Type',kind)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.end_headers()
        if body:self.wfile.write(body)
    def do_GET(self):
        if self.headers.get('Host')!=HOST:return self.send_error(403)
        path=unquote(urlsplit(self.path).path)
        if path=='/':return self.send(page.encode(),'text/html; charset=utf-8')
        p=(ROOT/path.lstrip('/')).resolve()
        if not (ROOT/'dist' in p.parents or (p.parent==ROOT/'tools/trailer' and p.suffix=='.js')) or not p.is_file():
            if path!='/favicon.ico':log("404 "+path[:120])
            return self.send_error(404)
        data=p.read_bytes()
        if path=='/dist/visuals.js':
            # Allow sub-ten-metre chase rigs without suppressing the hero aircraft.
            data=data.replace(b'return {draw,resize,camera,stats,',b'return {landscape,planeScene,draw,resize,camera,stats,').replace(b"input.weaponCamera.phase!=='return'||camera.position.distanceTo(f.pos)<10",b"input.weaponCamera.phase!=='return'")
        if NORTHSTAR and path=='/dist/sensor.js':
            # Capture the actual pod every frame at delivery resolution.
            data=data.replace(b'pod?[384,576,768][quality]', b'pod?1920').replace(b'pod?[15,24,30][quality]', b'pod?60')
            data=data.replace(b'const size=Math.round(tall?',b'const size=Math.round(.98*H)||Math.round(tall?')
        self.send(data,'text/javascript' if p.suffix=='.js' else mimetypes.guess_type(str(p))[0] or 'application/octet-stream')
    def do_POST(self):
        if self.headers.get('Host')!=HOST or self.headers.get('Origin')!='http://'+HOST or self.headers.get('X-Studio')!=KEY:return self.send_error(403)
        try:length=int(self.headers.get('Content-Length','0'))
        except ValueError:return self.send_error(400)
        if length<1 or length>8*1024*1024:return self.send_error(413)
        data=self.rfile.read(length)
        if self.path=='/log':
            log(data[:2048].decode('utf-8','replace'))
            return self.send()
        match=re.fullmatch(r'/(frames|review)/([0-9]{4})\.jpg',self.path)
        if not match or int(match[2])>=(3600 if NORTHSTAR else 1800) or data[:2]!=b'\xff\xd8' or data[-2:]!=b'\xff\xd9':return self.send_error(400)
        (OUT/match[1]/(match[2]+'.jpg')).write_bytes(data)
        self.send()


def contact_sheet():
    """Build a stand-alone index of rendered stills, preserving frame numbers."""
    folder = OUT / 'review'
    images = sorted(p for p in folder.glob('*.jpg') if re.fullmatch(r'[0-9]{4}\.jpg',p.name))
    if not images:
        raise SystemExit(f'Capture a preview first. No numbered JPEGs found in {folder}')
    index = folder / 'index.html'
    with index.open('w',encoding='utf-8') as f:
        print("""<!doctype html><meta charset=utf-8><title>Falcon trailer frames</title>
<style>body{background:#10151b;color:#dde7ef;font:15px system-ui;margin:1.6em}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:1em}
a{color:inherit;text-decoration:none;font-variant-numeric:tabular-nums}
a:hover,a:focus{color:#ffd05c}img{display:block;width:100%;margin-bottom:.25em}</style>
<h1>F-16 Fighting Falcon</h1><main>""",file=f)
        for p in images:
            n = int(p.stem)
            print(f'<a href="{p.name}"><img alt="Frame {n}" loading="lazy" src="{p.name}">'
                  f'{n:04d} &nbsp; {n/60:.2f} s</a>',file=f)
        print('</main>',file=f)
    print(index.resolve())


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--contact-sheet',action='store_true',help='index existing review frames and exit')
    if parser.parse_args().contact_sheet:
        contact_sheet()
    else:
        for sub in ('frames','review'):
            (OUT/sub).mkdir(parents=True, exist_ok=True)
        with ThreadingHTTPServer(('127.0.0.1',8763),Studio) as server:
            log('Studio online')
            print(f'Open http://{HOST}/ for previews, or /?job=render for all {3600 if NORTHSTAR else 1800:,} frames.',flush=True)
            print(f'Writing to {OUT.resolve()}',flush=True)
            try: server.serve_forever()
            except KeyboardInterrupt: pass
