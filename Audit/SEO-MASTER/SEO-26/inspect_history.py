"""Check public historical URLs with unresolved dispositions, without submitting anything."""
import csv, json, pathlib, urllib.request, urllib.error, concurrent.futures, difflib
from html.parser import HTMLParser
R=pathlib.Path(__file__).resolve().parent
class Redirect(urllib.request.HTTPRedirectHandler):
    def __init__(self): self.chain=[]
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        self.chain.append({"status":code,"url":newurl})
        return super().redirect_request(req,fp,code,msg,headers,newurl)
class Extract(HTMLParser):
    def __init__(self): super().__init__();self.robots=[];self.canonical="";self.main=0;self.skip=0;self.words=[]
    def handle_starttag(self,t,attrs):
        a=dict(attrs)
        if t=="meta" and a.get("name","").lower() in ("robots","googlebot"): self.robots.append(a.get("content",""))
        if t=="link" and "canonical" in a.get("rel","").split(): self.canonical=a.get("href","")
        if t=="main":self.main+=1
        if t in ("script","style","noscript"):self.skip+=1
    def handle_endtag(self,t):
        if t=="main":self.main=max(0,self.main-1)
        if t in ("script","style","noscript"):self.skip=max(0,self.skip-1)
    def handle_data(self,s):
        if self.main and not self.skip:self.words.extend(s.split())
def fetch(url):
    h=Redirect()
    try:
        with urllib.request.build_opener(h).open(urllib.request.Request(url,headers={"User-Agent":"BrightAI-SEO-Audit/1.0"}),timeout=25) as r:
            body=r.read(8000000).decode("utf-8",errors="replace"); p=Extract();p.feed(body)
            return dict(url=url,status=r.status,final=r.url,redirects=h.chain,robots=p.robots,canonical=p.canonical,
                        content_type=r.headers.get("content-type",""),x_robots=r.headers.get("x-robots-tag",""))
    except (OSError,ValueError) as e:
        return dict(url=url,status=getattr(e,"code",None),redirects=h.chain,error=str(e))
with (R/"MASTER-URL-INVENTORY.csv").open() as f: urls=[x["url"] for x in csv.DictReader(f) if x["eligibility"]=="UNKNOWN"]
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool: data=list(pool.map(fetch,urls))
(R/"evidence/historical-probes.json").write_text(json.dumps(data,ensure_ascii=False,indent=2))
print(json.dumps(data,ensure_ascii=False,indent=2))
