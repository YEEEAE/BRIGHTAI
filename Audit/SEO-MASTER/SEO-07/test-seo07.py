#!/usr/bin/env python3
import csv,json,pathlib,unittest,collections,xml.etree.ElementTree as ET,urllib.parse
P=pathlib.Path(__file__).resolve().parent; ROOT=P.parents[2]
def rows(name):
 with (P/name).open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
class SEO07(unittest.TestCase):
 def test_sitemap_and_mapping_exact_match(self):
  site={x.text for x in ET.parse(ROOT/'dist/client/sitemap-0.xml').findall('.//{*}loc')};page=rows('MASTER-PAGE-KEYWORD-MAPPING.csv');self.assertEqual(site,{x['url'] for x in page});self.assertEqual(len(site),len(page))
 def test_product_commercial_destinations_unique(self):
  pages=rows('MASTER-PAGE-KEYWORD-MAPPING.csv');products=['firewall','risk-engine','human-gate','ledger','secure-chat']
  for name in products:
   target=f'https://brightai.live/products/{name}/';match=[p for p in pages if p['url']==target];self.assertEqual(len(match),1);self.assertEqual(match[0]['intent'],'commercial')
 def test_no_private_or_missing_intent_targets(self):
  registry=json.loads((P/'SEARCH-OWNERSHIP-REGISTRY.json').read_text());pages={r['url'] for r in rows('MASTER-PAGE-KEYWORD-MAPPING.csv')}
  for c in registry['clusters']:
   self.assertIn(c['owner'],pages);self.assertTrue(c['intent']);self.assertFalse(urllib.parse.urlparse(c['owner']).path.startswith(('/app/','/lab/','/demo/')))
 def test_keywords_retain_literals_without_normalization_merging(self):
  data=rows('MASTER-KEYWORD-DATABASE.csv');self.assertEqual(len({x['raw_keyword'] for x in data}),len(data));self.assertTrue(all(x['raw_keyword'] and x['normalized_lookup'] for x in data));self.assertTrue(all(x['search_volume']=='UNKNOWN' for x in data))
 def test_breakdown_rows_and_multi_url_cases(self):
  data=json.loads((P/'gsc-query-breakdowns-90.json').read_text());matrix=rows('QUERY-PAGE-MATRIX.csv');self.assertEqual(len(matrix),sum(len(x['data']['rows']) for x in data if x.get('data')));group=collections.defaultdict(set)
  for r in matrix:group[r['query']].add(r['ranking_url'])
  conflicts=rows('CANNIBALIZATION-REGISTER.csv');self.assertEqual({q for q,urls in group.items() if len(urls)>1},{x['query'] for x in conflicts});self.assertTrue(all('UNKNOWN' in r['status'] for r in conflicts))
 def test_question_coverage_and_safe_targets(self):
  questions=rows('AEO-QUESTION-PAGE-MAPPING.csv');pages={r['url'] for r in rows('MASTER-PAGE-KEYWORD-MAPPING.csv')};self.assertEqual(len(questions),100)
  for q in questions:self.assertTrue(q['primary_answer_url']=='UNKNOWN' or q['primary_answer_url'] in pages);self.assertIn('PROVISIONAL',q['status'])
if __name__=='__main__':unittest.main(verbosity=2)
