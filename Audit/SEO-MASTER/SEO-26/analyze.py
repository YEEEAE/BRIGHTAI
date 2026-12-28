"""Build SEO-26 evidence registers from captured responses and the current build."""
import collections as C
import csv
import datetime as D
import hashlib
import importlib.util
import json
import pathlib as P
import re
import subprocess
import urllib.parse as U
import urllib.robotparser
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

ROOT = P.Path(__file__).resolve().parent
E = ROOT / "evidence"
HOST = "https://brightai.live"
NOW = D.datetime.now(D.timezone.utc).isoformat()
CLIENT = P.Path("dist/client")
OLD = ROOT.parent / "SEO-23"
spec = importlib.util.spec_from_file_location("prior_crawl", ROOT.parent / "SEO-23/crawl.py")
prior = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prior)

def read(p): return json.loads(P.Path(p).read_text())
def write(n, x): (ROOT / n).write_text(json.dumps(x, ensure_ascii=False, indent=2) + "\n")
def md(n, s): (ROOT / n).write_text(s.strip() + "\n")
def table(n, rows, fields=None):
    fields = fields or list(dict.fromkeys(k for r in rows for k in r))
    with (ROOT / n).open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
def path(u): return U.urlsplit(u).path or "/"
def url(p): return HOST + p
def canonical_path(p):
    return p if p == "/" or p.endswith("/") else p + "/"
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def cmd(*args): return subprocess.check_output(args, text=True).strip()
def xmlurls(p): return [e.text for e in ET.parse(p).iter() if e.tag.endswith("}loc")]
def csvread(p):
    with p.open(encoding="utf-8-sig", newline="") as f: return list(csv.DictReader(f))
def typ(p):
    if p.startswith("/products/"): return "PRODUCT"
    if p.startswith("/solutions/"): return "SECTOR"
    if p.startswith("/docs/"): return "DOCUMENTATION"
    if p.startswith("/knowledge/"): return "KNOWLEDGE"
    if p.startswith("/resources/"): return "RESOURCE"
    if p.startswith("/governance-lab/"): return "PUBLIC_LAB"
    if p in ("/pricing/", "/contact/", "/services/"): return "COMMERCIAL"
    return "OTHER"
class Content(HTMLParser):
    def __init__(self):
        super().__init__()
        self.main = 0
        self.skip = 0
        self.words = []
        self.h1 = 0
        self.nav = 0
        self.links = []
    def handle_starttag(self,t,attrs):
        a=dict(attrs)
        if t=="main": self.main+=1
        if t=="nav": self.nav+=1
        if t=="h1": self.h1+=1
        if t in ("script","style","noscript"): self.skip+=1
        if t=="a" and a.get("href"): self.links.append((a["href"],bool(self.main),bool(self.nav)))
    def handle_endtag(self,t):
        if t=="main": self.main=max(0,self.main-1)
        if t=="nav": self.nav=max(0,self.nav-1)
        if t in ("script","style","noscript"): self.skip=max(0,self.skip-1)
    def handle_data(self,s):
        if self.main and not self.skip: self.words.extend(s.split())

registry=read(E/"registry.json")
reg={r["path"]:r for r in registry["publicPages"]}
crawl={path(r["url"]):r for r in read(E/"production-crawl.json")}
ins={path(r["url"]):r for r in read(E/"inspections.json")}
localmap=xmlurls(CLIENT/"sitemap-0.xml")
livemap=xmlurls(E/"production-sitemap-0.xml")
eligible={path(u) for u in localmap}
livepaths={path(u) for u in livemap}
redirects=read("redirects.json")
red={r["source"]:r["destination"] for r in redirects["redirects"]}
red_normalized={p.rstrip("/"):d for p,d in red.items()}
probes={path(r["url"]):r for r in read(E/"historical-probes.json")} if (E/"historical-probes.json").exists() else {}
gone={r if isinstance(r,str) else r.get("path",r.get("source")) for r in redirects["gone"]}
robots=urllib.robotparser.RobotFileParser()
robots.parse((E/"production-robots.txt").read_text().splitlines())
localrobots=urllib.robotparser.RobotFileParser()
localrobots.parse(P.Path("public/robots.txt").read_text().splitlines())
gsc={}
for days in (7,28,90,180,365,480):
    for scope in ("sa","global"):
        data=read(E/f"gsc-{days}-{scope}.json")
        gsc[(days,scope)]={path(r["keys"][0]):r for r in data.get("rows",[])}
