#!/usr/bin/env python3
"""Build an allowlisted public site. Editorial records are never read or copied."""
import argparse, json, shutil, re
from pathlib import Path
from urllib.parse import urlparse
import build_permit_statistics as stats
from public_research_layout import CSS, header, footer
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public-site/dist'
BASE='https://davapprove-research.delicacybydesign.workers.dev'

def build(base=BASE):
    if urlparse(base).scheme!='https' or urlparse(base).path not in ('','/'):
        raise ValueError('Public base must be an HTTPS origin')
    base=base.rstrip('/')
    stats.build()
    if OUT.exists(): shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    target=OUT/'permit-statistics';target.mkdir()
    for name in ('index.html','data.json','counts.csv','washington-data.json','washington-counties.csv'):
        shutil.copyfile(stats.OUT/name,target/name)
    page=(target/'index.html').read_text()
    page=page.replace('noindex, nofollow','index, follow')
    page=re.sub(r'<header>.*?</header>',header('statistics'),page,count=1)
    page=re.sub(r'<footer>.*?</footer>',footer(),page,count=1)
    page=page.replace('</style>',CSS+'</style>',1).replace('</head>',f'<link rel="canonical" href="{base}/permit-statistics/"></head>',1)
    (target/'index.html').write_text(page)
    data=json.loads((target/'washington-data.json').read_text());s=data['summary']
    body=f'''<main id="main"><div class="hero"><p class="eyebrow">The Davapprove research desk</p><h1>Better context.<br>Earlier decisions.</h1><p class="lead">Washington housing and permitting research, with sources you can check and findings you can use. Statewide perspective. A closer look at Kitsap, King and Skagit.</p></div>
<section class="feature" aria-labelledby="featured"><div><p class="eyebrow">Featured research · 2026 edition</p><h2 id="featured"><a href="/permit-statistics/">Washington permit statistics</a></h2><p>Explore housing authorizations across every Washington county, compare annual activity, and see where local permit-review reports tell a different story.</p><a class="button" href="/permit-statistics/">Explore the report <span aria-hidden="true">→</span></a><p class="meta">Updated November 28, 2026 · Data, sources & methods included</p></div><div class="finding"><p class="number">{s['units']:,}</p><p>housing units authorized in Washington in 2025</p><p class="meta">U.S. Census Bureau, Building Permits Survey. Davapprove sums all 39 county records; authorizations are not completed homes.</p><a href="/permit-statistics/#washington-method">See the calculation & limitations →</a></div></section>
<section class="split" id="explore"><div><p class="eyebrow">Start with your geography</p><h2>One state.<br>Local differences.</h2><p>Our research covers Washington statewide while retaining deeper context for our initial test counties. Research coverage does not imply product availability in every jurisdiction.</p></div><div class="link-list"><a href="/permit-statistics/#county-comparison">Compare all Washington counties <span>→</span></a><a href="/permit-statistics/#focus-counties">Kitsap, King & Skagit highlights <span>→</span></a><a href="/permit-statistics/#local-reporting">Find local permit-review reporting <span>→</span></a><a href="/permit-statistics/#permit-mix">Read the Kitsap decision-mix study <span>→</span></a></div></section>
<section class="split" id="code-updates"><div><p class="eyebrow">Code & permitting updates</p><h2>What changed.<br>Where it applies.</h2></div><div><p>Future updates will explain verified changes to codes, fees and permitting processes, with the issuing authority, affected geography, effective date and applicability limits attached.</p><p class="status">No code-update articles have been published yet.</p><p>Proposals and adopted requirements will be clearly distinguished. A published update will explain the evidence and open questions; it will not substitute for an agency decision on your project.</p></div></section>
<section class="split" id="standards"><div><p class="eyebrow">Our editorial standards</p><h2>Follow the finding<br>back to its source.</h2></div><div><p><strong>Primary evidence.</strong> We identify the official publisher and research date, link to sources, and distinguish agency figures from Davapprove calculations.</p><p><strong>Reproducible analysis.</strong> Our statistics report includes downloadable data, methods and permanent links to findings. Cite the named study and the relevant finding when sharing.</p><p><strong>Visible uncertainty.</strong> We retain reporting limitations, unresolved applicability and agency-confirmation questions. Corrections and material revisions appear in the report’s update log.</p><p><strong>Separate release decisions.</strong> Editorial updates and product-rule changes are reviewed separately. Publishing an article does not change a screening rule.</p><a href="/permit-statistics/#updates">Read the research update log →</a></div></section></main>'''
    css='''*{box-sizing:border-box}body{margin:0;background:#f4f8f7;color:#163e3c;font:17px/1.65 system-ui,sans-serif}a{color:#11665e;text-underline-offset:4px}a:focus-visible{outline:3px solid #bb5800;outline-offset:5px}main{max-width:1120px;margin:auto;padding:0 32px}.hero{padding:70px 0 52px;max-width:830px}h1{font:clamp(44px,7vw,80px)/1.04 Georgia,serif;letter-spacing:-.045em;margin:20px 0 28px}h2{font:36px/1.15 Georgia,serif;letter-spacing:-.02em;margin:14px 0 22px}.lead{font-size:22px;max-width:760px}.eyebrow{text-transform:uppercase;letter-spacing:.13em;font-size:13px;font-weight:750}.feature{display:grid;grid-template-columns:1.25fr 1fr;gap:42px;background:#163e3c;color:#fff;padding:38px}.feature a{color:#cff8e9}.feature h2 a{text-decoration:none}.feature .meta{color:#c0d7d1}.finding{border-left:1px solid #75938b;padding-left:36px}.number{font:64px/1.1 Georgia,serif;margin:24px 0 12px}.meta{font-size:14px}.button{display:inline-block;padding:10px 0;font-weight:700}.split{display:grid;grid-template-columns:1fr 1.35fr;gap:60px;padding:52px 0;border-bottom:1px solid #cbdad6}.link-list a{display:flex;justify-content:space-between;gap:15px;padding:18px 0;border-bottom:1px solid #cbdad6;text-decoration:none}.status{padding:14px 18px;border-left:3px solid #a45b29;background:white}.skip{position:absolute;left:-9999px}.skip:focus{left:12px;top:12px;background:white;padding:10px;z-index:2}@media(max-width:700px){main{padding:0 20px}.hero{padding:38px 0}.lead{font-size:19px}.feature,.split{grid-template-columns:1fr;gap:20px}.feature{padding:24px}.finding{border-left:0;border-top:1px solid #75938b;padding:12px 0 0}.split{padding:36px 0}h2{font-size:30px}.number{font-size:56px}}'''
    schema=json.dumps({'@context':'https://schema.org','@type':'CollectionPage','name':'Research & Updates | Davapprove','url':base+'/research/','hasPart':{'@type':'Article','name':'Washington Permit Statistics 2026','url':base+'/permit-statistics/'}})
    landing=f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Research & Updates | Davapprove</title><meta name="description" content="Source-backed Washington housing and permitting research. Explore statewide permit statistics and Kitsap, King and Skagit county context."><meta name="robots" content="index, follow"><link rel="canonical" href="{base}/research/"><style>{css}{CSS}</style><script type="application/ld+json">{schema}</script></head><body><a class="skip" href="#main">Skip to content</a>{header("research")}{body}{footer()}</body></html>'
    (OUT/'research').mkdir();(OUT/'research/index.html').write_text(landing)
    (OUT/'index.html').write_text(landing)
    (OUT/'_redirects').write_text('/ /research/ 302\n')
    (OUT/'404.html').write_text('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><title>Page not found | Davapprove</title><h1>Page not found</h1><a href="/research/">Return to Research & Updates</a></html>')
    (OUT/'robots.txt').write_text(f'User-agent: *\nAllow: /\nSitemap: {base}/sitemap.xml\n')
    (OUT/'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join(f'<url><loc>{base}{p}</loc><lastmod>2026-11-28</lastmod></url>' for p in ('/research/','/permit-statistics/'))+'</urlset>')
    (OUT/'_headers').write_text('/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n')
    print(f'Public bundle: {OUT}; editorial files excluded by allowlist')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--base-url',default=BASE);build(p.parse_args().base_url)
