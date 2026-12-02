'use strict';
/* HTTP routes, report auth and entitlement, rate limits, CORS, events and MCP tools. No network. */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { createApp } = require('../src/server');
const { createEngine } = require('../src/engine');
const { loadBeta } = require('../src/beta');
const { createAuth, createEvents, entitlement } = require('../src/support');
const { fakeDeps, PARCEL_KEY, ADDRESS } = require('./fixtures');

const HIT = { label: ADDRESS, sublabel: 'Tax account TEST', parcel_key: PARCEL_KEY };

async function start(options = {}) {
  const lines = [];
  const events = createEvents({ sink: (line) => lines.push(JSON.parse(line)) });
  const engine = options.engine || createEngine(fakeDeps(options.deps || { hits: { 'wa-kitsap': [HIT] } }));
  const auth = options.auth || { configured: true, verify: async (token) => (token === 'good' ? { id: 'user-1' } : null), ownedReports: async () => options.used || 0 };
  const handler = createApp({ engine, events, auth, accountAuth: options.accountAuth || auth, beta: options.beta, accessLog: false, config: { corsOrigins: ['https://davapprove.com'], appUrl: 'https://davapprove.com', freeReports: 1, requirePayment: !!options.requirePayment, mcpHostname: options.mcpHostname || 'mcp.davapprove.com', limits: { report: { limit: 30, windowMs: 3600_000 }, search: { limit: 60, windowMs: 60_000 }, mcp: { limit: options.mcpLimit || 60, windowMs: 60_000 } } } });
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, lines, close: () => new Promise((resolve) => server.close(resolve)) };
}
const post = (base, path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const estimateBody = { county: 'wa-kitsap', parcel: PARCEL_KEY, project: { type: 'adu', scope_items: ['solar'] }, audience: 'homeowner' };

test('estimate endpoint returns the summary and logs a privacy-safe event', async (t) => {
  const s = await start(); t.after(s.close);
  const res = await post(s.base, '/api/v1/estimate', estimateBody, { Origin: 'https://davapprove.com' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://davapprove.com');
  const body = await res.json();
  assert.equal(body.parcel.label, ADDRESS);
  const event = s.lines.find((l) => l.event === 'estimate_run');
  assert.deepEqual({ ...event, at: undefined }, { type: 'event', at: undefined, event: 'estimate_run', source: 'web', audience: 'homeowner', state: 'WA', county: 'wa-kitsap', jurisdiction: 'unincorporated', project_type: 'adu', scope_items: ['solar'], coverage_complete: true, quotes_needed: body.quotes_needed, status: 'ok' });
  const logged = JSON.stringify(s.lines);
  assert(!logged.includes(PARCEL_KEY) && !logged.includes(ADDRESS), 'events never hold parcel keys or addresses');
});

test('request validation, CORS and rate limits', async (t) => {
  const s = await start(); t.after(s.close);
  assert.equal((await fetch(s.base + '/api/v1/estimate', { method: 'POST', body: '{}' })).status, 415);
  assert.equal((await fetch(s.base + '/api/v1/estimate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{nope' })).status, 400);
  assert.equal((await fetch(s.base + '/api/v1/estimate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(40_000) })).status, 413);
  for (let index = 0; index < 5; index++)
    assert.equal((await post(s.base, '/api/v1/estimate', estimateBody)).status, 200);
  const limited = await post(s.base, '/api/v1/estimate', estimateBody);
  assert.equal(limited.status, 429);
  assert(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await limited.json()).code, 'estimate_limit');
  assert.equal((await post(s.base, '/api/v1/estimate', estimateBody, { Authorization: 'Bearer good' })).status, 200);
  const foreign = await fetch(s.base + '/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  const missing = await fetch(s.base + '/nope');
  assert.deepEqual([missing.status, (await missing.json()).code], [404, 'not_found']);
  const search = await fetch(s.base + '/api/v1/engine/search?q=1%20synth');
  assert.equal((await search.json()).hits[0].parcel_key, PARCEL_KEY);
});

test('full report needs sign-in and reports beta entitlement honestly', async (t) => {
  const s = await start({ used: 1 }); t.after(s.close);
  assert.equal((await post(s.base, '/api/v1/reports', estimateBody)).status, 401);
  assert.equal((await post(s.base, '/api/v1/reports', estimateBody, { Authorization: 'Bearer bad' })).status, 401);
  const res = await post(s.base, '/api/v1/reports', estimateBody, { Authorization: 'Bearer good' });
  assert.equal(res.status, 200);
  const report = await res.json();
  assert.deepEqual(report.entitlement, { used: 1, free_reports: 1, would_require_payment: true, allowed: true, beta: true });
  assert(report.findings.length && Object.keys(report.citations).length);
  assert.equal(s.lines.find((l) => l.event === 'report_served').status, 'beta_would_require_payment');
});

test('with payment required, a second report returns 402', async (t) => {
  const s = await start({ used: 1, requirePayment: true }); t.after(s.close);
  const res = await post(s.base, '/api/v1/reports', estimateBody, { Authorization: 'Bearer good' });
  assert.equal(res.status, 402);
  assert.equal((await res.json()).code, 'payment_required');
  assert.deepEqual(entitlement(0, { requirePayment: true }).allowed, true, 'the first report stays free');
});

test('Supabase auth: verifies tokens with Supabase and counts owned reports with the user token', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push([url, init.headers]);
    if (url.endsWith('/auth/v1/user')) return { ok: init.headers.Authorization === 'Bearer t1', json: async () => ({ id: 'u1', email: 'not-kept@example.com' }) };
    return { ok: true, status: 206, headers: new Map([['content-range', '0-0/3']]) };
  };
  const auth = createAuth({ supabaseUrl: 'https://sb.example', publishableKey: 'pk', fetchImpl });
  assert.deepEqual(await auth.verify('t1'), { id: 'u1' });
  assert.deepEqual(await auth.verify('t1'), { id: 'u1' });
  assert.equal(seen.length, 1, 'verified tokens are cached briefly');
  assert.equal(await auth.verify('t2'), null);
  assert.equal(await auth.ownedReports('t1', 'u1'), 3);
  assert.equal(seen.at(-1)[0], 'https://sb.example/rest/v1/bids?select=id&owner_id=eq.u1');
  assert.equal(seen.at(-1)[1].Authorization, 'Bearer t1');
});

test('MCP: tools, caveats as data, address resolution and a link into the web report gate', async (t) => {
  const s = await start({ deps: { outage: 'flood', hits: { 'wa-kitsap': [HIT], 'wa-king': [] } } }); t.after(s.close);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(s.base + '/mcp')));
  t.after(() => client.close());
  assert.deepEqual((await client.listTools()).tools.map((x) => x.name).sort(), ['estimate_permit_costs', 'get_coverage', 'professionals_needed', 'search_parcels', 'who_issues_permits']);

  const r = await client.callTool({ name: 'estimate_permit_costs', arguments: { address: ADDRESS, project: { type: 'adu', scope_items: ['solar'] } } });
  const out = r.structuredContent;
  assert.equal(out.status, 'ok');
  assert.equal(out.coverage.complete, false);
  assert.deepEqual(out.unassessed_scope, [{ id: 'solar', label: 'Solar panels' }]);
  assert.match(r.content[0].text, /Map checks incomplete for FEMA/);
  assert.match(r.content[0].text, /Not an approval/);
  assert.ok(out.source_preview);
  assert.ok(r.content[0].text.includes(out.source_preview.url));
  assert.ok(r.content[0].text.includes(out.source_preview.qualifier));
  assert.ok(!/excerpt|fee_id|finding_id|unit_price/.test(JSON.stringify(out.source_preview)));
  const link = new URL(out.report_url);
  assert.equal(link.origin, 'https://davapprove.com');
  assert.deepEqual(JSON.parse(Buffer.from(new URLSearchParams(link.hash.slice(1)).get('estimate'), 'base64url').toString()), { county: 'wa-kitsap', parcel: PARCEL_KEY, label: ADDRESS, project: { type: 'adu', scope_items: ['solar'] } });
  assert(!('findings' in out) && !('citations' in out), 'MCP never returns the full report');
  assert.equal(s.lines.find((l) => l.event === 'estimate_run').source, 'mcp');

  const unsupported = await client.callTool({ name: 'estimate_permit_costs', arguments: { county: 'wa-unsupported', parcel_key: '1', project: { type: 'adu' } } });
  assert(!unsupported.isError);
  assert.equal(unsupported.structuredContent.status, 'unsupported');
  assert.equal(unsupported.structuredContent.code, 'unsupported_county');

  for (const address of ['1 Synthetic', '1 Synthetic Avenue']) {
    for (const name of ['estimate_permit_costs', 'professionals_needed', 'who_issues_permits']) {
      const args = name === 'who_issues_permits' ? { address } : { address, project: { type: 'adu' } };
      const result = await client.callTool({ name, arguments: args });
      assert.equal(result.structuredContent.status, 'ambiguous');
      assert.equal(result.structuredContent.candidates.length, 1);
      assert.equal(result.structuredContent.candidates[0].parcel_key, PARCEL_KEY);
    }
  }

  const none = await client.callTool({ name: 'estimate_permit_costs', arguments: { address: 'nowhere at all', project: { type: 'adu' } } });
  assert.equal(none.structuredContent.status, 'no_match');
});

test('MCP: several matches are returned as candidates, not guessed', async (t) => {
  const s = await start({ deps: { hits: { 'wa-kitsap': [HIT, { ...HIT, parcel_key: '654321', label: '1 SYNTHETIC RD UNIT B' }] } } }); t.after(s.close);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(s.base + '/mcp')));
  t.after(() => client.close());
  const r = await client.callTool({ name: 'estimate_permit_costs', arguments: { address: '1 synthetic', project: { type: 'adu' } } });
  assert.equal(r.structuredContent.status, 'ambiguous');
  assert.equal(r.structuredContent.candidates.length, 2);
  const coverage = await client.callTool({ name: 'get_coverage', arguments: {} });
  assert(!('project_type_defaults' in coverage.structuredContent));
  assert.equal((await fetch(s.base + '/mcp')).status, 405);
});

