"""Read-only public HTML comparison. Run from repository root after npm run build."""
import concurrent.futures
import importlib.util
import json
import pathlib
import urllib.request
import urllib.error
import urllib.parse
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("prior_crawl", ROOT.parent / "SEO-23/crawl.py")
prior = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prior)


def fetch(url):
    redirects = prior.Redirects()
    opener = urllib.request.build_opener(redirects)
    try:
        with opener.open(urllib.request.Request(url, headers={"User-Agent": "BrightAI-SEO-Audit/1.0"}), timeout=25) as response:
            body = response.read(8_000_000).decode("utf-8", errors="replace")
            return {"status": response.status, "final": response.url, "redirects": redirects.chain,
                    "headers": {k: response.headers.get(k) for k in ("x-robots-tag", "etag", "last-modified", "x-release-sha", "server")},
                    "page": prior.parse(body)}
    except (OSError, urllib.error.URLError, ValueError) as exc:
        return {"status": getattr(exc, "code", None), "error": str(exc), "redirects": redirects.chain}


def main():
    client = pathlib.Path("dist/client")
    urls = [e.text for e in ET.parse(client / "sitemap-0.xml").iter() if e.tag.endswith("}loc")]
    def compare(url):
        path = urllib.parse.urlsplit(url).path
        file = client / path.lstrip("/") / "index.html"
        return {"url": url, "local": prior.parse(file.read_text()) if file.exists() else {}, "production": fetch(url)}
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(compare, urls))
    (ROOT / "evidence/production-crawl.json").write_text(json.dumps(results, ensure_ascii=False, indent=2))
    for name in ("robots.txt", "sitemap-index.xml", "sitemap-0.xml"):
        try:
            with urllib.request.urlopen(urllib.request.Request("https://brightai.live/" + name, headers={"User-Agent": "BrightAI-SEO-Audit/1.0"}), timeout=25) as response:
                (ROOT / ("evidence/production-" + name)).write_bytes(response.read())
        except OSError as exc:
            print(name, exc)
    print("Compared", len(results), "URLs. HTTP 200:", sum(x["production"].get("status") == 200 for x in results))


if __name__ == "__main__":
    main()