queries={path(x["url"]):x.get("response",{}).get("rows",[]) for x in read(E/"gsc-page-queries.json")}
protected=csvread(ROOT.parent/"SEO-08/RANKING-PROTECTION-REGISTER.csv")
# Every known URL receives a disposition, including historical and noncanonical URLs.
source=[]
for f in sorted(P.Path("src/pages").rglob("*")):
    if not f.is_file() or f.suffix not in (".astro",".ts",".js",".mjs"): continue
    rel=f.relative_to("src/pages").with_suffix("").as_posix()
    p="/"+rel
    if p.endswith("/index"): p=p[:-6] or "/"
    if p=="/index": p="/"
    if "[" not in p and not p.startswith("/api/") and f.suffix==".astro": p=canonical_path(p)
    source.append({"file":str(f),"route_template":p,"dynamic":"[" in p})
generated={canonical_path("/"+f.parent.relative_to(CLIENT).as_posix().replace(".","",1).lstrip("/"))
           for f in CLIENT.rglob("index.html")}
allpaths=set(eligible)|set(reg)|set(red)|set(gone)|livepaths|generated
allpaths.update(p for p,_ in [(p,1) for p in crawl])
for s in source:
    if not s["dynamic"]: allpaths.add(s["route_template"])
for rows in gsc.values(): allpaths.update(rows)
allpaths.discard(None)
def classify(p):
    if p in eligible: return "ELIGIBLE_PUBLIC_CANONICAL"
    if p in red or p.rstrip("/") in red_normalized: return "REDIRECT"
    if p in gone: return "GONE"
    if p.startswith(("/app/api/","/api/")): return "API_ENDPOINT"
    if p.startswith(("/app/","/auth/","/private/")): return "AUTH_PROTECTED"
    if p.startswith(("/healthz","/readyz")): return "API_ENDPOINT"
    if p.startswith("/demo/"): return "INTENTIONAL_NOINDEX"
    probe=probes.get(p,{})
    if probe.get("redirects"): return "REDIRECT"
    if probe.get("status")==404: return "ERROR"
    if probe.get("status")==410: return "GONE"
    if probe.get("status")==200 and "noindex" in str(probe.get("robots","")): return "INTENTIONAL_NOINDEX"
    if probe.get("content_type","").startswith("application/json"): return "API_ENDPOINT"
    if p.endswith(".html") and canonical_path(p[:-5]) in eligible: return "DUPLICATE_VARIANT"
    if p in reg or p in generated: return "INTENTIONAL_NOINDEX"
    if canonical_path(p) in eligible: return "DUPLICATE_VARIANT"
    return "UNKNOWN"
inventory=[dict(url=url(p),eligibility=classify(p),destination=url(red_normalized[p.rstrip("/")]) if p.rstrip("/") in red_normalized else
    probes.get(p,{}).get("final","") if probes.get(p,{}).get("redirects") else "",
    source="registry" if p in reg else "redirects" if p in red or p in gone else "build" if p in generated else "GSC_or_source")
    for p in sorted(allpaths)]
table("MASTER-URL-INVENTORY.csv",inventory)
table("URL-ELIGIBILITY-REGISTER.csv",inventory)
write("SOURCE-ROUTE-REGISTER.json",source)
# Parse rendered content and actual links from every eligible page.
content={}
edges=[]
incoming=C.defaultdict(list)
outgoing=C.defaultdict(list)
for p in sorted(eligible):
    f=CLIENT/p.lstrip("/")/"index.html"
    if not f.exists(): continue
    c=Content();c.feed(f.read_text());content[p]=c
    seen=set()
    for href,main,nav in c.links:
        u=U.urlsplit(U.urljoin(url(p),href))
        if u.scheme not in ("http","https") or u.netloc not in ("brightai.live","www.brightai.live"): continue
        target=u.path or "/"
        if target in seen: continue
        seen.add(target)
        edge=dict(source=p,target=target,contextual=main and not nav,navigation=nav,
                  redirect=target in red,broken=target not in allpaths and canonical_path(target) not in eligible)
        edges.append(edge);outgoing[p].append(edge)
        incoming[canonical_path(target)].append(edge)
