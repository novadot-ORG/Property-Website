import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4007' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4007/api';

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

  const superLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'super@aureva.co.uk', password: 'SuperAdmin123!' }),
  });
  const superToken = superLogin.body.token;

  const opsLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'ops@aureva.co.uk', password: 'Operations123!' }),
  });
  const opsToken = opsLogin.body.token;

  // 1. Operations Admin cannot create Super Admin property
  const blockedProp = await api('/super/properties', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ name: 'Test Manor', address: 'Bath', region: 'Somerset' }),
  });
  assert.equal(blockedProp.status, 403);
  console.log('PASS 1: Operations Admin blocked from creating property (403)');

  // 2. Super Admin creates test villa
  const propRes = await api('/super/properties', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({
      name: 'Cotswold Test Hall',
      address: 'Stow-on-the-Wold, Gloucestershire',
      region: 'Cotswolds',
      bedrooms: 5,
      max_guests: 10,
      nightly_rate_gbp: 2250,
    }),
  });
  assert.equal(propRes.status, 201);
  const propertyId = propRes.body.id;
  console.log(`PASS 2: Test villa created (${propertyId})`);

  // 2b. Assign the new villa to the ops account (login-based villa scoping):
  // ops tokens only see assigned villas, so room creation needs the assignment.
  const assign = await api('/super/users/usr-ops', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({ villa_ids: ['VILLA-01', propertyId] }),
  });
  assert.equal(assign.status, 200, 'Super Admin must be able to assign the test villa to ops');

  // 3. Create multiple room types
  const r1 = await api('/ops/rooms', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ property_id: propertyId, name: 'First Floor Master Suite', room_type: 'Master bedroom', max_occupancy: 2 }),
  });
  const r2 = await api('/ops/rooms', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ property_id: propertyId, name: 'Heated Garden Pool', room_type: 'Swimming pool', max_occupancy: 8 }),
  });
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  console.log('PASS 3: Multiple room types created');

  // 4. Edit room status
  const editRoom = await api(`/ops/rooms/${r1.body.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ cleaning_status: 'Inspection Pending' }),
  });
  assert.equal(editRoom.status, 200);
  console.log('PASS 4: Room status updated');

  // 5. Room Detail Dashboard
  const detail = await api(`/ops/rooms/${r1.body.id}/detail`, {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.room.cleaning_status, 'Inspection Pending');
  console.log('PASS 5: Room Detail Dashboard verified');

  console.log('\nALL PHASE 03 PROPERTY & ROOM TESTS PASSED');
} finally {
  server.kill();
}
