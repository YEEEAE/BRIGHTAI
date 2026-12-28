"""Validate the final SEO-27 evidence bundle without network access."""
import collections, csv, hashlib, json, pathlib, re
R=pathlib.Path(__file__).resolve().parent
ROOT=R.parents[2]
def read(name):return json.loads((R/name).read_text())
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def rows(name):
    with (R/name).open(encoding='utf-8',newline='') as f:return list(csv.DictReader(f))
spec=read('SPEC-INTEGRITY.json')
assert all(sha(R/n)==h for n,h in spec['sha256'].items())
assert len({x['id'] for x in read('ACCEPTANCE-SPEC.json')})==80
accept=read('SEO-27-ACCEPTANCE.json')
assert len(accept['criteria'])==80
assert dict(collections.Counter(x['status'] for x in accept['criteria']))==accept['counts']
assert len(read('SEO26-RECOVERY-GATE.json')['checks'])==60
assert len(rows('DUAL-ENGINE-INDEXATION-MATRIX.csv'))==read('DUAL-ENGINE-INDEXATION-SCORECARD.json')['eligible']
assert len(rows('GOOGLE-INDEXATION-MASTER.csv'))==len(read('GOOGLE-URL-INSPECTION-RAW.json')['inspections'])
assert len({x['url'] for x in rows('DUAL-ENGINE-INDEXATION-MATRIX.csv')})==len(rows('DUAL-ENGINE-INDEXATION-MATRIX.csv'))
assert read('INDEXNOW-SUBMISSION-RESULTS.json')['submitted']==0
assert read('INDEXNOW-DRY-RUN-RESULTS.json')['externalSubmissionEnabled'] is False
assert all(x['exit_code']==0 for x in read('REGRESSION-TEST-RESULTS.json'))
assert read('DASHBOARD-TEST-RESULTS.json')['dashboardSha256']==sha(R/'SEO-27-INTERACTIVE-REPORT.html')
section=(R/'EXECUTION-SPEC.md').read_text().split('## 32. Required Deliverables',1)[1].split('## 33.',1)[0]
required=re.findall(r'^\d+\. ([A-Z][A-Za-z0-9.-]+\.(?:json|csv|md|html))$',section,re.M)
assert len(required)==60, len(required)
assert all((R/n).is_file() and (R/n).stat().st_size>0 for n in required), [n for n in required if not (R/n).is_file()]
index=read('EVIDENCE-INDEX.json')
for f in index['files']:assert sha(R/f['path'])==f['sha256'],f['path']
for f in index['code']:assert sha(ROOT/f['path'])==f['sha256'],f['path']
print('PASS: 60 deliverables, 80 criteria, 60 recovery checks, evidence hashes, counts, local regressions and dashboard')
