"""Verify historical evidence without rewriting SEO-23 or SEO-26."""
import collections, csv, hashlib, json, pathlib
import xml.etree.ElementTree as ET
R=pathlib.Path(__file__).resolve().parent
root=R.parent
files=[]
for phase in ('SEO-23','SEO-26'):
    for p in sorted((root/phase).rglob('*')):
        if not p.is_file() or '__pycache__' in p.parts:continue
        status='HASHED'
        try:
            if p.suffix=='.json':json.loads(p.read_text());status='JSON_VALID'
            elif p.suffix=='.csv':
                with p.open(encoding='utf-8-sig',newline='') as f:rows=list(csv.reader(f))
                status='CSV_READABLE' if rows else 'EMPTY'
            elif p.suffix=='.xml':ET.parse(p);status='XML_VALID'
        except (ValueError,UnicodeError,ET.ParseError,csv.Error) as e:status='PARSE_ERROR: '+type(e).__name__
        files.append({'path':str(p.relative_to(root)),'bytes':p.stat().st_size,
            'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'check':status})
prior=json.loads((root/'SEO-23/SEO-23-ACCEPTANCE.json').read_text())
baseline=json.loads((root/'SEO-26/GOOGLE-INDEXATION-SCORECARD.json').read_text())
raw=json.loads((root/'SEO-26/GOOGLE-URL-INSPECTION-RAW.json').read_text())
assert len(raw)==baseline['eligible']==90
reg=json.loads((root/'SEO-26/REGRESSION-TEST-RESULTS.json').read_text())
out={'scope':'Read-only historical evidence scan; current measurements are in SEO-27',
     'seo23_acceptance_counts':dict(collections.Counter(x['status'] for x in prior['criteria'])),
     'seo26_historical':{'eligible':baseline['eligible'],'inspections':len(raw),'indexed':baseline['indexed_confirmed'],
       'regression_exit_codes':[x['exit_code'] for x in reg]},
     'missing_seo26':['SEO-26-EXECUTIVE-SUMMARY.md','SEO-26-ACCEPTANCE.json','SEO-27-EXECUTION-HANDOFF.md'],
     'files':files}
(R/'HISTORICAL-EVIDENCE-REVIEW.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print('Historical files scanned',len(files),'parse errors',sum('PARSE_ERROR' in x['check'] for x in files))
