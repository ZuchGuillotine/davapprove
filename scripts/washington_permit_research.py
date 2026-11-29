"""Offline, reproducible Census BPS county analysis; no parcel or person data."""
import csv
import hashlib
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
META = ROOT / 'research/permit-statistics/washington.json'
EXPECTED_FIPS = {f'53{code:03d}' for code in range(1, 78, 2)}

def percent(a, b):
    return round(100 * a / b, 1) if b else None

def parse_file(source):
    path = ROOT / source['snapshot']
    if hashlib.sha256(path.read_bytes()).hexdigest() != source['sha256']:
        raise ValueError(f'Source changed without review: {path}')
    with path.open(newline='') as f:
        records = list(csv.reader(f))
    county = source['level'] == 'County'
    offset = 6 if county else 5
    header = [v.strip() for v in records[1]]
    if header[:2] != ['Date', 'State'] or header[offset:] != ['Bldgs','Units','Value'] * 8:
        raise ValueError('Unexpected Census column layout; review before rebuilding')
    output = []
    for row in records[2:]:
        if len(row) < 2 or row[1].strip() != '53':
            continue
        if len(row) != offset + 24 or row[0] not in (str(source['year']), f"{source['year']}99"):
            raise ValueError('Unexpected Washington row length/year')
        values = [int(v) for v in row[offset:]]
        if any(v < 0 for v in values):
            raise ValueError('Negative count/value in Census row')
        units = [values[i] for i in (1,4,7,10)]
        reported = [values[i] for i in (13,16,19,22)]
        if any(a > b for a, b in zip(reported, units)):
            raise ValueError('Reported units exceed estimated units')
        output.append({'fips':'53'+row[2].strip() if county else '53',
            'county':row[5].strip().removesuffix(' County') if county else 'Washington',
            'year':source['year'],'units':sum(units),'one_unit':units[0],
            'two_units':units[1],'three_four_units':units[2],'five_plus_units':units[3],
            'reported_units':sum(reported),'source_id':source['id']})
    if county and (len(output) != 39 or {r['fips'] for r in output} != EXPECTED_FIPS):
        raise ValueError('Incomplete or duplicated Washington county coverage')
    if not county and len(output) != 1:
        raise ValueError('Missing or duplicate Washington state row')
    return output

def analyze():
    meta = json.loads(META.read_text())
    parsed = {s['id']:parse_file(s) for s in meta['files']}
    years = meta['years']; current = years[-1]; previous = years[-2]
    for year in years:
        state = parsed[f'census-state-{year}'][0]
        counties = parsed[f'census-county-{year}']
        for field in ('units','one_unit','two_units','three_four_units','five_plus_units','reported_units'):
            if sum(r[field] for r in counties) != state[field]:
                raise ValueError(f'County totals do not reconcile to state {year}: {field}')
    prior = {r['fips']:r for r in parsed[f'census-county-{previous}']}
    counties = []
    for row in parsed[f'census-county-{current}']:
        before = prior[row['fips']]['units']
        counties.append(dict(row,previous_units=before,change_units=row['units']-before,
            change_percent=percent(row['units']-before,before),
            multi_unit_share=percent(row['units']-row['one_unit'],row['units']),
            reported_share=percent(row['reported_units'],row['units']),
            focus=row['fips'] in meta['focus_fips']))
    state = parsed[f'census-state-{current}'][0]
    old = parsed[f'census-state-{previous}'][0]
    focus = sum(r['units'] for r in counties if r['focus'])
    summary = dict(state, previous_units=old['units'], change_units=state['units']-old['units'],
        change_percent=percent(state['units']-old['units'],old['units']),
        focus_units=focus,outside_focus_units=state['units']-focus,
        outside_focus_share=percent(state['units']-focus,state['units']),
        multi_unit_share=percent(state['units']-state['one_unit'],state['units']),
        imputed_difference=state['units']-state['reported_units'])
    return {'metadata':meta,'summary':summary,'counties':counties,'annual_rows':sum([parsed[f'census-county-{y}'] for y in years],[])}

def link(url, label):
    return f'<a rel="nofollow" href="{html.escape(url)}">{html.escape(label)}</a>'

def change(value):
    return 'Not comparable (zero baseline)' if value is None else f'{value:+.1f}%'

