'use strict';
const { createHash } = require('node:crypto');
const { isIP } = require('node:net');
const { DatabaseSync } = require('node:sqlite');

const LIMIT = 5;
const WINDOW_MS = 60 * 60 * 1000;

function networkKey(address) {
  const ip = address.replace(/^::ffff:(?=\d+\.)/i, '');
  if (isIP(ip) !== 6) return ip;
  const canonical = new URL('http://[' + ip + ']/').hostname.slice(1, -1);
  const [prefix, suffix] = canonical.split('::');
  const left = prefix ? prefix.split(':') : [];
  const right = suffix ? suffix.split(':') : [];
  const words = suffix === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  if (words.slice(0, 5).every(word => word === '0') && words[5] === 'ffff') {
    return [words[6], words[7]].flatMap(word => {
      const value = Number.parseInt(word, 16);
      return [value >> 8, value & 255];
    }).join('.');
  }
  return words.slice(0, 4).join(':') + '::/64';
}

function createGuestEstimateQuota(filename = ':memory:', now = Date.now) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS estimate_attempts (visitor TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS estimate_attempts_at ON estimate_attempts(at);
    CREATE INDEX IF NOT EXISTS estimate_attempts_visitor_at ON estimate_attempts(visitor, at);
  `);
  const expire = db.prepare('DELETE FROM estimate_attempts WHERE at <= ?');
  const usage = db.prepare('SELECT COUNT(*) count, MIN(at) oldest FROM estimate_attempts WHERE visitor = ?');
  const insert = db.prepare('INSERT INTO estimate_attempts VALUES (?, ?)');
  return {
    take(address) {
      const visitor = createHash('sha256').update(networkKey(address)).digest('hex');
      db.exec('BEGIN IMMEDIATE');
      try {
        const time = now();
        expire.run(time - WINDOW_MS);
        const { count, oldest } = usage.get(visitor);
        const allowed = count < LIMIT;
        if (allowed) insert.run(visitor, time);
        db.exec('COMMIT');
        return { allowed, retryAfter: allowed ? 0 : Math.ceil((oldest + WINDOW_MS - time) / 1000) };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

module.exports = { createGuestEstimateQuota };
