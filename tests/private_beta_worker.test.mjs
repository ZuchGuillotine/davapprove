import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../web/worker/index.mjs';
import { assess } from '../web/worker/assessment.mjs';
import supplements from '../web/worker/packs.generated.mjs';
import Regional from '../bid-assistant/packs/wa-regional.js';

const base = 'https://davapprove.com';

test('invitation gates and metrics are enforced at the Worker', async () => {
  const events = [];
  const pending = [];
  const env = {
    SUPABASE_URL: 'https://project.example',
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-public',
    BETA_EVENTS_SERVICE_KEY: 'synthetic-service',
    ASSETS: { fetch: async () => new Response('shell') },
    BETA_RATE_LIMIT: { limit: async () => ({ success: true }) },
  };
  const ctx = { waitUntil: promise => pending.push(promise) };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/auth/v1/user')) {
      const invited = options.headers.Authorization === 'Bearer invited';
      return Response.json({ id: 'tester', email_confirmed_at: '2026-11-22', app_metadata: { davapprove_beta: invited } });
    }
    assert.ok(url.endsWith('/rest/v1/beta_events'));
    assert.equal(options.headers.Authorization, 'Bearer synthetic-service');
    events.push(JSON.parse(options.body));
    return new Response(null, { status: 201 });
  };
  function request(path, token, body, headers = {}) {
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) Object.assign(headers, { 'Content-Type': 'application/json', Origin: base });
    return worker.fetch(new Request(base + path, {
      headers, method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    }), env, ctx);
  }
  try {
    for (const path of ['/beta-api/meta', '/bid-assistant/index.html', '/mcp']) {
      assert.equal((await request(path)).status, 401);
      assert.equal((await request(path, 'uninvited')).status, 403);
    }
    for (const path of ['/bid-assistant/lib/engine.js', '/bid-assistant/data/data.js', '/bid-assistant/data/regions.js', '/bid-assistant/data/bundles/wa-pierce.6c11c53d761f88a4.json', '/bid-assistant/rules/wa-kitsap.js']) {
      assert.equal((await request(path, 'invited')).status, 404);
    }
    const session = await request('/beta-api/session', 'invited', {});
    const setCookie = session.headers.get('Set-Cookie');
    assert.match(setCookie, /Secure; HttpOnly; SameSite=Strict/);
    assert.equal((await request('/bid-assistant/index.html', undefined, undefined, {
      Cookie: setCookie.split(';', 1)[0],
    })).status, 200);

    const meta = await (await request('/beta-api/meta', 'invited')).json();
    assert.deepEqual(meta.counties.map(({ id, code }) => [id, code]).sort(), [
      ['wa-king', '53033'], ['wa-kitsap', '53035'], ['wa-pierce', '53053'], ['wa-skagit', '53057'], ['wa-snohomish', '53061'],
    ]);
    const pierce = await request('/beta-api/coverage', 'invited', { county_code: '53053' });
    assert.deepEqual(await pierce.json(), { state: 'WA', county: 'Pierce County', supported: true });
    assert.ok(meta.counties.every(county => !county.data.citations && !county.data.fees));

    const expectation = { state: 'AK', county: 'Kusilvak Census Area', supported: false };
    const outside = await request('/beta-api/coverage', 'invited', {
      county_code: '02158', parcel: 'ignored', project: { type: 'adu' },
    });
    assert.deepEqual(await outside.json(), { ...expectation, coverage: 'unsupported' });
    const mcp = await worker.fetch(new Request(base + '/mcp', {
      method: 'POST',
      headers: { Authorization: 'Bearer invited', 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
        name: 'screen_parcel',
        arguments: { county_code: '02158', parcel: 'ignored', project: { type: 'adu', scope_items: ['solar'] } },
      } }),
    }), env, ctx);
    assert.deepEqual((await mcp.json()).result.structuredContent, { ...expectation, coverage: 'unsupported' });
    await Promise.all(pending);
    assert.deepEqual(events, [expectation, expectation]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('server reports retain county prices, cited evidence and provisional maps', async () => {
  for (const [county, city, fee, expected] of [
    ['wa-pierce', null, 'wa-pierce-county-building', 4733.47],
    ['wa-king', 'Kirkland', 'wa-king-kirkland-building', 9083.52],
    ['wa-snohomish', 'Everett', 'wa-snohomish-everett-building', 11009.63],
    ['wa-snohomish', 'Edmonds', 'wa-snohomish-edmonds-building', 11340.15],
    ['wa-snohomish', 'Sultan', 'wa-snohomish-sultan-building', 8310.26],
    ['wa-snohomish', 'Granite Falls', 'wa-snohomish-granite-falls-building', 8448.5],
    ['wa-snohomish', 'Woodway', 'wa-snohomish-woodway-building', 9855.76],
    ['wa-snohomish', 'Bothell', 'wa-snohomish-bothell-building', 9225.13],
    ['wa-king', 'Bothell', 'wa-snohomish-bothell-building', 9225.13],
  ]) {
    const { region } = supplements.find(pack => pack.region.id === county);
    const pack = Regional.create(region);
    const layers = Object.fromEntries(pack.layers.map(layer => [layer.id, {
      id: layer.id, status: 'none', features: [], classes: {}, near_classes: [],
    }]));
    if (city) layers.city = { ...layers.city, status: 'on_parcel', features: [{ attrs: { [region.city.name_field || 'NAME']: city, UNINC: 0 } }] };
    const snapshot = {
      parcel: { parcel_key: 'TEST', situs: 'Synthetic test site', geometry: { rings: [
        [[-122.4, 47.1], [-122.399, 47.1], [-122.399, 47.101], [-122.4, 47.101], [-122.4, 47.1]],
      ] } },
      screening: { pack_id: county, layers, tables: {}, screened_at: '2026-11-23T00:00:00Z' },
    };
    const report = await assess({ county, snapshot, project: {
      type: 'new_sfr', new_sqft: 2400, construction_value: 550000,
    } }, { source: 'web', detailed: true, record: () => assert.fail('Reopening must not duplicate metrics') });
    const cost = report.report.costs.items.find(item => item.fee === fee);
    assert.ok(cost, `${county} report must include ${fee}`);
    assert.equal(cost.low, expected);
    assert.ok(Object.values(report.data.citations).some(citation => citation.url?.startsWith('https://')));
    assert.equal(report.data.fees, undefined, 'report carries applicable evidence, not the fee library');
    assert.ok(report.grid, 'provisional site visual survives server serialization');
  }
});
