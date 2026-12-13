'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../src/engine');
const { estimateText } = require('../src/mcp');
const { fakeDeps, PARCEL_KEY } = require('./fixtures');

function cityScreen(county, cityCode) {
  const deps = fakeDeps({ outage: 'flood' });
  const read = deps.Screen.screenParcel;
  deps.Screen.screenParcel = async (pack, ...args) => {
    const screen = await read(pack, ...args);
    const fields = screen.layers.city.layer.fields;
    const attrs = Object.fromEntries(fields.map(key => [key, key === 'UNINC' ? 0 : cityCode]));
    screen.layers.city = { ...screen.layers.city, status: 'on_parcel', features: [{ attrs }] };
    if (county === 'wa-kitsap') {
      screen.layers.zoning.features = [{ attrs: { ZONEBREV: 'CITY', ZONE_DESCRIPTION: 'Incorporated City' } }];
    }
    screen.layers.city.error = 'PRIVATE DIAGNOSTIC';
    return screen;
  };
  return createEngine(deps);
}

for (const [county, code, authority, host] of [
  ['wa-kitsap', 'PO', 'City of Port Orchard', 'www.portorchardwa.gov'],
  ['wa-king', 'Sammamish', 'Sammamish', 'www.sammamish.us'],
  ['wa-pierce', 'Tacoma', 'Tacoma', 'www.tacomapermits.org'],
]) {
  test(`estimate credits a local published fee for ${authority}, including verified municipal hosts`, async () => {
    const engine = cityScreen(county, code);
    const input = { county, parcel: PARCEL_KEY, project: { type: 'adu', construction_value: 450000, wastewater: 'septic_new' } };
    const web = await engine.estimate(input);
    const mcp = await engine.estimate(input, { includeMcpSource: true });
    assert.equal(mcp.source_preview.authority, authority);
    assert.equal(new URL(mcp.source_preview.url).hostname, host);
    assert.equal(mcp.screened_at, '2026-11-23T00:00:00Z');
    assert.match(mcp.checked, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(mcp.estimate, { low: Math.round(web.estimate.low), high: Math.round(web.estimate.high) });
    if (web.possible) assert.deepEqual(mcp.possible, { low: Math.round(web.possible.low), high: Math.round(web.possible.high) });
    for (const [a, b] of [[mcp.professionals, web.professionals], [mcp.agencies.list, web.agencies.list], [mcp.issues, web.issues]]) {
      assert.deepEqual(a, b.slice(0, 6));
    }
    assert.equal(mcp.coverage.complete, false);
    assert.equal(mcp.coverage.layers.find(layer => layer.id === 'flood').status, 'unavailable');
    assert.equal(mcp.coverage.layers.find(layer => layer.id === 'city').status, 'read');
    assert(mcp.coverage.layers.every(layer => Object.keys(layer).sort().join(',') === 'id,label,status'));
    const text = estimateText(mcp, 'https://example.test');
    assert(!text.includes('PRIVATE DIAGNOSTIC'));
    for (const group of mcp.quote_categories) {
      assert(mcp.professionals.some(pro => pro.name === group) || mcp.issues.some(issue => issue.title === group));
      assert(text.includes(group));
    }
    if (county === 'wa-kitsap') {
      assert.equal(mcp.parcel.zoning, null);
      assert.equal(web.parcel.zoning, null);
      assert(mcp.quote_categories.length > 0);
      assert(text.includes('Licensed septic designer'));
    }
    if (county === 'wa-king') assert.equal(mcp.checked, require('../../bid-assistant/data/regions/wa-king.json').checked);
  });
}

test('MCP SDK delivers the bounded public preview, with no parcel diagnostics or paid fields', async t => {
  const http = require('node:http');
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const { createApp } = require('../src/server');
  const { createEvents } = require('../src/support');
  const server = http.createServer(createApp({
    engine: cityScreen('wa-kitsap', 'PO'), events: createEvents({ sink: () => {} }), env: {}, accessLog: false,
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const client = new Client({ name: 'preview-regression', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:' + server.address().port + '/mcp')));
  t.after(() => client.close());
  const result = await client.callTool({ name: 'estimate_permit_costs', arguments: {
    county: 'wa-kitsap', parcel_key: PARCEL_KEY, project: { type: 'adu', construction_value: 390000 },
  } });
  const out = result.structuredContent;
  assert.equal(out.status, 'ok');
  assert.equal(out.screened_at, '2026-11-23T00:00:00Z');
  assert.equal(out.sources_checked, '2026-11-14');
  assert.ok(Number.isInteger(out.estimate.low) && Number.isInteger(out.estimate.high));
  assert.ok(out.agencies.list.length > 0 && out.issues.length > 0);
  assert.ok(Array.isArray(out.professionals) && Array.isArray(out.quote_categories));
  assert.equal(out.parcel.zoning, null);
  assert.ok(out.coverage.layers.some(x => x.id === 'flood' && x.status === 'unavailable'));
  assert.ok(out.source_preview.qualifier);
  assert.ok(!/PRIVATE DIAGNOSTIC|"(?:excerpt|citations|findings|fee|unit_price|costs|features|geometry)"\s*:/.test(JSON.stringify(out)));
});
