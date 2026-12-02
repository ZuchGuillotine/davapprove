'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createEngine } = require('../src/engine');
const { parseAddress } = require('../src/location');
const { resolveTarget } = require('../src/mcp-location');
const { credentialReference } = require('../src/professional-credentials');
const { fakeDeps } = require('./fixtures');
const Arc = require('../../bid-assistant/lib/arcgis.js');
const Screen = require('../../bid-assistant/lib/screen.js');

const civic = '601 4th Avenue East, Olympia, WA 98501';
const matching = { label: '601 4TH AVE E', street: '601 4TH AVE E', city: 'Olympia',
  zip: '98501', parcel_key: 'fixture-olympia', score: 1 };
function searchEngine(rows, other = {}) {
  return createEngine({ preparePack(pack) { return { ...pack, async search() {
    return pack.id === 'wa-thurston' ? rows : other[pack.id] || [];
  } }; } });
}

test('one normalized civic address survives fuzzy display truncation, ZIP/city qualifiers and county filters', async () => {
  const rows = [matching, ...Array.from({length: 16}, (_, i) => ({
    label: '601 4TH AVENUE EAST UNIT ' + i, city: 'Olympia', zip: '98501', parcel_key: 'unit-' + i, score: 1,
  }))];
  const engine = searchEngine(rows);
  for (const address of [civic, '601 4th Ave E Olympia WA 98501', '601 4th Ave E, Olympia WA 98501']) {
    assert.deepEqual(parseAddress(address), { street: '601 4TH AVE E', city: 'OLYMPIA', zip: '98501', outside: false });
    const result = await engine.search(address);
    assert.equal(result.hits.length, 10);
    assert.equal(result.truncated, true);
    assert.equal(result.exact_match.parcel_key, matching.parcel_key);
    assert.equal((await resolveTarget({engine}, {address, county_code:'53067'})).target.county, 'wa-thurston');
  }
  assert.equal((await engine.search('601 4th Ave E, Olympia OR 98501')).hits.length, 0);
  assert.equal((await engine.search('601 4th Ave E, Olympia WA 98502')).hits.length, 0);
  const dup = searchEngine([...rows, {...matching, parcel_key:'second'}]);
  assert.equal((await resolveTarget({engine: dup}, {address: civic})).response.structuredContent.status, 'ambiguous');
  const unknownPlace = searchEngine([{...matching, city:null, zip:null}]);
  assert.equal((await resolveTarget({engine: unknownPlace}, {address: civic})).response.structuredContent.status, 'ambiguous');
  rows.truncated = true;
  assert.equal((await resolveTarget({engine}, {address: civic})).response.structuredContent.status, 'ambiguous');
});

test('unsupported counties resolve without fetching parcels and return a directory with a concrete next step', async () => {
  const engine = { counties: [] };
  for (const input of [{county_code:'53011'},{county:'wa-clark'}]) {
    const {response} = await resolveTarget({engine}, input);
    assert.equal(response.structuredContent.status, 'unsupported');
    assert.match(response.structuredContent.message, /Clark County, WA/);
    assert.match(response.structuredContent.government_directory, /clark\.wa\.gov/);
  }
  await assert.rejects(resolveTarget({engine}, {county:'wa-king',county_code:'53011'}), e => e.code === 'invalid_county');
});

test('municipal routing reads only boundary layers and withholds an office for overlapping or unread authority', async () => {
  for (const scenario of ['city', 'county', 'mixed', 'tribal', 'unavailable']) {
    const deps = fakeDeps();
    const normal = deps.Screen.screenParcel;
    deps.Screen.screenParcel = async (pack, parcel, options) => {
      assert.deepEqual(pack.tables, []);
      assert(!pack.layers.some(l => l.id === 'flood'));
      const screen = await normal(pack, parcel, options);
      const rows = scenario === 'county' ? [] : [{attrs:{ NAME:'PB' }}];
      if (scenario === 'mixed') rows.push({attrs:{ NAME:'BI' }});
      screen.layers.city.features = rows;
      screen.layers.city.status = rows.length ? 'on_parcel' : 'none';
      if (scenario === 'tribal') {screen.layers.tribal_lands.status = 'on_parcel';screen.layers.tribal_lands.features = [{attrs:{TRIBAL_NM1:'Synthetic Tribe', LAND_TYPE:'OOF'},on_parcel:true}];}
      if (scenario === 'unavailable') screen.layers.city.status = 'unknown';
      return screen;
    };
    const route = await createEngine(deps).jurisdiction({county:'wa-kitsap',parcel:'123456'});
    assert.match(route.boundary_source, /^https:/);
    if (['city','county'].includes(scenario)) {
      assert.equal(route.status,'ok');
      assert.match(route.local_authority.name, scenario === 'city' ? /Poulsbo/ : /Kitsap/);
    } else {
      assert.equal(route.status,'confirm');
      assert.equal(route.local_authority,null);
    }
  }
});