def render(out):
    d = analyze(); m=d['metadata']; s=d['summary']; rows=d['counties']; y=s['year']; py=m['years'][-2]
    out.mkdir(parents=True,exist_ok=True)
    (out/'washington-data.json').write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n')
    with (out/'washington-counties.csv').open('w',newline='') as f:
        fields=['fips','county','year','units','one_unit','two_units','three_four_units','five_plus_units','reported_units','source_id']
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(d['annual_rows'])
    source = link(next(x['url'] for x in m['files'] if x['id']==f'census-county-{y}'),f'U.S. Census Bureau, {y} county annual file')
    previous = link(next(x['url'] for x in m['files'] if x['id']==f'census-county-{py}'),f'{py} county annual file')
    state_source = link(next(x['url'] for x in m['files'] if x['id']==f'census-state-{y}'),f'{y} state annual file')
    note=f'<p class="meta">{source}; {previous}; checked {m["updated"]}. Davapprove calculations use estimates including imputation.</p>'
    def anchor(id):return f'<a class="anchor" href="#{id}">Link</a>'
    cards=''
    for fips in m['focus_fips']:
        r=next(r for r in rows if r['fips']==fips); name=r['county']; slug=name.lower()
        mix='Not applicable' if r['multi_unit_share'] is None else f'{r["multi_unit_share"]}%'
        cards+=f'''<article class="county-card" id="focus-{slug}"><div class="eyebrow">{name} County</div><h3>{r['units']:,} units authorized</h3><p>{change(r['change_percent'])} from {py} ({r['previous_units']:,} units).</p><p>{mix} in buildings with multiple housing units; {r['reported_units']:,} units in the reported-only series.</p><a href="#county-{slug}">View county comparison</a></article>'''
    top=sorted(rows,key=lambda r:(-r['units'],r['county']))[:5]
    chart=''.join(f'''<div class="bar-row"><span>{r['county']}</span><div class="bar-track"><div class="bar" style="width:{r['units']/top[0]['units']*100:.2f}%"></div></div><strong>{r['units']:,}</strong></div>''' for r in top)
    table=''
    for r in rows:
        slug=r['county'].lower().replace(' ','-'); badge=' <span class="badge">Focus</span>' if r['focus'] else ''
        multi='—' if r['multi_unit_share'] is None else f"{r['multi_unit_share']}%"
        table+=f'''<tr id="county-{slug}" data-county="{r['county'].lower()}"><th scope="row"><a href="#county-{slug}">{r['county']}</a>{badge}</th><td>{r['previous_units']:,}</td><td>{r['units']:,}</td><td>{change(r['change_percent'])}</td><td>{multi}</td><td>{r['reported_units']:,}</td></tr>'''
    limits=''.join(f'<li>{html.escape(v)}</li>' for v in m['limitations'])
    files=''.join(f'<li>{link(x["url"],x["title"])} · checked {x["checked"]}<br><span class="meta digest">SHA-256: {x["sha256"]}</span></li>' for x in m['files'])
    p=m['projection']
    sections=f'''
<section id="statewide"><h2>How many housing units were authorized in Washington?</h2>
<div class="metrics"><div><span class="eyebrow">{y} authorizations</span><strong>{s['units']:,}</strong><span>new privately owned housing units</span></div><div><span class="eyebrow">Change from {py}</span><strong>{change(s['change_percent'])}</strong><span>{abs(s['change_units']):,} fewer units authorized</span></div><div><span class="eyebrow">Statewide baseline</span><strong>{len(rows)}</strong><span>counties, including city permit areas</span></div></div>
<p id="wa-housing-authorizations">The U.S. Census Bureau’s {y} annual Building Permits Survey estimates {s['units']:,} new privately owned housing units authorized in Washington, compared with {s['previous_units']:,} in {py}; Davapprove calculates a {abs(s['change_percent'])}% decline. {anchor('wa-housing-authorizations')}</p>
{note}<div class="note"><strong>Units, not permit documents.</strong> An apartment building can authorize many housing units. These figures do not count completed homes, all construction permits, or how long approval took. We use complete annual periods rather than compare an incomplete year with a full one.</div>
</section>
<section id="statewide-mix"><h2>How much housing activity is outside our initial focus counties?</h2>
<div class="feature"><div class="eyebrow">{m['study']}</div><div class="big">{s['outside_focus_share']}%</div><p id="wa-outside-focus-share">The 2026 {m['study']} found that {s['outside_focus_share']}% ({s['outside_focus_units']:,} of {s['units']:,}) of Washington’s {y} authorized housing units were outside Kitsap, King and Skagit, using all {len(rows)} county records in the Census annual file. {anchor('wa-outside-focus-share')}</p><p>Calculation: (statewide total − focus-county total) ÷ statewide total. These counties define our editorial focus, not a statistical sampling frame.</p></div>
{note}<p>Statewide research matters beyond the first test areas. This finding describes where authorizations occurred; it does not establish demand for Davapprove or current product availability.</p>
<h3>Which counties authorized the most housing units?</h3><figure class="bars"><figcaption>Largest county totals · {y} housing units authorized</figcaption>{chart}</figure>
<p id="wa-multi-unit-share">Davapprove calculates that {s['multi_unit_share']}% of Washington’s {y} authorized housing units were in buildings with two or more units, using the U.S. Census Bureau’s annual structure categories. This is a building-type measure, not an ADU count. {anchor('wa-multi-unit-share')}</p>
</section>
<section id="focus-counties"><h2>How do Kitsap, King and Skagit compare?</h2><p>Our initial counties stay in focus within the statewide picture. These Census totals include cities within each county and should not be compared directly with a county department’s own permit-decision table.</p><div class="county-cards">{cards}</div>{note}<p><strong>Research coverage is broader than service coverage.</strong> Inclusion here does not mean that Davapprove’s screening rules, fees or maps have been verified for that county.</p></section>
<section id="county-comparison"><h2>What are the housing permit statistics for every Washington county?</h2><p>Compare {py} and {y} on the same basis. “Multi-unit share” means units in buildings with two or more units. A dash means no authorized units in the denominator; zero counts are retained.</p>
<div class="county-filter" hidden><label for="county-search">Find a county</label><input id="county-search" type="search" placeholder="County name" autocomplete="off"><button id="clear-county" type="button">Clear</button><p id="county-count" role="status" aria-live="polite"></p></div>
<div class="table-wrap" tabindex="0" role="region" aria-label="All Washington counties, horizontally scrollable"><table id="county-table"><caption>New privately owned housing units authorized · Census BPS estimates</caption><thead><tr><th scope="col">County</th><th scope="col">{py}</th><th scope="col">{y}</th><th scope="col">Change</th><th scope="col">Multi-unit share {y}</th><th scope="col">Reported only {y}</th></tr></thead><tbody>{table}</tbody></table></div>{note}<p>Reported-only counts are the source’s companion series, not a second set of additional units. Estimates can be higher because they include imputation for nonreporting offices. Do not add the columns together.</p><div class="downloads"><a href="washington-counties.csv" download>Download all county data (CSV)</a><a href="washington-data.json" download>Download calculations & sources (JSON)</a></div></section>
<section id="housing-need"><h2>How much additional housing does Washington need?</h2><p id="wa-housing-need">The Washington State Department of Commerce’s March 2023 projection estimated a need for {p['homes_needed_millions']} million additional homes by {p['horizon_year']}. {anchor('wa-housing-need')}</p><p id="wa-emergency-housing">Commerce’s same projection separately estimated approximately {p['emergency_housing_units']:,} emergency-housing units needed by {p['horizon_year']}. {anchor('wa-emergency-housing')}</p><p>{link(p['url'],'Washington State Department of Commerce, March 2, 2023')} · checked {p['checked']}.</p><p>This is a dated planning projection, not a fresh estimate of the remaining shortfall. Housing need, annual authorizations and completed homes measure different things; we do not turn their difference into an annual deficit or assume all authorized homes are built.</p></section>
<section id="washington-method"><h2>How is the statewide research calculated?</h2><p>The {m['study']} uses all {len(rows)} Washington county records in each of the {py} and {y} Census annual files ({len(d['annual_rows'])} county-year records), downloaded {m['updated']}. Census measures the underlying activity; Davapprove calculates changes, structure shares and the grouping outside our initial counties. No private customer or individual permit records are used.</p>
<p>We select state FIPS 53; sum the units fields for one-unit, two-unit, three-to-four-unit and five-or-more-unit structures; and check every category and the reported-only totals against the separate state files for both years. Changes use (current − prior) ÷ prior; a zero prior-year denominator produces no percentage. Percentages are rounded to one decimal.</p>
<p id="wa-reporting-completeness">For {y}, the U.S. Census Bureau files contain {s['reported_units']:,} reported-only Washington housing units versus {s['units']:,} in the estimate including imputation, a difference of {s['imputed_difference']:,} units calculated by Davapprove. {anchor('wa-reporting-completeness')} {state_source}.</p>
<ul>{limits}</ul><p>{link(m['methodology_url'],'Census methodology')} · {link(m['layout_url'],'County file layout')} · {link(m['state_layout_url'],'State file layout')} · {link(m['definitions_url'],'Inclusions and exclusions')} · {link(m['release_url'],'Release notes')}.</p><p class="meta">Census announced final {y} annual estimates on {m['release_date_2025']}. The 2026 page edition does not imply full-year 2026 observations.</p><details><summary>Source files and reproducibility fingerprints</summary><ul>{files}</ul></details></section>
'''
    return sections,d

