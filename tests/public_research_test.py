import json, sys, tempfile, unittest
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlparse
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'scripts'))
import build_public_research as site
import editorial_queue as editorial
class Links(HTMLParser):
    def __init__(self,text):
        super().__init__();self.links=[];self.ids=[];self.feed(text)
    def handle_starttag(self,t,a):
        a=dict(a)
        if 'id' in a:self.ids.append(a['id'])
        if t=='a':self.links.append(a.get('href',''))
class PublicTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):site.build()
    def test_only_public_allowlist_and_valid_links(self):
        files={str(p.relative_to(site.OUT)) for p in site.OUT.rglob('*') if p.is_file()}
        self.assertEqual(files,{'index.html','research/index.html','404.html','robots.txt','sitemap.xml','_redirects','_headers','permit-statistics/index.html','permit-statistics/counts.csv','permit-statistics/data.json','permit-statistics/washington-data.json','permit-statistics/washington-counties.csv'})
        for route in ('research','permit-statistics'):
            path=site.OUT/route/'index.html';text=path.read_text();doc=Links(text)
            self.assertNotIn('noindex',text);self.assertNotIn('Unpublished draft',text)
            self.assertIn('aria-label="Public navigation"',text)
            self.assertIn(f'rel="canonical" href="{site.BASE}/{route}/"',text)
            self.assertEqual(len(doc.ids),len(set(doc.ids)))
            for link in doc.links:
                url=urlparse(link)
                if url.scheme:continue
                dest=(site.OUT/url.path.lstrip('/')) if url.path.startswith('/') else (path.parent/url.path)
                if dest.is_dir():dest=dest/'index.html'
                self.assertTrue(dest.is_file(),link)
                if url.fragment:self.assertIn(url.fragment,Links(dest.read_text()).ids,link)
    def test_queue_accepts_verified_only_and_deduplicates(self):
        r={k:'Synthetic test only' for k in editorial.REQUIRED}
        r.update(authority_id='fixture',instrument_id='fixture',legal_status='proposed',basis='documented',adoption_date=None,effective_date=None,expiration_date=None,sources=[dict(url='https://example.org/fixture',publisher='Fixture',excerpt='Synthetic fixture, no actual requirement',locator='test',checked_date='2026-11-28',sha256='a'*64)],verification=dict(status='verified',reviewer='Test fixture',reviewed_date='2026-11-28',official_instrument_confirmed=True))
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'queue.json'
            editorial.ingest(r,path);editorial.ingest(r,path)
            q=json.loads(path.read_text());self.assertEqual(len(q['items']),1)
            r['summary']='Revised synthetic fixture';editorial.ingest(r,path)
            q=json.loads(path.read_text());self.assertEqual(len(q['items']),2)
            self.assertFalse(q['publication_enabled'])
            self.assertTrue(all(x['public_url'] is None and x['editorial_status']=='draft' for x in q['items']))
            r['verification']['status']='candidate'
            with self.assertRaises(ValueError):editorial.ingest(r,path)
            r['verification']['status']='verified';r['legal_status']='effective'
            with self.assertRaises(ValueError):editorial.ingest(r,path)
if __name__=='__main__':unittest.main()
