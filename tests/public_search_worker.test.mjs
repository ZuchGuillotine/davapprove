import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { supportedCounties } from '../web/worker/assessment.mjs';
import packs from '../web/worker/packs.generated.mjs';
import kitsap from '../bid-assistant/packs/wa-kitsap.js';
import worker from '../web/worker/index.mjs';

const apex = 'https://davapprove.com';
const preview = 'https://davapprove-preview.delicacybydesign.workers.dev';
const assets = {
  '/index.html': '<meta name="robots" content="noindex,nofollow"><div id="root"></div>',
  '/public-home.html': '<title>Public homepage</title>',
  '/public-coverage.html': '<title>Coverage</title>',
  '/docs/mcp/index.html': '<title>MCP documentation</title>',
};
function request(path, init, host = apex) {
  const env = {
    ASSETS: { async fetch(request) {
      const body = assets[new URL(request.url).pathname];
      assert.ok(body, 'unexpected upstream path ' + new URL(request.url).pathname);
      return new Response(request.method === 'HEAD' ? null : body, { headers: { 'Content-Type': 'text/html' } });
    } },
  };
  return worker.fetch(new Request(host + path, init), env, {});
}

test('public pages serve GET and HEAD at the canonical paths', async () => {
  for (const [path, file] of [['/', '/public-home.html'], ['/coverage/', '/public-coverage.html'], ['/docs/mcp/', '/docs/mcp/index.html']]) {
    const page = await request(path);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('X-Robots-Tag'), null);
    assert.equal(page.headers.get('Referrer-Policy'), 'no-referrer');
    assert.equal(await page.text(), assets[file]);
    assert.equal(await (await request(path, { method: 'HEAD' })).text(), '');
    assert.equal((await request(path, { method: 'POST' })).status, 405);
  }
  const campaign = await request('/?utm_source=interview&utm_campaign=beta');
  assert.equal(campaign.headers.get('X-Robots-Tag'), null);
  assert.equal(await campaign.text(), assets['/public-home.html']);
  for (const path of ['/docs/mcp', '/coverage']) {
    const res = await request(path);
    assert.equal(res.status, 308);
    assert.equal(res.headers.get('Location'), apex + path + '/');
  }
  for (const path of ['/research', '/permit-statistics/']) {
    const res = await request(path + '?example=private');
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('Location'), 'https://research.davapprove.com' + path.replace(/\/?$/, '/'));
  }
  for (const path of ['/missing', '/public-home.html', '/docs/mcp/index.html', '/private.json']) {
    assert.equal((await request(path)).status, 404);
  }
});

test('search metadata includes only public canonicals', async () => {
  const robots = await request('/robots.txt');
  assert.match(robots.headers.get('Content-Type'), /^text\/plain/);
  assert.match(await robots.text(), /Sitemap: https:\/\/davapprove\.com\/sitemap\.xml/);
  const sitemap = await request('/sitemap.xml');
  assert.match(sitemap.headers.get('Content-Type'), /^application\/xml/);
  assert.deepEqual([...((await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g))].map(match => match[1]),
    [apex + '/', apex + '/coverage/', apex + '/docs/mcp/']);
  assert.equal((await request('/sitemap.xml', {}, preview)).status, 404);
  assert.match((await request('/coverage/', {}, preview)).headers.get('X-Robots-Tag'), /noindex/);
});

test('session, report, recovery, checkout, and legacy navigation keep the private shell', async () => {
  for (const [path, init, host] of [
    ['/?workspace=bids'], ['/?report=pending&paid=1'], ['/?estimate=fixture'], ['/?auth=recovery'],
    ['/?code=fixture'], ['/?utm_source=interview&report=pending'], ['/?unknown=fixture'], ['/homeowner'], ['/homeowner/'], ['/index.html'],
    ['/', { headers: { Cookie: '__Host-davapprove-beta=fixture' } }],
    ['/', { headers: { Authorization: 'Bearer fixture' } }], ['/', {}, preview],
  ]) {
    const response = await request(path, init, host);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
    assert.match(response.headers.get('Cache-Control'), /private, no-store/);
    assert.match(await response.text(), /noindex/);
  }
});

test('built public pages publish real content, source-backed coverage and working application assets', async () => {
  const dist = new URL('../web/dist/', import.meta.url);
  const html = path => readFile(new URL(path, dist), 'utf8');
  const home = await html('public-home.html');
  const coverage = await html('public-coverage.html');
  const guide = await html('docs/mcp/index.html');
  for (const [page, path] of [[home, '/'], [coverage, '/coverage/'], [guide, '/docs/mcp/']]) {
    assert.ok(page.includes('rel="canonical" href="' + apex + path + '"'));
    assert.match(page, /<h1[ >]/);
    assert.doesNotMatch(page, /content="noindex/);
  }
  assert.match(home.replace(/<[^>]+>/g, ""), /Know the permits before you price the job/);
  assert.match(home, /href="\/docs\/mcp\/"/);
  assert.match(home, /href="\/coverage\/"/);
  assert.match(home, /href="\/homeowner"/);
  assert.match(home, /https:\/\/research\.davapprove\.com\/research\//);
  const schema = JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.equal(schema['@type'], 'WebSite');
  assert.equal(schema.url, apex + '/');
  const municipalities = new Set();
  const population = JSON.parse(await readFile(new URL('../web/county-populations-2026.json', import.meta.url), 'utf8'));
  for (const { id, name } of supportedCounties) {
    assert.ok(home.includes(name.replace(/, WA$/, '')));
    const article = coverage.split('<article id="' + id + '">')[1]?.split('</article>')[0];
    const county = name.replace(/, WA$/, '');
    assert.ok(article?.includes('<h3>' + county + '</h3>'), county);
    const cities = id === kitsap.id ? [...kitsap.municipalities]
      : Object.keys(packs.find(pack => pack.region.id === id).region.profiles).filter(key => key !== 'County');
    cities.forEach(city => municipalities.add(city));
    if (population[id]) assert.ok(article.includes('Population: ' + population[id].toLocaleString('en-US')));
    assert.ok(article.includes('<h4>Supported cities and towns (' + cities.length + ')</h4><p>' + cities.sort().join(', ') + '</p>'));
    assert.ok(article.includes('<h4>Unincorporated areas</h4><p>' + county + ' screening</p>'));
  }
  assert.ok(coverage.includes(supportedCounties.length + ' Washington counties and ' + municipalities.size + ' cities and towns'));
  const modules = [...home.matchAll(/src="(\/assets\/[^"]+\.js)"/g)];
  assert.ok(modules.length);
  for (const [, asset] of modules) assert.ok((await html(asset.slice(1))).length);
  assert.match(await html('index.html'), /content="noindex,nofollow"/);
});

test('official MCP Registry can fetch the apex public-key challenge without redirects', async () => {
  const path = '/.well-known/mcp-registry-auth';
  const res = await request(path, { headers: { Accept: 'text/plain', 'User-Agent': 'mcp-registry/1.0' } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/plain/);
  const match = /^v=MCPv1; k=ed25519; p=([A-Za-z0-9+/]{43}=)\n$/.exec(await res.text());
  assert.ok(match);
  assert.equal(Buffer.from(match[1], 'base64').length, 32);
  assert.equal((await request(path, {}, preview)).status, 404);
});
