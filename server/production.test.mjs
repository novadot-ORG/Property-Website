import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VILLAS_DATA } from '../src/data/villas.ts';

test('production boot, guest access and persistence', { timeout: 30000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'property-website-'));
  const file = join(dir, 'test.db');
  const env = {
    ...process.env, NODE_ENV: 'production', PORT: '0', AUREVA_DB_PATH: file,
    AUREVA_JWT_SECRET: randomBytes(48).toString('hex'),
  };
  let child, base, db;
  async function stop() {
    if (child && child.exitCode == null && child.signalCode == null) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
  }
  t.after(async () => {
    await stop();
    db?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  async function start() {
    child = spawn(process.execPath, [fileURLToPath(new URL('index.mjs', import.meta.url))],
      { env, stdio: ['ignore', 'pipe', 'inherit'] });
    const ready = await Promise.race([
      once(child.stdout, 'data').then(([buf]) => String(buf)),
      once(child, 'exit').then(() => ''),
    ]);
    const port = ready.match(/localhost:(\d+)/)?.[1];
    assert.ok(port, 'API did not start');
    base = 'http://127.0.0.1:' + port + '/api';
  }
  async function api(path, status, body, token) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status, path + ' returned ' + res.status);
    return res.json();
  }

  await start();
  db = new DatabaseSync(file);
  const count = (table) => db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
  assert.equal(count('Properties'), VILLAS_DATA.length);
  for (const table of ['Users', 'UserRoles', 'Guests', 'Reservations', 'Reviews', 'Alerts', 'HousekeepingTasks']) {
    assert.equal(count(table), 0, table);
  }
  for (const villa of VILLAS_DATA) {
    const row = db.prepare('SELECT slug, nightly_rate_gbp FROM Properties WHERE id = ?').get(villa.id.toUpperCase());
    assert.equal(row.slug, villa.slug);
    assert.equal(row.nightly_rate_gbp, villa.nightlyRateGbp);
    assert.deepEqual((await api('/public/availability?property_id=' + villa.id, 200)).booked, []);
  }
  const account = {
    firstName: 'Guest', lastName: 'Test', email: 'guest@example.invalid',
    mobile: '07000000000', password: randomBytes(20).toString('hex'),
  };
  const { token } = await api('/auth/register', 201, account);
  await api('/auth/forgot-password', 404, { email: account.email });
  await api('/auth/reset-password', 404, {});
  await api('/super/dashboard', 403, undefined, token);
  await api('/ops/dashboard', 403, undefined, token);
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const booking = { property_id: VILLAS_DATA[0].id, check_in: day(10), check_out: day(13), guests_count: 2 };
  await api('/guest/bookings', 201, booking, token);
  await api('/guest/bookings', 409, booking, token);
  assert.equal(count('Reservations'), 1);
  db.exec("UPDATE Reservations SET status='Checked-Out'");
  await api('/guest/reviews', 201, { property_id: booking.property_id, rating: 5, body: 'Test review' }, token);
  const reviewUrl = '/public/reviews?property_id=' + booking.property_id;
  const publicReview = (await api(reviewUrl, 200)).reviews[0];
  assert.equal(publicReview.is_own, false);
  assert.equal('guest_email' in publicReview || 'guest_id' in publicReview, false);
  assert.equal((await api(reviewUrl, 200, undefined, token)).reviews[0].is_own, true);
  await api('/auth/logout', 200, {}, token);
  await stop();
  await start();
  await api('/auth/me', 401, undefined, token);
  assert.equal(count('Users'), 1);
  assert.equal(count('Reservations'), 1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});
