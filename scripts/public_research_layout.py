"""Shared navigation for independently published research pages."""
WORKSPACE = 'https://davapprove-preview.delicacybydesign.workers.dev'
CSS = '''
.public-header{max-width:1120px;margin:auto;padding:24px 32px;display:flex;align-items:center;justify-content:space-between;gap:24px;border-bottom:1px solid #cbdad6}
.public-header .brand{font-weight:800;letter-spacing:.04em;text-decoration:none;color:#163e3c}
.public-header nav{position:static;display:flex;align-items:center;flex-wrap:wrap;gap:12px 26px;margin:0}
.public-header nav a{display:inline-block;padding:5px 0;font-size:15px;text-decoration:none}
.public-header nav a[aria-current=page]{border-bottom:2px solid #11665e;font-weight:700}
.public-footer{max-width:1120px;margin:48px auto 0;padding:28px 32px;border-top:1px solid #cbdad6;font-size:14px;color:#4c6263}
.public-footer a{margin-right:20px}@media(max-width:650px){.public-header{align-items:flex-start;flex-direction:column;padding:20px;gap:14px}.public-header nav{gap:12px 20px}.public-footer{padding:24px 20px}}
'''
def header(active):
    links=[('research','/research/','Research & Updates'),('statistics','/permit-statistics/','Statistics'),('workspace',WORKSPACE,'Beta workspace ↗')]
    nav=''.join(f'<a href="{url}"'+(' aria-current="page"' if key==active else '')+(' rel="nofollow"' if key=='workspace' else '')+f'>{label}</a>' for key,url,label in links)
    return f'<header class="public-header"><a class="brand" href="/research/" aria-label="Davapprove research home">DAVAPPROVE</a><nav aria-label="Public navigation">{nav}</nav></header>'
def footer():
    return '<footer class="public-footer"><p><a href="/research/">Research & Updates</a><a href="/permit-statistics/">Washington permit statistics</a><a href="/research/#standards">Editorial standards</a></p><p>Davapprove · Evidence for early property-development decisions. Research does not determine project applicability or authorize work. Product coverage is developing with beta testers.</p></footer>'
