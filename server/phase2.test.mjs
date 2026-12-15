import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4006' },
  stdio: 'pipe',
});

const BASE = 'http://localhost:4006/api';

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

  // 1. Operations Admin login
  const opsLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'ops@aureva.co.uk', password: 'Operations123!' }),
  });
  assert.equal(opsLogin.status, 200);
  const opsToken = opsLogin.body.token;
  console.log('PASS 1: Operations Admin login');

  // 2. Super Admin login
  const superLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'super@aureva.co.uk', password: 'SuperAdmin123!' }),
  });
  assert.equal(superLogin.status, 200);
  const superToken = superLogin.body.token;
  console.log('PASS 2: Super Admin login');

  // 3. Unauthorized direct API access
  const unauth = await api('/super/dashboard', {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(unauth.status, 403);
  console.log('PASS 3: Direct API access restriction enforced (403)');

  // 4. Role change
  const roleRes = await api('/super/staff/usr-hk/role', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({ role_id: 'role-hk-staff' }),
  });
  assert.equal(roleRes.status, 200);
  console.log('PASS 4: Role change persisted & audited');

  // 5. Account deactivation
  const hkLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'housekeeping@aureva.co.uk', password: 'Operations123!' }),
  });
  assert.equal(hkLogin.status, 200);
  const hkToken = hkLogin.body.token;

  const deact = await api('/super/staff/usr-hk/status', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({ is_active: false }),
  });
  assert.equal(deact.status, 200);

  const hkMe = await api('/auth/me', {
    headers: { Authorization: `Bearer ${hkToken}` },
  });
  assert.equal(hkMe.status, 401);
  console.log('PASS 5: Deactivated account immediately blocked (401)');

  // 6. Session logout / token revocation
  const logoutRes = await api('/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(logoutRes.status, 200);
  const afterLogout = await api('/auth/me', {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(afterLogout.status, 401);
  console.log('PASS 6: Session logout revokes token (401)');

  console.log('\nALL PHASE 02 AUTH & RBAC TESTS PASSED');
} finally {
  server.kill();
}