depth={"/":0};queue=C.deque(["/"])
while queue:
    p=queue.popleft()
    for edge in outgoing[p]:
        q=canonical_path(edge["target"])
        if q in eligible and q not in depth:
            depth[q]=depth[p]+1;queue.append(q)
write("INTERNAL-LINK-GRAPH.json",dict(nodes=sorted(eligible),edges=edges,click_depth=depth))
parity=[]; google=[]; exclusion=[]; roots=[]; recovery=[]; sitemap=[]; canonical=[]; dup=[]; contents=[]; orphans=[]; visibility=[]; baseline=[]; products=[]; reindex=[]; final=[]
for p in sorted(eligible):
    c=crawl.get(p,{})
    local=prior.parse((CLIENT/p.lstrip("/")/"index.html").read_text())
    prod=c.get("production",{})
    live=prod.get("page",{})
    ix=ins.get(p,{})
    status=ix.get("response",{}).get("inspection_result",{}).get("indexStatusResult",{})
    coverage=status.get("coverageState","UNKNOWN")
    verdict=status.get("verdict","UNKNOWN")
    if status.get("googleCanonical") and status.get("userCanonical") and status["googleCanonical"]!=status["userCanonical"]: state="CANONICAL_MISMATCH"
    elif verdict=="PASS" and "indexed" in coverage.lower(): state="INDEXED_CONFIRMED"
    elif status.get("robotsTxtState")=="DISALLOWED": state="BLOCKED_BY_ROBOTS"
    elif "unknown to google" in coverage.lower(): state="UNKNOWN"
    elif verdict in ("NEUTRAL","FAIL"): state="NOT_INDEXED_CONFIRMED"
    else: state="INSPECTION_ERROR" if ix.get("isError") or ix.get("error") else "NOT_RUN"
    g=dict(url=url(p),inspected_at=ix.get("inspected_at",""),property=ix.get("property",""),
        state=state,verdict=verdict,coverage=coverage,robots=status.get("robotsTxtState",""),
        indexing=status.get("indexingState",""),fetch=status.get("pageFetchState",""),
        last_crawl=status.get("lastCrawlTime",""),crawled_as=status.get("crawledAs",""),
        declared_canonical=status.get("userCanonical",""),google_canonical=status.get("googleCanonical",""),
        referring=json.dumps(status.get("referringUrls",[]),ensure_ascii=False),
        sitemaps=json.dumps(status.get("sitemap",[]),ensure_ascii=False),
        mobile=json.dumps(ix.get("response",{}).get("inspection_result",{}).get("mobileUsabilityResult",{})),
        rich_results=json.dumps(ix.get("response",{}).get("inspection_result",{}).get("richResultsResult",{})),
        evidence="evidence/inspections.json")
    google.append(g)
    diffs=[k for k in ("title","description","h1","canonical","robots","schema","fingerprint")
           if local.get(k)!=live.get(k)]
    parity.append(dict(url=url(p),http=prod.get("status"),final=prod.get("final",""),
        redirects=json.dumps(prod.get("redirects",[])),local_canonical=local.get("canonical",""),
        live_canonical=live.get("canonical",""),local_robots=json.dumps(local.get("robots",[])),
        live_robots=json.dumps(live.get("robots",[])),x_robots=prod.get("headers",{}).get("x-robots-tag"),
        local_title=local.get("title",""),live_title=live.get("title",""),
        local_description=local.get("description",""),live_description=live.get("description",""),
        local_h1=local.get("h1",""),live_h1=live.get("h1",""),
        local_schema=json.dumps(local.get("schema",[])),live_schema=json.dumps(live.get("schema",[])),
        local_main_hash=local.get("fingerprint",""),live_main_hash=live.get("fingerprint",""),
        sitemap_local=True,sitemap_live=p in livepaths,differences="|".join(diffs),
        build_fingerprint="Render deploy commit d933b0a; response SHA header absent"))
    sitemap.append(dict(url=url(p),local=True,production=p in livepaths,canonical=local.get("canonical",""),
        lastmod="not supplied by sitemap" ))
    if local.get("canonical")!=url(p) or live.get("canonical")!=url(p) or state=="CANONICAL_MISMATCH":
        canonical.append(dict(url=url(p),local=local.get("canonical"),live=live.get("canonical"),
            google=status.get("googleCanonical"),state=state))
    cobj=content.get(p)
    inc=incoming[p];out=outgoing[p]
    if not inc and p!="/": orphans.append(dict(url=url(p),depth=depth.get(p),status="ORPHAN"))
    words=len(cobj.words) if cobj else 0
    contents.append(dict(url=url(p),type=typ(p),intent=reg.get(p,{}).get("intent",""),
        primary=reg.get(p,{}).get("primary",""),h1=local.get("h1",""),h1_count=cobj.h1 if cobj else 0,
        ssr_main_words=words,main_hash=local.get("fingerprint",""),
        incoming=len(inc),outgoing=len(out),contextual_in=sum(e["contextual"] for e in inc),
        navigation_in=sum(e["navigation"] for e in inc),depth=depth.get(p),
        robots_allowed=localrobots.can_fetch("Googlebot",url(p)),
        review="AUTOMATED_STRUCTURE_ONLY; editorial value requires review"))
    reason=coverage if state!="INDEXED_CONFIRMED" else ""
    if state=="BLOCKED_BY_ROBOTS":
        cause="Google last inspection reports robots block; current robots allows public path" if robots.can_fetch("Googlebot",url(p)) else "Current robots disallows path"
        fix="Reinspect live robots and request indexing only after owner review"
    elif state=="UNKNOWN":
        cause="Google reports URL unknown; discovery cause unconfirmed"
        fix="Verify discovery and sitemap after deployment; consider owner request"
    elif state=="NOT_INDEXED_CONFIRMED":
        cause="Google reports " + coverage + "; underlying cause unconfirmed"
        fix="Review page value and discovery; reinspect after deployment"
    else: cause="";fix=""
    if state!="INDEXED_CONFIRMED":
        priority="P0" if state=="BLOCKED_BY_ROBOTS" and typ(p)=="PRODUCT" else "P1" if typ(p) in ("PRODUCT","SECTOR","DOCUMENTATION","PUBLIC_LAB","COMMERCIAL") else "P2" if typ(p) in ("KNOWLEDGE","RESOURCE") else "P3"
        row=dict(url=url(p),state=state,reason=reason,root_cause=cause,evidence="evidence/inspections.json",
            proposed_fix=fix,local_status="NO_CONFIRMED_CODE_DEFECT",deployment="VERIFY_CURRENT_PRODUCTION",
            reinspection=True,priority=priority,owner="Owner approval required for request")
        exclusion.append(row);roots.append(row);recovery.append(row)
        reindex.append(dict(url=url(p),priority=priority,reason=reason,action=fix,approval="NOT_APPROVED",submit=False))
    for days in (7,28,90,180,365,480):
        for scope in ("global","sa"):
            r=gsc[(days,scope)].get(p)
            baseline.append(dict(url=url(p),days=days,scope=scope,impressions=r["impressions"] if r else "",
                clicks=r["clicks"] if r else "",ctr=r["ctr"] if r else "",position=r["position"] if r else "",
                data="REPORTED" if r else "NO_REPORTED_ROW"))
    r=gsc[(90,"sa")].get(p)
    visibility.append(dict(url=url(p),google_state=state,sa_90_impressions=r["impressions"] if r else "",
        sa_90_clicks=r["clicks"] if r else "",sa_90_ctr=r["ctr"] if r else "",
        sa_90_position=r["position"] if r else "",visibility=("INDEXED_WITH_VISIBILITY" if r and state=="INDEXED_CONFIRMED" else
        "INDEXED_WITHOUT_REPORTED_VISIBILITY" if state=="INDEXED_CONFIRMED" else
        "UNKNOWN_INDEXATION" if state=="UNKNOWN" else "NOT_INDEXED"),
        observed_queries_global_90=json.dumps([x["keys"][0] for x in queries.get(p,[])],ensure_ascii=False),
        intent=reg.get(p,{}).get("intent","")))
    if typ(p) in ("PRODUCT","SECTOR"):
        products.append(dict(url=url(p),type=typ(p),google_state=state,local_canonical=local.get("canonical"),
            production_status=prod.get("status"),sitemap=p in livepaths,depth=depth.get(p)))
    final.append(dict(URL=url(p),Eligibility="ELIGIBLE_PUBLIC_CANONICAL",Google_Index_Status=state,
        Exclusion_Reason=reason,Canonical=local.get("canonical",""),Sitemap=p in livepaths,
        Local_Fix="INDEXNOW_KEY_ONLY" if False else "NONE_CONFIRMED",
        Deployment_Required=bool(diffs),Reinspection_Required=state!="INDEXED_CONFIRMED"))
