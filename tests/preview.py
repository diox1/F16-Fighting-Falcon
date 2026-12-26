"""Run in the project directory. Serves the game and test scenes on localhost."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit

class Preview(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()

    def translate_path(self, path):
        source = Path(super().translate_path(path)).resolve()
        root = Path(__file__).resolve().parents[1]
        if source.is_relative_to(root/'dist') or source == root/'tests/scenes.html':
            return str(source)
        return str(root/'dist/index.html')

if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1',8439), Preview).serve_forever()
