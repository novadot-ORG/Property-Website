import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4012' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4012/api';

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

  const reservation_id = `RES-P9-${Date.now()}`;

  // Pre-arrival
  const pre = await api('/ops/inspections', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      reservation_id,
      property_id: 'VILLA-01',
      stage: 'pre_arrival',
      items: [
        { item: 'Bath Towels', qty: 5, condition: 'Clean' },
        { item: 'Dining Chairs', qty: 8, condition: 'Intact' },
        { item: 'Wine Glasses', qty: 12, condition: 'Intact' },
        { item: 'Refrigerator', qty: 1, condition: 'Working' },
        { item: 'Living Room Sofa', qty: 1, condition: 'Clean' },
      ],
    }),
  });
  assert.equal(pre.status, 201);

  // Post-departure
  const post = await api('/ops/inspections', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      reservation_id,
      property_id: 'VILLA-01',
      stage: 'post_departure',
      items: [
        { item: 'Bath Towels', qty: 3, condition: 'Used' },
        { item: 'Dining Chairs', qty: 8, condition: '1 Damaged' },
        { item: 'Wine Glasses', qty: 10, condition: 'Intact' },
        { item: 'Refrigerator', qty: 1, condition: 'Faulty' },
        { item: 'Living Room Sofa', qty: 1, condition: 'Stained' },
      ],
    }),
  });
  assert.equal(post.status, 201);

  // Compare
  const cmp = await api(`/ops/inspections/compare/${reservation_id}`, {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(cmp.status, 200);
  const byItem = Object.fromEntries(cmp.body.comparisons.map((c) => [c.item, c]));
  assert.equal(byItem['Bath Towels'].qty_diff, -2);
  assert.equal(byItem['Dining Chairs'].after_condition, '1 Damaged');
  assert.equal(byItem['Wine Glasses'].qty_diff, -2);
  assert.equal(byItem['Refrigerator'].after_condition, 'Faulty');
  assert.equal(byItem['Living Room Sofa'].after_condition, 'Stained');
  console.log('PASS: All 5 Before/After inspection comparisons verified');

  // Guest Readiness Gate blocked when CRITICAL issues exist
  const gate = await api('/ops/inspections/ready-gate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ property_id: 'VILLA-01' }),
  });
  assert.equal(gate.status, 409);
  console.log('PASS: Guest Readiness Gate blocked while CRITICAL issues remain (409)');
} finally {
  server.kill();
}
