#!/usr/bin/env python3
"""Build an evidence-labelled, reviewable SEO-07 overlay; never edits site registry."""
import csv,json,re,unicodedata,xml.etree.ElementTree as ET, pathlib, urllib.parse, html, collections, hashlib, subprocess
P=pathlib.Path(__file__).resolve().parent; ROOT=P.parents[2]; OLD=P.parent/'SEO-06'; SITE='https://brightai.live'
def readcsv(p):
 with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def writecsv(name,rows):
 if not rows:return
 fields=list(dict.fromkeys(k for r in rows for k in r));
 with (P/name).open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.DictWriter(f,fieldnames=fields,extrasaction='ignore');w.writeheader();w.writerows(rows)
def writejson(name,obj):(P/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def norm(s):
 s=unicodedata.normalize('NFKC',s).lower();s=re.sub('[\u064b-\u065f\u0670\u0640]','',s);s=re.sub('[أإآٱ]','ا',s);s=s.replace('ى','ي');s=re.sub(r'[^\w\s]',' ',s,flags=re.UNICODE);return ' '.join(s.split())
def text(h,tag):
 m=re.search(fr'<{tag}\b[^>]*>(.*?)</{tag}>',h,re.I|re.S);return html.unescape(re.sub('<[^>]*>','',m.group(1))).strip() if m else 'UNKNOWN'
def product(path):
 s=path.lower()
 for key,words in [('firewall',['firewall','input-policy','output-review','prompt-injection','data-classification']),('risk-engine',['risk-engine','risk-matrix','risk-treatment','risk-assessment','ai-risk','ai-impact','nist-ai-rmf']),('human-gate',['human-gate','approval-review','approval-information']),('ledger',['ledger','audit-trail','evidence-export','evidence-verification']),('secure-chat',['secure-chat','chat-request','chat-response','protect-company-data-chatgpt'])]:
  if any(w in s for w in words):return key
 return 'cross-product'
def absurl(path):return SITE+path
reg=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {publicPages} from './src/server/seo/page-registry.mjs'; console.log(JSON.stringify(publicPages))"],cwd=ROOT,text=True)); bypath={x['path']:x for x in reg if x['index'] and x['sitemap']}
sitemap=[e.text for e in ET.parse(ROOT/'dist/client/sitemap-0.xml').findall('.//{*}loc')]; paths=[urllib.parse.urlparse(u).path for u in sitemap]
redirects=json.loads((ROOT/'redirects.json').read_text());redirectmap={r['source'].rstrip('/') or '/':r['destination'] for r in redirects['redirects']}
gscq=json.loads((P/'gsc-global-90-queries.json').read_text());gscp=json.loads((P/'gsc-global-90-pages.json').read_text());breakdowns=json.loads((P/'gsc-query-breakdowns-90.json').read_text());perf={r['keys'][0]:r for r in gscp['rows']}
knownq={r['keys'][0].casefold():r for r in gscq['rows']}; matrix=[]
for b in breakdowns:
 if not b.get('data'):continue
 rs=b['data']['rows'];ti=sum(r['impressions'] for r in rs);tc=sum(r['clicks'] for r in rs)
 for r in rs:
  u=r['keys'][0];path=urllib.parse.urlparse(u).path;target=redirectmap.get(path.rstrip('/') or '/','');
  matrix.append({'query':b['query'],'ranking_url':u,'country':'ALL','device':'ALL','start':'2026-09-26','end':'2026-12-24','clicks':r['clicks'],'impressions':r['impressions'],'ctr':r['ctr'],'position':r['position'],'impression_share_exposed_rows':r['impressions']/ti if ti else 'UNKNOWN','click_share_exposed_rows':r['clicks']/tc if tc else 'UNKNOWN','current_local_route':'PUBLIC' if path in bypath else ('REDIRECT_SOURCE' if target else 'UNKNOWN_OR_PRIVATE'),'local_redirect_target':target or 'UNKNOWN','stability':'UNKNOWN','intent_match':'REVIEW','source':'gsc-query-breakdowns-90.json','limitation':'GSC anonymization and query/page thresholds; all countries and devices; local routing may differ from live'})
writecsv('QUERY-PAGE-MATRIX.csv',matrix)
paths_obs=collections.defaultdict(list)
for row in matrix:paths_obs[row['query']].append(row)
conf=[]
for q,rows in paths_obs.items():
 if len({r['ranking_url'] for r in rows})>1:
  conf.append({'query':q,'observed_urls':' | '.join(r['ranking_url'] for r in rows),'local_redirects':' | '.join(r['ranking_url']+' → '+r['local_redirect_target'] for r in rows if r['local_redirect_target']!='UNKNOWN'),'status':'UNKNOWN — REVIEW','severity':'UNKNOWN','reason':'Multiple URLs alone do not establish same intent, URL switching or harm; local redirects need live verification','evidence':'QUERY-PAGE-MATRIX.csv'})
writecsv('CANNIBALIZATION-REGISTER.csv',conf)
pages=[];clusters=[]
for i,u in enumerate(sitemap,1):
 path=urllib.parse.urlparse(u).path; r=bypath.get(path)
 if not r:continue
 f=ROOT/'dist/client'/path.lstrip('/')/'index.html';h=f.read_text(errors='replace') if f.exists() else '';t=text(h,'title');h1=text(h,'h1');meta=re.search(r'<meta\s+[^>]*name=["\']description["\'][^>]*>',h,re.I);pm=perf.get(u); pr=product(path);cid='PAGE-'+hashlib.sha1(path.encode()).hexdigest()[:10]
 role={'home':'الهوية والبحث الملاحي','product':'التقييم التجاري للمنتج','solution':'احتياج القطاع والتطبيق','article':'تعليم ومساعدة القارئ','docs-hub':'استكشاف الأدلة','topic':'شرح المفهوم','lab-guide':'دليل استخدام عام','legal':'معلومات قانونية'}.get(r['type'],r['type'])
 pages.append({'url':u,'page_id':f'P{i:03d}','type':r['type'],'role':role,'primary_keyword':r['primary'],'primary_cluster_id':cid,'topic_cluster_existing':r['cluster'],'secondary_keywords':' | '.join(r['keywords'][1:]),'intent':r['intent'],'product_association':pr,'current_title':t,'current_h1':h1,'description_tag':meta.group(0) if meta else 'UNKNOWN','conversion_goal':r.get('goal') or 'NONE','gsc_global_90_impressions':pm['impressions'] if pm else 'UNKNOWN','gsc_global_90_clicks':pm['clicks'] if pm else 'UNKNOWN','gsc_global_90_position':pm['position'] if pm else 'UNKNOWN','action':'PROTECT / REVIEW' if pm and (pm['clicks']>0 or pm['position']<=10) else 'KEEP / REVIEW','confidence':'LOW — ownership from existing registry; SERP intent validation pending','source':'src/server/seo/page-registry.mjs; local built HTML; gsc-global-90-pages.json'})
 clusters.append({'cluster_id':cid,'topic':r['cluster'],'owner':u,'primary_keyword':r['primary'],'intent':r['intent'],'product':pr,'status':'PROVISIONAL — intent/SERP review','evidence':'Existing public-page registry; not evidence of distinct SERP intent'})
writecsv('MASTER-PAGE-KEYWORD-MAPPING.csv',pages);writecsv('KEYWORD-CLUSTERS.csv',clusters)
writejson('SEARCH-OWNERSHIP-REGISTRY.json',{'status':'PROVISIONAL','source_of_site_truth':'src/server/seo/page-registry.mjs','note':'SEO-07 overlay; page-intent identifiers are not claims of independently validated SERP clusters.','clusters':clusters})
# Every literal retained; normalization is an index only, never an automatic semantic merge.
words={}
def add(raw,src,**kwargs):
 if not raw:return
 key=raw.strip(); o=words.setdefault(key,{'id':'','raw_keyword':raw.strip(),'normalized_lookup':norm(raw),'sources':[],'source_references':[],'product_candidate':'UNKNOWN','intent_candidate':'UNKNOWN','candidate_target_url':'UNKNOWN','relevance':'REVIEW','country':'UNKNOWN','search_volume':'UNKNOWN','cpc':'UNKNOWN','difficulty':'UNKNOWN','gsc_impressions':'UNKNOWN','gsc_clicks':'UNKNOWN','gsc_ctr':'UNKNOWN','gsc_position':'UNKNOWN','current_ranking_urls':'UNKNOWN','confidence':'LOW','notes':'Normalization is lookup only; intent and semantic grouping require review'})
 if src not in o['sources']:o['sources'].append(src)
 for k,v in kwargs.items():
  if v not in (None,'','UNKNOWN') and k in o and o[k]=='UNKNOWN':o[k]=v
for r in readcsv(OLD/'MASTER-KEYWORD-DATABASE.csv'):
 add(r['raw_keyword'],'SEO-06/MASTER-KEYWORD-DATABASE.csv',product_candidate=r['product_candidate'],intent_candidate=r['intent_candidate'],candidate_target_url=r['candidate_url'],country=r['country'])
reviewed={r['keyword'].strip().casefold():r for r in readcsv(OLD/'KEYWORDTOOL-RELEVANT-CANDIDATES.csv')}
for r in readcsv(OLD/'KEYWORDTOOL-SUGGESTIONS-RAW.csv'):
 add(r['keyword'],'SEO-06/KEYWORDTOOL-SUGGESTIONS-RAW.csv',country='Saudi Arabia');o=words[r['keyword'].strip()]
 if r['keyword'].strip().casefold() in reviewed:o['relevance']='HISTORICAL MANUAL CANDIDATE — revalidate intent';o['product_candidate']=reviewed[r['keyword'].strip().casefold()].get('product_candidate') or 'UNKNOWN'
for r in gscq['rows']:
 raw=r['keys'][0];add(raw,'gsc-global-90-queries.json');o=words[raw.strip()];o.update(gsc_impressions=r['impressions'],gsc_clicks=r['clicks'],gsc_ctr=r['ctr'],gsc_position=r['position'],confidence='OBSERVED GSC; relevance and intent REVIEW',current_ranking_urls=' | '.join(x['ranking_url'] for x in paths_obs.get(raw,[])) or 'UNKNOWN')
for i,o in enumerate(sorted(words.values(),key=lambda x:x['raw_keyword'].casefold()),1):o['id']=f'K{i:04d}';o['sources']=' | '.join(o['sources']);o['source_references']='Same as sources'
writecsv('MASTER-KEYWORD-DATABASE.csv',list(words.values()))
writecsv('SEMANTIC-NORMALIZATION-REGISTER.csv',[{'raw_keyword':x['raw_keyword'],'normalized_lookup':x['normalized_lookup'],'decision':'LOOKUP ONLY — no automatic merge','source':x['sources']} for x in words.values()])
qs=readcsv(OLD/'AI-SEARCH-QUESTION-BANK.csv');powners={k:absurl('/products/'+k+'/') for k in ['firewall','risk-engine','human-gate','ledger','secure-chat']};qa=[]
for i,q in enumerate(qs,1):
 pr=q['product'];qa.append({'id':f'Q{i:03d}','question':q['question'],'product':pr,'primary_answer_url':powners.get(pr,'UNKNOWN'),'status':'PROVISIONAL — answer coverage and intent unverified','buyer_persona':'UNKNOWN','intent':q.get('type','UNKNOWN'),'supporting_urls':'UNKNOWN','current_answer_coverage':'UNKNOWN','missing_evidence':'Page-level answer review required','answer_format':'Direct answer with verifiable sources','citation_potential':'UNKNOWN','implementation_phase':'SEO-08 review','source':'SEO-06/AI-SEARCH-QUESTION-BANK.csv'})
writecsv('AEO-QUESTION-PAGE-MAPPING.csv',qa)
writecsv('PAGE-DECISION-REGISTER.csv',[{'url':x['url'],'current_intent':x['intent'],'proposed_intent':x['intent'],'primary_cluster':x['primary_cluster_id'],'decision':x['action'],'evidence':x['source'],'risk':'REVIEW — preserve content and canonical','approval':'Required for merge, redirects, noindex or other high-risk actions','phase':'SEO-08 review','verification':'Compare intent, source, canonical, GSC and internal links'} for x in pages])
writejson('BASELINE-FREEZE.json',{'status':'PARTIAL','local_head':'21be4459ff662bfd84db99570eb5fe4bb4982d47','remote_head_live':'UNKNOWN — DNS failure','sitemap_count':len(sitemap),'registry_count':len(bypath),'sitemap_urls':sitemap,'redirect_count':len(redirects['redirects']),'gone_count':len(redirects.get('gone',[])),'gsc_saudi_28':json.loads((P/'gsc-sa-28-total.json').read_text()),'content_and_internal_links':'current titles and H1 in MASTER-PAGE-KEYWORD-MAPPING.csv; full content/link freeze NOT RUN','robots':'public/robots.txt and server policy; live not verified','evidence_period':'2026-11-27 through 2026-12-24','limits':'Sitemap comes from local build; global GSC data is anonymized and not demand volume'})
valid={'sitemap_count':len(sitemap),'mapped':len(pages),'missing_registry':sorted(set(paths)-set(bypath)),'extra_registry':sorted(set(bypath)-set(paths)),'duplicate_urls':[u for u,c in collections.Counter(sitemap).items() if c>1],'duplicate_cluster_ids':[u for u,c in collections.Counter(x['cluster_id'] for x in clusters).items() if c>1],'missing_intent':[x['url'] for x in pages if not x['intent']],'invalid_target':[x['owner'] for x in clusters if x['owner'] not in sitemap],'redirect_target':[x['owner'] for x in clusters if urllib.parse.urlparse(x['owner']).path.rstrip('/') in redirectmap],'private_target':[x['owner'] for x in clusters if re.match(r'^/(app|lab|demo)(/|$)',urllib.parse.urlparse(x['owner']).path)],'note':'Structural checks only; no claim of independently verified intent or live route state.'};writejson('KEYWORD-REGISTRY-VALIDATION.json',valid)
print(json.dumps({'pages':len(pages),'keywords':len(words),'observed_queries':len(gscq['rows']),'matrix_rows':len(matrix),'multi_url_queries':len(conf),'questions':len(qa),'validation':valid},ensure_ascii=False))
