'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { screenParcel, buildParcel } = require('../../bid-assistant/lib/screen');
const pack = require('../../bid-assistant/packs/wa-kitsap');
const flood = pack.layers.find(layer => layer.id === 'flood');
const footprint = { rings: [[[-122.50,47.79],[-122.49,47.79],[-122.49,47.80],[-122.50,47.80],[-122.50,47.79]]] };
const parcel = buildParcel([{ geometry: footprint }]);

test('fallback keeps official flood check unresolved and distinguishes a secondary map hit, miss and failure', async t => {
  for (const expected of ['primary_read', 'on_parcel', 'none', 'unresolved']) {
    await t.test(expected, async t => {
      let calls = 0;
      t.mock.method(global, 'fetch', async input => {
        calls++;
        const secondary = String(input).startsWith(flood.fallback_url + '/query');
        if ((!secondary && expected !== 'primary_read') || (secondary && expected === 'unresolved')) return new Response('', { status: 503 });
        return Response.json({ features: expected === 'on_parcel' ? [{ geometry: footprint, attributes: { FLD_ZONE: 'AE' } }] : [] });
      });
      const { layers } = await screenParcel({ id: 'fixture', layers: [flood], tables: [] }, parcel);
      if (expected === 'primary_read') {
        assert.equal(calls, 1);
        assert.equal(layers.flood.status, 'none');
        assert.equal(layers.flood.secondary_check, undefined);
      } else {
        assert.equal(calls, 2);
        assert.equal(layers.flood.status, 'unknown');
        assert.deepEqual(layers.flood.features, []);
        assert.equal(layers.flood.secondary_check.observation, expected);
        assert.equal(layers.flood.secondary_check.source, flood.fallback_url);
      }
    });
  }
});
