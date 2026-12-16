import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';

// Load .env for the direct-DB permission revoke/restore step (parent process
// is not started with --env-file).
try {
  for (const line of fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([^#=\s]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1].trim()] = m[2].trim();
  }
} catch { /* defaults in mysql.mjs apply */ }

const server = spawn('node', ['--env-file-if-exists=.env', 'server/index.mjs'], {
  env: { ...process.env, PORT: '4012' },
  stdio: 'ignore',
});

const BASE = 'http://localhost:4012/api';
const stamp = Date.now();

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

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function main() {
  await waitForHealth();

  const opsLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'ops1@aureva.co.uk', password: 'Operations123!' }),
  });
  assert.equal(opsLogin.status, 200, 'ops1 login');
  const opsToken = opsLogin.body.token;
  const opsUser = opsLogin.body.user;
  assert.ok(
    opsUser.permissions.some((p) => p.module === 'guests' && p.action === 'delete'),
    'ops user carries guests.delete permission'
  );

  const superLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'super@aureva.co.uk', password: 'SuperAdmin123!' }),
  });
  assert.equal(superLogin.status, 200, 'super login');
  const superToken = superLogin.body.token;

  const propsRes = await api('/ops/properties', { headers: auth(opsToken) });
  assert.equal(propsRes.status, 200);
  const villa01Rooms = propsRes.body.rooms.filter((r) => r.property_id === 'VILLA-01');
  assert.ok(villa01Rooms.length > 0, 'VILLA-01 rooms present');
  const roomId = villa01Rooms[0].id;

  const staffRes = await api('/ops/staff', { headers: auth(opsToken) });
  const assigneeId = staffRes.body.staff.find((s) => s.is_active === 1)?.id;

  // ---- Rooms: create -> edit -> delete-blocked-by-booking -> delete ----
  const roomCreate = await api('/ops/rooms', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({ property_id: 'VILLA-01', name: `Phase12 Room ${stamp}`, room_type: 'Test Room', max_occupancy: 2 }),
  });
  assert.equal(roomCreate.status, 201, `room create: ${JSON.stringify(roomCreate.body)}`);
  const tempRoomId = roomCreate.body.id;

  const roomPatch = await api(`/ops/rooms/${tempRoomId}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ name: `Phase12 Room Renamed ${stamp}`, max_occupancy: 3 }),
  });
  assert.equal(roomPatch.status, 200, 'room edit');

  const roomBooking = await api('/super/reservations', {
    method: 'POST',
    headers: auth(superToken),
    body: JSON.stringify({
      property_id: 'VILLA-01',
      guest_name: 'Phase12 Guest',
      guest_email: `phase12-room-${stamp}@aureva.demo`,
      check_in: '2031-04-10',
      check_out: '2031-04-12',
      guests_count: 2,
      total_gbp: 1000,
      source: 'Direct',
      room_id: tempRoomId,
    }),
  });
  assert.equal(roomBooking.status, 201, `room booking create: ${JSON.stringify(roomBooking.body)}`);

  // Deleting a room with a booking succeeds: the booking stays, unassigned.
  const roomDelete = await api(`/ops/rooms/${tempRoomId}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(roomDelete.status, 200, 'room delete with booking (booking unassigned)');

  const bookingsAfterRoomDelete = await api('/super/reservations', { headers: auth(superToken) });
  const survivingBooking = bookingsAfterRoomDelete.body.reservations.find((b) => b.id === roomBooking.body.id);
  assert.ok(survivingBooking, 'booking survives room delete');
  assert.equal(survivingBooking.room_id ?? null, null, 'booking room assignment cleared');

  const roomBookingDelete = await api(`/super/reservations/${roomBooking.body.id}`, {
    method: 'DELETE',
    headers: auth(superToken),
  });
  assert.equal(roomBookingDelete.status, 200, 'super booking delete');

  const roomDeleteAgain = await api(`/ops/rooms/${tempRoomId}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(roomDeleteAgain.status, 404, 'room delete again 404');
  console.log('PASS 1: Rooms create/edit/delete (booking unassigned on delete)');

  // ---- Guests: edit, validation, delete-blocked, permission gate ----
  const guestCreate = await api('/super/reservations', {
    method: 'POST',
    headers: auth(superToken),
    body: JSON.stringify({
      property_id: 'VILLA-01',
      guest_name: 'Phase12 Guest Two',
      guest_email: `phase12-guest-${stamp}@aureva.demo`,
      check_in: '2031-05-10',
      check_out: '2031-05-12',
      guests_count: 2,
      total_gbp: 1200,
      source: 'Direct',
    }),
  });
  assert.equal(guestCreate.status, 201, 'guest booking create');

  const guestsRes = await api('/ops/guests', { headers: auth(opsToken) });
  const guest = guestsRes.body.guests.find((g) => g.email === `phase12-guest-${stamp}@aureva.demo`);
  assert.ok(guest, 'phase12 guest listed for ops');

  const guestPatch = await api(`/ops/guests/${guest.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ phone: '+44 7000 000000', preferences: 'High floor, early arrival' }),
  });
  assert.equal(guestPatch.status, 200, 'guest edit');

  const guestBadEmail = await api(`/ops/guests/${guest.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ email: 'not-an-email' }),
  });
  assert.equal(guestBadEmail.status, 400, 'guest invalid email 400');

  // Permission gate: revoke guests.delete for the ops role directly in DB.
  const { getPool } = await import('./mysql.mjs');
  const pool = await getPool();
  const opsRoleId = opsUser.roles[0].id;
  let permRow;
  try {
    const [rows] = await pool.query("SELECT id FROM permissions WHERE module = 'guests' AND action = 'delete'");
    permRow = rows[0];
    assert.ok(permRow, 'guests.delete permission exists');
    await pool.query('DELETE FROM rolepermissions WHERE role_id = ? AND permission_id = ?', [opsRoleId, permRow.id]);

    const denied = await api(`/ops/guests/${guest.id}`, { method: 'DELETE', headers: auth(opsToken) });
    assert.equal(denied.status, 403, `permission-denied delete should be 403, got ${denied.status}`);
    assert.match(String(denied.body.error || ''), /permission/i);
  } finally {
    if (permRow) {
      await pool.query('INSERT IGNORE INTO rolepermissions (role_id, permission_id) VALUES (?, ?)', [opsRoleId, permRow.id]);
    }
    await pool.end().catch(() => {});
  }

  // Deleting the guest removes their bookings with the guest record.
  const guestDelete = await api(`/ops/guests/${guest.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(guestDelete.status, 200, 'guest delete with bookings (grant restored)');
  const bookingsAfterGuestDelete = await api('/super/reservations', { headers: auth(superToken) });
  assert.ok(
    !bookingsAfterGuestDelete.body.reservations.some((b) => b.id === guestCreate.body.id),
    'guest bookings removed with guest'
  );
  console.log('PASS 2: Guests edit/validation/cascade delete + permission gate');

  // ---- Housekeeping: create -> edit -> delete ----
  const hkCreate = await api('/ops/housekeeping', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({
      property_id: 'VILLA-01',
      room_id: roomId,
      task_type: `Phase12 Clean ${stamp}`,
      assigned_to: assigneeId || null,
      due_date: '2031-01-01',
    }),
  });
  assert.equal(hkCreate.status, 201, `housekeeping create: ${JSON.stringify(hkCreate.body)}`);

  const hkPatch = await api(`/ops/housekeeping/${hkCreate.body.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ task_type: `Phase12 Clean Edited ${stamp}`, due_date: '2031-01-02' }),
  });
  assert.equal(hkPatch.status, 200, 'housekeeping edit');

  const hkDelete = await api(`/ops/housekeeping/${hkCreate.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(hkDelete.status, 200, 'housekeeping delete');
  const hkDeleteAgain = await api(`/ops/housekeeping/${hkCreate.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(hkDeleteAgain.status, 404, 'housekeeping delete again 404');
  console.log('PASS 3: Housekeeping create/edit/delete');

  // ---- Maintenance: create -> edit -> delete ----
  const mntCreate = await api('/ops/maintenance', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({
      property_id: 'VILLA-01',
      room_id: roomId,
      title: `Phase12 fault ${stamp}`,
      category: 'General',
      description: 'Test fault',
      priority: 'HIGH',
      assigned_to: assigneeId || null,
      estimated_cost_gbp: 120,
      due_date: '2031-02-01',
    }),
  });
  assert.equal(mntCreate.status, 201, 'maintenance create');

  const mntPatch = await api(`/ops/maintenance/${mntCreate.body.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ title: `Phase12 fault edited ${stamp}`, priority: 'URGENT', estimated_cost_gbp: 250 }),
  });
  assert.equal(mntPatch.status, 200, 'maintenance edit');

  const mntDelete = await api(`/ops/maintenance/${mntCreate.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(mntDelete.status, 200, 'maintenance delete');
  console.log('PASS 4: Maintenance create/edit/delete');

  // ---- Laundry: create -> edit -> delete ----
  const lndCreate = await api('/ops/laundry', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({ property_id: 'VILLA-01', item_id: 'ITEM-TOWEL-BATH', quantity: 3, stage: 'Dirty' }),
  });
  assert.equal(lndCreate.status, 201, 'laundry create');

  const lndPatch = await api(`/ops/laundry/${lndCreate.body.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ quantity: 5, stage: 'Washing' }),
  });
  assert.equal(lndPatch.status, 200, 'laundry edit');

  const lndDelete = await api(`/ops/laundry/${lndCreate.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(lndDelete.status, 200, 'laundry delete');
  console.log('PASS 5: Laundry create/edit/delete');

  // ---- Assets: create -> edit -> delete ----
  const assetCreate = await api('/ops/assets', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({ property_id: 'VILLA-01', room_id: roomId, name: `Phase12 Asset ${stamp}`, brand: 'TestBrand', model: 'T1', serial_number: `SN-${stamp}`, status: 'WORKING' }),
  });
  assert.equal(assetCreate.status, 201, `asset create: ${JSON.stringify(assetCreate.body)}`);

  const assetPatch = await api(`/ops/assets/${assetCreate.body.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ name: `Phase12 Asset Edited ${stamp}`, serial_number: `SN2-${stamp}` }),
  });
  assert.equal(assetPatch.status, 200, 'asset edit');

  const assetDelete = await api(`/ops/assets/${assetCreate.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(assetDelete.status, 200, 'asset delete');
  console.log('PASS 6: Assets create/edit/delete');

  // ---- Suppliers + Purchase Orders: edit/delete + blocked deletes ----
  const supCreate = await api('/ops/suppliers', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({ name: `Phase12 Supplier ${stamp}`, contact_email: 'test@example.co.uk', category: 'General', lead_time_days: 3 }),
  });
  assert.equal(supCreate.status, 201, 'supplier create');
  const supplierId = supCreate.body.id;

  const supPatch = await api(`/ops/suppliers/${supplierId}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ name: `Phase12 Supplier Edited ${stamp}`, lead_time_days: 5 }),
  });
  assert.equal(supPatch.status, 200, 'supplier edit');

  const poCreate = await api('/ops/purchase-orders', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({ supplier_id: supplierId, item_id: 'ITEM-TOWEL-BATH', quantity: 4, total_cost_gbp: 80 }),
  });
  assert.equal(poCreate.status, 201, `PO create: ${JSON.stringify(poCreate.body)}`);

  const poPatch = await api(`/ops/purchase-orders/${poCreate.body.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ quantity: 6, total_cost_gbp: 120 }),
  });
  assert.equal(poPatch.status, 200, 'PO edit');

  // Deleting a supplier cascades its open (not delivered) purchase orders.
  const supDelete = await api(`/ops/suppliers/${supplierId}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(supDelete.status, 200, 'supplier delete cascades open PO');
  const posAfter = await api('/ops/purchase-orders', { headers: auth(opsToken) });
  assert.ok(!posAfter.body.purchaseOrders.some((p) => p.id === poCreate.body.id), 'open PO removed with supplier');

  // A delivered PO record itself can be deleted (stock already received stays).
  const sup2Create = await api('/ops/suppliers', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({ name: `Phase12 Supplier Two ${stamp}`, category: 'General', lead_time_days: 2 }),
  });
  assert.equal(sup2Create.status, 201, 'second supplier create');
  const po2Create = await api('/ops/purchase-orders', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({ supplier_id: sup2Create.body.id, item_id: 'ITEM-TOWEL-BATH', quantity: 2, total_cost_gbp: 40 }),
  });
  assert.equal(po2Create.status, 201, 'second PO create');
  const po2Delivered = await api(`/ops/purchase-orders/${po2Create.body.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ status: 'Delivered' }),
  });
  assert.equal(po2Delivered.status, 200, 'second PO delivered');
  const sup2DeleteBlocked = await api(`/ops/suppliers/${sup2Create.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(sup2DeleteBlocked.status, 409, 'supplier with delivered PO blocked');
  const po2Delete = await api(`/ops/purchase-orders/${po2Create.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(po2Delete.status, 200, 'delivered PO record delete');
  const sup2Delete = await api(`/ops/suppliers/${sup2Create.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(sup2Delete.status, 200, 'second supplier delete after PO removed');
  console.log('PASS 7: Suppliers + Purchase Orders edit/delete (cascade open POs, delivered-PO guard)');

  // ---- Alerts: damaged laundry -> ops edit/delete + super edit/delete ----
  const alertsBefore = await api('/ops/alerts', { headers: auth(opsToken) });
  const knownAlertIds = new Set(alertsBefore.body.alerts.map((a) => a.id));

  const dmg = await api('/ops/laundry', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({ property_id: 'VILLA-01', item_id: 'ITEM-TOWEL-BATH', quantity: 1, stage: 'Damaged' }),
  });
  assert.equal(dmg.status, 201, 'damaged laundry create');

  const alertsAfter = await api('/ops/alerts', { headers: auth(opsToken) });
  const newAlert = alertsAfter.body.alerts.find((a) => !knownAlertIds.has(a.id));
  assert.ok(newAlert, 'damaged laundry raised an alert');

  const alertPatch = await api(`/ops/alerts/${newAlert.id}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ status: 'In Progress', priority: 'CRITICAL' }),
  });
  assert.equal(alertPatch.status, 200, 'ops alert edit');

  const alertSuperPatch = await api(`/super/alerts/${newAlert.id}`, {
    method: 'PATCH',
    headers: auth(superToken),
    body: JSON.stringify({ status: 'Acknowledged' }),
  });
  assert.equal(alertSuperPatch.status, 200, 'super alert edit');

  const alertDelete = await api(`/ops/alerts/${newAlert.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(alertDelete.status, 200, 'ops alert delete');
  const alertCleanupLaundry = await api(`/ops/laundry/${dmg.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(alertCleanupLaundry.status, 200, 'damaged laundry cleanup');
  console.log('PASS 8: Alerts ops + super edit/delete');

  // ---- Cross-villa: ops1 cannot act outside its assigned villas ----
  const assignedIds = new Set((opsUser.assignedVillas ?? []).map((v) => v.id));
  const unassignedVilla =
    ['VILLA-03', 'VILLA-04', 'VILLA-05', 'VILLA-06', 'VILLA-07', 'VILLA-08', 'VILLA-09'].find((id) => !assignedIds.has(id)) ??
    'VILLA-99';
  const crossVilla = await api(`/ops/rooms/${roomId}?property_id=${unassignedVilla}`, {
    method: 'PATCH',
    headers: auth(opsToken),
    body: JSON.stringify({ name: 'Cross villa edit attempt' }),
  });
  assert.equal(crossVilla.status, 403, `cross-villa room edit blocked (unassigned=${unassignedVilla})`);
  console.log('PASS 9: Cross-villa ops edit blocked (403)');

  // ---- Super: properties create/edit/delete + blocked delete ----
  const propCreate = await api('/super/properties', {
    method: 'POST',
    headers: auth(superToken),
    body: JSON.stringify({
      name: `Phase12 Villa ${stamp}`,
      address: '1 Test Lane',
      region: 'Test Region',
      property_type: 'Country Estate',
      bedrooms: 3,
      max_guests: 6,
      nightly_rate_gbp: 1500,
    }),
  });
  assert.equal(propCreate.status, 201, `property create: ${JSON.stringify(propCreate.body)}`);
  const propId = propCreate.body.id;

  const propPatch = await api(`/super/properties/${propId}`, {
    method: 'PATCH',
    headers: auth(superToken),
    body: JSON.stringify({ name: `Phase12 Villa Edited ${stamp}`, region: 'Test Region 2', nightly_rate_gbp: 1750, status: 'Blocked', is_published: false }),
  });
  assert.equal(propPatch.status, 200, 'property full edit');

  const propDelete = await api(`/super/properties/${propId}`, { method: 'DELETE', headers: auth(superToken) });
  assert.equal(propDelete.status, 200, `property delete: ${JSON.stringify(propDelete.body)}`);

  // Deleting a villa with bookings cascades its operational records.
  const villa2Create = await api('/super/properties', {
    method: 'POST',
    headers: auth(superToken),
    body: JSON.stringify({
      name: `Phase12 Villa Two ${stamp}`,
      address: '2 Test Lane',
      region: 'Test Region',
      bedrooms: 2,
      max_guests: 4,
      nightly_rate_gbp: 900,
    }),
  });
  assert.equal(villa2Create.status, 201, 'second temp villa create');
  const villa2Booking = await api('/super/reservations', {
    method: 'POST',
    headers: auth(superToken),
    body: JSON.stringify({
      property_id: villa2Create.body.id,
      guest_name: 'Phase12 Villa Guest',
      guest_email: `phase12-villa-${stamp}@aureva.demo`,
      check_in: '2031-06-10',
      check_out: '2031-06-12',
      guests_count: 2,
      total_gbp: 1800,
      source: 'Direct',
    }),
  });
  assert.equal(villa2Booking.status, 201, 'booking on temp villa');
  const villa2Delete = await api(`/super/properties/${villa2Create.body.id}`, { method: 'DELETE', headers: auth(superToken) });
  assert.equal(villa2Delete.status, 200, `villa with booking delete cascades: ${JSON.stringify(villa2Delete.body)}`);
  const villa2Gone = await api(`/super/properties/${villa2Create.body.id}`, { headers: auth(superToken) });
  assert.equal(villa2Gone.status, 404, 'temp villa gone after delete');
  console.log('PASS 10: Super properties create/edit/delete (cascade with bookings)');

  // ---- Super: CMS delete ----
  const slug = `phase12-cms-${stamp}`;
  const cmsSave = await api('/super/cms', {
    method: 'POST',
    headers: auth(superToken),
    body: JSON.stringify({ slug, title: 'Phase12 Page', content_json: { sections: [] }, status: 'draft' }),
  });
  assert.equal(cmsSave.status, 200, 'cms save');
  const cmsList = await api('/super/cms', { headers: auth(superToken) });
  const cmsPage = cmsList.body.pages.find((p) => p.slug === slug);
  assert.ok(cmsPage, 'cms page listed');
  const cmsDelete = await api(`/super/cms/${cmsPage.id}`, { method: 'DELETE', headers: auth(superToken) });
  assert.equal(cmsDelete.status, 200, 'cms delete');
  const cmsDeleteAgain = await api(`/super/cms/${cmsPage.id}`, { method: 'DELETE', headers: auth(superToken) });
  assert.equal(cmsDeleteAgain.status, 404, 'cms delete again 404');
  console.log('PASS 11: Super CMS delete');

  // ---- Super: deleting a Maintenance user with open work unassigns + succeeds ----
  const rolesRes = await api('/super/roles', { headers: auth(superToken) });
  const maintRole = rolesRes.body.roles.find((r) => /maintenance/i.test(r.name));
  assert.ok(maintRole, 'maintenance role exists');
  const tempMaintEmail = `phase12-maint-${stamp}@aureva.co.uk`;
  const tempMaint = await api('/super/users', {
    method: 'POST',
    headers: auth(superToken),
    body: JSON.stringify({
      full_name: 'Phase12 Maint Temp',
      email: tempMaintEmail,
      password: 'TestPass123!',
      department: 'Maintenance',
      role_id: maintRole.id,
      villa_id: 'VILLA-02',
    }),
  });
  assert.equal(tempMaint.status, 201, `temp maintenance user create: ${JSON.stringify(tempMaint.body)}`);
  const tempMaintId = tempMaint.body.id;

  const tempMaintJob = await api('/ops/maintenance?property_id=VILLA-02', {
    method: 'POST',
    headers: auth(opsToken),
    body: JSON.stringify({
      property_id: 'VILLA-02',
      title: `Phase12 temp fault ${stamp}`,
      category: 'General',
      priority: 'HIGH',
      assigned_to: tempMaintId,
      estimated_cost_gbp: 10,
    }),
  });
  assert.equal(tempMaintJob.status, 201, 'maintenance assigned to temp user');

  const tempMaintDelete = await api(`/super/users/${tempMaintId}`, { method: 'DELETE', headers: auth(superToken) });
  assert.equal(tempMaintDelete.status, 200, `delete maintenance user with open work: ${JSON.stringify(tempMaintDelete.body)}`);

  const maintList = await api('/ops/maintenance?property_id=VILLA-02', { headers: auth(opsToken) });
  const orphanJob = maintList.body.requests.find((r) => r.id === tempMaintJob.body.id);
  assert.ok(orphanJob, 'maintenance request survived user delete');
  assert.equal(orphanJob.assigned_to ?? null, null, 'maintenance request unassigned after user delete');

  const orphanCleanup = await api(`/ops/maintenance/${tempMaintJob.body.id}`, { method: 'DELETE', headers: auth(opsToken) });
  assert.equal(orphanCleanup.status, 200, 'cleanup temp maintenance request');
  console.log('PASS 12: Super delete Maintenance user with open work (unassigned, work preserved)');

  // ---- Own profile: mobile set/clear + email change with password guard ----
  const meBefore = await api('/auth/me', { headers: auth(superToken) });
  assert.equal(meBefore.status, 200, 'super me');
  const origProfile = {
    full_name: meBefore.body.user.full_name,
    email: meBefore.body.user.email,
    mobile: meBefore.body.user.mobile ?? '',
    department: meBefore.body.user.department ?? '',
  };
  try {
    const setMobile = await api('/auth/me', {
      method: 'PATCH',
      headers: auth(superToken),
      body: JSON.stringify({ mobile: '+44 7700 900199' }),
    });
    assert.equal(setMobile.status, 200, 'profile mobile set');
    assert.equal(setMobile.body.user.mobile, '+44 7700 900199');

    const clearMobile = await api('/auth/me', {
      method: 'PATCH',
      headers: auth(superToken),
      body: JSON.stringify({ mobile: '' }),
    });
    assert.equal(clearMobile.status, 200, 'profile mobile clear');
    assert.equal(clearMobile.body.user.mobile ?? null, null, 'mobile cleared to null');

    const emailNoPw = await api('/auth/me', {
      method: 'PATCH',
      headers: auth(superToken),
      body: JSON.stringify({ email: `phase12-super-${stamp}@aureva.co.uk` }),
    });
    assert.equal(emailNoPw.status, 400, 'email change without password blocked');

    const emailChange = await api('/auth/me', {
      method: 'PATCH',
      headers: auth(superToken),
      body: JSON.stringify({ email: `phase12-super-${stamp}@aureva.co.uk`, current_password: 'SuperAdmin123!' }),
    });
    assert.equal(emailChange.status, 200, `email change with password: ${JSON.stringify(emailChange.body)}`);

    const emailDup = await api('/auth/me', {
      method: 'PATCH',
      headers: auth(superToken),
      body: JSON.stringify({ email: 'ops@aureva.co.uk', current_password: 'SuperAdmin123!' }),
    });
    assert.equal(emailDup.status, 409, 'duplicate email blocked');
  } finally {
    const restoreProfile = await api('/auth/me', {
      method: 'PATCH',
      headers: auth(superToken),
      body: JSON.stringify({ ...origProfile, current_password: 'SuperAdmin123!' }),
    });
    assert.equal(restoreProfile.status, 200, 'super profile restored');
  }
  console.log('PASS 13: Own profile mobile set/clear + guarded email change');

  console.log('\nALL PHASE 12 EDIT/DELETE + PERMISSION TESTS PASSED');
}

try {
  await main();
} finally {
  server.kill();
}
