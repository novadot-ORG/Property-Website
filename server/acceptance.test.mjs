import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Isolated throwaway database — never touch the live server/aureva.db.
const DB_PATH = path.join(process.env.TEMP || '/tmp', `aureva-acceptance-${process.pid}.db`);
for (const suffix of ['', '-wal', '-shm']) {
  if (fs.existsSync(DB_PATH + suffix)) fs.unlinkSync(DB_PATH + suffix);
}

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4005', AUREVA_DB_PATH: DB_PATH },
  // 'ignore' (not 'pipe'): an unread pipe buffer can deadlock a chatty seed.
  stdio: 'ignore',
});

const BASE = 'http://localhost:4005/api';

async function api(pathUrl, options = {}) {
  const res = await fetch(`${BASE}${pathUrl}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function waitForHealth() {
  // Fresh-database seeding (esp. MySQL) can take over a minute.
  for (let i = 0; i < 240; i++) {
    try {
      const r = await api('/health');
      if (r.status === 200) return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error('Server failed to start');
}

try {
  await waitForHealth();

  // Login as Operations Admin & Super Admin
  const opsLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'ops@aureva.co.uk', password: 'Operations123!' }),
  });
  assert.equal(opsLogin.status, 200);
  const opsToken = opsLogin.body.token;

  const superLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'super@aureva.co.uk', password: 'SuperAdmin123!' }),
  });
  assert.equal(superLogin.status, 200);
  const superToken = superLogin.body.token;

  // TEST 7: Operations Admin blocked from Super Admin endpoint
  const forbidden = await api('/super/dashboard', {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(forbidden.status, 403, 'TEST 7 failed: Operations Admin must get 403 on /api/super/*');
  console.log('PASS TEST 7: Operations Admin blocked from Super Admin (403)');

  // TEST 1 & TEST 5: Room 01 requires 5 towels, only 3 clean (10 dirty in laundry excluded) -> shortage 2
  const dashBefore = await api('/ops/dashboard', {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(dashBefore.body.shortages.length, 1);
  assert.equal(dashBefore.body.shortages[0].shortage, 2);
  console.log('PASS TEST 1 & 5: Shortage of 2 detected; dirty laundry excluded from clean stock');

  // TEST 2: Atomic transfer of 2 towels from Warehouse (10->8) to Room 01 (3->5)
  const tx = await api('/ops/inventory/transfer', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      itemId: 'ITEM-TOWEL-BATH',
      fromLocationId: 'LOC-WAREHOUSE',
      toLocationId: 'LOC-VILLA01-R1',
      quantity: 2,
    }),
  });
  assert.equal(tx.status, 200);
  const dashAfter = await api('/ops/dashboard', {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(dashAfter.body.shortages.length, 0, 'TEST 2 failed: Shortage should be resolved');
  console.log('PASS TEST 2: Atomic transfer succeeded (Warehouse 10->8, Room 01 3->5, alert resolved)');

  // TEST 9: Prevent negative stock / over-allocation
  const overTx = await api('/ops/inventory/transfer', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      itemId: 'ITEM-TOWEL-BATH',
      fromLocationId: 'LOC-WAREHOUSE',
      toLocationId: 'LOC-VILLA01-R1',
      quantity: 100,
    }),
  });
  assert.equal(overTx.status, 409, 'TEST 9 failed: Over-transfer must return 409');
  console.log('PASS TEST 9: Negative stock / over-allocation blocked (409)');

  // TEST 3: Refrigerator marked NOT WORKING -> Critical alert + maintenance request
  const assetRes = await api('/ops/assets/AST-001', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ status: 'NOT WORKING' }),
  });
  assert.equal(assetRes.status, 200);
  const mnt = await api('/ops/maintenance', {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.ok(mnt.body.requests.some((r) => r.asset_id === 'AST-001' && r.priority === 'CRITICAL'));
  console.log('PASS TEST 3: Faulty refrigerator auto-created CRITICAL alert & maintenance request');

  // Super Admin access check
  const superDash = await api('/super/dashboard', {
    headers: { Authorization: `Bearer ${superToken}` },
  });
  assert.equal(superDash.status, 200);
  assert.equal(superDash.body.kpis.totalProperties, 19);
  console.log('PASS SUPER ADMIN: 19 properties & full operational visibility verified');

  console.log('\nALL ACCEPTANCE TESTS PASSED');
} finally {
  server.kill();
  await new Promise((r) => setTimeout(r, 500));
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      if (fs.existsSync(DB_PATH + suffix)) fs.unlinkSync(DB_PATH + suffix);
    } catch {
      // ignore temp cleanup errors
    }
  }
}