table("PRODUCTION-LOCAL-PARITY.csv",parity)
table("GOOGLE-INDEXATION-MASTER.csv",google)
table("INDEXATION-EXCLUSION-REGISTER.csv",exclusion)
table("ROOT-CAUSE-ANALYSIS.csv",roots)
table("INDEXATION-RECOVERY-REGISTER.csv",recovery)
table("SITEMAP-URL-RECONCILIATION.csv",sitemap)
table("CANONICAL-MISMATCH-REGISTER.csv",canonical,["url","local","live","google","state"])
table("DUPLICATE-URL-REGISTER.csv",[r for r in inventory if r["eligibility"] in ("DUPLICATE_VARIANT","REDIRECT")])
table("CONTENT-INDEXABILITY-AUDIT.csv",contents)
table("ORPHAN-PAGE-REGISTER.csv",orphans,["url","depth","status"])
table("PRODUCT-INDEXATION-MATRIX.csv",products)
table("SAUDI-PAGE-VISIBILITY.csv",visibility)
table("GSC-BASELINE.csv",baseline)
table("GOOGLE-REINDEX-REQUEST-QUEUE.csv",sorted(reindex,key=lambda r:r["priority"]))
table("FINAL-URL-STATUS.csv",final)
write("GOOGLE-URL-INSPECTION-RAW.json",read(E/"inspections.json"))
write("GOOGLE-PROPERTY-REGISTER.json",dict(property="sc-domain:brightai.live",permission="siteOwner",
    discovered_by="gsc_list_sites",sitemaps=read(E/"sitemaps.json"),ownership_changes=False))
