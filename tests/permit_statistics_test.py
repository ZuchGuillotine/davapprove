"""Check the statistical interpretation and the static citation surface."""
import importlib.util
import json
from html.parser import HTMLParser
from pathlib import Path
import unittest
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
spec = importlib.util.spec_from_file_location('stats', ROOT / 'scripts/build_permit_statistics.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class Document(HTMLParser):
    def __init__(self, text):
        super().__init__(); self.ids=[]; self.links=[]; self.robots=[]; self.feed(text)
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if 'id' in a: self.ids.append(a['id'])
        if tag == 'a': self.links.append(a)
        if tag == 'meta' and a.get('name') == 'robots': self.robots.append(a['content'])

class ResearchTests(unittest.TestCase):
    def test_reproducible_counts_and_scope(self):
        module.build()
        out=ROOT/'web/public/permit-statistics'
        d=json.loads((out/'data.json').read_text())
        self.assertEqual(d['calculation']['selected_decisions'],33)
        self.assertEqual(d['calculation']['all_reported_decisions'],46)
        self.assertEqual(d['calculation']['share_percent'],71.7)
        self.assertEqual(sum(r['exceeded'] for r in d['rows']),41)
        self.assertIn('2025',d['calculation']['finding'])
        self.assertEqual(len(d['source_sha256']),64)
        text=(out/'index.html').read_text(); doc=Document(text)
        self.assertEqual(len(doc.ids),len(set(doc.ids)))
        for a in doc.links:
            href=a.get('href','')
            if href.startswith('#'): self.assertIn(href[1:],doc.ids)
            if href.startswith('https://'): self.assertIn('nofollow',a.get('rel',''))
            if href.endswith(('.json','.csv')): self.assertTrue((out/href).exists())
        self.assertIn('noindex, nofollow',doc.robots)
        self.assertIn('not all county building permits',text)
        self.assertIn('labels appear inconsistent',text)
        self.assertIn('meeting timelines',text)
        before=(out/'index.html').read_bytes(); module.build()
        self.assertEqual(before,(out/'index.html').read_bytes())

    def test_statewide_scope_reconciliation_and_denominators(self):
        from washington_permit_research import analyze, percent
        d=analyze(); rows=d['counties']; s=d['summary']
        self.assertEqual(len(rows),39)
        self.assertEqual(len(d['annual_rows']),78)
        self.assertEqual(s['units'],34913)
        self.assertEqual(s['previous_units'],37778)
        self.assertEqual(s['reported_units'],30331)
        self.assertEqual(s['change_percent'],-7.6)
        self.assertEqual(s['outside_focus_units'],24255)
        self.assertEqual(s['outside_focus_share'],69.5)
        self.assertEqual(s['multi_unit_share'],49.1)
        self.assertEqual(s['focus_units']+s['outside_focus_units'],s['units'])
        self.assertEqual(sum(r['units'] for r in rows),s['units'])
        self.assertEqual({r['county']:r['units'] for r in rows if r['focus']}, {'King':8505,'Kitsap':1780,'Skagit':373})
        zero=next(r for r in rows if r['county']=='Garfield')
        self.assertEqual(zero['units'],0)
        self.assertIsNone(zero['multi_unit_share'])
        self.assertEqual(zero['change_percent'],-100.0)
        self.assertIsNone(percent(10,0))
        for r in rows:
            self.assertEqual(r['units'],sum(r[k] for k in ['one_unit','two_units','three_four_units','five_plus_units']))
            self.assertLessEqual(r['reported_units'],r['units'])
        import csv
        out=ROOT/'web/public/permit-statistics'
        with (out/'washington-counties.csv').open() as f:
            export=list(csv.DictReader(f))
        self.assertEqual(len(export),78)
        self.assertEqual(sum(int(r['units']) for r in export if r['year']=='2025'),s['units'])
        text=(out/'index.html').read_text();doc=Document(text)
        for r in rows:
            self.assertIn('county-'+r['county'].lower().replace(' ','-'),doc.ids)
        self.assertIn('no private customer',text.lower())
        self.assertIn('Statewide research does not imply statewide product readiness',text)
        self.assertIn('visually transcribed every category in the original county PDF on 2026-11-20',text)
        self.assertIn('Updated 2026-11-28',text)
        self.assertNotIn('STATEWIDE_HTML',text)

    def test_changed_source_requires_review(self):
        from washington_permit_research import parse_file
        source=json.loads((ROOT/'research/permit-statistics/washington.json').read_text())['files'][0]
        with self.assertRaisesRegex(ValueError,'Source changed without review'):
            parse_file(dict(source,sha256='0'*64))

    def test_duplicate_or_missing_county_is_rejected(self):
        from washington_permit_research import parse_file
        import hashlib, tempfile
        source=json.loads((ROOT/'research/permit-statistics/washington.json').read_text())['files'][0]
        text=(ROOT/source['snapshot']).read_text()
        wa_line=next(line for line in text.splitlines() if line.startswith('2024,53,'))
        for altered in (text+'\n'+wa_line+'\n',text.replace(wa_line+'\n','')):
            with tempfile.TemporaryDirectory() as temp:
                path=Path(temp)/'bad.txt';path.write_text(altered)
                bad=dict(source,snapshot=str(path),sha256=hashlib.sha256(path.read_bytes()).hexdigest())
                with self.assertRaisesRegex(ValueError,'Incomplete or duplicated'):
                    parse_file(bad)

if __name__=='__main__': unittest.main()