test('incomplete county search asks for clarification or a retry before issuing an estimate', async t => {
  const s = await start({ deps: { down: ['wa-skagit'], hits: { 'wa-kitsap': [HIT] } } });
  t.after(s.close);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(s.base + '/mcp')));
  t.after(() => client.close());
  for (const [address, expectedStatus] of [['1 synthetic', 'ambiguous'], ['no match', 'error']]) {
    const response = await client.callTool({ name: 'estimate_permit_costs', arguments: { address, project: { type: 'adu' } } });
    assert.equal(response.structuredContent.status, expectedStatus);
    assert.equal(response.structuredContent.source_preview, undefined);
    assert.equal(response.structuredContent.estimate, undefined);
    assert.match(response.content[0].text, /incomplete|unavailable/);
  }
});

test('hosted report API and the API hostname MCP alias require a beta session', async t => {
  const calls = [];
  const beta = {
    estimate: async () => ({ summary: true }),
    invitedEstimate: async (body, user) => { calls.push({ body, user }); return { estimate_ref: 'opaque' }; },
    report: async (body, user) => { calls.push({ body, user }); return { status: 'issued' }; },
    accountReport: async body => ({ assessment: body }),
  };
  const auth = { verify: async token => token === 'invited' ? { id: 'tester' } : null };
  const accountAuth = { verify: async token => ({
    invited: { id: 'tester', invited: true }, confirmed: { id: 'account', invited: false },
  })[token] || null };
  const server = http.createServer(createApp({ beta, auth, accountAuth, accessLog: false, config: { corsOrigins: ['https://davapprove.com'] } }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const report = { estimate_ref: 'opaque' };
  assert.equal((await post(base, '/api/v1/reports', report)).status, 401);
  assert.equal((await post(base, '/mcp', {})).status, 401);
  const headers = { Authorization: 'Bearer invited', Origin: 'https://davapprove.com' };
  const estimate = await post(base, '/api/v1/estimate', estimateBody, headers);
  assert.equal(estimate.headers.get('access-control-allow-origin'), 'https://davapprove.com');
  assert.deepEqual(await estimate.json(), { estimate_ref: 'opaque' });
  assert.deepEqual(await (await post(base, '/api/v1/reports', report, headers)).json(), { status: 'issued' });
  assert.deepEqual(await (await post(base, '/api/v1/estimate', estimateBody)).json(), { summary: true });
  assert.deepEqual(calls.map(call => call.user), [{ id: 'tester', invited: true }, { id: 'tester', token: 'invited' }]);
  assert.equal((await post(base, '/api/v1/engine/report', estimateBody)).status, 401);
  assert.equal((await post(base, '/api/v1/engine/report', estimateBody, headers)).status, 403);
  const confirmed = { Authorization: 'Bearer confirmed' };
  assert.equal((await post(base, '/api/v1/reports', report, confirmed)).status, 401);
  const fresh = await post(base, '/api/v1/engine/report', { ...estimateBody, snapshot: 'caller-supplied' }, confirmed);
  assert.equal(fresh.status, 200);
  const { county, parcel, project } = estimateBody;
  assert.deepEqual(await fresh.json(), { assessment: { county, parcel, project } });
});

test('public MCP writes supported and county-only unsupported events without a token', async t => {
  const beta = await loadBeta({});
  const records = [];
  beta.record = async event => records.push(event);
  const server = await start({ beta, mcpHostname: '127.0.0.1' });
  t.after(server.close);
  assert.equal((await post(server.base, '/api/v1/reports', {})).status, 401);
  assert.equal((await post(server.base, '/mcp', {}, { Origin: 'https://untrusted.example' })).status, 403);
  const transport = new StreamableHTTPClientTransport(new URL(server.base + '/mcp'));
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(transport);
  t.after(() => client.close());
  const supported = await client.callTool({ name: 'estimate_permit_costs', arguments: {
    county: 'wa-kitsap', parcel_key: PARCEL_KEY, project: { type: 'adu', scope_items: ['solar'] },
  } });
  assert.equal(supported.structuredContent.status, 'ok');
  assert.ok(!('findings' in supported.structuredContent) && !('citations' in supported.structuredContent));
  assert.equal(new URL(supported.structuredContent.report_url).origin, 'https://davapprove.com');
  const unsupported = await client.callTool({ name: 'estimate_permit_costs', arguments: {
    county_code: '02158', project: { type: 'adu' },
  } });
  assert.equal(unsupported.structuredContent.code, 'unsupported_county');
  assert.deepEqual(records, [
    { state: 'WA', county: 'Kitsap County', supported: true, source: 'mcp', project_type: 'adu', upgrades: ['solar'], coverage: 'complete' },
    { state: 'AK', county: 'Kusilvak Census Area', supported: false },
  ]);
});

test('the public MCP hostname still rate-limits requests', async t => {
  const server = await start({ beta: {}, mcpHostname: '127.0.0.1', mcpLimit: 1 });
  t.after(server.close);
  assert.equal((await fetch(server.base + '/mcp')).status, 405);
  const limited = await fetch(server.base + '/mcp');
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
});

test('purpose-specific tools return scoped routing and public disciplines without report data', async t => {
  const service = await start({deps:{recordOutage:'permits'}});
  t.after(service.close);
  const client = new Client({ name:'civic-fixture',version:'1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(service.base+'/mcp')));
  t.after(()=>client.close());
  const {county, parcel:parcel_key,project} = estimateBody;
  const issuer = await client.callTool({name:'who_issues_permits', arguments:{county,parcel_key}});
  assert.equal(issuer.structuredContent.status,'ok');
  assert.match(issuer.structuredContent.local_authority.name,/Kitsap/);
  assert.match(issuer.structuredContent.boundary_source,/^https:/);
  const result = await client.callTool({name:'professionals_needed', arguments:{county,parcel_key,project}});
  assert.equal(result.structuredContent.status,'ok');
  assert(Array.isArray(result.structuredContent.professionals));
  assert(result.structuredContent.professionals.length<=6);
  assert.equal(result.structuredContent.coverage_complete,false);
  assert.deepEqual(result.structuredContent.unread_records,['County permit history']);
  assert.match(result.content[0].text,/Unread records: County permit history/);
  for(const key of ['estimate','findings','costs','geometry','citations','report_url'])
    assert(!Object.hasOwn(result.structuredContent,key));
  const unsupported = await client.callTool({name:'who_issues_permits',arguments:{county_code:'53011'}});
  assert.equal(unsupported.structuredContent.status,'unsupported');
  assert(!unsupported.isError);
});

test('professional preview preserves the full category count while limiting public rows', async t => {
  const engine = createEngine(fakeDeps());
  const estimate = engine.estimate;
  engine.estimate = async (...args) => {
    const summary = await estimate(...args);
    summary.agencies.professionals = 8;
    summary.professionals = Array.from({ length: 6 }, (_, i) => ({ name: 'Discipline ' + i, level: 'likely', role: 'Screening' }));
    return summary;
  };
  const service = await start({ engine });
  t.after(service.close);
  const client = new Client({ name: 'professional-preview', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(service.base + '/mcp')));
  t.after(() => client.close());
  const result = await client.callTool({ name: 'professionals_needed', arguments: {
    county: 'wa-kitsap', parcel_key: PARCEL_KEY, project: { type: 'adu' },
  } });
  assert.equal(result.structuredContent.professionals.length, 6);
  assert.equal(result.structuredContent.total_categories, 8);
  assert.match(result.content[0].text, /Showing 6 of 8 professional categories/);
});