test('municipal boundary sampling cannot assign a parcel that only partly intersects a city', async t => {
  const seen = [];
  t.mock.method(Arc,'query',async (_url, params) => {
    seen.push(params); return {features:params.spatialRel === 'esriSpatialRelWithin' ? [] : [{attributes:{NAME:'Olympia'}}],exceeded:false};
  });
  const parcel = Screen.buildParcel([{geometry:{rings:[[[-122.9,47.05],[-122.9,47.051],[-122.899,47.051],[-122.9,47.05]]]}}]);
  const result = await Screen.screenParcel({ id:'fixture', tables:[], layers:[{ id:'city', kind:'attributes', fields:['NAME'], url:'https://example.invalid', whole_parcel:true }] },parcel);
  assert.deepEqual(seen.map(p=>p.geometryType), ['esriGeometryPolygon','esriGeometryPolygon']);
  assert.equal(result.layers.city.status,'unknown');
  assert.equal(credentialReference('Wetland or habitat biologist'),null);
  assert.match(credentialReference('Licensed septic designer').url,/brpels\.wa\.gov/);
});

test('a capped county is queried again with the full street before accepting or rejecting uniqueness', async () => {
  for (const outcome of ['unique', 'duplicate', 'still capped', 'unavailable', 'changed']) {
    const calls = [];
    const engine = createEngine({ preparePack(pack) { return { ...pack, async search(_address, options) {
      calls.push([pack.id, !!options.verifyExact]);
      if (pack.id !== 'wa-thurston') return [];
      if (!options.verifyExact) return Object.assign([matching], {truncated:true});
      if (outcome === 'unavailable') throw new Error('GIS timeout');
      if (outcome === 'changed') return [];
      if (outcome === 'duplicate') return [matching, {...matching, parcel_key:'duplicate-civic-lot'}];
      return Object.assign([matching], {truncated:outcome === 'still capped'});
    } }; } });
    const result = await resolveTarget({engine}, {address:civic});
    assert.deepEqual(calls.filter(([,narrow]) => narrow), [['wa-thurston',true]]);
    if (outcome === 'unique') assert.equal(result.target.parcel, matching.parcel_key);
    else assert.equal(result.response.structuredContent.status,'ambiguous');
  }
  assert.equal(Arc.exactAddressWhere(['SITUS_STRE'],'601 4th Avenue East'),"UPPER(SITUS_STRE) LIKE '601%4TH%AVE%E%'");
  assert.equal(Arc.exactAddressWhere(['House','Street'],'42 Civic Road'),"House = '42' AND UPPER(Street) LIKE '%CIVIC%R%'");
});

test('a live-format capped Thurston layer uses a narrower identity-only query for Olympia City Hall', async t => {
  const pack = require('../../bid-assistant/packs/wa-regional.js').create(require('../../bid-assistant/data/regions/wa-thurston.json'));
  const queries = [];
  t.mock.method(Arc, 'query', async (_url, params) => {
    queries.push(params);
    const isNarrow = params.where.includes('%AVE%E%');
    const attributes = { PARCEL_NO:'78200500100', SITUS_STRE:'601 4TH AVE E', SITUS_CITY:'OLYMPIA', SITUS_ZIP:'98501' };
    return { exceeded: !isNarrow, features:[{attributes}] };
  });
  const engine = createEngine({ preparePack: () => pack });
  const {target} = await resolveTarget({engine}, {address:civic, county:'wa-thurston'});
  assert.equal(target.parcel,'78200500100');
  assert.equal(queries.length,2);
  assert.equal(queries[1].returnGeometry,false);
  assert.equal(queries[1].outFields,'PARCEL_NO,SITUS_STRE,SITUS_CITY,SITUS_ZIP');
});
