import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4014' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4014/api';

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

  // 1. Detection & Alert
  const dash = await api('/ops/dashboard', { headers: { Authorization: `Bearer ${opsToken}` } });
  assert.ok(dash.body.kpis.unresolvedAlerts >= 1);

  // 2. Task Assignment
  const task = await api('/ops/tasks', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      property_id: 'VILLA-01',
      room_id: 'ROOM-01',
      category: 'Inventory Replenishment',
      description: 'Replenish 2 bath towels in Room 01',
      priority: 'URGENT',
      assigned_to: 'usr-inv',
    }),
  });
  assert.equal(task.status, 201);

  // 3. Communication
  const msg = await api('/ops/conversations/CONV-VILLA01/messages', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ body: 'Two towels are available in central storage. Arranging transfer now.' }),
  });
  assert.equal(msg.status, 201);

  // 4. Action (Atomic Transfer) & Closure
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
  if (tx.status === 409) {
    // Earlier runs may have drained the warehouse (persistent DB): restock it
    // from Room 01, then retry the forward transfer.
    const restock = await api('/ops/inventory/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${opsToken}` },
      body: JSON.stringify({
        itemId: 'ITEM-TOWEL-BATH',
        fromLocationId: 'LOC-VILLA01-R1',
        toLocationId: 'LOC-WAREHOUSE',
        quantity: 2,
      }),
    });
    assert.equal(restock.status, 200, 'restock transfer should succeed');
    const retry = await api('/ops/inventory/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${opsToken}` },
      body: JSON.stringify({
        itemId: 'ITEM-TOWEL-BATH',
        fromLocationId: 'LOC-WAREHOUSE',
        toLocationId: 'LOC-VILLA01-R1',
        quantity: 2,
      }),
    });
    assert.equal(retry.status, 200);
  } else {
    assert.equal(tx.status, 200);
  }

  const closeTask = await api(`/ops/tasks/${task.body.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ status: 'Completed' }),
  });
  assert.equal(closeTask.status, 200);

  console.log('PASS: Full lifecycle verified (Detection -> Alert -> Assignment -> Comms -> Transfer -> Closure)');
} finally {
  server.kill();
}