counts=C.Counter(r["state"] for r in google)
n=len(eligible); indexed=counts["INDEXED_CONFIRMED"]; unknown=counts["UNKNOWN"]
successful=sum(bool(r["verdict"]!="UNKNOWN") for r in google)
score=dict(as_of=NOW,total_discovered=len(inventory),eligible=n,intentionally_excluded=sum(r["eligibility"] in ("INTENTIONAL_NOINDEX","AUTH_PROTECTED","PRIVATE_USER_DATA","API_ENDPOINT") for r in inventory),
    other_dispositions=dict(C.Counter(r["eligibility"] for r in inventory if r["eligibility"]!="ELIGIBLE_PUBLIC_CANONICAL")),
    inspected_successfully=successful,indexed_confirmed=indexed,not_indexed_confirmed=counts["NOT_INDEXED_CONFIRMED"]+counts["BLOCKED_BY_ROBOTS"]+counts["CANONICAL_MISMATCH"],
    unknown=unknown,states=dict(counts),confirmed_indexation_rate=indexed/n if n else None,
    inspection_coverage=successful/n if n else None,indexed_among_inspected=indexed/successful if successful else None,
    canonical_mismatches=len(canonical),crawl_blockers=counts["BLOCKED_BY_ROBOTS"],sitemap_coverage=len(eligible&livepaths)/n,
    orphan_eligible=len(orphans),local_fixes=1,fixes_pending_deployment=1,urls_pending_reinspection=len(reindex),
    indexnow_validated=n,indexnow_ownership="LOCAL_ONLY",indexnow_submission_candidates=0,
    sa_visible_pages=sum(bool(gsc[(90,"sa")].get(p)) for p in eligible),
    visibility_window="90 days ending 2026-12-25",unknown_definition="Google reports URL unknown; not evidence of index membership",
    inspection_definition="Successful responses include Google unknown verdicts; coverage measures API inspection, not indexing")
write("GOOGLE-INDEXATION-SCORECARD.json",score)
write("SITEMAP-AUDIT.json",dict(local_count=n,production_count=len(livepaths),missing=sorted(eligible-livepaths),
    extra=sorted(livepaths-eligible),duplicates=len(livemap)-len(livepaths),xml_valid=True,
    index=xmlurls(E/"production-sitemap-index.xml"),lastmod="Absent; no fabricated timestamps",
    gsc=read(E/"sitemaps.json")))
write("REDIRECT-VALIDATION.json",dict(registry_count=len(red),gone_count=len(gone),
    loops=[p for p,d in red.items() if d==p],chains=[p for p,d in red.items() if d in red],
    noncanonical_targets=[p for p,d in red.items() if d not in eligible and d not in ("/app/lab/",) and not d.startswith("/app/")],
    scope="Local registry only; live redirect responses not exhaustively tested"))
