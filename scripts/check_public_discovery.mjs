// Read-only post-deploy checks. This script never searches for a parcel or requests an estimate.
import assert from 'node:assert/strict';

const apex = 'https://davapprove.com';
const research = 'https://research.davapprove.com';
const mcp = 'https://mcp.davapprove.com';
const preview = 'https://davapprove-preview.delicacybydesign.workers.dev';

async function get(url, options = {}) {
  return fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...options });
}

async function publicPage(url) {
  const response = await get(url);
  assert.equal(response.status, 200, url);
  assert.match(response.headers.get('content-type') ?? '', /text\/html/, url);
  assert.doesNotMatch(response.headers.get('x-robots-tag') ?? '', /noindex|none/i, url);
  const html = await response.text();
  assert.doesNotMatch(html, /<meta\b[^>]*\bcontent=["'][^"']*\bnoindex\b/i, url);
  assert.ok(html.includes('rel="canonical" href="' + url + '"'), url);
  assert.match(html, /<h1\b/i, url);
  return html;
}

async function sitemap(origin) {
  const robots = await get(origin + '/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get('content-type'), /text\/plain/);
  assert.ok((await robots.text()).includes('Sitemap: ' + origin + '/sitemap.xml'));
  const xml = await get(origin + '/sitemap.xml');
  assert.equal(xml.status, 200);
  assert.match(xml.headers.get('content-type'), /xml/);
  return [...(await xml.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
}

async function rpc(method, params) {
  const response = await get(mcp + '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  assert.equal(response.status, 200, method);
  const body = await response.json();
  assert.ok(body.result && !body.error && !body.result.isError, method);
  return body.result;
}

const urls = (await sitemap(apex)).sort();
assert.deepEqual(urls, ['/', '/coverage/', '/docs/mcp/'].map(path => apex + path));
const [home, coverage, docs] = await Promise.all(urls.map(publicPage));
assert.ok(home.includes('href="/docs/mcp/"') && home.includes('href="/coverage/"'));
assert.ok(docs.includes(mcp + '/mcp') && docs.includes('source_preview'));
const researchUrls = await sitemap(research);
for (const path of ['/research/', '/permit-statistics/']) {
  assert.ok(researchUrls.includes(research + path));
  assert.ok((await publicPage(research + path)).includes('href="' + apex + '/docs/mcp/"'));
  const alias = await get(apex + path);
  assert.equal(alias.status, 301);
  assert.equal(alias.headers.get('location'), research + path);
}
assert.equal((await get(apex + '/discovery-check-missing')).status, 404);
for (const url of [preview + '/', apex + '/?workspace=bids', apex + '/homeowner']) {
  assert.match((await get(url)).headers.get('x-robots-tag') ?? '', /noindex/i, url);
}
const gated = await get(apex + '/beta-api/open-report', {
  method: 'POST', headers: { Origin: apex, 'Content-Type': 'application/json' }, body: '{}',
});
assert.ok([401, 403].includes(gated.status), 'Anonymous full-report gate: ' + gated.status);
const root = await get(mcp + '/');
assert.equal(root.status, 308);
assert.equal(root.headers.get('location'), apex + '/docs/mcp/');
assert.equal((await get(mcp + '/mcp')).status, 405);
const server = await rpc('initialize', {
  protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'davapprove-public-discovery-check', version: '1' },
});
assert.equal(server.serverInfo.name, 'davapprove');
const official = 'https://registry.modelcontextprotocol.io/v0.1/servers/com.davapprove%2Fresidential-permit-screening/versions/latest';
assert.ok(docs.includes(official), 'Public guide links to the registry');
const published = await get(official);
assert.equal(published.status, 200);
const entry = await published.json();
assert.equal(entry._meta['io.modelcontextprotocol.registry/official'].status, 'active');
assert.equal(entry.server.version, server.serverInfo.version);
assert.ok(entry.server.remotes.some(remote => remote.type === 'streamable-http' && remote.url === mcp + '/mcp'));
const { tools } = await rpc('tools/list', {});
for (const name of ['get_coverage', 'search_parcels', 'estimate_permit_costs', 'who_issues_permits', 'professionals_needed']) {
  assert.ok(tools.some(tool => tool.name === name), name);
}
assert.equal(server.capabilities.tools.listChanged, false);
const prompts = await rpc('prompts/list', {});
assert.ok(prompts.prompts.some(prompt => prompt.name === 'adu_budget_walkthrough'));
const walkthrough = await rpc('prompts/get', {name: 'adu_budget_walkthrough'});
assert.ok(walkthrough.messages[0].content.text.includes('ADU'));
const estimate = tools.find(tool => tool.name === 'estimate_permit_costs');
assert.ok(estimate?.outputSchema.properties.source_preview);
const result = await rpc('tools/call', { name: 'get_coverage', arguments: {} });
const { counties, project_types: projects } = result.structuredContent;
assert.ok(counties.length && Object.keys(projects).length);
for (const county of counties) assert.ok(coverage.includes(county.name.replace(/, WA$/, '')), county.name);
for (const label of Object.values(projects)) assert.ok(coverage.includes(label), label);
console.log('Verified public routes, account gates and MCP ' + server.serverInfo.version +
  ' coverage for ' + counties.length + ' counties and ' + Object.keys(projects).length + ' project types.');
