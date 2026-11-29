'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createGuestEstimateQuota } = require('../src/guest-estimates');

test('uses a persistent rolling hour and shares a quota within an IPv6 network', () => {
  const db = join(mkdtempSync(join(tmpdir(), 'davapprove-estimate-quota-')), 'test.sqlite3');
  let current = 1000;
  const quota = createGuestEstimateQuota(db, () => current);
  const first = '2001:db8:42:37::1';
  const second = '2001:0db8:0042:0037:8000::2';
  for (let n = 0; n < 5; n++) {
    current = 1000 + n * 1000;
    assert(quota.take(n % 2 ? first : second).allowed);
  }
  const restarted = createGuestEstimateQuota(db, () => current);
  assert.deepEqual(restarted.take(second), { allowed: false, retryAfter: 3596 });
  assert(restarted.take('2001:db8:42:38::1').allowed);
  current += 3596 * 1000;
  assert(restarted.take(first).allowed);
  assert(!restarted.take(second).allowed);
});