CSS='''
.layout>div,nav{min-width:0}
.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin:24px 0}.metrics>div{padding:20px;background:#e2eeea;border-top:3px solid #347768}.metrics strong{display:block;font:38px/1.25 Georgia,serif;margin:12px 0}.metrics span:last-child{font-size:15px}.county-cards{display:grid;gap:16px}.county-card{background:white;border:1px solid var(--line);padding:22px}.county-card h3{font:30px/1.2 Georgia,serif;margin:10px 0}.county-card p{margin:10px 0}.badge{display:inline-block;padding:0 6px;background:#d9ece3;font-size:12px;margin-left:5px}.bars{margin:24px 0}.bars figcaption{font-size:14px;margin-bottom:12px}.bar-row{display:grid;grid-template-columns:90px minmax(0,1fr) 60px;gap:12px;align-items:center;font-size:15px;margin:10px 0}.bar-track{height:18px;background:#e2eeea}.bar{height:100%;background:#327d6e}.bar-row strong{text-align:right}.digest{overflow-wrap:anywhere}.county-filter{margin:20px 0}.county-filter label{display:block;font-weight:600}.county-filter input,.county-filter button{font:inherit;padding:8px 12px;border:1px solid #6e9187;border-radius:4px;background:white;color:var(--ink)}.county-filter input{max-width:100%;margin-right:8px}.county-filter button{cursor:pointer}#county-count{font-size:14px}.table-wrap:focus-visible{outline:3px solid #bb5800}#county-table{min-width:650px}#county-table td{font-variant-numeric:tabular-nums}details summary{cursor:pointer;font-weight:600}@media(max-width:760px){.metrics{grid-template-columns:1fr}.metrics strong{font-size:36px}.bar-row{grid-template-columns:82px minmax(0,1fr) 54px;gap:8px}.county-filter button{margin-top:8px}}@media print{.county-filter{display:none}.bar{print-color-adjust:exact}.metrics{grid-template-columns:repeat(3,1fr)}}
'''
JS='''<script>
const filter=document.querySelector('.county-filter');
const search=document.querySelector('#county-search');
const countyRows=[...document.querySelectorAll('#county-table tbody tr')];
const status=document.querySelector('#county-count');
function showCount(){status.textContent=countyRows.filter(r=>!r.hidden).length+' of '+countyRows.length+' counties shown';}
search.addEventListener('input',()=>{const q=search.value.trim().toLowerCase();countyRows.forEach(r=>r.hidden=!r.dataset.county.includes(q));showCount();});
document.querySelector('#clear-county').addEventListener('click',()=>{search.value='';search.dispatchEvent(new Event('input'));search.focus();});
function revealAnchor(){const row=countyRows.find(r=>'#'+r.id===location.hash);if(row&&row.hidden){search.value='';countyRows.forEach(r=>r.hidden=false);showCount();row.scrollIntoView();}}
window.addEventListener('hashchange',revealAnchor);filter.hidden=false;showCount();revealAnchor();
</script>'''
