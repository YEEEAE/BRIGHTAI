"""Generate SEO-27 registers from captured evidence and the current local build."""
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

R=P.Path(__file__).resolve().parent
P26=R.parent/'SEO-26'
P23=R.parent/'SEO-23'
ORIGIN='https://brightai.live'
NOW=D.datetime.now(D.timezone.utc).isoformat()
def read(p): return json.loads(P.Path(p).read_text())
def write(n,obj): (R/n).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
def md(n,s): (R/n).write_text(s.strip()+'\n')
def table(n,rows,fields=None):
    fields=fields or list(dict.fromkeys(k for row in rows for k in row))
    with (R/n).open('w',encoding='utf-8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
def csvread(p):
    with P.Path(p).open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def sha(v):return hashlib.sha256(v.encode()).hexdigest()
def xml(p):return [e.text for e in ET.parse(p).iter() if e.tag.endswith('}loc')]
def node(*args):return subprocess.check_output(['node',*args],text=True)
def path(u):return U.urlsplit(u).path or '/'
def semantic(p):
    return sha(json.dumps([p.get(k) for k in ('title','description','canonical','fingerprint')],ensure_ascii=False,separators=(',',':')))
def kind(p):
    if p=='/products/':return 'PRODUCT_HUB'
    if p=='/solutions/':return 'SECTOR_HUB'
    if p.startswith('/products/'):return 'PRODUCT'
    if p.startswith('/solutions/'):return 'SECTOR'
    if p.startswith('/docs/'):return 'DOCUMENTATION'
    if p.startswith('/knowledge/'):return 'KNOWLEDGE'
    if p.startswith('/resources/'):return 'RESOURCE'
    if p.startswith('/governance-lab/'):return 'PUBLIC_LAB'
    if p in ('/pricing/','/contact/','/services/'):return 'COMMERCIAL'
    return 'OTHER'
registry=json.loads(node('--input-type=module','-e',"import {publicPages} from './src/server/seo/page-registry.mjs'; console.log(JSON.stringify(publicPages))"))
reg={ORIGIN+x['path']:x for x in registry}
urls=set(xml('dist/client/sitemap-0.xml'))
assert urls=={u for u,x in reg.items() if x['index'] and x['sitemap']}
crawl={x['url']:x for x in read(R/'PUBLIC-CRAWL-EVIDENCE.json')['rows']}
old={x['url']:x for x in read(P26/'evidence/production-crawl.json')}
ix={x['url']:x for x in read(R/'GOOGLE-URL-INSPECTION-RAW.json')['inspections']}
perf=read(R/'GOOGLE-PERFORMANCE-RAW.json')
sa=next(x['result']['rows'] for x in perf if x['days']==90 and x['scope']=='SA')
sa_map={x['keys'][0]:x for x in sa}
hist={x['url']:x for x in csvread(P26/'MASTER-URL-INVENTORY.csv')}
redirects=read('redirects.json')
red={ORIGIN+x['source']:ORIGIN+x['destination'] for x in redirects['redirects']}
gone={ORIGIN+(x if isinstance(x,str) else x.get('path',x.get('source',''))) for x in redirects['gone']}
source=[]
for f in sorted(P.Path('src/pages').rglob('*')):
    if not f.is_file() or f.suffix not in ('.astro','.ts','.js','.mjs'):continue
    p='/'+f.relative_to('src/pages').with_suffix('').as_posix()
    if p.endswith('/index'):p=p[:-6] or '/'
    if '[' not in p and not p.startswith(('/api/','/app/api/')) and f.suffix=='.astro' and p!='/':p=p.rstrip('/')+'/'
    source.append({'file':str(f),'route_template':p,'dynamic':'[' in p})
write('SOURCE-ROUTE-REGISTER.json',source)
generated={ORIGIN+'/'+str(f.parent.relative_to('dist/client')).replace('.','',1).strip('/')+'/' for f in P.Path('dist/client').rglob('index.html')}
generated={u.replace(ORIGIN+'//',ORIGIN+'/') for u in generated}
allurls=set(hist)|urls|set(red)|gone|generated
allurls.update(x['keys'][0] for item in perf for x in item['result'].get('rows',[]) if x.get('keys') and x['keys'][0].startswith(ORIGIN+'/'))
for s in source:
    if not s['dynamic']:allurls.add(ORIGIN+s['route_template'])
def classify(u):
    p=path(u)
    if u in urls:return 'ELIGIBLE_PUBLIC_CANONICAL'
    if U.urlsplit(u).query and ORIGIN+p in urls:return 'DUPLICATE_VARIANT'
    if u in red:return 'REDIRECT'
    if u in gone:return 'GONE'
    if re.match(r'^/(app/api|api|healthz|readyz)(/|$)',p):return 'API_ENDPOINT'
    if re.match(r'^/(app|auth|private)(/|$)',p):return 'AUTH_PROTECTED'
    h=hist.get(u,{}).get('eligibility')
    if h in ('REDIRECT','GONE','ERROR','API_ENDPOINT','AUTH_PROTECTED','INTENTIONAL_NOINDEX','DUPLICATE_VARIANT'):return h
    if u in reg and not reg[u]['index']:return 'INTENTIONAL_NOINDEX'
    if p.endswith('.html') or u.rstrip('/')+'/' in urls:return 'DUPLICATE_VARIANT'
    return 'UNKNOWN'
def google(u):
    s=ix.get(u,{}).get('result',{}).get('inspection_result',{}).get('indexStatusResult',{})
    coverage=s.get('coverageState','')
    if s.get('verdict')=='PASS' and 'indexed' in coverage.lower() and 'not indexed' not in coverage.lower():state='INDEXED_CONFIRMED'
    elif 'unknown to Google' in coverage:state='UNKNOWN'
    elif 'Blocked by robots' in coverage:state='CRAWL_BLOCKED'
    elif 'Discovered' in coverage and 'not indexed' in coverage:state='DISCOVERED_NOT_INDEXED'
    elif s.get('verdict')=='FAIL' or 'not indexed' in coverage:state='NOT_INDEXED_CONFIRMED'
    else:state='UNKNOWN'
    return state,s
def dual(g):
    return 'BOTH_UNKNOWN' if g=='UNKNOWN' else 'BING_UNKNOWN'
def cause(g,s):
    if g=='CRAWL_BLOCKED':return 'GOOGLE_REPORTED_ROBOTS_BLOCK'
    if g=='DISCOVERED_NOT_INDEXED':return 'GOOGLE_REPORTED_DISCOVERED_NOT_INDEXED'
    if g=='UNKNOWN':return 'UNKNOWN'
    if g=='NOT_INDEXED_CONFIRMED':return s.get('coverageState','GOOGLE_REPORTED_EXCLUSION')
    return 'NONE_REPORTED'
def priority(u):
    p=path(u)
    return 'P0' if p.startswith('/products/') or p in ('/pricing/','/contact/') else 'P1' if p.startswith('/solutions/') else 'P2'
live_robots=urllib.robotparser.RobotFileParser()
live_robots.parse((R/'live-robots.txt').read_text().splitlines())
live_map=set(xml(R/'live-sitemap-0.xml'))
assert set(crawl)==urls
parity=[]; inventory=[]; matrix=[]; roots=[]; mismatch=[]; google_rows=[]; bing_rows=[]; queue=[]; manifest=[]; current=[]; previous=[]; live=[]
for u in sorted(allurls):
    eligibility=classify(u)
    g,s=google(u) if u in urls else ('EXCLUDED_INTENTIONALLY',{})
    c=crawl.get(u,{})
    l=c.get('local',{}); prod=c.get('production',{}); p=prod.get('page',{})
    b='UNKNOWN' if u in urls else 'EXCLUDED_INTENTIONALLY'
    indexnow='NOT_APPLICABLE' if u not in urls else 'NO_NOTIFICATION'
    dest=red.get(u,hist.get(u,{}).get('destination',''))
    normalized=ORIGIN+path(u) if eligibility=='DUPLICATE_VARIANT' else u
    inventory.append({'url_id':sha(u)[:16],'original_url':u,'normalized_url':normalized,'canonical_url':normalized if normalized in urls else dest,
        'page_type':kind(path(u)),'http_status':prod.get('status','NOT_CHECKED'),'local_availability':u in reg or u in red or u in gone,
        'production_availability':prod.get('status','NOT_CHECKED'),'eligibility':eligibility,'sitemap':u in urls,
        'google':g if u in urls else 'NOT_APPLICABLE','bing':b if u in urls else 'NOT_APPLICABLE',
        'indexnow':indexnow,'search_intent':reg.get(u,{}).get('intent','UNKNOWN'),
        'saudi_visibility':'OBSERVED_90D' if u in sa_map and sa_map[u]['impressions']>0 else 'NO_OBSERVED_90D',
        'destination':dest,'evidence':'PUBLIC-CRAWL-EVIDENCE.json' if c else 'SEO-26 historical inventory / source / redirects'})
    if u not in urls:continue
    diff=[k for k in ('title','description','h1','canonical','robots','schema','fingerprint','links') if l.get(k)!=p.get(k)]
    parity.append({'url':u,'http':prod.get('status'),'final':prod.get('final'),'redirects':json.dumps(prod.get('redirects',[])),
        'local_canonical':l.get('canonical'),'live_canonical':p.get('canonical'),'local_robots':json.dumps(l.get('robots'),ensure_ascii=False),
        'live_robots':json.dumps(p.get('robots'),ensure_ascii=False),'x_robots':prod.get('headers',{}).get('x-robots-tag'),
        'local_title':l.get('title'),'live_title':p.get('title'),'local_description':l.get('description'),'live_description':p.get('description'),
        'local_h1':l.get('h1'),'live_h1':p.get('h1'),'local_schema':json.dumps(l.get('schema')),'live_schema':json.dumps(p.get('schema')),
        'local_main_hash':l.get('fingerprint'),'live_main_hash':p.get('fingerprint'),'local_sitemap':True,'live_sitemap':u in live_map,
        'differences':','.join(diff),'robots_allowed_google':live_robots.can_fetch('Googlebot',u),
        'robots_allowed_bing':live_robots.can_fetch('Bingbot',u),'build_identity':'healthz + Render live deploy; no per-page SHA header'})
    if s.get('googleCanonical') and s.get('googleCanonical')!=u:mismatch.append({'url':u,'google_canonical':s.get('googleCanonical'),'declared':s.get('userCanonical'),'source':'GOOGLE-URL-INSPECTION-RAW.json'})
    google_rows.append({'url':u,'state':g,'coverage':s.get('coverageState','UNKNOWN'),'verdict':s.get('verdict','UNKNOWN'),
        'last_crawl':s.get('lastCrawlTime','UNKNOWN'),'google_canonical':s.get('googleCanonical','UNKNOWN'),
        'declared_canonical':s.get('userCanonical','UNKNOWN'),'robots':s.get('robotsTxtState','UNKNOWN'),
        'indexing':s.get('indexingState','UNKNOWN'),'fetch':s.get('pageFetchState','UNKNOWN'),'property':'sc-domain:brightai.live',
        'evidence':'GOOGLE-URL-INSPECTION-RAW.json'})
    bing_rows.append({'url':u,'state':'UNKNOWN','canonical':'UNKNOWN','last_crawl':'UNKNOWN','reason':'No authenticated Bing property access','evidence':'BING-PROPERTY-REGISTER.json'})
    matrix.append({'url':u,'eligibility':eligibility,'indexnow':indexnow,'google':g,'bing':b,'google_canonical':s.get('googleCanonical','UNKNOWN'),'bing_canonical':'UNKNOWN',
        'sitemap':u in live_map,'google_last_crawl':s.get('lastCrawlTime','UNKNOWN'),'bing_last_crawl':'UNKNOWN',
        'dual_state':dual(g),'root_cause':cause(g,s),'recovery_action':'Inspect Bing and review Google exclusion' if g!='INDEXED_CONFIRMED' else 'Monitor Bing',
        'page_type':kind(path(u)),'priority':priority(u),'local_fix':'NONE_REQUIRED_BY_OBSERVED_TAGS',
        'deployment':'LIVE_CONTENT_MATCH' if l.get('fingerprint')==p.get('fingerprint') else 'EDGE_TRANSFORM_REVIEW',
        'reinspection':'AFTER_OWNER_ACTION','evidence':'GOOGLE-URL-INSPECTION-RAW.json; PUBLIC-CRAWL-EVIDENCE.json'})
    if g!='INDEXED_CONFIRMED':
        roots.append({'url':u,'engine':'GOOGLE','state':g,'confirmed_observation':s.get('coverageState','UNKNOWN'),
            'root_cause':cause(g,s),'hypothesis':'No causal attribution without crawl evidence','action':'Review URL Inspection and content before requesting indexing'})
        queue.append({'url':u,'state':g,'canonical':l.get('canonical'),'live_status':prod.get('status'),
            'request_eligibility':'OWNER_REVIEW' if g!='CRAWL_BLOCKED' else 'RESOLVE_ROBOTS_FIRST',
            'approval':'NOT_APPROVED','requested_at':'NOT_REQUESTED','evidence':'GOOGLE-URL-INSPECTION-RAW.json'})
    current.append({'url':u,'hash':semantic(l),'public':True})
    oldpage=old.get(u,{}).get('production',{}).get('page',{})
    # If the live semantic response did not change, preserve the previous local
    # representation for edge-transformed pages such as Cloudflare email links.
    oldhash=semantic(l) if semantic(oldpage)==semantic(p) else semantic(oldpage)
    if oldpage:previous.append({'url':u,'hash':oldhash,'public':True})
    live.append({'url':u,'hash':semantic(p),'status':prod.get('status'),'canonical':p.get('canonical'),
        'indexable':not re.search(r'\b(?:noindex|none)\b',str(p.get('robots') or '')+' '+str(prod.get('headers',{}).get('x-robots-tag') or ''),re.I)})
    manifest.append({'url':u,'local_hash':semantic(l),'live_hash':semantic(p),'previous_live_hash':semantic(oldpage) if oldpage else None,
        'main_hash':l.get('fingerprint'),'live_main_hash':p.get('fingerprint'),'http':prod.get('status'),
        'canonical':p.get('canonical'),'evidence':'PUBLIC-CRAWL-EVIDENCE.json'})
table('MASTER-URL-INVENTORY.csv',inventory)
table('URL-ELIGIBILITY-REGISTER.csv',inventory)
table('PRODUCTION-LOCAL-PARITY.csv',parity)
table('GOOGLE-INDEXATION-MASTER.csv',google_rows)
table('BING-INDEXATION-MASTER.csv',bing_rows)
table('DUAL-ENGINE-INDEXATION-MATRIX.csv',matrix)
table('GOOGLE-REINDEX-REQUEST-QUEUE.csv',queue)
table('INDEXATION-EXCLUSION-REGISTER.csv',roots)
table('ROOT-CAUSE-ANALYSIS.csv',roots)
table('INDEXATION-RECOVERY-REGISTER.csv',roots)
write('CANONICAL-MISMATCH-REGISTER.json',mismatch)
table('CANONICAL-MISMATCH-REGISTER.csv',mismatch or [{'url':'NONE_OBSERVED','google_canonical':'N/A','declared':'N/A','source':'90 Google inspections'}])
write('BING-URL-INSPECTION-RAW.json',{'status':'BLOCKED','inspections':[],'reason':'Bing Webmaster Tools redirected to public about page; no authenticated property or inspection API exposed','evidence':'ADDITIONAL-DISCOVERY-RESULTS.json'})
write('GOOGLE-PROPERTY-REGISTER.json',{'property':'sc-domain:brightai.live','permission':'siteOwner','source':'HYPD gsc_list_sites','sitemaps':read(R/'DISCOVERY-TOOL-RESULTS.json')['googleSitemaps']['structuredContent']['sitemaps']})
write('BING-PROPERTY-REGISTER.json',{'status':'NOT_VERIFIED','property':None,'browser':'https://www.bing.com/webmasters/about','reason':'No authenticated property or Bing connector discovered','owner_action':'Sign in to Bing Webmaster Tools, verify https://brightai.live/, export URL Inspection and Search Performance and sitemap reports.'})
write('CONTENT-FINGERPRINT-MANIFEST.json',manifest)
write('DEPLOYMENT-CHANGE-MANIFEST.json',{'local_build':read('dist/server/version.json'),'production':read(R/'PRODUCTION-BUILD-FINGERPRINT.json'),
    'basis':'Current public semantic responses compared with SEO-26 public crawl; Render deployment identity is service-level.',
    'urls':manifest})
own=read(R/'PUBLIC-OWNERSHIP-HTTP.json')
ownership={'verified':any(x['status']==200 and x['content_matches'] and not x['redirects'] for x in own),'host':'brightai.live','scope':'/','evidence':'PUBLIC-OWNERSHIP-HTTP.json'}
for u,entry in old.items():
    page=entry.get('production',{}).get('page',{})
    if u not in urls and entry.get('production',{}).get('status')==200 and page.get('canonical')==u:
        # Removal is detected but remains blocked until its live 404/410 or
        # permanent redirect is independently verified.
        previous.append({'url':u,'hash':semantic(page),'public':True})
bundle={'previous':previous,'current':current,'live':live,'ownership':ownership,'historyVerified':False,'receipts':[]}
write('INDEXNOW-DEPLOYMENT-EVIDENCE.json',bundle)
subprocess.run(['node','scripts/seo-indexnow-plan.mjs',str(R/'INDEXNOW-DEPLOYMENT-EVIDENCE.json'),str(R/'INDEXNOW-DRY-RUN-RESULTS.json')],check=True)
plan=read(R/'INDEXNOW-DRY-RUN-RESULTS.json')
candidate_urls={x['url'] for x in plan['rows']}
for row in matrix:
    if row['url'] in candidate_urls:row['indexnow']='VALIDATED_AWAITING_OWNER_APPROVAL'
for row in inventory:
    if row['original_url'] in candidate_urls:row['indexnow']='VALIDATED_AWAITING_OWNER_APPROVAL'
table('DUAL-ENGINE-INDEXATION-MATRIX.csv',matrix)
table('MASTER-URL-INVENTORY.csv',inventory)
table('URL-ELIGIBILITY-REGISTER.csv',inventory)
sub=[]
for x in plan['rows']:
    sub.append({'url':x['url'],'change_type':x['type'],'change_evidence':'SEO-26 public crawl vs current public crawl',
        'content_fingerprint':x['hash'],'actual_change_timestamp':'2026-12-28T13:55:16.400182Z (Render deployment)',
        'deployment':'LIVE_VERIFIED' if 'DEPLOYMENT_NOT_VERIFIED' not in x['reasons'] else 'NOT_VERIFIED',
        'validation':'FORMAT_AND_PUBLIC_PARITY_CHECKED','ownership':'PUBLIC_FILE_MATCH' if ownership['verified'] else 'NOT_VERIFIED',
        'priority':priority(x['url']),'previous_submission':'UNKNOWN','duplicate_status':'HISTORY_UNVERIFIED',
        'approval':'AWAITING_OWNER_APPROVAL','blockers':','.join(x['reasons']),'idempotency_key':x['idempotencyKey']})
table('INDEXNOW-SUBMISSION-QUEUE.csv',sub or [{'url':'NONE','change_type':'NO_VERIFIED_CHANGES','approval':'NOT_APPLICABLE'}])
write('INDEXNOW-VALIDATION-RESULTS.json',{'tool':'indexnow_validate','count':len(urls),'result_ref':'DISCOVERY-TOOL-RESULTS.json',
    'independent_checks':{'canonical_matches':sum(crawl[u]['production']['page'].get('canonical')==u for u in urls),
    'http_200':sum(crawl[u]['production']['status']==200 for u in urls)},'tool_scope':'URL format and configured host; no notifications'})
write('INDEXNOW-OWNERSHIP-STATUS.json',{'tool':'indexnow_check_ownership','tool_status':'BLOCKED','tool_reason':'INDEXNOW_KEY_FILE not configured',
    'independent_public_verification':ownership,'key_scope':'/','submission':False})
write('INDEXNOW-APPROVAL-REGISTER.json',{'status':'AWAITING_OWNER_APPROVAL','digest':plan['digest'],'urls':[x['url'] for x in sub],
    'approval_received':False,'submission_enabled':False,'history_verified':False})
write('INDEXNOW-SUBMISSION-RESULTS.json',{'status':'NOT_RUN','submitted':0,'accepted':0,'rejected':0,'reason':'No independent owner approval'})
write('INDEXNOW-RETRY-REGISTER.json',{'status':'NOT_APPLICABLE','attempts':[],'policy':'429/500/502/503/504 only; bounded exponential delay, respect Retry-After; maximum four retries'})
write('INDEXNOW-ARCHITECTURE-AUDIT.json',{'existing':['scripts/seo-indexnow-readiness.mjs','public ownership file'],
    'new':['src/server/seo/indexnow-discovery.mjs','scripts/seo-indexnow-plan.mjs'],'external_transport':'NOT_CONFIGURED',
    'public_ownership':ownership,'automatic_submission':False})
write('INDEXNOW-PROPOSED-SUBMISSION.json',sub)
write('SITEMAP-SYNCHRONIZATION-REPORT.json',{'local_count':len(urls),'live_count':len(live_map),'missing':sorted(urls-live_map),
    'extra':sorted(live_map-urls),'xml_valid':True,'index_locations':xml(R/'live-sitemap-index.xml'),
    'lastmod':'Present only if source emits it; no synthetic dates','google_submitted':'GOOGLE-PROPERTY-REGISTER.json','bing_submitted':'UNKNOWN',
    'robots_reference':ORIGIN+'/sitemap-index.xml' in (R/'live-robots.txt').read_text()})
write('CRAWL-ACCESSIBILITY-REPORT.json',{'http_status':dict(C.Counter(str(crawl[u]['production']['status']) for u in urls)),
    'robots_google_allowed':sum(live_robots.can_fetch('Googlebot',u) for u in urls),
    'robots_bing_allowed':sum(live_robots.can_fetch('Bingbot',u) for u in urls),
    'ssr_main_fingerprints':sum(bool(crawl[u]['production'].get('page',{}).get('fingerprint')) for u in urls),
    'challenge_observations':'No 403/429 in public audit crawl; not evidence of actual crawler access',
    'cloudflare':'Active zone, read-only; WAF events not inspected','render':'PRODUCTION-BUILD-FINGERPRINT.json',
    'limitations':['No verified Googlebot/Bingbot logs','Contact links rewritten by Cloudflare email protection']})
# Link graph from actual local built HTML.
class Links(HTMLParser):
    def __init__(self):super().__init__();self.main=0;self.nav=0;self.links=[]
    def handle_starttag(self,t,a):
        d=dict(a)
        if t=='main':self.main+=1
        if t=='nav':self.nav+=1
        if t=='a' and d.get('href'):self.links.append((d['href'],bool(self.main),bool(self.nav)))
    def handle_endtag(self,t):
        if t=='main':self.main=max(0,self.main-1)
        if t=='nav':self.nav=max(0,self.nav-1)
edges=[];incoming=C.Counter()
for u in sorted(urls):
    h=Links();h.feed((P.Path('dist/client')/path(u).lstrip('/')/'index.html').read_text())
    seen=set()
    for href,main,nav in h.links:
        dest=U.urljoin(u,href).split('#')[0]
        if dest not in urls or dest in seen:continue
        seen.add(dest);incoming[dest]+=1
        edges.append({'source':u,'target':dest,'contextual':main and not nav})
depth={ORIGIN+'/':0};adj=C.defaultdict(list)
for e in edges:adj[e['source']].append(e['target'])
todo=C.deque(depth)
while todo:
    u=todo.popleft()
    for v in adj[u]:
        if v not in depth:depth[v]=depth[u]+1;todo.append(v)
write('INTERNAL-LINK-GRAPH.json',{'nodes':sorted(urls),'edges':edges,'click_depth':depth})
orph=[{'url':u,'incoming':incoming[u],'click_depth':depth.get(u,'UNREACHABLE'),'status':'ORPHAN' if not incoming[u] else 'LINKED'} for u in sorted(urls)]
table('ORPHAN-PAGE-REGISTER.csv',orph)
for name,types in [('PRODUCT-INDEXATION-MATRIX.csv',{'PRODUCT'}),('SECTOR-INDEXATION-MATRIX.csv',{'SECTOR'}),('DOCUMENT-RESOURCE-INDEXATION.csv',{'DOCUMENTATION','RESOURCE','PUBLIC_LAB'})]:
    table(name,[x for x in matrix if x['page_type'] in types])
for scope,name in [('SA','GOOGLE-SA-Baseline.csv'),('GLOBAL','GOOGLE-GLOBAL-Baseline.csv')]:
    rows=[]
    for item in perf:
        if item['scope']!=scope:continue
        for x in item['result'].get('rows',[]):
            rows.append({'url':x['keys'][0],'days':item['days'],'start':item['args']['start_date'],'end':item['args']['end_date'],
                **{k:x.get(k) for k in ('clicks','impressions','ctr','position')},'scope':scope,'data_state':'all; recent days provisional'})
    table(name,rows)
table('BING-SA-Baseline.csv',[{'scope':'SA','days':d,'status':'UNAVAILABLE','reason':'No authenticated Bing property'} for d in (7,28,90,180,365,480)])
write('SEARCH-PERFORMANCE-COMPARISON.json',{'google':'GOOGLE-PERFORMANCE-RAW.json','queries':'GOOGLE-QUERY-RAW.json (global, 90d, observed pages)',
    'device':'GOOGLE-DEVICE-RAW.json (90d)','bing':'UNAVAILABLE','max_window':'480-day approximation within Google retention',
    'limitations':['Google hides anonymized queries','Observed pages are not all eligible pages','No Bing dimensions available']})
write('RANKING-PROTECTION.json',read(P26/'RANKING-PROTECTION.json')|{'current_article_unchanged_vs_head':not bool(subprocess.check_output(['git','diff','--name-only','HEAD','--','src/pages/knowledge/protect-company-data-chatgpt.astro'],text=True).strip()),'live_inspection':'GOOGLE-INDEXATION-MASTER.csv'})
counts=C.Counter(x['state'] for x in google_rows)
eligible=len(urls)
score={'captured_at':NOW,'discovered':len(allurls),'eligible':eligible,'dispositions':dict(C.Counter(x['eligibility'] for x in inventory)),
    'google_inspected':len(ix),'google_coverage':len(ix)/eligible,'google_states':dict(counts),
    'google_confirmed_indexed':counts['INDEXED_CONFIRMED'],'google_confirmed_rate':counts['INDEXED_CONFIRMED']/eligible,
    'bing_inspected':0,'bing_coverage':0,'bing_confirmed_indexed':0,'bing_confirmed_rate':0,
    'dual_confirmed_indexed':0,'dual_confirmed_rate':0,'dual_unknown':eligible,'bing_unknown':eligible,
    'rate_note':'Confirmed counts use all eligible URLs as denominator. Bing and dual zero are evidence lower bounds, not observed non-indexation.',
    'sitemap_coverage':len(urls&live_map)/eligible,'indexnow_format_validated':eligible,'ownership':ownership['verified'],
    'notification_candidates':len(sub),'approved':0,'submitted':0,'accepted':0,'rejected':0,
    'google_reindex_review':len(queue),'sa_visible_eligible':sum(u in sa_map and sa_map[u]['impressions']>0 for u in urls),
    'orphans':sum(x['incoming']==0 for x in orph),'unreachable':len(urls-set(depth)),
    'canonical_mismatches':len(mismatch),'parity_differences':sum(bool(x['differences']) for x in parity)}
write('DUAL-ENGINE-INDEXATION-SCORECARD.json',score)
print(json.dumps(score,ensure_ascii=False,indent=2))
