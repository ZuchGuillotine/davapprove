import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../web/worker/index.mjs';
import { assess } from '../web/worker/assessment.mjs';
import supplements from '../web/worker/packs.generated.mjs';
import Regional from '../bid-assistant/packs/wa-regional.js';

const base = 'https://davapprove.com';

test('invitation gates and metrics are enforced at the Worker', async () => {
  let entitled = false;
  const events = [];
  const pending = [];
  const env = {
    SUPABASE_URL: 'https://project.example',
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-public',
    BETA_EVENTS_SERVICE_KEY: 'synthetic-service',
    PROJECT_API_ORIGIN: 'https://screening.example',
    ASSETS: { fetch: async () => new Response('shell') },
    BETA_RATE_LIMIT: { limit: async () => ({ success: true }) },
  };
  const ctx = { waitUntil: promise => pending.push(promise) };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (url instanceof Request) {
      assert.equal(url.url, 'https://screening.example/api/v1/engine/report');
      assert.equal(url.headers.get('Authorization'), 'Bearer uninvited');
      assert.deepEqual(await url.json(), { county: 'wa-pierce', parcel: '123456', project: { type: 'adu' } });
      return Response.json({ report: { findings: [] } });
    }
    if (url.endsWith('/auth/v1/user')) {
      const invited = options.headers.Authorization === 'Bearer invited';
      return Response.json({ id: 'tester', email_confirmed_at: '2026-11-22', app_metadata: { davapprove_beta: invited } });
    }
    if (url.endsWith('/rpc/check_report_access')) return Response.json(entitled);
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
    assert.equal((await request('/beta-api/meta')).status, 200);
    assert.equal((await request('/bid-assistant/index.html')).status, 401);
    assert.equal((await request('/bid-assistant/index.html', 'uninvited')).status, 200);
    assert.equal((await request('/beta-api/report', undefined, {})).status, 401);
    assert.equal((await request('/beta-api/report','uninvited',{
      county:'wa-pierce',parcel:'123456',project:{type:'adu'},
    })).status,402);
    entitled = true;
    const fresh = await request('/beta-api/report', 'uninvited', {
      county: 'wa-pierce', parcel: '123456', project: { type: 'adu' }, snapshot: 'caller-supplied',
    });
    assert.deepEqual(await fresh.json(), { report: { findings: [] } });
    assert.equal((await request('/mcp')).status, 401);
    assert.equal((await request('/mcp', 'uninvited')).status, 403);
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
      ['wa-benton', '53005'],
      ['wa-chelan', '53007'],
      ['wa-clallam', '53009'],
      ['wa-clark', '53011'],
      ['wa-cowlitz', '53015'],
      ['wa-franklin', '53021'],
      ['wa-grant', '53025'],
      ['wa-grays-harbor', '53027'],
      ['wa-island', '53029'],
      ['wa-king', '53033'],
      ['wa-kitsap', '53035'],
      ['wa-lewis', '53041'],
      ['wa-pierce', '53053'],
      ['wa-skagit', '53057'],
      ['wa-snohomish', '53061'],
      ['wa-spokane', '53063'],
      ['wa-thurston', '53067'],
      ['wa-whatcom', '53073'],
      ['wa-yakima', '53077'],
    ]);
    const pierce = await request('/beta-api/coverage', 'invited', { county_code: '53053' });
    assert.deepEqual(await pierce.json(), { state: 'WA', county: 'Pierce County', supported: true });
    const snohomish = await request('/beta-api/coverage', undefined, { county_code: '53061' });
    assert.deepEqual(await snohomish.json(), { state: 'WA', county: 'Snohomish County', supported: true });
    assert.ok(meta.counties.every(county => !county.data.citations && !county.data.fees));

    const expectation = { state: 'AK', county: 'Kusilvak Census Area', supported: false };
    const outside = await request('/beta-api/coverage', undefined, {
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
    ['wa-thurston', 'Olympia', 'wa-thurston-olympia-building', 10029.65],
    ['wa-thurston', 'Bucoda', 'wa-thurston-bucoda-building', 5128.38],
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

test('an issued estimate reopens the saved screening without another GIS request', async () => {
  const reportId = '3fec9e69-dd26-487c-a7cd-657e58d7b001';
  const snapshots = new Map();
  let saved, gisCalls = 0;
  const originalFetch = globalThis.fetch;
  const env = {
    SUPABASE_URL: 'https://project.example',
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-public',
    BETA_EVENTS_SERVICE_KEY: 'synthetic-service',
    BETA_RATE_LIMIT: { limit: async () => ({ success: true }) },
  };
  const ctx = { waitUntil: () => {} };
  globalThis.fetch = async (target, options) => {
    const url = new URL(String(target));
    if (url.pathname === '/auth/v1/user') {
      return Response.json({ id: options.headers.Authorization.slice(7), email_confirmed_at: '2026-11-22',
        app_metadata: { davapprove_beta: true } });
    }
    if (url.pathname === '/rest/v1/rpc/stage_beta_estimate') {
      assert.equal(options.headers.Authorization, 'Bearer synthetic-service');
      const { account, estimate_ref, snapshot } = JSON.parse(options.body);
      snapshots.set(estimate_ref, { account, snapshot });
      return Response.json(true);
    }
    if (url.pathname === '/rest/v1/rpc/issue_beta_report') {
      const { account, estimate_ref, publisher } = JSON.parse(options.body);
      if (saved?.reference === estimate_ref && saved.account === account) return Response.json({ status: 'issued', id: reportId });
      const pending = snapshots.get(estimate_ref);
      if (pending?.account !== account) return Response.json({ status: 'missing' });
      saved = { data: { ...pending.snapshot, id: reportId, agency_name: publisher }, account, reference: estimate_ref };
      snapshots.delete(estimate_ref);
      return Response.json({ status: 'issued', id: reportId });
    }
    if (url.pathname === '/rest/v1/bids') {
      assert.equal(url.searchParams.get('id'), 'eq.' + reportId);
      return Response.json(options.headers.Authorization === 'Bearer ' + saved.account ? [{ data: saved.data }] : []);
    }
    if (url.pathname === '/rest/v1/beta_events') return new Response(null, { status: 201 });
    gisCalls++;
    if (url.pathname.includes('Tax_Parcel_lot_polygons') && url.searchParams.get('where') === 'RP_ACCT_ID = 123456') {
      return Response.json({ features: [{
        attributes: { RP_ACCT_ID: 123456 },
        geometry: { rings: [[[-122.56, 47.62], [-122.56, 47.621], [-122.559, 47.621], [-122.559, 47.62], [-122.56, 47.62]]] },
      }] });
    }
    return Response.json({ features: [] });
  };
  function post(path, body, account = 'tester') {
    return worker.fetch(new Request(base + '/beta-api/' + path, {
      method: 'POST', body: JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + account, Origin: base, 'Content-Type': 'application/json' },
    }), env, ctx);
  }
  try {
    const estimate = await post('estimate', { county: 'wa-kitsap', parcel: '123456', project: { type: 'adu', scope_items: ['solar'] } });
    const summary = await estimate.json();
    assert.equal(estimate.status, 200, summary.detail);
    assert.match(summary.estimate_ref, /^[0-9a-f-]{36}$/i);
    assert.ok(!summary.report && !summary.screening);
    assert.ok(gisCalls > 0);
    const reads = gisCalls;

    const body = { estimate_ref: summary.estimate_ref, publisher: 'Test studio' };
    assert.equal((await post('issue-report', body, 'outsider')).status, 404);
    for (let attempt = 0; attempt < 2; attempt++) {
      assert.deepEqual(await (await post('issue-report', body)).json(), { status: 'issued', id: reportId });
    }
    assert.equal((await post('report', { draft_id: reportId }, 'outsider')).status, 404);
    assert.equal((await post('report', { snapshot: saved.data })).status, 400);
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await post('report', { draft_id: reportId });
      const detail = await response.json();
      assert.equal(response.status, 200, detail.detail);
      assert.equal(detail.screening.screened_at, summary.screened_at);
      assert.deepEqual(detail.summary.estimate, summary.estimate);
      assert.deepEqual(detail.unassessed_scope.map(item => item.id), ['solar']);
    }
    assert.equal(gisCalls, reads);

    const direct = { report_request: '3fec9e69-dd26-487c-a7cd-657e58d7b002',
      county: 'wa-kitsap', parcel: '123456', project: { type: 'adu' }, publisher: 'Test studio' };
    const directResponse = await post('report', direct);
    assert.equal(directResponse.status, 200);
    assert.equal((await directResponse.json()).bid_id, reportId);
    const afterDirect = gisCalls;
    assert.ok(afterDirect > reads);
    const repeatedResponse = await post('report', direct);
    assert.equal(repeatedResponse.status, 200);
    assert.equal((await repeatedResponse.json()).bid_id, reportId);
    assert.equal(gisCalls, afterDirect);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('only signed, paid report events grant a purchase to the matching account', async () => {
  const { createHmac } = await import('node:crypto');
  const original = globalThis.fetch;
  const writes = [];
  const env = {SUPABASE_URL:'https://example.test',BETA_EVENTS_SERVICE_KEY:'test',STRIPE_WEBHOOK_SECRET:'whsec_fixture',STRIPE_REQUIRE_LIVE:true};
  globalThis.fetch = async (url, options) => {
    if (url.includes('/billing_accounts?')) return Response.json([{user_id:'buyer'}]);
    writes.push([url,JSON.parse(options.body)]);
    return new Response(null,{status:201});
  };
  async function deliver(status, uid, signed, livemode=true) {
    const body = JSON.stringify({id:'evt_test',livemode,object:'event',type:'checkout.session.completed',data:{object:{
      customer:'cus_example',mode:'payment',payment_status:status,amount_total:1900,currency:'usd',
      metadata:{davapprove_user:uid,report_key:'scope'}}}});
    const t = Math.floor(Date.now()/1000);
    const sig = createHmac('sha256',signed ? env.STRIPE_WEBHOOK_SECRET : 'wrong').update(t+'.'+body).digest('hex');
    return worker.fetch(new Request(base+'/beta-api/stripe-webhook',{method:'POST',body,
      headers:{'stripe-signature':'t='+t+',v1='+sig}}),env,{});
  }
  try {
    assert.equal((await deliver('paid','buyer',false)).status,400);
    assert.equal((await deliver('paid','buyer',true,false)).status,400);
    assert.equal((await deliver('unpaid','buyer',true)).status,200);
    assert.equal((await deliver('paid','other',true)).status,200);
    assert.equal(writes.length,0);
    assert.equal((await deliver('paid','buyer',true)).status,200);
    assert.deepEqual(writes[0][1],{user_id:'buyer',report_key:'scope'});
  } finally {globalThis.fetch=original;}
});

test('report and monthly Checkout prices use the Davapprove products', async () => {
  const {checkoutPrice} = await import('../web/worker/billing.mjs');
  assert.deepEqual(checkoutPrice(false), {currency:'usd',unit_amount:1900,product:'prod_davapprove_full_report'});
  assert.deepEqual(checkoutPrice(true), {currency:'usd',unit_amount:4900,product:'prod_davapprove_monthly',recurring:{interval:'month'}});
});

test('monthly invoice grants access for the new recurring plan only for the matching user', async () => {
  const {applyEvent} = await import('../web/worker/billing.mjs');
  const before = globalThis.fetch;
  const writes = [];
  globalThis.fetch = async (url, opts) => {
    if (url.includes('/billing_accounts?')) return Response.json([{user_id:'buyer'}]);
    writes.push(JSON.parse(opts.body));
    return new Response(null,{status:204});
  };
  try {
    const metadata={davapprove_price:'monthly_4900',davapprove_user:'other'};
    const invoice={customer:'cus_test',currency:'usd',amount_paid:4900,status_transitions:{paid_at:100},
      parent:{subscription_details:{subscription:'sub_test',metadata}},
      lines:{data:[{amount:4900,pricing:{price_details:{product:'prod_davapprove_monthly'}},period:{end:200}}]}};
    const pay=()=>applyEvent({SUPABASE_URL:'https://example.test'}, {type:'invoice.paid',data:{object:invoice}});
    await pay();
    assert.equal(writes.length,0);
    metadata.davapprove_user='buyer';
    await pay();
    assert.equal(writes.length,1);
    assert.equal(writes[0].ends,200);
  } finally {globalThis.fetch=before;}
});
