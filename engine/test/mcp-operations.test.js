'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { createApp, config } = require('../src/server');
const { createEngine } = require('../src/engine');
const { createEvents } = require('../src/support');
const { clientFamily } = require('../src/mcp-operations');
const { fakeDeps, PARCEL_KEY } = require('./fixtures');

const location = { county: 'wa-kitsap', parcel_key: PARCEL_KEY, project: { type: 'adu' } };
const accept = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

async function start(t, { budget = 2, latency = 0, invalidFirstOutput = false, onStart } = {}) {
  const logs = [];
  const engine = createEngine(fakeDeps({ outage: 'wetland' }));
  const estimate = engine.estimate;
  engine.estimate = async (...args) => {
    if (onStart) onStart();
    if (latency) await delay(latency);
    const summary = await estimate(...args);
    if (invalidFirstOutput) {
      invalidFirstOutput = false;
      summary.screened_at = 1970; // Force SDK output-schema rejection after the engine succeeded.
    }
    return summary;
  };
  const handler = createApp({
    engine,
    events: createEvents({ sink: line => logs.push(JSON.parse(line)) }),
    accessLog: false,
    env: {},
    config: { mcpEstimatesPerHour: budget },
    progressIntervalMs: 12,
  });
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = 'http://127.0.0.1:' + server.address().port;
  async function call(name, args, headers = {}, requestId = 1) {
    const res = await fetch(base + '/mcp', { method: 'POST', headers: { ...accept, ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method: 'tools/call', params: { name, arguments: args } }) });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    return (await res.json()).result;
  }
  return { base, logs, call };
}

test('MCP separates budgets and charges only completed screenings across concurrent tool calls', async t => {
  const s = await start(t, { latency: 60, budget: 2 });
  for (const args of [{ ...location, project: { type: 'unsupported' } }, { ...location, county: 'wa-outside' }, { project: location.project }, { address: 'missing', project: location.project }]) {
    const result = await s.call('estimate_permit_costs', args);
    assert.notEqual(result.structuredContent?.status, 'ok');
  }
  const jobs = Array.from({ length: 16 }, (_, i) => s.call(i % 2 ? 'professionals_needed' : 'estimate_permit_costs', location, {}, i));
  const results = await Promise.all(jobs);
  assert.equal(results.filter(r => r?.structuredContent?.status === 'ok').length, 2);
  assert.equal(results.filter(r => r?.structuredContent?.code === 'estimate_limit').length, 14);
  assert.equal(s.logs.filter(r => r.event === 'mcp_tool_invocation' && r.status === 'estimate_limit').length, 14);

  // Website keeps its existing five guest attempts even after provider capacity is spent.
  const payload = { county: location.county, parcel: PARCEL_KEY, project: location.project };
  for (let i = 0; i < 6; i++) {
    const res = await fetch(s.base + '/api/v1/estimate', { method: 'POST', headers: accept, body: JSON.stringify(payload) });
    assert.equal(res.status, i < 5 ? 200 : 429);
    await res.text();
  }
  assert.ok((await s.call('get_coverage', {})).structuredContent.counties.length);
});

test('SDK receives opt-in progress over SSE; ordinary POST remains JSON and logs contain only operational fields', async t => {
  const s = await start(t, { latency: 60 });
  const client = new Client({ name: 'private-account-name', version: '1' });
  const transport = new StreamableHTTPClientTransport(new URL(s.base + '/mcp'), {
    requestInit: { headers: { 'User-Agent': 'Claude-Code/1.0 private-account-name' } },
  });
  await client.connect(transport);
  try {
    assert.equal(client.getServerCapabilities().tools.listChanged, false);
    const progress = [];
    const result = await client.callTool({ name: 'estimate_permit_costs', arguments: location }, undefined, {
      onprogress: notification => progress.push(notification),
    });
    assert.equal(result.structuredContent.status, 'ok');
    assert(progress.length >= 2, 'a slow response must emit progress before completion');
    assert(progress.every((p, i) => p.progress === i + 1 && typeof p.message === 'string'));
    assert(result.structuredContent.coverage.unread_layers.length > 0);
    await s.call('get_coverage', {}, { 'User-Agent': 'private-account-name' });
    await s.call('search_parcels', { query: 'x' });
    const rows = s.logs.filter(r => r.event === 'mcp_tool_invocation');
    const metric = rows.find(r => r.tool === 'estimate_permit_costs');
    assert.equal(metric.client_family, 'claude');
    assert.equal(metric.status, 'ok');
    assert(metric.duration_ms >= 60);
    assert(metric.unread_layers > 0);
    assert.deepEqual(metric.attempted_layer_ids, result.structuredContent.coverage.layers.map(layer => layer.id));
    assert(metric.layer_failures.some(layer => layer.layer === 'wetland' && layer.status === 'unavailable'));
    assert(rows.some(r => r.tool === 'get_coverage' && r.client_family === 'unknown'));
    assert(rows.some(r => r.tool === 'search_parcels' && r.status === 'invalid_request'));
    for (const secret of ['private-account-name', PARCEL_KEY, 'SYNTHETIC RD', 'report_url', 'search text']) {
      assert(!JSON.stringify(rows).includes(secret));
    }
  } finally {
    await client.close();
  }
});

test('opaque and zero progress tokens are echoed on the POST stream without appearing in metrics', async t => {
  const s = await start(t);
  for (const token of ['private-progress-token', 0]) {
    const res = await fetch(s.base + '/mcp', { method: 'POST', headers: accept, body: JSON.stringify({
      jsonrpc: '2.0', id: 0, method: 'tools/call', params: { name: 'estimate_permit_costs', arguments: location, _meta: { progressToken: token } },
    }) });
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const events = (await res.text()).split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => JSON.parse(line.slice(5)));
    assert(events.some(msg => msg.params?.progressToken === token && msg.method === 'notifications/progress'));
    assert(events.some(msg => msg.id === 0 && msg.result?.structuredContent.status === 'ok'));
  }
  assert(!JSON.stringify(s.logs).includes('private-progress-token'));
});

test('an abandoned request releases its pending reservation after work finishes', async t => {
  const entered = Promise.withResolvers();
  const s = await start(t, { budget: 1, latency: 80, onStart: entered.resolve });
  const controller = new AbortController();
  const request = fetch(s.base + '/mcp', {
    method: 'POST', headers: accept, signal: controller.signal,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'estimate_permit_costs', arguments: location } }),
  });
  await entered.promise;
  controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
  await delay(150);
  assert(s.logs.some(row => row.event === 'mcp_tool_invocation' && row.status === 'disconnected'));
  assert.equal((await s.call('estimate_permit_costs', location)).structuredContent.status, 'ok');
});

test('an SDK-rejected tool output is not charged', async t => {
  const s = await start(t, { budget: 1, invalidFirstOutput: true });
  assert.equal((await s.call('estimate_permit_costs', location)).isError, true);
  assert.equal((await s.call('estimate_permit_costs', location)).structuredContent.status, 'ok');
  assert.equal((await s.call('estimate_permit_costs', location)).structuredContent.code, 'estimate_limit');
});

test('MCP budget config accepts a positive integer and client family has bounded cardinality', () => {
  assert.equal(config({}).mcpEstimatesPerHour, 60);
  assert.equal(config({ MCP_ESTIMATES_PER_HOUR: '23' }).mcpEstimatesPerHour, 23);
  for (const invalid of ['0', '-2', 'bad', '0.5']) assert.throws(() => config({ MCP_ESTIMATES_PER_HOUR: invalid }));
  assert.equal(clientFamily('My laptop named Claude'), 'unknown');
});
