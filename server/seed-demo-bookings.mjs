// AUREVA realistic demo booking environment — 18 villas x 1 unique guest +
// 1 independent booking each (Confirmed / pending-payment / partially-paid /
// Checked-In / Checked-Out / Cancelled, 3 villas per scenario), with room
// allocation, operational tasks and a full audit trail per booking.
//
// Clearly fictional demo data: guests use @aureva.demo emails, booking IDs
// are RES-DEMO-01..18 and audit IDs AUD-DEMO-*. The script is idempotent —
// villas whose demo booking already exists are skipped — and it refuses to
// insert anything if a demo window would overlap a live reservation.
import { db, initDatabase, hashPassword, withTransaction } from './db.mjs';

await initDatabase();

const pad2 = (n) => String(n).padStart(2, '0');

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function shiftHours(dateStr, timeStr, hours) {
  const d = new Date(`${dateStr}T${timeStr}:00`);
  d.setHours(d.getHours() + hours);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const money = (n) => `£${Number(n).toLocaleString('en-GB')}`;

const villas = await db.prepare('SELECT * FROM Properties ORDER BY id').all();
if (villas.length < 18) throw new Error(`Expected at least 18 villas, found ${villas.length}`);

const GUESTS = [
  { name: 'Eleanor Hartley', phone: '+44 7700 900101', prefs: 'Ground-floor suite preferred', adults: 2, children: 0 },
  { name: 'James Whitfield', phone: '+44 7700 900102', prefs: 'Anniversary stay — champagne on arrival', adults: 3, children: 1 },
  { name: 'Priya Sharma', phone: '+44 7700 900103', prefs: 'Vegetarian welcome hamper', adults: 5, children: 1 },
  { name: 'Thomas Becker', phone: '+44 7700 900104', prefs: 'Early check-in requested', adults: 6, children: 2 },
  { name: 'Amara Okafor', phone: '+44 7700 900105', prefs: 'Cot and high chair requested', adults: 8, children: 2 },
  { name: 'Lucas Bennett', phone: '+44 7700 900106', prefs: 'Workspace with fast wifi needed', adults: 3, children: 1 },
  { name: 'Sofia Romano', phone: '+44 7700 900107', prefs: 'Italian sparkling wine on arrival', adults: 4, children: 2 },
  { name: 'Oliver Grant', phone: '+44 7700 900108', prefs: 'Travelling with a dog — secure yard check', adults: 6, children: 2 },
  { name: 'Henri Dubois', phone: '+44 7700 900109', prefs: 'French pastries in breakfast basket', adults: 2, children: 0 },
  { name: 'Grace Murphy', phone: '+44 7700 900110', prefs: 'Quiet room away from the road', adults: 3, children: 1 },
  { name: "Ryan O'Connor", phone: '+44 7700 900111', prefs: 'Boat trip booking assistance', adults: 5, children: 1 },
  { name: 'Isabella Rossi', phone: '+44 7700 900112', prefs: 'Gluten-free welcome hamper', adults: 6, children: 2 },
  { name: 'Edward Clarke', phone: '+44 7700 900113', prefs: 'Late checkout requested', adults: 8, children: 2 },
  { name: 'Naomi Feldman', phone: '+44 7700 900114', prefs: 'Wool-free bedding (allergy)', adults: 3, children: 1 },
  { name: 'Sebastian Wright', phone: '+44 7700 900115', prefs: 'Airport transfer on departure', adults: 4, children: 2 },
  { name: 'Clara Johansson', phone: '+44 7700 900116', prefs: 'Sauna session pre-booked', adults: 2, children: 0 },
  { name: 'Felix Wagner', phone: '+44 7700 900117', prefs: 'Crib and stair gate needed', adults: 3, children: 1 },
  { name: 'Zara Ahmed', phone: '+44 7700 900118', prefs: 'Halal welcome hamper', adults: 6, children: 2 },
];

const SCENARIOS = [
  ...Array(3).fill({ status: 'Confirmed', paidKind: 'full' }),
  ...Array(3).fill({ status: 'Confirmed', paidKind: 'none' }),
  ...Array(3).fill({ status: 'Confirmed', paidKind: 'partial' }),
  ...Array(3).fill({ status: 'Checked-In', paidKind: 'full' }),
  ...Array(3).fill({ status: 'Checked-Out', paidKind: 'full' }),
  ...Array(3).fill({ status: 'Cancelled', paidKind: 'none' }),
];

const DATES = [
  ['2027-01-08', '2027-01-11'], ['2027-01-22', '2027-01-26'], ['2027-02-05', '2027-02-09'],
  ['2027-02-12', '2027-02-15'], ['2027-02-19', '2027-02-23'], ['2027-02-26', '2027-03-02'],
  ['2027-03-05', '2027-03-08'], ['2027-03-12', '2027-03-16'], ['2027-03-19', '2027-03-23'],
  ['2026-12-12', '2026-12-17'], ['2026-12-13', '2026-12-18'], ['2026-12-14', '2026-12-19'],
  ['2026-11-20', '2026-11-24'], ['2026-11-27', '2026-12-01'], ['2026-12-04', '2026-12-08'],
  ['2027-01-15', '2027-01-18'], ['2026-12-20', '2026-12-23'], ['2026-10-09', '2026-10-12'],
];

const WELCOME_TASKS = [
  'Welcome hamper and arrival preparation',
  'Welcome hamper, flowers and arrival preparation',
  'Welcome hamper, local guidebook and arrival preparation',
];
const INHOUSE_SERVICE_TASKS = [
  'Private chef welcome dinner on arrival evening',
  'Sunset boat trip arrangement with harbour skipper',
  'In-residence spa treatments booked for two guests',
];

// ---- Overlap precheck: refuse to seed over any live booking ----
const conflicts = [];
for (const [idx, villa] of villas.slice(0, 18).entries()) {
  const resId = `RES-DEMO-${pad2(idx + 1)}`;
  if (await db.prepare('SELECT id FROM Reservations WHERE id = ?').get(resId)) continue;
  const [ci, co] = DATES[idx];
  const hit = await db
    .prepare(
      `SELECT id FROM Reservations
       WHERE property_id = ? AND status != 'Cancelled' AND check_in < ? AND check_out > ?`
    )
    .get(villa.id, co, ci);
  if (hit) conflicts.push(`${villa.id} demo ${ci}->${co} overlaps ${hit.id}`);
}
if (conflicts.length) {
  console.error('Demo seed aborted — overlaps:\n' + conflicts.join('\n'));
  process.exit(1);
}

const insertAudit = db.prepare(
  `INSERT OR IGNORE INTO AuditLogs (id, user_id, action, entity_type, entity_id, details, villa_id, previous_value, new_value, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);

let createdCount = 0;
let skippedCount = 0;

await withTransaction(async () => {
  for (const [idx, villa] of villas.slice(0, 18).entries()) {
    const num = idx + 1;
    const nn = pad2(num);
    const resId = `RES-DEMO-${nn}`;
    if (await db.prepare('SELECT id FROM Reservations WHERE id = ?').get(resId)) {
      skippedCount += 1;
      continue;
    }
    const scenario = SCENARIOS[idx];
    const [checkIn, checkOut] = DATES[idx];
    const inTime = idx % 2 === 0 ? '15:00' : '16:00';
    const outTime = idx % 2 === 0 ? '11:00' : '10:00';
    const nights = Math.round((new Date(checkOut) - new Date(checkIn)) / 86400000);
    const total = nights * Number(villa.nightly_rate_gbp);
    const paid =
      scenario.paidKind === 'full' ? total : scenario.paidKind === 'partial' ? Math.round((total * 0.45) / 10) * 10 : 0;
    const guest = GUESTS[idx];
    const maxGuests = Number(villa.max_guests || 10);
    let adults = guest.adults;
    let children = guest.children;
    while (adults + children > maxGuests && children > 0) children -= 1;
    while (adults + children > maxGuests && adults > 1) adults -= 1;
    const guestsCount = adults + children;
    const source = idx % 3 === 2 ? 'OTA' : 'Direct';
    const mgrId = `usr-ops-${Math.floor(idx / 2) + 1}`;
    const guestUserId = `usr-demo-guest-${nn}`;
    const guestEmail = guest.name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '') + '@aureva.demo';

    // Room allocation: reuse the villa's first room, or create its demo master suite.
    let room = await db.prepare('SELECT * FROM Rooms WHERE property_id = ? ORDER BY id LIMIT 1').get(villa.id);
    if (!room) {
      const roomId = `ROOM-DEMO-${nn}`;
      await db.prepare(
        `INSERT INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, next_guest_arrival, last_inspection)
         VALUES (?, ?, 'Master Suite', 'Master Suite', ?, 'Room Ready', 'Healthy', ?, ?, ?)`
      ).run(
        roomId,
        villa.id,
        maxGuests,
        idx === 9 ? 'Minor Fault' : 'Healthy',
        scenario.status === 'Confirmed' ? checkIn : null,
        scenario.status === 'Checked-Out' ? checkOut : '2026-12-14'
      );
      room = await db.prepare('SELECT * FROM Rooms WHERE id = ?').get(roomId);
    }

    await db.prepare(
      'INSERT OR IGNORE INTO Users (id, email, password_hash, full_name, department, mobile, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
    ).run(guestUserId, guestEmail, hashPassword('TestPass123!'), guest.name, 'Guest', guest.phone);
    await db.prepare('INSERT OR IGNORE INTO Guests (id, full_name, email, phone, preferences) VALUES (?, ?, ?, ?, ?)').run(
      `GST-DEMO-${nn}`,
      guest.name,
      guestEmail,
      guest.phone,
      guest.prefs
    );

    await db.prepare(
      `INSERT INTO Reservations (id, property_id, guest_id, room_id, check_in, check_out, check_in_time, check_out_time, guests_count, adults_count, children_count, total_gbp, paid_gbp, source, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      resId,
      villa.id,
      `GST-DEMO-${nn}`,
      room.id,
      checkIn,
      checkOut,
      inTime,
      outTime,
      guestsCount,
      adults,
      children,
      total,
      paid,
      source,
      scenario.status,
      `${addDays(checkIn, -21)} 09:${10 + idx}:00`
    );

    let auditSeq = 0;
    const audit = async (actor, action, entityType, entityId, details, prev, next, ts) => {
      auditSeq += 1;
      await insertAudit.run(
        `AUD-DEMO-${nn}-${pad2(auditSeq)}`,
        actor,
        action,
        entityType,
        entityId,
        details,
        villa.id,
        prev,
        next,
        ts
      );
    };
    const createdTs = `${addDays(checkIn, -21)} 09:${10 + idx}:00`;
    const confirmedTs = `${addDays(checkIn, -18)} 11:20:00`;
    const paymentTs = `${addDays(checkIn, -17)} 14:05:00`;
    const checkedInTs = `${checkIn} ${inTime}:00`;
    const checkedOutTs = `${checkOut} ${outTime}:00`;

    await audit(
      guestUserId,
      'BOOKING_CREATED',
      'Reservation',
      resId,
      `Booking created for ${villa.name} (${checkIn} to ${checkOut})`,
      null,
      JSON.stringify({ status: 'Pending', guests_count: guestsCount, total_gbp: total }),
      createdTs
    );

    const insertHousekeeping = async (suffix, taskType, status, due, checklist, inspectionStatus, inspectionNotes, ts) => {
      const taskId = `HK-DEMO-${nn}-${suffix}`;
      await db.prepare(
        `INSERT OR IGNORE INTO HousekeepingTasks (id, property_id, room_id, task_type, status, assigned_to, checklist_completed, inspection_status, inspection_notes, due_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(taskId, villa.id, room.id, taskType, status, mgrId, checklist, inspectionStatus, inspectionNotes, due, ts);
      return taskId;
    };
    const insertTask = async (suffix, category, description, status, due, ts) => {
      const taskId = `TSK-DEMO-${nn}-${suffix}`;
      await db.prepare(
        `INSERT OR IGNORE INTO Tasks (id, property_id, room_id, category, description, priority, assigned_to, status, due_date, created_at)
         VALUES (?, ?, ?, ?, ?, 'HIGH', ?, ?, ?, ?)`
      ).run(taskId, villa.id, room.id, category, description, mgrId, status, due, ts);
      return taskId;
    };

    if (scenario.status === 'Cancelled') {
      await audit(mgrId, 'BOOKING_CONFIRMED', 'Reservation', resId, 'Booking confirmed by concierge desk', 'Pending', 'Confirmed', confirmedTs);
      await audit(
        mgrId,
        'BOOKING_CANCELLED',
        'Reservation',
        resId,
        'Booking cancelled by guest via concierge — no payment had been taken',
        'Confirmed',
        'Cancelled',
        `${addDays(checkIn, -9)} 16:40:00`
      );
    } else {
      if (paid > 0) {
        await audit(mgrId, 'PAYMENT_RECORDED', 'Reservation', resId, `Payment received ${money(paid)} for ${resId}`, 'paid_gbp 0', `paid_gbp ${paid}`, paymentTs);
      }
      await audit(mgrId, 'BOOKING_CONFIRMED', 'Reservation', resId, 'Booking confirmed by concierge desk', 'Pending', 'Confirmed', confirmedTs);

      const arrivalDue = shiftHours(checkIn, inTime, -1);
      if (scenario.status === 'Checked-In') {
        const arrId = await insertHousekeeping('ARR', 'Arrival Preparation', 'Approved', arrivalDue, 1, 'All Good', 'Villa prepared and inspected before arrival.', confirmedTs);
        await audit(mgrId, 'HOUSEKEEPING_TASK_CREATED', 'HousekeepingTask', arrId, `Arrival Preparation due ${arrivalDue}`, null, 'Approved', confirmedTs);
        await audit(mgrId, 'CHECKED_IN', 'Reservation', resId, `Guest checked in at ${inTime}`, 'Confirmed', 'Checked-In', checkedInTs);
        const clnId = await insertHousekeeping('CLN', 'Checkout Turnover', 'Cleaning Started', shiftHours(checkOut, outTime, 1), 0, null, null, checkedInTs);
        await audit(mgrId, 'HOUSEKEEPING_TASK_CREATED', 'HousekeepingTask', clnId, `Checkout cleaning due ${shiftHours(checkOut, outTime, 1)}`, null, 'Cleaning Started', checkedInTs);
        const svcId = await insertTask('SVC', 'Guest Service', INHOUSE_SERVICE_TASKS[idx - 9], 'In Progress', checkOut, checkedInTs);
        await audit(mgrId, 'GUEST_SERVICE_TASK_CREATED', 'Task', svcId, INHOUSE_SERVICE_TASKS[idx - 9], null, 'In Progress', checkedInTs);
        if (idx === 9) {
          const mntId = `MNT-DEMO-${nn}`;
          await db.prepare(
            `INSERT OR IGNORE INTO MaintenanceRequests (id, property_id, room_id, asset_id, category, title, description, priority, status, assigned_to, estimated_cost_gbp, due_date, created_at)
             VALUES (?, ?, ?, NULL, 'Wellness', 'Hot tub temperature check', 'Guest reported hot tub below temperature — engineer check requested during stay', 'HIGH', 'In Progress', ?, 120, '2026-12-16', ?)`
          ).run(mntId, villa.id, room.id, mgrId, checkedInTs);
          await audit(mgrId, 'MAINTENANCE_TASK_CREATED', 'MaintenanceRequest', mntId, 'Hot tub temperature check — In Progress', null, 'In Progress', `${checkIn} 18:30:00`);
        }
      } else if (scenario.status === 'Checked-Out') {
        await audit(mgrId, 'CHECKED_IN', 'Reservation', resId, `Guest checked in at ${inTime}`, 'Confirmed', 'Checked-In', checkedInTs);
        await audit(mgrId, 'CHECKED_OUT', 'Reservation', resId, `Guest checked out at ${outTime}`, 'Checked-In', 'Checked-Out', checkedOutTs);
        const packDue = shiftHours(checkOut, outTime, 1);
        const clnId = await insertHousekeeping('CLN', 'Checkout Turnover', 'Room Ready', packDue, 1, null, null, checkedOutTs);
        await insertHousekeeping('LINEN', 'Linen Strip & Laundry Dispatch', 'Approved', packDue, 1, null, null, checkedOutTs);
        await insertHousekeeping('KIT', 'Essential Kit Replacement', 'Approved', packDue, 1, null, null, checkedOutTs);
        await insertHousekeeping('FIN', 'Final Inspection', 'Approved', packDue, 1, 'All Good', 'Final inspection complete — villa ready for next arrival.', checkedOutTs);
        const lndId = `LND-DEMO-${nn}`;
        await db.prepare(
          `INSERT OR IGNORE INTO LaundryRecords (id, property_id, item_id, quantity, stage, updated_at) VALUES (?, ?, 'ITEM-TOWEL-BATH', 6, 'Ready', ?)`
        ).run(lndId, villa.id, `${addDays(checkOut, 1)} 09:00:00`);
        await audit(mgrId, 'HOUSEKEEPING_COMPLETED', 'HousekeepingTask', clnId, 'Checkout turnover completed — villa Room Ready', 'Cleaning Started', 'Room Ready', `${addDays(checkOut, 1)} 08:15:00`);
        await audit(mgrId, 'LAUNDRY_COMPLETED', 'LaundryRecord', lndId, 'Linen wash completed and returned Ready', 'Washing', 'Ready', `${addDays(checkOut, 1)} 09:00:00`);
      } else {
        // FutureConfirmed (full / none / partial payment)
        const arrStatus = scenario.paidKind === 'none' ? 'Pending' : 'Assigned';
        const arrId = await insertHousekeeping('ARR', 'Arrival Preparation', arrStatus, arrivalDue, 0, null, null, confirmedTs);
        await audit(mgrId, 'HOUSEKEEPING_TASK_CREATED', 'HousekeepingTask', arrId, `Arrival Preparation due ${arrivalDue}`, null, arrStatus, confirmedTs);
        if (scenario.paidKind === 'none') {
          const payTaskId = await insertTask('PAY', 'Payments', `Collect outstanding balance ${money(total)} before arrival`, 'Pending', addDays(checkIn, -7), confirmedTs);
          await audit(mgrId, 'OPERATIONAL_UPDATE', 'Task', payTaskId, `Balance payment follow-up created: ${money(total)} outstanding`, null, 'Pending', confirmedTs);
        } else if (scenario.paidKind === 'partial') {
          const balTaskId = await insertTask('BAL', 'Payments', `Collect remaining balance ${money(total - paid)} before arrival`, 'Pending', addDays(checkIn, -3), paymentTs);
          await audit(mgrId, 'OPERATIONAL_UPDATE', 'Task', balTaskId, `Balance payment follow-up created: ${money(total - paid)} outstanding`, null, 'Pending', paymentTs);
        } else {
          const welId = await insertTask('WELC', 'Guest Service', WELCOME_TASKS[idx], 'Pending', checkIn, confirmedTs);
          await audit(mgrId, 'GUEST_SERVICE_TASK_CREATED', 'Task', welId, WELCOME_TASKS[idx], null, 'Pending', confirmedTs);
        }
      }
    }
    createdCount += 1;
    console.log(`seeded ${resId}: ${villa.id} ${villa.name} | ${scenario.status} | paid ${money(paid)}/${money(total)} | ${checkIn} -> ${checkOut} | room ${room.id}`);
  }
});

const demoBookings = (await db.prepare("SELECT COUNT(*) AS c FROM Reservations WHERE id LIKE 'RES-DEMO-%'").get()).c;
const demoAudits = (await db.prepare("SELECT COUNT(*) AS c FROM AuditLogs WHERE id LIKE 'AUD-DEMO-%'").get()).c;
console.log(`Demo environment ready: ${demoBookings} bookings, ${demoAudits} audit records (created ${createdCount}, skipped existing ${skippedCount}).`);
