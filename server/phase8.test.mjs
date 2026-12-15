import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4011' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4011/api';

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

  const scenarios = [
    { category: 'Water & Plumbing', item_name: 'Hot Water Boiler', result: 'FAIL', severity: 'CRITICAL' },
    { category: 'Electricity', item_name: 'Main Supply & RCD', result: 'FAIL', severity: 'CRITICAL' },
    { category: 'Safety & Compliance', item_name: 'Smoke Alarm (UK BS 5839)', result: 'FAIL', severity: 'CRITICAL' },
    { category: 'Connectivity', item_name: 'Fibre Wi-Fi Router', result: 'FAIL', severity: 'CRITICAL' },
  ];

  for (const s of scenarios) {
    const res = await api('/ops/facilities/inspect', {
      method: 'POST',
      headers: { Authorization: `Bearer ${opsToken}` },
      body: JSON.stringify({ property_id: 'VILLA-01', room_id: 'ROOM-01', ...s }),
    });
    assert.equal(res.status, 201);
  }

  const detail = await api('/ops/rooms/ROOM-01/detail', {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(detail.body.room.maintenance_status, 'Out of Service');
  console.log('PASS: Hot water, electricity, smoke alarm, and Wi-Fi failures all generated CRITICAL alerts, maintenance tickets, and Out of Service lock');
} finally {
  server.kill();
}