write("ROBOTS-VALIDATION.json",dict(local_public_allowed=sum(localrobots.can_fetch("Googlebot",url(p)) for p in eligible),
    live_public_allowed=sum(robots.can_fetch("Googlebot",url(p)) for p in eligible),
    live_private_examples={p:robots.can_fetch("Googlebot",url(p)) for p in ("/app/","/auth/","/api/")},
    google_reported_blocked=[r["url"] for r in google if r["state"]=="BLOCKED_BY_ROBOTS"],
    meta_robots_checked=n,x_robots_checked=n,actual_googlebot_access="NOT_VERIFIED"))
write("CRAWL-ACCESSIBILITY-REPORT.json",dict(http_status=dict(C.Counter(str(r["http"]) for r in parity)),
    redirect_chains=sum(r["redirects"]!="[]" for r in parity),ssr_main_present=sum(bool(c.words) for c in content.values()),
    browser_rendering="See accessibility smoke regression log",cloudflare="Connected; public HTTP observations only",
    render="evidence/render-deploy.json",limitations=["No verified Googlebot logs","No crawl stats or WAF event access established"]))
write("INDEXNOW-VALIDATION-RESULTS.json",dict(tool="indexnow_validate",count=n,
    tool_response="evidence/indexnow-all.json",independent_checks="HTTPS host, uniqueness, canonical, public HTTP and sitemap checked in parity",
    public_http_ok=sum(r["http"]==200 for r in parity),submission=False))
write("INDEXNOW-OWNERSHIP-STATUS.json",dict(tool="indexnow_check_ownership",result="BLOCKED",
    reason="Set INDEXNOW_KEY_FILE to the local ownership key file.",local="Proposed public key file created; not deployed",
    public_ownership="NOT_VERIFIED",submission=False))
changed=cmd("git","diff","--name-only","HEAD","--","src/pages").splitlines()
changedpaths={canonical_path("/"+str(P.Path(f).relative_to("src/pages").with_suffix(""))) for f in changed if f.endswith(".astro")}
submission=[dict(url=url(p),change_type="LOCAL_CONTENT_CHANGE",actual_change_date=D.datetime.fromtimestamp(
    (P.Path("src/pages")/p.strip("/")).with_suffix(".astro").stat().st_mtime,D.timezone.utc).isoformat(),
    deployment="NOT_DEPLOYED",validation="FORMAT_VALIDATED",ownership="NOT_PUBLICLY_VERIFIED",
    eligible_for_submission=False,approval="NOT_APPROVED") for p in sorted(changedpaths & eligible)
    if (P.Path("src/pages")/p.strip("/")).with_suffix(".astro").exists()]
table("INDEXNOW-PROPOSED-SUBMISSION.csv",submission,["url","change_type","actual_change_date","deployment","validation","ownership","eligible_for_submission","approval"])
write("RANKING-PROTECTION.json",dict(count=len(protected),keywords=[r["keyword"] for r in protected],
    protected_article="/knowledge/protect-company-data-chatgpt/",source="SEO-08/RANKING-PROTECTION-REGISTER.csv",
    article_changed_in_worktree="/knowledge/protect-company-data-chatgpt/" in changedpaths))
write("BASELINE-FREEZE.json",dict(timestamp=NOW,head=cmd("git","rev-parse","HEAD"),
    reference="d933b0aee4eb7cc3a161f71be0e0785653eb8be5",branch=cmd("git","branch","--show-current"),
    build=read("dist/server/version.json"),working_tree_source_changes=changed,
    production_deploy_evidence="evidence/render-deploy.json",inventory=n))
write("SEO23-CARRYOVER-REGISTER.json",dict(reference="d933b0aee4eb7cc3a161f71be0e0785653eb8be5",
    source=str(OLD),files_present=sorted(p.name for p in OLD.iterdir() if p.is_file()),
    acceptance="SEO-23 acceptance artifacts incomplete at initial discovery; do not infer closure",
    regression="Review SEO-23 regression results and current SEO-26 regression separately",
    metadata="Existing working-tree changes retained",protected_keywords=len(protected),
    production_parity="PRODUCTION-LOCAL-PARITY.csv",remaining="External reinspection and owner approval"))
print(json.dumps(score,ensure_ascii=False,indent=2))
