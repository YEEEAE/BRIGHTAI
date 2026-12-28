"""Read-only comparison of the built sitemap and public production HTML."""
import concurrent.futures
import csv
import hashlib
import json
import pathlib
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parent
CLIENT = pathlib.Path("dist/client")


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.data = dict(title="", description="", h1="", canonical="", robots=[],
                         schema=[], links=[], main_text="", fingerprint="")
        self.stack = []
        self.capture = set()
        self.jsonld = []
        self.main = 0
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta":
            name = (a.get("name") or "").lower()
            if name == "description":
                self.data["description"] = a.get("content", "")
            if name in ("robots", "googlebot", "bingbot"):
                self.data["robots"].append([name, a.get("content", "")])
        if tag == "link" and "canonical" in (a.get("rel") or "").lower().split():
            self.data["canonical"] = a.get("href", "")
        if tag == "a" and a.get("href"):
            href = a["href"]
            if href.startswith("/") or href.startswith("https://brightai.live/"):
                self.data["links"].append(href)
        if tag == "main":
            self.main += 1
        if tag in ("script", "style", "noscript"):
            self.skip += 1
        if tag in ("title", "h1"):
            self.capture.add(tag)
        if tag == "script" and a.get("type") == "application/ld+json":
            self.capture.add("jsonld")

    def handle_endtag(self, tag):
        if tag == "main":
            self.main = max(0, self.main - 1)
        if tag == "script":
            if "jsonld" in self.capture:
                try:
                    obj = json.loads("".join(self.jsonld))
                    def types(o):
                        if isinstance(o, dict):
                            t = o.get("@type", [])
                            if isinstance(t, str):
                                self.data["schema"].append(t)
                            elif isinstance(t, list):
                                self.data["schema"].extend(t)
                            for v in o.values():
                                types(v)
                        elif isinstance(o, list):
                            for v in o:
                                types(v)
                    types(obj)
                except ValueError:
                    self.data["schema"].append("INVALID_JSON")
                self.jsonld = []
                self.capture.discard("jsonld")
        if tag in ("script", "style", "noscript"):
            self.skip = max(0, self.skip - 1)
        self.capture.discard(tag)

    def handle_data(self, data):
        if "jsonld" in self.capture:
            self.jsonld.append(data)
        for tag in ("title", "h1"):
            if tag in self.capture:
                self.data[tag] += data
        if self.main and not self.skip:
            self.data["main_text"] += " " + data

    def finish(self):
        d = self.data
        d["main_text"] = " ".join(d["main_text"].split())
        d["fingerprint"] = digest(d.pop("main_text"))
        d["links"] = sorted(set(d["links"]))
        d["schema"] = sorted(set(d["schema"]))
        for k in ("title", "h1", "description"):
            d[k] = " ".join(d[k].split())
        return d


def parse(html):
    p = Page()
    p.feed(html)
    return p.finish()


class Redirects(urllib.request.HTTPRedirectHandler):
    def __init__(self):
        self.chain = []

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        self.chain.append([code, newurl])
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url):
    redirects = Redirects()
    opener = urllib.request.build_opener(redirects)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "BrightAI-SEO-Audit/1.0"})
        with opener.open(req, timeout=25) as response:
            html = response.read(8_000_000).decode("utf-8", errors="replace")
            return dict(status=response.status, final=response.url, redirects=redirects.chain,
                        headers={k: response.headers.get(k) for k in
                                 ("x-robots-tag", "etag", "last-modified", "x-release-sha", "server")},
                        page=parse(html))
    except (OSError, urllib.error.URLError, ValueError) as exc:
        return dict(status=getattr(exc, "code", None), error=str(exc), redirects=redirects.chain)


def main():
    urls = [e.text for e in ET.parse(CLIENT / "sitemap-0.xml").iter() if e.tag.endswith("}loc")]
    def compare(url):
        path = urllib.parse.urlsplit(url).path
        file = CLIENT / path.lstrip("/") / "index.html"
        local = parse(file.read_text()) if file.exists() else {}
        live = fetch(url)
        return dict(url=url, local=local, production=live)
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(compare, urls))
    (ROOT / "evidence/production-crawl.json").write_text(json.dumps(results, ensure_ascii=False, indent=2))
    print(f"Compared {len(results)} public URLs; HTTP 200: {sum(r['production'].get('status') == 200 for r in results)}")


if __name__ == "__main__":
    main()
