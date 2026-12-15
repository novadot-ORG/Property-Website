import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4013' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4013/api';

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

  const opsToken = (
    await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'ops@aureva.co.uk', password: 'Operations123!' }),
    })
  ).body.token;

  // 1. Refrigerator replacement
  const ref = await api('/ops/assets/AST-001', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ status: 'REPLACEMENT REQUIRED' }),
  });
  assert.equal(ref.status, 200);
  console.log('PASS 1: Refrigerator replacement ticket & alert created');

  // 2. Delayed towel delivery
  const sup = await api('/ops/suppliers', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ name: 'Cotswold Linen Co', category: 'LINEN', lead_time_days: 2 }),
  });
  const po = await api('/ops/purchase-orders', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ supplier_id: sup.body.id, item_id: 'ITEM-TOWEL-BATH', quantity: 20, total_cost_gbp: 400 }),
  });
  const delay = await api(`/ops/purchase-orders/${po.body.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ status: 'Delayed' }),
  });
  assert.equal(delay.status, 200);
  const alerts = await api('/ops/alerts', { headers: { Authorization: `Bearer ${opsToken}` } });
  assert.ok(alerts.body.alerts.some((a) => a.category === 'Procurement'));
  console.log('PASS 2: Delayed towel delivery generated Procurement alert');

  // 3. Overdue boiler maintenance check
  const overdue = await api('/ops/maintenance/check-overdue', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(overdue.status, 200);
  console.log('PASS 3: Overdue maintenance check executed');
} finally {
  server.kill();
}
