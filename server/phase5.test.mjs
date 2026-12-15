import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4008' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4008/api';

async function api(pathUrl, options = {}) {
  const res = await fetch(`${BASE}${pathUrl}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function waitForHealth() {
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

  const opsLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'ops@aureva.co.uk', password: 'Operations123!' }),
  });
  const token = opsLogin.body.token;

  const before = await api('/ops/laundry/summary', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(before.status, 200);

  // Add 10 dirty towels
  const dirtyRes = await api('/ops/laundry', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      property_id: 'VILLA-01',
      item_id: 'ITEM-TOWEL-BATH',
      quantity: 10,
      stage: 'Dirty',
    }),
  });
  assert.equal(dirtyRes.status, 201);

  const afterDirty = await api('/ops/laundry/summary', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(afterDirty.body.cleanUsable, before.body.cleanUsable, 'Dirty linen must never count as clean usable stock');
  assert.equal(afterDirty.body.dirty, before.body.dirty + 10);
  console.log('PASS 1: Dirty linen excluded from clean usable stock');

  // Add 2 damaged towels -> auto-alert
  const dmgRes = await api('/ops/laundry', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      property_id: 'VILLA-01',
      item_id: 'ITEM-TOWEL-BATH',
      quantity: 2,
      stage: 'Damaged',
    }),
  });
  assert.equal(dmgRes.status, 201);

  const alerts = await api('/ops/alerts', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.ok(alerts.body.alerts.some((a) => a.category === 'Laundry & Linen' && a.status === 'Open'));
  console.log('PASS 2: Damaged linen auto-generated operational alert');

  console.log('\nALL PHASE 05 LAUNDRY & LINEN TESTS PASSED');
} finally {
  server.kill();
}
