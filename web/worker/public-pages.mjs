const origin = 'https://davapprove.com';
// Public verification key for the official MCP Registry's HTTP challenge.
const registryProof = 'v=MCPv1; k=ed25519; p=KgkF/rBKPADKlVYxvmIqkMttB9z3y0SuF8pfpW8oxa4=';
const research = 'https://research.davapprove.com';
const publicAssets = new Map([
  ['/', '/public-home.html'],
  ['/coverage/', '/public-coverage.html'],
  ['/docs/mcp/', '/docs/mcp/index.html'],
]);
const trackingParameters = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'gclid', 'msclkid']);
const researchPaths = new Set(['/research/', '/permit-statistics/']);
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  Array.from(publicAssets.keys(), path => '  <url><loc>' + origin + path + '</loc></url>').join('\n') + '\n</urlset>\n';
const robots = 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /beta-api/\nDisallow: /bid-assistant/\nDisallow: /mcp\nSitemap: ' + origin + '/sitemap.xml\n';
const notFound = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page not found | Davapprove</title><main><h1>Page not found</h1><a href="/">Open Davapprove</a></main></html>';

export function servePage(request, env, privateResponse) {
  const url = new URL(request.url);
  const canonicalHost = url.origin === origin;
  const headers = { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, no-store' };
  if (!canonicalHost) headers['X-Robots-Tag'] = 'noindex, nofollow';
  const document = (body, type, status = 200) => new Response(request.method === 'HEAD' ? null : body, {
    status, headers: { ...headers, 'Content-Type': type + '; charset=utf-8' },
  });
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
  }
  if (canonicalHost && url.pathname === '/.well-known/mcp-registry-auth') return document(registryProof + '\n', 'text/plain');
  if (url.pathname === '/robots.txt') {
    // Let crawlers read the indexing exclusions on the preview deployment.
    return document(canonicalHost ? robots : 'User-agent: *\nAllow: /\n', 'text/plain');
  }
  if (url.pathname === '/sitemap.xml' && canonicalHost) return document(sitemap, 'application/xml');

  const directory = url.pathname.endsWith('/') ? url.pathname : url.pathname + '/';
  if (researchPaths.has(directory)) return Response.redirect(research + directory, 301);
  if (directory !== url.pathname && publicAssets.has(directory)) {
    url.pathname = directory;
    return Response.redirect(url, 308);
  }

  const asset = path => env.ASSETS.fetch(new Request(new URL(path, url), { method: request.method }));
  const hasSession = request.headers.has('Authorization') || /(?:^|;\s*)__Host-davapprove-beta=/.test(request.headers.get('Cookie') || '');
  const hasAppParameters = [...url.searchParams.keys()].some(name => !trackingParameters.has(name));
  const privateRoot = url.pathname === '/' && (!canonicalHost || hasAppParameters || hasSession);
  if (privateRoot || ['/homeowner', '/homeowner/', '/index.html'].includes(url.pathname)) {
    return asset('/index.html').then(privateResponse);
  }

  const pathname = publicAssets.get(url.pathname);
  if (pathname) return asset(pathname).then(response => {
    const served = new Response(response.body, response);
    for (const [name, value] of Object.entries(headers)) served.headers.set(name, value);
    return served;
  });
  return document(notFound, 'text/html', 404);
}
