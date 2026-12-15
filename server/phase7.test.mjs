import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4010' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4010/api';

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

  const superToken = (
    await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'super@aureva.co.uk', password: 'SuperAdmin123!' }),
    })
  ).body.token;

  const opsToken = (
    await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'ops@aureva.co.uk', password: 'Operations123!' }),
    })
  ).body.token;

  // 1. Create reservation & trigger Checked-Out
  // Far-future, per-run-unique window so demo bookings (or earlier runs of
  // this test, whose reservations persist) can never overlap.
  const offsetDays = 300 + (Math.floor(Date.now() / 1000) % 500);
  const checkIn = new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
  const checkOut = new Date(Date.now() + (offsetDays + 3) * 86400000).toISOString().slice(0, 10);
  const resCreate = await api('/super/reservations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({
      property_id: 'VILLA-01',
      guest_name: 'Phase7 Guest',
      guest_email: `phase7-${Date.now()}@example.com`,
      check_in: checkIn,
      check_out: checkOut,
      guests_count: 4,
      total_gbp: 8550,
    }),
  });
  assert.equal(resCreate.status, 201);

  const checkout = await api(`/super/reservations/${resCreate.body.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({ status: 'Checked-Out' }),
  });
  assert.equal(checkout.status, 200);

  const hkList = await api('/ops/housekeeping', { headers: { Authorization: `Bearer ${opsToken}` } });
  // Checkout creates a work pack due 1h after checkout; pick this stay's turnover task.
  const task = (hkList.body.tasks || []).find(
    (t) =>
      t.property_id === 'VILLA-01' &&
      String(t.due_date || '').startsWith(checkOut) &&
      /turnover/i.test(t.task_type)
  );
  assert.ok(task, 'expected a turnover task due on checkout day');
  assert.ok(task.task_type === 'Checkout Turnover' || /turnover/i.test(task.task_type));
  console.log(`PASS 1: Checkout generated housekeeping task (${task.id})`);

  // 2. Attempt Room Ready without checklist -> 400
  const blocked = await api(`/ops/housekeeping/${task.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ status: 'Room Ready' }),
  });
  assert.equal(blocked.status, 400);
  console.log('PASS 2: Room Ready blocked until mandatory checklist is completed (400)');

  // 3. Complete checklist & mark Room Ready -> 200
  const ready = await api(`/ops/housekeeping/${task.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ checklist_completed: true, status: 'Room Ready' }),
  });
  assert.equal(ready.status, 200);
  console.log('PASS 3: Checklist completed and room marked Room Ready');
} finally {
  server.kill();
}
