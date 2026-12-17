import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VILLAS_DATA } from '../src/data/villas.ts';

test('production boot, guest access and persistence', { timeout: 30000 }, async (t) => {
  // Require an explicit, isolated test instance. Never use the application's database credentials.
  const socketPath = process.env.MYSQL_TEST_SOCKET;
  assert.ok(socketPath, 'Set MYSQL_TEST_SOCKET to an isolated MySQL test server');
  const name = 'aurevatest' + randomBytes(8).toString('hex');
  const password = randomBytes(24).toString('hex');
  const db = await mysql.createConnection({
    socketPath, user: 'root', password: process.env.MYSQL_TEST_ROOT_PASSWORD || '', multipleStatements: true,
  });
  const env = {
    ...process.env, NODE_ENV: 'production', PORT: '0', MYSQL_SOCKET: socketPath,
    MYSQL_DATABASE: name, MYSQL_USER: name, MYSQL_PASSWORD: password,
    AUREVA_JWT_SECRET: randomBytes(48).toString('hex'),
  };
  delete env.MYSQL_TEST_ROOT_PASSWORD;
  let child, base;
  async function stop() {
    if (child && child.exitCode == null && child.signalCode == null) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
  }
  t.after(async () => {
    await stop();
    await db.query(`DROP DATABASE IF EXISTS ${name}; DROP USER IF EXISTS '${name}'@'localhost'`);
    await db.end();
  });
  await db.query(`CREATE DATABASE ${name}; USE ${name};
    CREATE USER '${name}'@'localhost' IDENTIFIED BY ?;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ${name}.* TO '${name}'@'localhost'`, [password]);
  await db.query(readFileSync(new URL('schema.mysql.sql', import.meta.url), 'utf8'));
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
  async function api(path, status, body, token, method = body ? 'POST' : 'GET') {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body),
    });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.status, status, path + ' returned ' + res.status);
    return res.json();
  }

  await start();
  const count = async (table) => (await db.query('SELECT COUNT(*) AS n FROM ' + table))[0][0].n;
  assert.equal(await count('Properties'), VILLAS_DATA.length);
  for (const table of ['Users', 'UserRoles', 'Guests', 'Reservations', 'Reviews', 'Alerts', 'HousekeepingTasks']) {
    assert.equal(await count(table), 0, table);
  }
  for (const villa of VILLAS_DATA) {
    const [[row]] = await db.query('SELECT slug, nightly_rate_gbp FROM Properties WHERE id = ?', [villa.id.toUpperCase()]);
    assert.equal(row.slug, villa.slug);
    assert.equal(row.nightly_rate_gbp, villa.nightlyRateGbp);
    assert.deepEqual((await api('/public/availability?property_id=' + villa.id, 200)).booked, []);
  }
  const account = {
    firstName: 'Guest', lastName: 'Test', email: 'guest@example.invalid',
    mobile: '07000000000', password: randomBytes(20).toString('hex'),
  };
  await db.query("INSERT INTO Guests (id, full_name, email) VALUES ('other','Other','other@example.invalid')");
  await api('/auth/register', 409, { ...account, email: 'other@example.invalid' });
  const { token, user } = await api('/auth/register', 201, account);
  await api('/auth/forgot-password', 404, { email: account.email });
  await api('/auth/reset-password', 404, {});
  await api('/auth/me', 409, { email: 'other@example.invalid', current_password: account.password }, token, 'PATCH');
  await api('/guest/membership/checkout', 404, {}, token);
  await api('/super/dashboard', 403, undefined, token);
  await api('/ops/dashboard', 403, undefined, token);
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const booking = { property_id: VILLAS_DATA[0].id, check_in: day(10), check_out: day(13), guests_count: 2 };
  await api('/guest/bookings', 400, { ...booking, check_in: '2000-02-31' }, token);
  await db.query('UPDATE Properties SET is_published=0');
  await api('/guest/bookings', 409, booking, token);
  await db.query('UPDATE Properties SET is_published=1');
  const attempts = await Promise.all([1, 2].map(() => fetch(base + '/guest/bookings', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(booking),
  })));
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await count('Reservations'), 1);
  await db.query("UPDATE Reservations SET status='Checked-Out'");
  await api('/guest/reviews', 201, { property_id: booking.property_id, rating: 5, body: 'Test review' }, token);
  const reviewUrl = '/public/reviews?property_id=' + booking.property_id;
  const publicReview = (await api(reviewUrl, 200)).reviews[0];
  assert.equal(publicReview.is_own, false);
  assert.equal('guest_email' in publicReview || 'guest_id' in publicReview, false);
  assert.equal((await api(reviewUrl, 200, undefined, token)).reviews[0].is_own, true);
  await api('/auth/me', 200, { email: 'renamed@example.invalid', current_password: account.password }, token, 'PATCH');
  assert.equal((await api('/guest/bookings', 200, undefined, token)).bookings.length, 1);
  const [[{ guest_id }]] = await db.query('SELECT guest_id FROM Reservations');
  const firstVilla = VILLAS_DATA[0].id.toUpperCase();
  const secondVilla = VILLAS_DATA[1].id.toUpperCase();
  await db.query("INSERT INTO UserRoles (user_id, role_id) VALUES (?, 'role-ops-mgr')", [user.id]);
  await db.query("INSERT INTO UserVillaAssignments (user_id, villa_id) VALUES (?, ?)", [user.id, firstVilla]);
  await api('/ops/guests/' + guest_id, 403, { email: 'changed@example.invalid' }, token, 'PATCH');
  await api('/ops/guests/' + guest_id, 403, undefined, token, 'DELETE');
  await db.query('UPDATE UserVillaAssignments SET villa_id=? WHERE user_id=?', [secondVilla, user.id]);
  await api('/ops/guests/' + guest_id, 403, { full_name: 'Changed' }, token, 'PATCH');
  await db.query('DELETE FROM UserRoles WHERE user_id=?', [user.id]);
  await db.query("INSERT INTO UserRoles (user_id, role_id) VALUES (?, 'role-super-admin')", [user.id]);
  await api('/super/dashboard', 200, undefined, token);
  await api('/ops/dashboard', 200, undefined, token);
  await api('/auth/logout', 200, {}, token);
  await stop();
  await start();
  await api('/auth/me', 401, undefined, token);
  assert.equal(await count('Users'), 1);
  assert.equal(await count('Reservations'), 1);
  assert.equal(await count('UserRoles'), 1);
  assert.equal(await count('Guests'), 2);
});
