"""Read-only public crawl; run after npm run build. Never submits URLs."""
import concurrent.futures
import datetime
import importlib.util
import json
import pathlib
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent
CLIENT = pathlib.Path("dist/client")
spec = importlib.util.spec_from_file_location("page_parser", ROOT.parent / "SEO-23/crawl.py")
parser = importlib.util.module_from_spec(spec)
spec.loader.exec_module(parser)
ORIGIN = "https://brightai.live"

def fetch(url):
    redirects = parser.Redirects()
    try:
        opener = urllib.request.build_opener(redirects)
        req = urllib.request.Request(url, headers={"User-Agent": "BrightAI-SEO-Audit/1.0"})
        with opener.open(req, timeout=25) as response:
            body = response.read(8_000_000).decode("utf-8", errors="replace")
            return {"status": response.status, "final": response.url, "redirects": redirects.chain,
                    "headers": {k: response.headers.get(k) for k in ("x-robots-tag", "etag", "last-modified", "x-release-sha", "server", "cf-cache-status")},
                    "body": body}
    except (OSError, ValueError) as error:
        return {"status": getattr(error, "code", None), "error": str(error), "redirects": redirects.chain}

def save(name, data):
    (ROOT / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")

def main():
    urls = [e.text for e in ET.parse(CLIENT / "sitemap-0.xml").iter() if e.tag.endswith("}loc")]
    assert all(u.startswith(ORIGIN + "/") for u in urls)
    def compare(url):
        path = url[len(ORIGIN):]
        local = parser.parse((CLIENT / path.lstrip("/") / "index.html").read_text())
        live = fetch(url)
        if "body" in live:
            live["page"] = parser.parse(live.pop("body"))
        return {"url": url, "local": local, "production": live}
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        rows = list(pool.map(compare, urls))
    save("PUBLIC-CRAWL-EVIDENCE.json", {"captured_at": datetime.datetime.now(datetime.timezone.utc).isoformat(), "rows": rows})
    for name in ("robots.txt", "sitemap-index.xml", "sitemap-0.xml", "version.json"):
        result = fetch(ORIGIN + "/" + name)
        if "body" in result:
            (ROOT / ("live-" + name)).write_text(result.pop("body"))
        save("live-" + name + ".http.json", result)
    keys = [p for p in pathlib.Path("public").glob("*.txt") if len(p.stem) >= 8 and all(c in "0123456789abcdef" for c in p.stem)]
    ownership = []
    for key in keys:
        result = fetch(ORIGIN + "/" + key.name)
        ownership.append({**{k:v for k,v in result.items() if k != "body"},
                          "file": key.name, "content_matches": result.get("body", "").strip() == key.read_text().strip() == key.stem})
    save("PUBLIC-OWNERSHIP-HTTP.json", ownership)
    print("Compared", len(rows), "public URLs; HTTP 200:", sum(r["production"].get("status") == 200 for r in rows))

if __name__ == "__main__":
    main()
