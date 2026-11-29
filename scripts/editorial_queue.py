#!/usr/bin/env python3
"""Private verified-change intake. Deliberately has no publishing command."""
import argparse, hashlib, json, re
from datetime import date
from pathlib import Path
from urllib.parse import urlparse
ROOT=Path(__file__).resolve().parents[1]
QUEUE=ROOT/'editorial/code-updates/queue.json'
REQUIRED=('authority_id','instrument_id','title','jurisdiction','scope','work_stage','design_revision','legal_status','applicability_trigger','summary','impact','uncertainties','basis')
STATUSES={'proposed','adopted_pending_effect','effective','stayed','withdrawn','superseded'}
def validate(record):
    for key in REQUIRED:
        if not isinstance(record.get(key),str) or not record[key].strip(): raise ValueError(f'Missing {key}')
    if record['legal_status'] not in STATUSES: raise ValueError('Invalid legal_status')
    if record['basis'] not in {'documented','workflow','confirm'}: raise ValueError('Invalid basis')
    for key in ('adoption_date','effective_date','expiration_date'):
        if key not in record: raise ValueError(f'Missing {key}; use null if unknown')
        if record[key] is not None: date.fromisoformat(record[key])
    sources=record.get('sources')
    if not isinstance(sources,list) or not sources: raise ValueError('Official source evidence required')
    for s in sources:
        for key in ('url','publisher','excerpt','locator','checked_date','sha256'):
            if not isinstance(s.get(key),str) or not s[key].strip(): raise ValueError(f'Missing source {key}')
        if urlparse(s['url']).scheme!='https' or not urlparse(s['url']).hostname: raise ValueError('HTTPS source required')
        date.fromisoformat(s['checked_date'])
        if not re.fullmatch('[a-f0-9]{64}',s['sha256']): raise ValueError('Source snapshot SHA-256 required')
    verification=record.get('verification',{})
    if verification.get('status')!='verified' or not verification.get('reviewer','').strip(): raise ValueError('Named verification required before editorial intake')
    date.fromisoformat(verification.get('reviewed_date',''))
    if not verification.get('official_instrument_confirmed') is True: raise ValueError('Official instrument must be confirmed')
    if record['legal_status']=='effective' and record['effective_date'] is None: raise ValueError('Effective status needs an effective date')
    return record

def ingest(record, path=QUEUE):
    validate(record)
    identity='|'.join(record[k].strip().lower() for k in ('authority_id','instrument_id','jurisdiction'))
    key=hashlib.sha256(identity.encode()).hexdigest()[:16]
    digest=hashlib.sha256(json.dumps(record,sort_keys=True).encode()).hexdigest()
    queue=json.loads(path.read_text()) if path.exists() else {'schema_version':1,'publication_enabled':False,'items':[]}
    if queue.get('publication_enabled') is not False: raise ValueError('Editorial queue must remain unpublished')
    same=[i for i in queue['items'] if i['change_id']==key]
    if any(i['evidence_digest']==digest for i in same): return 'Already queued; no duplicate created'
    item={'change_id':key,'revision':len(same)+1,'evidence_digest':digest,'editorial_status':'draft','public_url':None,'product_release_status':'separate_review_required','record':record}
    queue['items'].append(item)
    path.parent.mkdir(parents=True,exist_ok=True)
    temporary=path.with_suffix('.tmp');temporary.write_text(json.dumps(queue,indent=2,ensure_ascii=False)+'\n');temporary.replace(path)
    return f'Queued {key} revision {item["revision"]}; unpublished draft'

def render(path=QUEUE):
    """Generate internal Markdown briefs and channel outlines, never public HTML."""
    queue=json.loads(path.read_text());out=path.parent/'drafts';out.mkdir(exist_ok=True)
    for item in queue['items']:
        r=item['record']; name=f'{item["change_id"]}-r{item["revision"]}.md'
        sources='\n'.join(f'- {s["publisher"]}: {s["url"]}\n  Locator: {s["locator"]}; checked {s["checked_date"]}\n  Evidence: {s["excerpt"]}' for s in r['sources'])
        text=f'''# {r['title']}

PRIVATE EDITORIAL DRAFT — NOT APPROVED FOR PUBLICATION

Jurisdiction: {r['jurisdiction']} | Legal status: {r['legal_status']} | Evidence basis: {r['basis']}
Work stage: {r['work_stage']} | Design revision: {r['design_revision']}
Adopted: {r['adoption_date']} | Effective: {r['effective_date']} | Expires: {r['expiration_date']}
Applicability trigger: {r['applicability_trigger']}
Scope: {r['scope']}

## Verified change
{r['summary']}

## Potential impact
{r['impact']}

## Open questions / agency confirmation
{r['uncertainties']}

## Evidence
{sources}

Verified by {r['verification']['reviewer']} on {r['verification']['reviewed_date']}.

## Editorial review still required
- Confirm headline, legal status, dates, geographic scope and exceptions against the instrument.
- Separate documented requirements, proposed workflows and agency-confirmation questions.
- Link relevant research finding anchors; add new statistics only with reproducible evidence.
- Recheck current status before release; record reviewer, publication date and correction history.
- Product citation/rule changes require their own release and tests.

## Distribution drafts — prepare after article review
- Newsletter: change, affected audience, effective date, applicability caveat, article link.
- Social: one supported finding, jurisdiction and status, article link.
- Partner brief: source, practical impact and unresolved questions.

No outreach or publishing is enabled by this queue. No public article URL exists yet.
'''
        (out/name).write_text(text)
    return f'Rendered {len(queue["items"])} private briefs to {out}'
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='command',required=True)
    sub.add_parser('check');sub.add_parser('render');a=sub.add_parser('intake');a.add_argument('record',type=Path)
    args=p.parse_args()
    try:
        if args.command=='intake': print(ingest(json.loads(args.record.read_text())))
        elif args.command=='render': print(render())
        else:
            q=json.loads(QUEUE.read_text());assert q['publication_enabled'] is False
            for item in q['items']:
                validate(item['record']);assert item['editorial_status']=='draft' and item['public_url'] is None
            print(f'Valid private queue: {len(q["items"])} drafts; publication disabled')
    except (ValueError,AssertionError,KeyError) as error: p.exit(1,f'Invalid editorial record: {error}\n')
