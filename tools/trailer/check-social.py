#!/usr/bin/env python3
"""Check the static share cards offline with Python 3 and FFmpeg's ffprobe."""
from html.parser import HTMLParser
from pathlib import Path
from subprocess import check_output

DIST = Path(__file__).resolve().parents[2] / "dist"
HOME = "https://f16.martysullens.com/"
ALT = "F-16 Fighting Falcon logo beside a fighter jet flying over a turquoise fjord between mountain peaks."


class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active = False
        self.tags = {}

    def handle_endtag(self, tag):
        if tag == "head":
            self.active = False

    def handle_starttag(self, tag, attrs):
        if tag == "head":
            self.active = True
        if not self.active:
            return
        a = dict(attrs)
        if tag == "link" and a.get("rel") == "canonical":
            key, value = "canonical", a.get("href")
        elif tag == "meta":
            key = a.get("property") or a.get("name", "")
            if key != "description" and not key.startswith(("og:", "twitter:")):
                return
            if key != a.get("property" if key.startswith("og:") else "name"):
                raise SystemExit(f"Wrong attribute for {key}")
            value = a.get("content")
        else:
            return
        if not value or not value.strip() or key in self.tags:
            raise SystemExit(f"Empty or duplicate {key}")
        self.tags[key] = value


def check(html):
    parser = Head()
    parser.feed(html)
    tags = parser.tags
    required = {
        "canonical": HOME, "og:url": HOME, "og:type": "website",
        "og:site_name": "F-16 Fighting Falcon", "og:locale": "en_US",
        "og:image:type": "image/jpeg", "og:image:width": "1200", "og:image:height": "630",
        "og:image:secure_url": HOME + "falcon-social.jpg", "twitter:card": "summary_large_image",
        "twitter:title": tags.get("og:title"), "twitter:description": tags.get("description"),
        "og:description": tags.get("description"), "og:image:alt": ALT, "twitter:image:alt": ALT,
    }
    for key, value in required.items():
        if not value or tags.get(key) != value:
            raise SystemExit(f"Missing or inconsistent {key}")
    for key, filename, height in [("og:image", "falcon-social.jpg", 630), ("twitter:image", "falcon-wide.jpg", 600)]:
        if tags.get(key) != HOME + filename:
            raise SystemExit(f"Incorrect {key} URL")
        asset = DIST / filename
        info = check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                             "-show_entries", "stream=codec_name,width,height", "-of", "csv=p=0", asset], text=True)
        if info.strip() != f"mjpeg,1200,{height}":
            raise SystemExit(f"Expected a 1200×{height} JPEG in {filename}")
        print(f"{key}  {filename}  1200×{height}  {asset.stat().st_size:,} bytes")


if __name__ == "__main__":
    check((DIST / "index.html").read_text(encoding="utf-8"))
