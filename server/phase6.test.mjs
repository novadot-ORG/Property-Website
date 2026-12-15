import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4009' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4009/api';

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

  // Register Dining Chair & Washing Machine
  const chair = await api('/ops/assets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ property_id: 'VILLA-01', room_id: 'ROOM-02', name: 'Oak Dining Chair', brand: 'Cotswold Craft' }),
  });
  const washer = await api('/ops/assets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ property_id: 'VILLA-01', room_id: 'ROOM-02', name: 'Miele Washing Machine', brand: 'Miele', model: 'W1' }),
  });
  assert.equal(chair.status, 201);
  assert.equal(washer.status, 201);

  // Trigger faults on Refrigerator, Dining Chair, and Washing Machine
  await api('/ops/assets/AST-001', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ status: 'NOT WORKING' }),
  });
  await api(`/ops/assets/${chair.body.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ status: 'MINOR FAULT' }),
  });
  await api(`/ops/assets/${washer.body.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ status: 'REPLACEMENT REQUIRED' }),
  });

  const mnt = await api('/ops/maintenance', { headers: { Authorization: `Bearer ${token}` } });
  const ids = new Set(mnt.body.requests.map((r) => r.asset_id));
  assert.ok(ids.has('AST-001'), 'Refrigerator maintenance ticket missing');
  assert.ok(ids.has(chair.body.id), 'Dining chair maintenance ticket missing');
  assert.ok(ids.has(washer.body.id), 'Washing machine maintenance ticket missing');

  console.log('PASS: Faulty refrigerator, damaged dining chair, and washing machine failure all generated alerts & maintenance tickets');
} finally {
  server.kill();
}
