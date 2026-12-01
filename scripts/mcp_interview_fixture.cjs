'use strict';

// Local interview fixture. The existing engine test adapters replace public GIS reads.
const http = require('node:http');
const { createApp } = require('../engine/src/server');
const { createEngine } = require('../engine/src/engine');
const { createEvents } = require('../engine/src/support');
const { fakeDeps, ADDRESS, PARCEL_KEY } = require('../engine/test/fixtures');

const mode = process.argv[2] || 'standard';
if (!['standard', 'ambiguous', 'outage'].includes(mode)) {
  throw new Error('Use standard, ambiguous or outage.');
}

const hit = { label: ADDRESS, sublabel: 'Example parcel', parcel_key: PARCEL_KEY };
const hits = { 'wa-kitsap': [hit] };
if (mode === 'ambiguous') {
  hits['wa-kitsap'].push({ label: '2 SYNTHETIC RD', sublabel: 'Example parcel', parcel_key: '123457' });
}

const engine = createEngine(fakeDeps({ hits, outage: mode === 'outage' ? 'wetland' : undefined }));
const events = createEvents({ sink: () => {} });
const handler = createApp({
  engine,
  events,
  env: {},
  auth: { configured: false },
  accessLog: false,
  config: { appUrl: 'https://example.invalid', mcpHostname: '127.0.0.1' },
});
const server = http.createServer(handler);
server.listen(0, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${server.address().port}/mcp`);
});
