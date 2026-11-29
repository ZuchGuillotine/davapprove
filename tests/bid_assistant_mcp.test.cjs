const test = require('node:test');
const assert = require('node:assert/strict');
const { estimate } = require('../bid-assistant/lib/mcp-estimate.cjs');
const Engine = require('../bid-assistant/lib/engine.js');
const data = require('../bid-assistant/data/data.js');

const project = { type: 'detached_adu', new_sqft: 700, wastewater: 'septic_existing' };
const parcel = { parcel_key: '1234567' };

test('MCP address lookup asks before using an ambiguous or incomplete result', async () => {
  const location = { county: 'wa-kitsap', address: '123 Example Road' };
  const hits = [{ parcel_key: '1234567', label: '123 Example Rd, Poulsbo', score: 1 }];
  const pack = { search: async () => hits, parcelById: async () => assert.fail('Must confirm first') };
  const deps = { loadCounty: async () => ({ data, pack }) };

  hits.push({ parcel_key: '1234568', label: '123 Example Rd, Bremerton', score: 1 });
  const multiple = await estimate({ location, project }, deps);
  assert.equal(multiple.status, 'choose_parcel');
  assert.equal(multiple.candidates.length, 2);
  assert.equal(multiple.candidates[0].county, 'wa-kitsap');

  hits.pop();
  hits.truncated = true;
  const truncated = await estimate({ location, project }, deps);
  assert.equal(truncated.status, 'choose_parcel');
  assert.equal(truncated.coverage.parcel_lookup_incomplete, true);
  assert.equal(truncated.items, undefined);

  pack.search = async () => { throw new Error('GIS unavailable'); };
  const failed = await estimate({ location, project }, deps);
  assert.equal(failed.status, 'parcel_lookup_incomplete');
  assert.equal(failed.coverage.parcel_lookup_incomplete, true);
  assert.equal(failed.totals, undefined);
});

test('MCP keeps unresolved local charges and failed maps out of a priced subtotal', async () => {
  const location = { county: 'wa-kitsap', parcel_number: parcel.parcel_key };
  const facts = { parcel: { situs: '123 Example Rd' }, jurisdiction: { county: 'Kitsap', status: 'none', trust_status: 'unknown' } };
  const rules = [{ id: 'fixture.building', agency: 'kitsap-dcd', topic: 'Building',
    evaluate: () => ({ level: 'likely', basis: 'confirm', title: 'Building permit and plan review',
      citations: ['kcc-21.04.050'], costs: ['dcd-building-permit'] }) }];
  const pack = { parcelById: async () => parcel };
  const result = await estimate({ location, project }, {
    loadCounty: async () => ({ data, pack }),
    fetchScreening: async () => ({ parcel, screened_at: '2026-11-29T02:00:00Z' }),
    evaluate: (_data, _pack, _screening, scope) => ({
      facts, report: Engine.evaluate({ data, facts, project: scope, rules }),
      gaps: { maps: [{ label: 'Tribal lands', detail: 'Source unavailable' }], records: [] }
    })
  });
  assert.equal(result.status, 'partial_estimate');
  assert.equal(result.jurisdiction.status, 'unresolved');
  assert.equal(result.totals.base, null);
  assert.equal(result.items[0].pricing_status, 'authority_to_confirm');
  assert.equal(result.items[0].range, null);
  assert.equal(result.items[0].sources[0].url, data.fees['dcd-building-permit'].source.url);
  assert.equal(result.coverage.maps[0].label, 'Tribal lands');
  assert.equal(result.reported_scope.wastewater, 'septic_existing');
  assert.ok(result.assumptions.some(input => input.field === 'project.grading_cy'));
  assert.equal(result.findings[0].basis, 'confirm');
});
