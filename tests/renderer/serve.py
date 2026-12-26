"""From the project root run python3 tests/renderer/serve.py [playcanvas.min.mjs]."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote
import sys

base=Path(__file__).resolve().parents[2]
runtime=Path(sys.argv[1]).resolve(strict=True) if len(sys.argv)>1 else None

class Bench(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()

    def translate_path(self,path):
        url=unquote(urlsplit(path).path)
        if url=='/playcanvas-runtime.mjs' and runtime:
            return str(runtime)
        if url=='/':
            url='/tests/renderer/index.html'
        f=(base/url.lstrip('/')).resolve()
        if (f.is_relative_to(base/'dist') or f.is_relative_to(base/'tests/renderer')
                or f==base/'tests/scenes.html') and f.is_file():
            return str(f)
        return str(base/'not-found')

if __name__=='__main__':
    ThreadingHTTPServer(('127.0.0.1',8442),Bench).serve_forever()
