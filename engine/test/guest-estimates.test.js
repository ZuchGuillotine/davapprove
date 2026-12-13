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

test('MCP reservations are independent, concurrent, renewable and durable across connections', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'davapprove-mcp-quota-')), 'quota.sqlite3');
  let t = 15_000;
  const a = createGuestEstimateQuota(file, () => t);
  const b = createGuestEstimateQuota(file, () => t);
  const ip = '192.0.2.9';
  for (let i = 0; i < 5; i++) assert(a.take(ip).allowed);
  assert(!a.take(ip).allowed);

  const running = a.reserveMcp(ip, 1, 4000);
  assert(running.allowed);
  assert.deepEqual(b.reserveMcp(ip, 1, 4000), { allowed: false, retryAfter: 4 });
  t += 3000;
  assert(running.renew());
  t += 2000;
  assert(!b.reserveMcp(ip, 1, 4000).allowed);
  running.release();
  const crashed = b.reserveMcp(ip, 1, 4000);
  t += 4000;
  const available = a.reserveMcp(ip, 1, 4000);
  assert.equal(crashed.commit(), false);
  assert(available.commit());
  // A stale completion or release cannot remove a later caller's slot.
  crashed.release();
  t += 90_000;
  const restarted = createGuestEstimateQuota(file, () => t);
  assert.deepEqual(restarted.reserveMcp(ip, 1, 4000), { allowed: false, retryAfter: 3510 });
  t += 3510_000;
  assert(restarted.reserveMcp(ip, 1, 4000).allowed);
});
