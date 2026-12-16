import http from 'node:http';
import crypto from 'node:crypto';
import { db, hashPassword, initDatabase, verifyPassword, withTransaction } from './db.mjs';
import { authenticateRequest, getUserWithRoles, hasScope, revokeToken, signToken } from './auth.mjs';

await initDatabase();

const PORT = Number(process.env.PORT || 4000);

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const PERMISSION_CATALOG = [
  ['dashboard', 'view'],
  ['reservations', 'view'], ['reservations', 'create'], ['reservations', 'edit'], ['reservations', 'delete'],
  ['guests', 'view'], ['guests', 'edit'],
  ['rooms', 'view'], ['rooms', 'edit'],
  ['housekeeping', 'view'], ['housekeeping', 'edit'],
  ['laundry', 'view'], ['laundry', 'create'], ['laundry', 'edit'],
  ['maintenance', 'view'], ['maintenance', 'create'], ['maintenance', 'edit'],
  ['inventory', 'view'], ['inventory', 'create'], ['inventory', 'edit'],
  ['assets', 'view'], ['assets', 'create'], ['assets', 'edit'],
  ['finance', 'view'], ['finance', 'edit'],
  ['reports', 'view'],
  ['users', 'view'], ['users', 'create'], ['users', 'edit'], ['users', 'delete'],
  ['cms', 'view'], ['cms', 'create'], ['cms', 'edit'],
  ['analytics', 'view'],
  ['audit', 'view'],
  ['settings', 'edit'],
];

async function ensurePermissionsSeeded() {
  const count = (await db.prepare('SELECT COUNT(*) as c FROM Permissions').get()).c;
  if (count > 0) {
    // Reconcile with actual endpoint enforcement: operations-scope roles must not
    // hold reservations create/delete or any users permissions (Super-only APIs).
    await db.prepare(
      `DELETE FROM RolePermissions
       WHERE permission_id IN (SELECT id FROM Permissions WHERE action = 'delete' OR module = 'users' OR (module = 'reservations' AND action = 'create'))
         AND role_id IN (SELECT id FROM Roles WHERE scope = 'operations')`
    ).run();
    return;
  }
  await withTransaction(async () => {
    const insertPerm = db.prepare('INSERT OR IGNORE INTO Permissions (id, module, action) VALUES (?, ?, ?)');
    for (const [module, action] of PERMISSION_CATALOG) {
      await insertPerm.run(`PERM-${module}-${action}`, module, action);
    }
    const permissions = await db.prepare('SELECT * FROM Permissions').all();
    const roles = await db.prepare('SELECT * FROM Roles').all();
    const insertRolePerm = db.prepare('INSERT OR IGNORE INTO RolePermissions (role_id, permission_id) VALUES (?, ?)');
    for (const role of roles) {
      for (const perm of permissions) {
        const granted =
          role.scope === 'super'
            ? true
            : !['users', 'cms', 'analytics', 'audit'].includes(perm.module) && perm.action !== 'delete';
        if (granted) await insertRolePerm.run(role.id, perm.id);
      }
    }
  });
}

function shiftDateTimeIso(dateStr, timeStr, deltaHours) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  const [hh, mm] = String(timeStr || '15:00').split(':').map(Number);
  const dt = new Date(y || 1970, (m || 1) - 1, d || 1, hh || 0, mm || 0);
  dt.setHours(dt.getHours() + deltaHours);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function parseLocalDateTime(value) {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] || 0), Number(match[5] || 0));
}

// ---- Membership tiers & authoritative booking pricing ----
// Single-offer rule (never stacked): non-members get the 2% direct saving only;
// active members get their tier saving, which rises with stay length on the
// higher plans. Mirrored in src/constants/membership.ts for the live panel.
const MEMBERSHIP_TIERS_SERVER = {
  'Seasonal Retreat': { annualFeeGbp: 1800, annualCreditGbp: 0 },
  'Private Estate': { annualFeeGbp: 4500, annualCreditGbp: 1000 },
  'Founding Member': { annualFeeGbp: 9500, annualCreditGbp: 3000 },
};

function discountForTier(tierId, nights) {
  if (!tierId) {
    return { discountPct: 2, discountLabel: 'Direct booking savings (2%)', kind: 'direct' };
  }
  if (tierId === 'Private Estate') {
    return nights >= 5
      ? { discountPct: 10, discountLabel: 'Member savings — Private Estate, 5+ nights (10%)', kind: 'member' }
      : { discountPct: 5, discountLabel: 'Member savings — Private Estate (5%)', kind: 'member' };
  }
  if (tierId === 'Founding Member') {
    if (nights >= 10) {
      return { discountPct: 15, discountLabel: 'Member savings — Founding Member, 10+ nights (15%)', kind: 'member' };
    }
    if (nights >= 5) {
      return { discountPct: 10, discountLabel: 'Member savings — Founding Member, 5+ nights (10%)', kind: 'member' };
    }
    return { discountPct: 5, discountLabel: 'Member savings — Founding Member (5%)', kind: 'member' };
  }
  return { discountPct: 5, discountLabel: 'Member savings — Seasonal Retreat (5%)', kind: 'member' };
}

function computeBookingPricing(property, nights, tierId) {
  const nightlyRateGbp = Number(property.nightly_rate_gbp || 0);
  const cleaningFeeGbp = Number(property.cleaning_fee_gbp ?? 340);
  const accommodationGbp = nightlyRateGbp * nights;
  const conciergeFeeGbp = 0;
  const { discountPct, discountLabel, kind } = discountForTier(tierId, nights);
  const discountAmountGbp = Math.round((accommodationGbp * discountPct) / 100);
  const subtotalGbp = accommodationGbp + cleaningFeeGbp;
  return {
    nights,
    nightlyRateGbp,
    cleaningFeeGbp,
    minimumNights: Number(property.minimum_nights ?? 2),
    maxGuests: Number(property.max_guests || 0),
    accommodationGbp,
    conciergeFeeGbp,
    discountPct,
    discountLabel,
    discountKind: kind,
    discountAmountGbp,
    subtotalGbp,
    totalGbp: subtotalGbp - discountAmountGbp,
    membershipTierId: tierId || null,
  };
}

async function expireStaleMembership(email) {
  await db.prepare(
    `UPDATE Memberships SET status = 'Expired', updated_at = datetime('now')
     WHERE email = ? AND status = 'Active' AND expires_at IS NOT NULL AND REPLACE(SUBSTR(expires_at, 1, 19), 'T', ' ') < datetime('now')`
  ).run(email);
}

async function activeMembershipTierId(email) {
  if (!email) return null;
  await expireStaleMembership(email);
  const row = await db
    .prepare(
      `SELECT tier FROM Memberships
       WHERE email = ? AND status = 'Active'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(email);
  return row?.tier ?? null;
}

// API shape for the frontend mapper: tier_id / period_start / period_end / reference(=id) / paid_at (from payments).
const MEMBERSHIP_SELECT = `
  SELECT m.id, m.id AS reference, m.user_id, m.email, m.tier AS tier_id, m.annual_fee_gbp,
         m.status, m.preferred_region, m.annual_credit_total_gbp, m.annual_credit_remaining_gbp,
         m.starts_at AS period_start, m.expires_at AS period_end, m.created_at,
         (SELECT mp.paid_at FROM MembershipPayments mp
          WHERE mp.membership_id = m.id AND mp.status = 'Paid'
          ORDER BY mp.paid_at DESC LIMIT 1) AS paid_at
  FROM Memberships m`;

async function latestMembershipForEmail(email) {
  if (!email) return null;
  await expireStaleMembership(email);
  return (
    await db
      .prepare(
        `${MEMBERSHIP_SELECT}
         WHERE m.email = ? AND m.status != 'Cancelled'
         ORDER BY m.created_at DESC LIMIT 1`
      )
      .get(email) ?? null
  );
}

// Lazily auto-assign scheduled housekeeping work once its start time arrives
// (e.g. the post-checkout pack due 1 hour after the guest leaves).
async function activateDueHousekeepingTasks() {
  const now = new Date();
  const pending = await db
    .prepare("SELECT id, due_date FROM HousekeepingTasks WHERE status = 'Pending' AND due_date IS NOT NULL")
    .all();
  const stmt = db.prepare("UPDATE HousekeepingTasks SET status = 'Assigned' WHERE id = ? AND status = 'Pending'");
  for (const task of pending) {
    const due = parseLocalDateTime(task.due_date);
    if (due && due <= now) await stmt.run(task.id);
  }
}

async function createCheckoutTurnoverTask(propertyId, checkoutDate, checkoutTime) {
  const room = await db.prepare('SELECT id FROM Rooms WHERE property_id = ? LIMIT 1').get(propertyId);
  if (!room) return null;
  // Post-checkout villa-management work pack: every job is auto-assigned to
  // Hannah Mercer (usr-hk) and starts 1 hour after the guest checks out —
  // linen strip & clothes-wash dispatch, guest essential-kit change, the
  // cleaning turnover and the final villa status inspection.
  const fallbackDue = new Date().toISOString().slice(0, 10);
  const workStart = checkoutDate ? shiftDateTimeIso(checkoutDate, checkoutTime || '11:00', 1) : fallbackDue;
  const workTypes = [
    'Checkout Turnover',
    'Linen Strip & Laundry Dispatch',
    'Essential Kit Replacement',
    'Final Inspection',
  ];
  let firstId = null;
  for (const taskType of workTypes) {
    const id = `HK-${crypto.randomUUID().slice(0, 6)}`;
    await db.prepare(
      "INSERT INTO HousekeepingTasks (id, property_id, room_id, task_type, status, assigned_to, due_date) VALUES (?, ?, ?, ?, 'Pending', 'usr-hk', ?)"
    ).run(id, propertyId, room.id, taskType, workStart);
    if (!firstId) firstId = id;
  }
  // Room clothes/towels from this room go to laundry as a Dirty record when a requirement quantity is known.
  const towelRequirement = await db
    .prepare('SELECT required_quantity FROM RoomInventoryRequirements WHERE room_id = ? AND item_id = ?')
    .get(room.id, 'ITEM-TOWEL-BATH');
  if (towelRequirement && Number(towelRequirement.required_quantity) > 0) {
    await db.prepare(
      "INSERT INTO LaundryRecords (id, property_id, item_id, quantity, stage) VALUES (?, ?, 'ITEM-TOWEL-BATH', ?, 'Dirty')"
    ).run(
      `LND-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      propertyId,
      Number(towelRequirement.required_quantity)
    );
  }
  await db.prepare("UPDATE Rooms SET cleaning_status = 'Pending' WHERE id = ?").run(room.id);
  return firstId;
}

async function createArrivalPreparationTask(propertyId, checkInDate, checkInTime) {
  const room = await db.prepare('SELECT id FROM Rooms WHERE property_id = ? LIMIT 1').get(propertyId);
  if (!room) return null;
  const id = `HK-${crypto.randomUUID().slice(0, 6)}`;
  // Pre-arrival inspection is due 1 hour before the guest's check-in time.
  const dueDateTime = shiftDateTimeIso(checkInDate, checkInTime || '15:00', -1);
  await db.prepare(
    "INSERT INTO HousekeepingTasks (id, property_id, room_id, task_type, status, assigned_to, due_date) VALUES (?, ?, ?, 'Arrival Preparation', 'Pending', 'usr-hk', ?)"
  ).run(id, propertyId, room.id, dueDateTime);
  return id;
}

async function logAudit(userId, action, entityType, entityId, details, opts = {}) {
  await db.prepare(
    'INSERT INTO AuditLogs (id, user_id, action, entity_type, entity_id, details, villa_id, previous_value, new_value) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    `AUD-${crypto.randomUUID().slice(0, 8)}`,
    userId,
    action,
    entityType,
    entityId,
    details,
    opts.villaId || null,
    opts.previousValue ?? null,
    opts.newValue ?? null
  );
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    // Health check
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, service: 'aureva-dual-admin-api' });
    }

    // Auth: Login
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const { email, password } = await readBody(req);
      const user = await db.prepare('SELECT * FROM Users WHERE email = ?').get(String(email || '').trim().toLowerCase());
      if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid email or password' });
      }
      const fullUser = await getUserWithRoles(user.id);
      const token = signToken({ sub: user.id });
      await logAudit(user.id, 'LOGIN', 'User', user.id, `Logged in as ${user.email}`);
      return sendJson(res, 200, { token, user: fullUser });
    }

    // Auth: Register (guest account — no staff roles, can sign in and book only)
    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const { firstName, lastName, email, password, mobile } = await readBody(req);
      const cleanFirst = String(firstName || '').trim();
      const cleanLast = String(lastName || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPassword = String(password || '');
      const cleanMobile = String(mobile || '').trim();
      if (!cleanFirst || !cleanLast || !cleanEmail || cleanPassword.length < 8) {
        return sendJson(res, 400, {
          error: 'First name, last name, email and a password of at least 8 characters are required',
        });
      }
      if (!cleanMobile) {
        return sendJson(res, 400, { error: 'Mobile number is required' });
      }
      if (!/^[+0-9][0-9\s\-()]{6,19}$/.test(cleanMobile)) {
        return sendJson(res, 400, { error: 'Enter a valid mobile number' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return sendJson(res, 400, { error: 'Please enter a valid email address' });
      }
      const existing = await db.prepare('SELECT id FROM Users WHERE email = ?').get(cleanEmail);
      if (existing) {
        return sendJson(res, 409, { error: 'An account with this email already exists. Please sign in instead.' });
      }
      const id = `usr-guest-${crypto.randomUUID().slice(0, 8)}`;
      await db.prepare('INSERT INTO Users (id, email, password_hash, full_name, department, mobile, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, cleanEmail, hashPassword(cleanPassword), `${cleanFirst} ${cleanLast}`, 'Guest', cleanMobile, 1);
      const fullUser = await getUserWithRoles(id);
      const token = signToken({ sub: id });
      await logAudit(id, 'REGISTER', 'User', id, `Guest account created for ${cleanEmail}`);
      return sendJson(res, 201, { token, user: fullUser });
    }

    // Auth: Me
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = await authenticateRequest(req);
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });
      return sendJson(res, 200, { user });
    }

    // Auth: Update my profile / change my password (any signed-in user, self only)
    if (pathname === '/api/auth/me' && req.method === 'PATCH') {
      const authUser = await authenticateRequest(req);
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' });
      const { full_name, mobile, department, current_password, new_password } = await readBody(req);
      if (mobile !== undefined && String(mobile).trim() && !/^[+0-9][0-9\s\-()]{6,19}$/.test(String(mobile).trim())) {
        return sendJson(res, 400, { error: 'Enter a valid mobile number' });
      }
      const account = await db.prepare('SELECT * FROM Users WHERE id = ?').get(authUser.id);
      if (!account) return sendJson(res, 404, { error: 'User not found' });
      let newHash = null;
      if (new_password !== undefined && String(new_password).length > 0) {
        if (!current_password || !verifyPassword(String(current_password), account.password_hash)) {
          return sendJson(res, 400, { error: 'Current password is incorrect' });
        }
        if (String(new_password).length < 8) {
          return sendJson(res, 400, { error: 'New password must be at least 8 characters' });
        }
        newHash = hashPassword(String(new_password));
      }
      await db.prepare(
        `UPDATE Users
         SET full_name = COALESCE(?, full_name), mobile = COALESCE(?, mobile),
             department = COALESCE(?, department), password_hash = COALESCE(?, password_hash)
         WHERE id = ?`
      ).run(
        full_name !== undefined ? String(full_name).trim() || null : null,
        mobile !== undefined ? String(mobile).trim() || null : null,
        department !== undefined ? String(department).trim() || null : null,
        newHash,
        authUser.id
      );
      await logAudit(authUser.id, 'PROFILE_UPDATE', 'User', authUser.id, 'Updated own profile');
      return sendJson(res, 200, { ok: true, user: await getUserWithRoles(authUser.id) });
    }

    // Auth: Logout (revokes session token)
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const user = await authenticateRequest(req);
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (token) await revokeToken(token);
      if (user) await logAudit(user.id, 'LOGOUT', 'User', user.id, 'Session ended');
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/auth/forgot-password' && req.method === 'POST') {
      const { email } = await readBody(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail) return sendJson(res, 400, { error: 'Email is required' });
      const account = await db.prepare('SELECT * FROM Users WHERE email = ?').get(cleanEmail);
      if (!account) {
        return sendJson(res, 200, {
          ok: true,
          message: 'If an account exists for this email, a reset code has been generated.',
        });
      }
      const resetToken = crypto.randomUUID().slice(0, 8).toUpperCase();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      await db.prepare('UPDATE Users SET reset_token = ?, reset_expires_at = ? WHERE id = ?').run(
        resetToken,
        expiresAt,
        account.id
      );
      await logAudit(account.id, 'PASSWORD_RESET_REQUESTED', 'User', account.id, `Reset code issued for ${cleanEmail}`, {
        villaId: account.villa_id || undefined,
      });
      // Demo environment: no mail server is wired, so the code is returned to
      // the signed-in flow UI (in production this would be emailed instead).
      return sendJson(res, 200, {
        ok: true,
        message: 'Demo reset code generated — enter it below within 30 minutes.',
        resetToken,
      });
    }

    if (pathname === '/api/auth/reset-password' && req.method === 'POST') {
      const { token, new_password } = await readBody(req);
      const cleanToken = String(token || '').trim().toUpperCase();
      const cleanPassword = String(new_password || '');
      if (!cleanToken) return sendJson(res, 400, { error: 'Reset code is required' });
      if (cleanPassword.length < 8) {
        return sendJson(res, 400, { error: 'New password must be at least 8 characters' });
      }
      const account = await db.prepare('SELECT * FROM Users WHERE reset_token = ?').get(cleanToken);
      if (!account || !account.reset_expires_at || new Date(account.reset_expires_at).getTime() < Date.now()) {
        return sendJson(res, 400, { error: 'Reset code is invalid or expired — request a new one.' });
      }
      await db.prepare('UPDATE Users SET password_hash = ?, reset_token = NULL, reset_expires_at = NULL WHERE id = ?').run(
        hashPassword(cleanPassword),
        account.id
      );
      await logAudit(account.id, 'PASSWORD_RESET_COMPLETED', 'User', account.id, 'Password reset completed', {
        villaId: account.villa_id || undefined,
      });
      return sendJson(res, 200, { ok: true, message: 'Password reset successful — sign in with your new password.' });
    }

    // Public availability (no auth; dates only, no guest personal data)
    if (pathname === '/api/public/availability' && req.method === 'GET') {
      const propertyId = url.searchParams.get('property_id');
      if (!propertyId) return sendJson(res, 400, { error: 'property_id is required' });
      const property = await db.prepare('SELECT id FROM Properties WHERE UPPER(id) = UPPER(?)').get(propertyId);
      if (!property) return sendJson(res, 404, { error: 'Property not found' });
      const booked = await db
        .prepare('SELECT check_in, check_out FROM Reservations WHERE property_id = ? AND status != ? ORDER BY check_in ASC')
        .all(property.id, 'Cancelled');
      return sendJson(res, 200, { property_id: property.id, booked });
    }

    if (pathname === '/api/public/reviews' && req.method === 'GET') {
      const propertyId = url.searchParams.get('property_id');
      if (!propertyId) return sendJson(res, 400, { error: 'property_id is required' });
      const property = await db.prepare('SELECT id FROM Properties WHERE UPPER(id) = UPPER(?)').get(propertyId);
      if (!property) return sendJson(res, 404, { error: 'Property not found' });
      const reviews = await db
        .prepare('SELECT * FROM Reviews WHERE property_id = ? ORDER BY created_at DESC')
        .all(property.id);
      const average = reviews.length
        ? Math.round((reviews.reduce((s, r) => s + Number(r.rating), 0) / reviews.length) * 10) / 10
        : 0;
      return sendJson(res, 200, { property_id: property.id, average, count: reviews.length, reviews });
    }

    // Live price quote (optional auth: signed-in members get their tier saving)
    if (pathname === '/api/public/quote' && req.method === 'POST') {
      const { property_id, check_in, check_out } = await readBody(req);
      if (!property_id || !check_in || !check_out) {
        return sendJson(res, 400, { error: 'Property, check-in and check-out are required' });
      }
      const property = await db.prepare('SELECT * FROM Properties WHERE UPPER(id) = UPPER(?)').get(property_id);
      if (!property) return sendJson(res, 404, { error: 'Property not found' });
      const nights = Math.round((new Date(check_out) - new Date(check_in)) / 86400000);
      if (!Number.isFinite(nights) || nights < 1) {
        return sendJson(res, 400, { error: 'Check-out must be after check-in' });
      }
      const quoteUser = await authenticateRequest(req);
      const tierId = quoteUser ? await activeMembershipTierId(quoteUser.email) : null;
      return sendJson(res, 200, { ok: true, property_id: property.id, pricing: computeBookingPricing(property, nights, tierId) });
    }

    // Guest self-service (any signed-in user; always scoped to the token's email)
    if (pathname.startsWith('/api/guest/')) {
      const guestUser = await authenticateRequest(req);
      if (!guestUser) return sendJson(res, 401, { error: 'Please sign in to continue' });

      if (pathname === '/api/guest/membership' && req.method === 'GET') {
        const membership = await latestMembershipForEmail(guestUser.email);
        const payments = membership
          ? await db
              .prepare('SELECT * FROM MembershipPayments WHERE membership_id = ? ORDER BY paid_at DESC')
              .all(membership.id)
          : [];
        return sendJson(res, 200, { membership, payments });
      }

      if (pathname === '/api/guest/membership/checkout' && req.method === 'POST') {
        const { tier_id, card_last4, card_brand } = await readBody(req);
        const tier = MEMBERSHIP_TIERS_SERVER[String(tier_id || '')];
        if (!tier) return sendJson(res, 400, { error: 'Unknown membership tier' });
        const cleanLast4 = String(card_last4 || '').replace(/\D/g, '').slice(-4);
        if (cleanLast4.length !== 4) {
          return sendJson(res, 400, { error: 'Card details are incomplete — please check the card number.' });
        }
        const cleanBrand = String(card_brand || 'Card').trim().slice(0, 32) || 'Card';
        const fee = tier.annualFeeGbp;
        const result = await withTransaction(async () => {
          await db.prepare(
            `UPDATE Memberships SET status = 'Cancelled', expires_at = datetime('now'), updated_at = datetime('now')
             WHERE email = ? AND status = 'Active'`
          ).run(guestUser.email);
          const membershipId = `MEM-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
          await db.prepare(
            `INSERT INTO Memberships (id, user_id, email, tier, annual_fee_gbp, status, preferred_region, annual_credit_total_gbp, annual_credit_remaining_gbp, starts_at, expires_at)
             VALUES (?, ?, ?, ?, ?, 'Active', 'Cotswolds', ?, ?, datetime('now'), datetime('now', '+1 year'))`
          ).run(
            membershipId, guestUser.id, guestUser.email, String(tier_id), fee,
            tier.annualCreditGbp, tier.annualCreditGbp
          );
          const paymentId = `MPAY-${crypto.randomUUID().slice(0, 8)}`;
          await db.prepare(
            `INSERT INTO MembershipPayments (id, membership_id, guest_email, amount_gbp, card_brand, card_last4, status)
             VALUES (?, ?, ?, ?, ?, ?, 'Paid')`
          ).run(paymentId, membershipId, guestUser.email, fee, cleanBrand, cleanLast4);
          await logAudit(guestUser.id, 'MEMBERSHIP_PAYMENT', 'Membership', membershipId, `${tier_id} GBP ${fee} paid (simulated checkout)`, {
            newValue: membershipId,
          });
          return {
            membership: await db.prepare(`${MEMBERSHIP_SELECT} WHERE m.id = ?`).get(membershipId),
            payment: await db.prepare('SELECT * FROM MembershipPayments WHERE id = ?').get(paymentId),
          };
        });
        return sendJson(res, 201, { ok: true, membership: result.membership, payment: result.payment });
      }

      if (pathname === '/api/guest/profile' && req.method === 'GET') {
        const account = await db
          .prepare('SELECT id, email, full_name, department, mobile, is_active, created_at FROM Users WHERE id = ?')
          .get(guestUser.id);
        const guest =
          await db.prepare('SELECT id, full_name, email, phone, preferences, created_at FROM Guests WHERE email = ?').get(guestUser.email) ??
          null;
        const statsRow = await db
          .prepare(
            `SELECT COUNT(*) AS total_bookings,
                    COALESCE(SUM(CASE WHEN r.status = 'Cancelled' THEN 0 ELSE 1 END), 0) AS active_bookings,
                    COALESCE(SUM(CASE WHEN r.check_in >= date('now') AND r.status != 'Cancelled' THEN 1 ELSE 0 END), 0) AS upcoming_bookings,
                    COALESCE(SUM(CASE WHEN r.status = 'Cancelled' THEN 0 ELSE r.total_gbp END), 0) AS total_spent_gbp
             FROM Reservations r
             JOIN Guests g ON g.id = r.guest_id
             WHERE g.email = ?`
          )
          .get(guestUser.email);
        return sendJson(res, 200, {
          user: { ...account, roles: guestUser.roles },
          guest,
          membership: await latestMembershipForEmail(guestUser.email),
          stats: {
            totalBookings: statsRow.total_bookings,
            activeBookings: statsRow.active_bookings,
            upcomingBookings: statsRow.upcoming_bookings,
            totalSpentGbp: statsRow.total_spent_gbp,
          },
        });
      }

      if (pathname === '/api/guest/profile' && (req.method === 'PATCH' || req.method === 'PUT')) {
        const { full_name, mobile, preferences } = await readBody(req);
        const cleanName = typeof full_name === 'string' ? full_name.trim() : '';
        if (cleanName.length < 2) {
          return sendJson(res, 400, { error: 'Full name must be at least 2 characters.' });
        }
        const cleanMobile = typeof mobile === 'string' && mobile.trim() ? mobile.trim() : null;
        const cleanPrefs = typeof preferences === 'string' && preferences.trim() ? preferences.trim() : null;

        await db.prepare('UPDATE Users SET full_name = ?, mobile = ? WHERE id = ?').run(
          cleanName,
          cleanMobile,
          guestUser.id
        );

        const existingGuest = await db.prepare('SELECT id FROM Guests WHERE email = ?').get(guestUser.email);
        if (existingGuest) {
          await db.prepare('UPDATE Guests SET full_name = ?, phone = ?, preferences = ? WHERE id = ?').run(
            cleanName,
            cleanMobile,
            cleanPrefs,
            existingGuest.id
          );
        } else {
          const guestId = `GST-${crypto.randomUUID().slice(0, 8)}`;
          await db.prepare('INSERT INTO Guests (id, full_name, email, phone, preferences) VALUES (?, ?, ?, ?, ?)').run(
            guestId,
            cleanName,
            guestUser.email,
            cleanMobile,
            cleanPrefs
          );
        }

        const account = await db
          .prepare('SELECT id, email, full_name, department, mobile, is_active, created_at FROM Users WHERE id = ?')
          .get(guestUser.id);
        const guest =
          await db.prepare('SELECT id, full_name, email, phone, preferences, created_at FROM Guests WHERE email = ?').get(guestUser.email) ??
          null;

        await logAudit(guestUser.id, 'PROFILE_UPDATE', 'User', guestUser.id, 'Updated own profile');
        return sendJson(res, 200, {
          ok: true,
          user: { ...account, roles: guestUser.roles },
          guest,
        });
      }

      if (pathname === '/api/guest/bookings' && req.method === 'GET') {
        const bookings = await db
          .prepare(
            `SELECT r.*, p.name AS property_name, p.slug AS property_slug, g.full_name AS guest_name, g.email AS guest_email, rm.name AS room_name
             FROM Reservations r
             JOIN Properties p ON p.id = r.property_id
             JOIN Guests g ON g.id = r.guest_id
             LEFT JOIN Rooms rm ON rm.id = r.room_id
             WHERE g.email = ?
             ORDER BY r.check_in DESC`
          )
          .all(guestUser.email);
        return sendJson(res, 200, { bookings });
      }

      if (pathname === '/api/guest/bookings' && req.method === 'POST') {
        const {
          property_id, room_id, check_in, check_out, check_in_time, check_out_time,
          guests_count, adults_count, children_count, special_requests,
        } = await readBody(req);
        if (!property_id || !check_in || !check_out) {
          return sendJson(res, 400, { error: 'Property, check-in and check-out are required' });
        }
        const cleanInTime = check_in_time ? String(check_in_time).trim() : '15:00';
        const cleanOutTime = check_out_time ? String(check_out_time).trim() : '11:00';
        if (!/^\d{2}:\d{2}$/.test(cleanInTime) || !/^\d{2}:\d{2}$/.test(cleanOutTime)) {
          return sendJson(res, 400, { error: 'Invalid check-in/check-out time (use HH:MM)' });
        }
        const property = await db.prepare('SELECT * FROM Properties WHERE UPPER(id) = UPPER(?)').get(property_id);
        if (!property) return sendJson(res, 404, { error: 'Property not found' });
        const dbPropertyId = property.id;
        let cleanRoomId = null;
        if (room_id) {
          const roomRow = await db.prepare('SELECT * FROM Rooms WHERE id = ?').get(String(room_id));
          if (!roomRow || roomRow.property_id !== dbPropertyId) {
            return sendJson(res, 400, { error: 'Invalid room for this villa' });
          }
          cleanRoomId = roomRow.id;
        }
        const todayRow = await db.prepare("SELECT CURDATE() AS today").get();
        if (String(check_in) < todayRow.today) {
          return sendJson(res, 400, { error: 'Check-in cannot be in the past' });
        }
        const nights = Math.round((new Date(check_out) - new Date(check_in)) / 86400000);
        if (!Number.isFinite(nights) || nights < 1) {
          return sendJson(res, 400, { error: 'Check-out must be after check-in' });
        }
        const minimumNights = Number(property.minimum_nights ?? 2);
        if (nights < minimumNights) {
          return sendJson(res, 400, { error: `Minimum stay is ${minimumNights} nights` });
        }
        const adultsNum = adults_count !== undefined && adults_count !== null && adults_count !== '' ? Number(adults_count) : Number(guests_count || 2);
        const childrenNum = children_count !== undefined && children_count !== null && children_count !== '' ? Number(children_count) : 0;
        if (!Number.isInteger(adultsNum) || adultsNum < 1) {
          return sendJson(res, 400, { error: 'At least 1 adult is required' });
        }
        if (!Number.isInteger(childrenNum) || childrenNum < 0) {
          return sendJson(res, 400, { error: 'Children count cannot be negative' });
        }
        const guests = adultsNum + childrenNum;
        if (property.max_guests && guests > Number(property.max_guests)) {
          return sendJson(res, 400, { error: `Party size exceeds the maximum of ${property.max_guests} guests` });
        }
        const cleanSpecialRequests = special_requests ? String(special_requests).trim().slice(0, 500) || null : null;
        const tierId = await activeMembershipTierId(guestUser.email);
        const pricing = computeBookingPricing(property, nights, tierId);
        const created = await withTransaction(async () => {
          const overlap = await db
            .prepare(
              `SELECT id FROM Reservations
               WHERE property_id = ? AND status != 'Cancelled'
                 AND check_in < ? AND check_out > ?`
            )
            .get(dbPropertyId, check_out, check_in);
          if (overlap) throw new Error('DOUBLE_BOOKING');
          let guest = await db.prepare('SELECT id FROM Guests WHERE email = ?').get(guestUser.email);
          if (!guest) {
            const guestId = `GST-${crypto.randomUUID().slice(0, 8)}`;
            await db.prepare('INSERT INTO Guests (id, full_name, email) VALUES (?, ?, ?)').run(
              guestId,
              guestUser.full_name,
              guestUser.email
            );
            guest = { id: guestId };
          }
          const resId = `RES-${crypto.randomUUID().slice(0, 8)}`;
          await db.prepare(
            `INSERT INTO Reservations (id, property_id, guest_id, room_id, check_in, check_out, check_in_time, check_out_time, guests_count, adults_count, children_count, special_requests, discount_pct, discount_amount_gbp, cleaning_fee_gbp, concierge_fee_gbp, total_gbp, source, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Direct', 'Confirmed')`
          ).run(
            resId, dbPropertyId, guest.id, cleanRoomId, check_in, check_out, cleanInTime, cleanOutTime,
            guests, adultsNum, childrenNum, cleanSpecialRequests,
            pricing.discountPct, pricing.discountAmountGbp, pricing.cleaningFeeGbp, pricing.conciergeFeeGbp,
            pricing.totalGbp
          );
          await createArrivalPreparationTask(dbPropertyId, check_in, cleanInTime);
          await logAudit(
            guestUser.id, 'GUEST_BOOKING_CREATE', 'Reservation', resId,
            `${dbPropertyId} (${check_in} to ${check_out}) — ${pricing.discountLabel}, total GBP ${pricing.totalGbp}${cleanSpecialRequests ? `; notes: ${cleanSpecialRequests}` : ''}`,
            { villaId: dbPropertyId, newValue: String(pricing.totalGbp) }
          );
          return resId;
        });
        return sendJson(res, 201, {
          ok: true,
          id: created,
          status: 'Confirmed',
          check_in_time: cleanInTime,
          check_out_time: cleanOutTime,
          pricing,
        });
      }

      if (pathname === '/api/guest/reviews' && req.method === 'POST') {
        const { property_id, rating, title, body } = await readBody(req);
        const property = property_id
          ? await db.prepare('SELECT id FROM Properties WHERE UPPER(id) = UPPER(?)').get(property_id)
          : null;
        if (!property) return sendJson(res, 404, { error: 'Property not found' });
        const ratingValue = Number(rating);
        if (!Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 5) {
          return sendJson(res, 400, { error: 'Rating must be between 1 and 5' });
        }
        const cleanBody = String(body || '').trim();
        if (!cleanBody) return sendJson(res, 400, { error: 'Review text is required' });
        const cleanTitle = String(title || '').trim() || null;
        const completedStay = await db
          .prepare(
            `SELECT r.id FROM Reservations r
             JOIN Guests g ON g.id = r.guest_id
             WHERE g.email = ? AND r.property_id = ?
               AND r.status != 'Cancelled'
               AND (r.status = 'Checked-Out' OR r.check_out < date('now'))
             LIMIT 1`
          )
          .get(guestUser.email, property.id);
        if (!completedStay) {
          return sendJson(res, 403, {
            error: 'You can only review this villa after a completed stay.',
          });
        }
        const guestRow = await db.prepare('SELECT id FROM Guests WHERE email = ?').get(guestUser.email);
        const existing = await db
          .prepare('SELECT id FROM Reviews WHERE property_id = ? AND guest_email = ?')
          .get(property.id, guestUser.email);
        let reviewId;
        let updated = false;
        if (existing) {
          await db.prepare(
            'UPDATE Reviews SET rating = ?, title = ?, body = ?, guest_name = ?, updated_at = datetime(\'now\') WHERE id = ?'
          ).run(ratingValue, cleanTitle, cleanBody, guestUser.full_name, existing.id);
          reviewId = existing.id;
          updated = true;
          await logAudit(guestUser.id, 'REVIEW_UPDATE', 'Review', reviewId, `${property.id} rating ${ratingValue}`);
        } else {
          reviewId = `REV-${crypto.randomUUID().slice(0, 8)}`;
          await db.prepare(
            `INSERT INTO Reviews (id, property_id, guest_id, guest_name, guest_email, rating, title, body)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(reviewId, property.id, guestRow ? guestRow.id : null, guestUser.full_name, guestUser.email, ratingValue, cleanTitle, cleanBody);
          await logAudit(guestUser.id, 'REVIEW_CREATE', 'Review', reviewId, `${property.id} rating ${ratingValue}`);
        }
        return sendJson(res, updated ? 200 : 201, { ok: true, id: reviewId, updated });
      }

      if (pathname.startsWith('/api/guest/reviews/') && req.method === 'DELETE') {
        const reviewId = pathname.split('/').pop();
        const existing = await db.prepare('SELECT * FROM Reviews WHERE id = ?').get(reviewId);
        if (!existing) return sendJson(res, 404, { error: 'Review not found' });
        if (existing.guest_email !== guestUser.email) {
          return sendJson(res, 403, { error: 'You can only delete your own reviews' });
        }
        await db.prepare('DELETE FROM Reviews WHERE id = ?').run(reviewId);
        await logAudit(guestUser.id, 'REVIEW_DELETE', 'Review', reviewId, existing.property_id);
        return sendJson(res, 200, { ok: true });
      }
    }

    // All /api/ops/* and /api/super/* require authentication
    if (pathname.startsWith('/api/ops') || pathname.startsWith('/api/super')) {
      const user = await authenticateRequest(req);
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });

      if (pathname.startsWith('/api/super') && !hasScope(user, 'super')) {
        await logAudit(user.id, 'ACCESS_DENIED', 'SuperAdmin', pathname, 'Operations role attempted Super Admin access');
        return sendJson(res, 403, { error: 'Forbidden: Super Admin privileges required' });
      }

      if (pathname.startsWith('/api/ops') && !hasScope(user, 'operations')) {
        return sendJson(res, 403, { error: 'Forbidden: Operations privileges required' });
      }

      // Login-based villa assignment: every Operations account is scoped to its
      // assigned villa (Users.villa_id) on every endpoint below. Super Admin
      // accounts are global and bypass the restriction.
      const isSuperAccount = user.roles.some((r) => r.scope === 'super');
      const allowedVillaIds = isSuperAccount
        ? null
        : (user.assignedVillas ?? []).map((v) => v.id);
      if (pathname.startsWith('/api/ops') && !isSuperAccount && (!allowedVillaIds || allowedVillaIds.length === 0)) {
        return sendJson(res, 403, {
          error: 'No villa is assigned to this account. Ask a Super Admin to assign your villa.',
        });
      }
      const requestedVillaParam =
        url.searchParams.get('villaId')?.trim() ||
        url.searchParams.get('property_id')?.trim() ||
        url.searchParams.get('villa')?.trim() ||
        '';
      if (requestedVillaParam && !isSuperAccount && !allowedVillaIds.includes(requestedVillaParam)) {
        return sendJson(res, 403, { error: 'This villa is not assigned to your account.' });
      }
      const assignedVillaId = isSuperAccount
        ? (requestedVillaParam || null)
        : (requestedVillaParam || allowedVillaIds[0]);
      const denyWrongVilla = (propertyId) => {
        if (isSuperAccount || !propertyId) return false;
        if (allowedVillaIds.includes(propertyId)) return false;
        sendJson(res, 403, { error: 'This villa is not assigned to your account.' });
        return true;
      };

      // ================= OPERATIONS ADMIN =================
      if (pathname === '/api/ops/dashboard' && req.method === 'GET') {
        const requestedPropertyId = url.searchParams.get('property_id')?.trim() || '';
        if (denyWrongVilla(requestedPropertyId || undefined)) return;
        const propertyId = assignedVillaId || requestedPropertyId;
        const pArgs = propertyId ? [propertyId] : [];
        const pWhere = propertyId ? 'WHERE property_id = ?' : '';
        const pAnd = propertyId ? 'AND property_id = ?' : '';

        const totalProperties = propertyId ? 1 : (await db.prepare('SELECT COUNT(*) as c FROM Properties').get()).c;
        const totalRooms = (await db.prepare(`SELECT COUNT(*) as c FROM Rooms ${pWhere}`).get(...pArgs)).c;
        const roomsReady = (await db.prepare(`SELECT COUNT(*) as c FROM Rooms WHERE cleaning_status = 'Room Ready' ${pAnd}`).get(...pArgs)).c;
        const roomsCleaning = (await db.prepare(`SELECT COUNT(*) as c FROM Rooms WHERE cleaning_status IN ('Pending', 'Assigned', 'Cleaning Started', 'Inspection Pending') ${pAnd}`).get(...pArgs)).c;
        const roomsMaintenance = (await db.prepare(`SELECT COUNT(*) as c FROM Rooms WHERE maintenance_status != 'Healthy' ${pAnd}`).get(...pArgs)).c;
        const totalInventoryItems = (await db.prepare('SELECT COUNT(*) as c FROM InventoryItems').get()).c;
        const brokenAppliances = (await db.prepare(`SELECT COUNT(*) as c FROM Assets WHERE status IN ('NOT WORKING', 'UNDER MAINTENANCE', 'REPLACEMENT REQUIRED') ${pAnd}`).get(...pArgs)).c;
        const pendingMaintenance = (await db.prepare(`SELECT COUNT(*) as c FROM MaintenanceRequests WHERE status != 'Verified' ${pAnd}`).get(...pArgs)).c;
        const pendingHousekeeping = (await db.prepare(`SELECT COUNT(*) as c FROM HousekeepingTasks WHERE status != 'Room Ready' ${pAnd}`).get(...pArgs)).c;
        const unresolvedAlerts = (await db.prepare(`SELECT COUNT(*) as c FROM Alerts WHERE status != 'Resolved' ${pAnd}`).get(...pArgs)).c;
        const shortages = await db.prepare(
          `SELECT r.id as room_id, r.name as room_name, p.name as property_name, i.id as item_id, i.name as item_name,
                  req.required_quantity, COALESCE(s.quantity_available, 0) as available_clean,
                  (req.required_quantity - COALESCE(s.quantity_available, 0)) as shortage
           FROM RoomInventoryRequirements req
           JOIN Rooms r ON r.id = req.room_id
           JOIN Properties p ON p.id = r.property_id
           JOIN InventoryItems i ON i.id = req.item_id
           LEFT JOIN InventoryLocations loc ON loc.room_id = r.id
           LEFT JOIN InventoryStock s ON s.item_id = req.item_id AND s.location_id = loc.id
           WHERE (req.required_quantity - COALESCE(s.quantity_available, 0)) > 0
           ${propertyId ? 'AND r.property_id = ?' : ''}`
        ).all(...pArgs);

        return sendJson(res, 200, {
          kpis: {
            totalProperties,
            totalRooms,
            roomsReady,
            roomsCleaning,
            roomsMaintenance,
            totalInventoryItems,
            criticalShortages: shortages.length,
            brokenAppliances,
            pendingMaintenance,
            pendingHousekeeping,
            unresolvedAlerts,
          },
          shortages,
        });
      }

      if (pathname === '/api/ops/properties' && req.method === 'GET') {
        const properties = await db
          .prepare(
            `SELECT p.*, u.full_name as manager_name, u.email as manager_email
             FROM Properties p
             LEFT JOIN Users u ON u.id = p.manager_id
             ${assignedVillaId ? 'WHERE p.id = ?' : ''}
             ORDER BY p.id`
          )
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        const rooms = assignedVillaId
          ? await db.prepare('SELECT * FROM Rooms WHERE property_id = ? ORDER BY id').all(assignedVillaId)
          : await db.prepare('SELECT * FROM Rooms ORDER BY id').all();
        return sendJson(res, 200, { properties, rooms });
      }

      if (pathname === '/api/ops/rooms' && req.method === 'POST') {
        const { property_id, name, room_type, max_occupancy, cleaning_status } = await readBody(req);
        if (!property_id || !name || !room_type) {
          return sendJson(res, 400, { error: 'property_id, name, and room_type are required' });
        }
        if (denyWrongVilla(property_id)) return;
        const id = `ROOM-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await db.prepare(
          `INSERT INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(id, property_id, name, room_type, Number(max_occupancy || 2), cleaning_status || 'Room Ready');
        await logAudit(user.id, 'ROOM_CREATE', 'Room', id, `${property_id}: ${name} (${room_type})`);
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.startsWith('/api/ops/rooms/') && pathname.endsWith('/detail') && req.method === 'GET') {
        const roomId = pathname.split('/')[4];
        const room = await db.prepare('SELECT * FROM Rooms WHERE id = ?').get(roomId);
        if (!room) return sendJson(res, 404, { error: 'Room not found' });
        if (denyWrongVilla(room.property_id)) return;
        const inventory = await db
          .prepare(
            `SELECT s.*, i.name as item_name, i.sku
             FROM InventoryStock s
             JOIN InventoryLocations loc ON loc.id = s.location_id
             JOIN InventoryItems i ON i.id = s.item_id
             WHERE loc.room_id = ?`
          )
          .all(roomId);
        const appliances = await db.prepare('SELECT * FROM Assets WHERE room_id = ?').all(roomId);
        const maintenanceHistory = await db.prepare('SELECT * FROM MaintenanceRequests WHERE room_id = ?').all(roomId);
        const alerts = await db.prepare("SELECT * FROM Alerts WHERE room_id = ? AND status != 'Resolved'").all(roomId);
        return sendJson(res, 200, { room, inventory, appliances, maintenanceHistory, alerts });
      }

      if (pathname.startsWith('/api/ops/rooms/') && req.method === 'PATCH') {
        const roomId = pathname.split('/').pop();
        const { cleaning_status, inventory_status, maintenance_status } = await readBody(req);
        const existingRoom = await db.prepare('SELECT * FROM Rooms WHERE id = ?').get(roomId);
        if (!existingRoom) return sendJson(res, 404, { error: 'Room not found' });
        if (denyWrongVilla(existingRoom.property_id)) return;
        await db.prepare(
          `UPDATE Rooms
           SET cleaning_status = COALESCE(?, cleaning_status),
               inventory_status = COALESCE(?, inventory_status),
               maintenance_status = COALESCE(?, maintenance_status)
           WHERE id = ?`
        ).run(cleaning_status ?? null, inventory_status ?? null, maintenance_status ?? null, roomId);
        await logAudit(user.id, 'ROOM_UPDATE', 'Room', roomId, `Updated room ${roomId}`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/inventory' && req.method === 'GET') {
        const stock = await db.prepare(
          `SELECT s.*, i.sku, i.name as item_name, i.unit, c.name as category_name,
                  loc.name as location_name, loc.location_type, loc.property_id, loc.room_id
           FROM InventoryStock s
           JOIN InventoryItems i ON i.id = s.item_id
           JOIN InventoryCategories c ON c.id = i.category_id
           JOIN InventoryLocations loc ON loc.id = s.location_id
           ${assignedVillaId ? 'WHERE (loc.property_id = ? OR loc.property_id IS NULL)' : ''}
           ORDER BY loc.location_type, i.name`
        ).all(...(assignedVillaId ? [assignedVillaId] : []));
        return sendJson(res, 200, { stock });
      }

      // Atomic Stock Transfer (Test 2 & Test 9)
      if (pathname === '/api/ops/inventory/transfer' && req.method === 'POST') {
        const { itemId, fromLocationId, toLocationId, quantity } = await readBody(req);
        const qty = Number(quantity);
        if (!itemId || !fromLocationId || !toLocationId || !Number.isInteger(qty) || qty <= 0) {
          return sendJson(res, 400, { error: 'Invalid transfer parameters' });
        }
        if (assignedVillaId) {
          const fromLoc = await db.prepare('SELECT property_id FROM InventoryLocations WHERE id = ?').get(fromLocationId);
          const toLoc = await db.prepare('SELECT property_id FROM InventoryLocations WHERE id = ?').get(toLocationId);
          if (denyWrongVilla(fromLoc?.property_id || undefined)) return;
          if (denyWrongVilla(toLoc?.property_id || undefined)) return;
        }

        const result = await withTransaction(async () => {
          const source = await db
            .prepare('SELECT * FROM InventoryStock WHERE item_id = ? AND location_id = ?')
            .get(itemId, fromLocationId);
          if (!source || source.quantity_available < qty) {
            throw new Error('INSUFFICIENT_STOCK');
          }

          await db.prepare(
            "UPDATE InventoryStock SET quantity_available = quantity_available - ?, updated_at = datetime('now') WHERE id = ?"
          ).run(qty, source.id);

          const dest = await db
            .prepare('SELECT * FROM InventoryStock WHERE item_id = ? AND location_id = ?')
            .get(itemId, toLocationId);
          if (dest) {
            await db.prepare(
              "UPDATE InventoryStock SET quantity_available = quantity_available + ?, updated_at = datetime('now') WHERE id = ?"
            ).run(qty, dest.id);
          } else {
            await db.prepare(
              'INSERT INTO InventoryStock (id, item_id, location_id, quantity_available, responsible_user_id) VALUES (?, ?, ?, ?, ?)'
            ).run(`STK-${crypto.randomUUID().slice(0, 8)}`, itemId, toLocationId, qty, user.id);
          }

          const txId = `TX-${crypto.randomUUID().slice(0, 8)}`;
          await db.prepare(
            "INSERT INTO StockTransactions (id, item_id, from_location_id, to_location_id, quantity, transaction_type, performed_by, notes) VALUES (?, ?, ?, ?, ?, 'transfer', ?, ?)"
          ).run(txId, itemId, fromLocationId, toLocationId, qty, user.id, `Transferred ${qty} units`);

          // Auto-check if room shortage is now resolved
          const loc = await db.prepare('SELECT room_id FROM InventoryLocations WHERE id = ?').get(toLocationId);
          if (loc?.room_id) {
            const reqRow = await db
              .prepare('SELECT required_quantity FROM RoomInventoryRequirements WHERE room_id = ? AND item_id = ?')
              .get(loc.room_id, itemId);
            const updatedDest = await db
              .prepare('SELECT quantity_available FROM InventoryStock WHERE item_id = ? AND location_id = ?')
              .get(itemId, toLocationId);
            if (reqRow && updatedDest && updatedDest.quantity_available >= reqRow.required_quantity) {
              await db.prepare(
                "UPDATE Alerts SET status = 'Resolved' WHERE dedupe_key = ?"
              ).run(`shortage:${loc.room_id}:${itemId}`);
              await db.prepare("UPDATE Rooms SET inventory_status = 'Healthy' WHERE id = ?").run(loc.room_id);
            }
          }

          await logAudit(user.id, 'STOCK_TRANSFER', 'StockTransaction', txId, `${qty} x ${itemId}`);
          return { txId };
        });

        return sendJson(res, 200, { ok: true, ...result });
      }

      // Stock Movement (damage, restock, consume, adjust)
      if (pathname === '/api/ops/inventory/movement' && req.method === 'POST') {
        const { itemId, locationId, movementType, quantity, notes } = await readBody(req);
        const qty = Number(quantity);
        if (!itemId || !locationId || !movementType || !Number.isInteger(qty) || qty <= 0) {
          return sendJson(res, 400, { error: 'Invalid movement parameters' });
        }
        if (assignedVillaId) {
          const loc = await db.prepare('SELECT property_id FROM InventoryLocations WHERE id = ?').get(locationId);
          if (denyWrongVilla(loc?.property_id || undefined)) return;
        }
        const txId = await withTransaction(async () => {
          const stock = await db
            .prepare('SELECT * FROM InventoryStock WHERE item_id = ? AND location_id = ?')
            .get(itemId, locationId);
          if (movementType === 'damage' || movementType === 'consume') {
            if (!stock || stock.quantity_available < qty) throw new Error('INSUFFICIENT_STOCK');
            if (movementType === 'damage') {
              await db.prepare(
                "UPDATE InventoryStock SET quantity_available = quantity_available - ?, quantity_damaged = quantity_damaged + ?, updated_at = datetime('now') WHERE id = ?"
              ).run(qty, qty, stock.id);
            } else {
              await db.prepare(
                "UPDATE InventoryStock SET quantity_available = quantity_available - ?, updated_at = datetime('now') WHERE id = ?"
              ).run(qty, stock.id);
            }
          } else if (movementType === 'restock') {
            if (stock) {
              await db.prepare(
                "UPDATE InventoryStock SET quantity_available = quantity_available + ?, updated_at = datetime('now') WHERE id = ?"
              ).run(qty, stock.id);
            } else {
              await db.prepare(
                'INSERT INTO InventoryStock (id, item_id, location_id, quantity_available, responsible_user_id) VALUES (?, ?, ?, ?, ?)'
              ).run(`STK-${crypto.randomUUID().slice(0, 8)}`, itemId, locationId, qty, user.id);
            }
          }
          const id = `TX-${crypto.randomUUID().slice(0, 8)}`;
          await db.prepare(
            'INSERT INTO StockTransactions (id, item_id, from_location_id, to_location_id, quantity, transaction_type, performed_by, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(id, itemId, locationId, locationId, qty, movementType, user.id, notes || movementType);
          return id;
        });
        return sendJson(res, 200, { ok: true, txId });
      }

      // Configure Room Inventory Requirements
      if (pathname === '/api/ops/inventory/requirements' && req.method === 'POST') {
        const { roomId, itemId, requiredQuantity } = await readBody(req);
        if (!roomId || !itemId || Number(requiredQuantity) < 0) {
          return sendJson(res, 400, { error: 'roomId, itemId, and non-negative requiredQuantity required' });
        }
        const requirementRoom = await db.prepare('SELECT * FROM Rooms WHERE id = ?').get(roomId);
        if (!requirementRoom) return sendJson(res, 404, { error: 'Room not found' });
        if (denyWrongVilla(requirementRoom.property_id)) return;
        await db.prepare(
          `INSERT INTO RoomInventoryRequirements (id, room_id, item_id, required_quantity)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(room_id, item_id) DO UPDATE SET required_quantity = excluded.required_quantity`
        ).run(`REQ-${crypto.randomUUID().slice(0, 6)}`, roomId, itemId, Number(requiredQuantity));
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/reservations' && req.method === 'GET') {
        const requestedPropertyId = url.searchParams.get('property_id')?.trim() || '';
        if (denyWrongVilla(requestedPropertyId || undefined)) return;
        const propertyId = assignedVillaId || requestedPropertyId;
        const query = `
          SELECT r.*, p.name AS property_name, g.full_name AS guest_name, g.email AS guest_email, rm.name AS room_name
          FROM Reservations r
          JOIN Properties p ON p.id = r.property_id
          JOIN Guests g ON g.id = r.guest_id
          LEFT JOIN Rooms rm ON rm.id = r.room_id`;
        const reservations = propertyId
          ? await db.prepare(`${query} WHERE r.property_id = ? ORDER BY r.check_in ASC`).all(propertyId)
          : await db.prepare(`${query} ORDER BY r.check_in ASC`).all();
        return sendJson(res, 200, { reservations });
      }

      if (pathname.startsWith('/api/ops/reservations/') && pathname.endsWith('/status') && req.method === 'PATCH') {
        const resId = pathname.split('/')[4];
        const { status } = await readBody(req);
        if (!['Pending', 'Confirmed', 'Checked-In', 'Checked-Out', 'Cancelled'].includes(status)) {
          return sendJson(res, 400, { error: 'Invalid reservation status' });
        }
        const existingReservation = await db.prepare('SELECT * FROM Reservations WHERE id = ?').get(resId);
        if (!existingReservation) return sendJson(res, 404, { error: 'Booking not found' });
        if (denyWrongVilla(existingReservation.property_id)) return;
        await withTransaction(async () => {
          const existing = await db.prepare('SELECT * FROM Reservations WHERE id = ?').get(resId);
          if (!existing) throw new Error('NOT_FOUND');
          await db.prepare('UPDATE Reservations SET status = ? WHERE id = ?').run(status, resId);
          if (status === 'Checked-Out' && existing.status !== 'Checked-Out') {
            await createCheckoutTurnoverTask(existing.property_id, existing.check_out, existing.check_out_time);
          }
          await logAudit(user.id, 'RESERVATION_STATUS_OPS', 'Reservation', resId, `Ops status -> ${status}`);
        });
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/guests' && req.method === 'GET') {
        const guests = await db
          .prepare(
            `SELECT g.id, g.full_name, g.email, g.phone, g.preferences, g.created_at,
                    COUNT(r.id) AS booking_count,
                    COALESCE(SUM(CASE WHEN r.status = 'Cancelled' THEN 0 ELSE r.total_gbp END), 0) AS total_spent_gbp,
                    MAX(r.check_in) AS last_check_in
             FROM Guests g
             LEFT JOIN Reservations r ON r.guest_id = g.id ${assignedVillaId ? 'AND r.property_id = ?' : ''}
             ${assignedVillaId ? 'WHERE EXISTS (SELECT 1 FROM Reservations rx WHERE rx.guest_id = g.id AND rx.property_id = ?)' : ''}
             GROUP BY g.id
             ORDER BY g.full_name`
          )
          .all(...(assignedVillaId ? [assignedVillaId, assignedVillaId] : []));
        return sendJson(res, 200, { guests });
      }

      if (pathname === '/api/ops/staff' && req.method === 'GET') {
        const rows = await db
          .prepare(
            `SELECT u.id, u.email, u.full_name, u.department, u.mobile, u.is_active, u.villa_id, p.name AS villa_name, u.created_at,
                    GROUP_CONCAT(r.id) AS role_ids, GROUP_CONCAT(r.name) AS role_names, GROUP_CONCAT(r.scope) AS role_scopes
             FROM Users u
             LEFT JOIN UserRoles ur ON ur.user_id = u.id
             LEFT JOIN Roles r ON r.id = ur.role_id
             LEFT JOIN Properties p ON p.id = u.villa_id
             ${assignedVillaId ? "WHERE (u.villa_id = ? OR EXISTS (SELECT 1 FROM UserRoles ur2 JOIN Roles r2 ON r2.id = ur2.role_id WHERE ur2.user_id = u.id AND r2.scope = 'super'))" : ''}
             GROUP BY u.id
             ORDER BY u.full_name`
          )
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        const staff = rows.map((r) => ({
          ...r,
          role_ids: r.role_ids ? r.role_ids.split(',') : [],
          role_names: r.role_names ? r.role_names.split(',') : [],
          role_scopes: r.role_scopes ? r.role_scopes.split(',') : [],
        }));
        return sendJson(res, 200, { staff, users: staff });
      }

      if (pathname === '/api/ops/alerts' && req.method === 'GET') {
        const requestedPropertyId = url.searchParams.get('property_id')?.trim() || '';
        if (denyWrongVilla(requestedPropertyId || undefined)) return;
        const propertyId = assignedVillaId || requestedPropertyId;
        const alerts = await db
          .prepare(
            `SELECT a.*, p.name as property_name, r.name as room_name, u.full_name as assigned_name
             FROM Alerts a
             JOIN Properties p ON p.id = a.property_id
             LEFT JOIN Rooms r ON r.id = a.room_id
             LEFT JOIN Users u ON u.id = a.assigned_to
             ${propertyId ? 'WHERE a.property_id = ?' : ''}
             ORDER BY CASE a.priority WHEN 'CRITICAL' THEN 1 WHEN 'URGENT' THEN 2 WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 4 ELSE 5 END, a.created_at DESC`
          )
          .all(...(propertyId ? [propertyId] : []));
        return sendJson(res, 200, { alerts });
      }

      if (pathname.startsWith('/api/ops/alerts/') && req.method === 'PATCH') {
        const alertId = pathname.split('/').pop();
        const { status } = await readBody(req);
        const existingAlert = await db.prepare('SELECT * FROM Alerts WHERE id = ?').get(alertId);
        if (!existingAlert) return sendJson(res, 404, { error: 'Alert not found' });
        if (denyWrongVilla(existingAlert.property_id)) return;
        await db.prepare("UPDATE Alerts SET status = ?, created_at = datetime('now') WHERE id = ?").run(status, alertId);
        await logAudit(user.id, 'ALERT_UPDATE', 'Alert', alertId, `Status -> ${status}`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/assets' && req.method === 'GET') {
        const assets = await db
          .prepare(
            `SELECT a.*, p.name as property_name, r.name as room_name
             FROM Assets a
             JOIN Properties p ON p.id = a.property_id
             LEFT JOIN Rooms r ON r.id = a.room_id
             ${assignedVillaId ? 'WHERE a.property_id = ?' : ''}`
          )
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        return sendJson(res, 200, { assets });
      }

      if (pathname === '/api/ops/assets' && req.method === 'POST') {
        const { property_id, room_id, name, brand, model, serial_number, status } = await readBody(req);
        if (!property_id || !name) return sendJson(res, 400, { error: 'property_id and name required' });
        if (denyWrongVilla(property_id)) return;
        const id = `AST-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await db.prepare(
          `INSERT INTO Assets (id, property_id, room_id, name, brand, model, serial_number, status, last_inspection)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, date('now'))`
        ).run(id, property_id, room_id ?? null, name, brand ?? null, model ?? null, serial_number ?? null, status || 'WORKING');
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.startsWith('/api/ops/assets/') && req.method === 'PATCH') {
        const assetId = pathname.split('/').pop();
        const { status } = await readBody(req);
        const existingAsset = await db.prepare('SELECT * FROM Assets WHERE id = ?').get(assetId);
        if (!existingAsset) return sendJson(res, 404, { error: 'Asset not found' });
        if (denyWrongVilla(existingAsset.property_id)) return;
        await withTransaction(async () => {
          await db.prepare('UPDATE Assets SET status = ? WHERE id = ?').run(status, assetId);
          if (['NOT WORKING', 'UNDER MAINTENANCE', 'MINOR FAULT', 'REPLACEMENT REQUIRED'].includes(status)) {
            const asset = await db.prepare('SELECT * FROM Assets WHERE id = ?').get(assetId);
            if (asset) {
              const dedupe = `asset:${asset.id}`;
              await db.prepare(
                `INSERT OR IGNORE INTO Alerts (id, property_id, room_id, category, dedupe_key, description, shortage_or_fault, priority, assigned_to, status, due_date)
                 VALUES (?, ?, ?, 'Appliance Fault', ?, ?, ?, 'CRITICAL', 'usr-tech', 'Open', date('now'))`
              ).run(`ALT-${crypto.randomUUID().slice(0, 6)}`, asset.property_id, asset.room_id, dedupe, `${asset.name} is ${status}`, status);

              const faultTitle = `${asset.name} — ${status}`;
              const existingFault = await db
                .prepare(
                  "SELECT id FROM MaintenanceRequests WHERE asset_id = ? AND status NOT IN ('Completed', 'Verified') LIMIT 1"
                )
                .get(asset.id);
              if (existingFault) {
                // Same fault already being tracked — refresh it to the latest status
                // instead of adding another identical request every time status is saved.
                await db.prepare('UPDATE MaintenanceRequests SET title = ? WHERE id = ?').run(faultTitle, existingFault.id);
              } else {
                await db.prepare(
                  `INSERT INTO MaintenanceRequests (id, property_id, room_id, asset_id, category, title, priority, status, assigned_to)
                   VALUES (?, ?, ?, ?, 'Appliances', ?, 'CRITICAL', 'Assigned', 'usr-tech')`
                ).run(`MNT-${crypto.randomUUID().slice(0, 6)}`, asset.property_id, asset.room_id, asset.id, faultTitle);
              }
            }
          }
        });
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/housekeeping' && req.method === 'GET') {
        await activateDueHousekeepingTasks();
        const requestedPropertyId = url.searchParams.get('property_id')?.trim() || '';
        if (denyWrongVilla(requestedPropertyId || undefined)) return;
        const propertyId = assignedVillaId || requestedPropertyId;
        const tasks = await db
          .prepare(
            `SELECT h.*, p.name as property_name, r.name as room_name, u.full_name as assignee_name
             FROM HousekeepingTasks h
             JOIN Properties p ON p.id = h.property_id
             JOIN Rooms r ON r.id = h.room_id
             LEFT JOIN Users u ON u.id = h.assigned_to
             ${propertyId ? 'WHERE h.property_id = ?' : ''}`
          )
          .all(...(propertyId ? [propertyId] : []));
        return sendJson(res, 200, { tasks });
      }

      if (pathname.startsWith('/api/ops/housekeeping/') && req.method === 'PATCH') {
        const id = pathname.split('/').pop();
        const { status, checklist_completed, inspection_status, inspection_notes } = await readBody(req);
        const existing = await db.prepare('SELECT * FROM HousekeepingTasks WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: 'Housekeeping task not found' });
        if (denyWrongVilla(existing.property_id)) return;
        if (
          inspection_status !== undefined &&
          inspection_status !== null &&
          String(inspection_status).trim() &&
          !['All Good', 'Attention Needed', 'Not OK'].includes(String(inspection_status).trim())
        ) {
          return sendJson(res, 400, { error: 'Invalid inspection status' });
        }
        const nextChecklist = checklist_completed !== undefined ? (checklist_completed ? 1 : 0) : existing.checklist_completed;
        if (status === 'Room Ready' && !nextChecklist) {
          return sendJson(res, 400, { error: 'Mandatory checklist must be completed before marking Room Ready' });
        }
        await withTransaction(async () => {
          await db.prepare(
            `UPDATE HousekeepingTasks
             SET status = COALESCE(?, status), checklist_completed = ?,
                 inspection_status = COALESCE(?, inspection_status), inspection_notes = COALESCE(?, inspection_notes)
             WHERE id = ?`
          ).run(
            status ?? null,
            nextChecklist,
            inspection_status !== undefined ? String(inspection_status).trim() || null : null,
            inspection_notes !== undefined ? String(inspection_notes) : null,
            id
          );
          if (status) {
            await db.prepare('UPDATE Rooms SET cleaning_status = ? WHERE id = ?').run(status, existing.room_id);
          }
        });
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/laundry' && req.method === 'GET') {
        const requestedPropertyId = url.searchParams.get('property_id')?.trim() || '';
        if (denyWrongVilla(requestedPropertyId || undefined)) return;
        const propertyId = assignedVillaId || requestedPropertyId;
        const records = await db
          .prepare(
            `SELECT l.*, p.name as property_name, i.name as item_name
             FROM LaundryRecords l
             JOIN Properties p ON p.id = l.property_id
             JOIN InventoryItems i ON i.id = l.item_id
             ${propertyId ? 'WHERE l.property_id = ?' : ''}`
          )
          .all(...(propertyId ? [propertyId] : []));
        return sendJson(res, 200, { records });
      }

      if (pathname === '/api/ops/laundry' && req.method === 'POST') {
        const { property_id, item_id, quantity, stage } = await readBody(req);
        if (!property_id || !item_id || Number(quantity) <= 0) {
          return sendJson(res, 400, { error: 'property_id, item_id, and positive quantity required' });
        }
        if (denyWrongVilla(property_id)) return;
        const id = `LND-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        const stg = stage || 'Dirty';
        await withTransaction(async () => {
          await db.prepare(
            'INSERT INTO LaundryRecords (id, property_id, item_id, quantity, stage) VALUES (?, ?, ?, ?, ?)'
          ).run(id, property_id, item_id, Number(quantity), stg);

          if (stg === 'Damaged' || stg === 'Missing') {
            await db.prepare(
              `INSERT OR IGNORE INTO Alerts (id, property_id, category, dedupe_key, description, shortage_or_fault, priority, assigned_to, status, due_date)
               VALUES (?, ?, 'Laundry & Linen', ?, ?, ?, 'HIGH', 'usr-hk', 'Open', date('now'))`
            ).run(`ALT-${crypto.randomUUID().slice(0, 6)}`, property_id, `laundry:${id}`, `${quantity} linen units marked ${stg}`, `${stg}: ${quantity}`);
          }
        });
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname === '/api/ops/laundry/summary' && req.method === 'GET') {
        const laundryScopeWhere = assignedVillaId ? 'property_id = ? AND ' : '';
        const laundryScopeArgs = assignedVillaId ? [assignedVillaId] : [];
        const cleanUsable = Number((await db
          .prepare(
            `SELECT COALESCE(SUM(s.quantity_available), 0) as total
             FROM InventoryStock s
             JOIN InventoryLocations loc ON loc.id = s.location_id
             WHERE loc.location_type IN ('warehouse', 'property_storage', 'room') ${assignedVillaId ? 'AND loc.property_id = ?' : ''}`
          )
          .get(...laundryScopeArgs)).total || 0);
        const dirty = Number((await db.prepare(`SELECT COALESCE(SUM(quantity), 0) as total FROM LaundryRecords WHERE ${laundryScopeWhere}stage = 'Dirty'`).get(...laundryScopeArgs)).total || 0);
        const processing = Number((await db.prepare(`SELECT COALESCE(SUM(quantity), 0) as total FROM LaundryRecords WHERE ${laundryScopeWhere}stage IN ('Washing', 'Drying', 'Ironing')`).get(...laundryScopeArgs)).total || 0);
        const ready = Number((await db.prepare(`SELECT COALESCE(SUM(quantity), 0) as total FROM LaundryRecords WHERE ${laundryScopeWhere}stage = 'Ready'`).get(...laundryScopeArgs)).total || 0);
        const damaged = Number((await db.prepare(`SELECT COALESCE(SUM(quantity), 0) as total FROM LaundryRecords WHERE ${laundryScopeWhere}stage = 'Damaged'`).get(...laundryScopeArgs)).total || 0);
        const missing = Number((await db.prepare(`SELECT COALESCE(SUM(quantity), 0) as total FROM LaundryRecords WHERE ${laundryScopeWhere}stage = 'Missing'`).get(...laundryScopeArgs)).total || 0);
        return sendJson(res, 200, { cleanUsable, dirty, processing, ready, damaged, missing });
      }

      if (pathname.startsWith('/api/ops/laundry/') && req.method === 'PATCH') {
        const id = pathname.split('/').pop();
        const { stage } = await readBody(req);
        const existingLaundry = await db.prepare('SELECT * FROM LaundryRecords WHERE id = ?').get(id);
        if (!existingLaundry) return sendJson(res, 404, { error: 'Laundry record not found' });
        if (denyWrongVilla(existingLaundry.property_id)) return;
        await db.prepare("UPDATE LaundryRecords SET stage = ?, updated_at = datetime('now') WHERE id = ?").run(stage, id);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/maintenance' && req.method === 'GET') {
        const requests = await db
          .prepare(
            `SELECT m.*, p.name as property_name, r.name as room_name, u.full_name as assignee_name
             FROM MaintenanceRequests m
             JOIN Properties p ON p.id = m.property_id
             LEFT JOIN Rooms r ON r.id = m.room_id
             LEFT JOIN Users u ON u.id = m.assigned_to
             ${assignedVillaId ? 'WHERE m.property_id = ?' : ''}
             ORDER BY m.created_at DESC`
          )
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        return sendJson(res, 200, { requests });
      }

      if (pathname === '/api/ops/maintenance' && req.method === 'POST') {
        const {
          property_id,
          room_id,
          category,
          title,
          description,
          priority,
          assigned_to,
          estimated_cost_gbp,
          due_date,
        } = await readBody(req);
        if (!property_id || !title) {
          return sendJson(res, 400, { error: 'Property and title are required' });
        }
        if (denyWrongVilla(property_id)) return;
        const prio = priority || 'HIGH';
        if (!['CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'LOW'].includes(prio)) {
          return sendJson(res, 400, { error: 'Invalid priority' });
        }
        const id = `MNT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await db.prepare(
          `INSERT INTO MaintenanceRequests (id, property_id, room_id, category, title, description, priority, status, assigned_to, estimated_cost_gbp, due_date)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?)`
        ).run(
          id,
          property_id,
          room_id || null,
          String(category || 'General').trim() || 'General',
          String(title).trim(),
          description ? String(description).trim() : null,
          prio,
          assigned_to || null,
          Number(estimated_cost_gbp || 0),
          due_date || null
        );
        await logAudit(user.id, 'MAINTENANCE_CREATE', 'MaintenanceRequest', id, String(title).trim());
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.startsWith('/api/ops/maintenance/') && req.method === 'PATCH') {
        const id = pathname.split('/').pop();
        const { status } = await readBody(req);
        const existingMaintenance = await db.prepare('SELECT * FROM MaintenanceRequests WHERE id = ?').get(id);
        if (!existingMaintenance) return sendJson(res, 404, { error: 'Maintenance request not found' });
        if (denyWrongVilla(existingMaintenance.property_id)) return;
        await db.prepare('UPDATE MaintenanceRequests SET status = ? WHERE id = ?').run(status, id);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/tasks' && req.method === 'GET') {
        const tasks = await db
          .prepare(
            `SELECT t.*, p.name as property_name, r.name as room_name, u.full_name as assignee_name
             FROM Tasks t
             JOIN Properties p ON p.id = t.property_id
             LEFT JOIN Rooms r ON r.id = t.room_id
             LEFT JOIN Users u ON u.id = t.assigned_to
             ${assignedVillaId ? 'WHERE t.property_id = ?' : ''}
             ORDER BY t.created_at DESC`
          )
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        return sendJson(res, 200, { tasks });
      }

      if (pathname === '/api/ops/tasks' && req.method === 'POST') {
        const { property_id, room_id, category, description, priority, assigned_to, due_date } = await readBody(req);
        if (!property_id || !description) return sendJson(res, 400, { error: 'property_id and description required' });
        if (denyWrongVilla(property_id)) return;
        const id = `TSK-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await db.prepare(
          "INSERT INTO Tasks (id, property_id, room_id, category, description, priority, assigned_to, status, due_date) VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?)"
        ).run(id, property_id, room_id ?? null, category || 'Operations', description, priority || 'URGENT', assigned_to || 'usr-inv', due_date ?? null);
        await logAudit(user.id, 'TASK_CREATE', 'Task', id, description);
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname === '/api/ops/tasks/escalate' && req.method === 'POST') {
        const overdue = await db.prepare(`SELECT * FROM Tasks WHERE status = 'Pending' AND priority IN ('CRITICAL', 'URGENT') ${assignedVillaId ? 'AND property_id = ?' : ''}`).all(...(assignedVillaId ? [assignedVillaId] : []));
        for (const t of overdue) {
          await db.prepare("UPDATE Tasks SET status = 'Overdue', assigned_to = 'usr-ops' WHERE id = ?").run(t.id);
          await logAudit(user.id, 'TASK_ESCALATED', 'Task', t.id, `Escalated to Operations Manager`);
        }
        return sendJson(res, 200, { escalated: overdue.length });
      }

      if (pathname.startsWith('/api/ops/tasks/') && req.method === 'PATCH') {
        const id = pathname.split('/').pop();
        const { status } = await readBody(req);
        const existingTask = await db.prepare('SELECT * FROM Tasks WHERE id = ?').get(id);
        if (!existingTask) return sendJson(res, 404, { error: 'Task not found' });
        if (denyWrongVilla(existingTask.property_id)) return;
        await db.prepare('UPDATE Tasks SET status = ? WHERE id = ?').run(status, id);
        return sendJson(res, 200, { ok: true });
      }

      // Phase 08: Facilities, Utilities & Safety Inspection
      if (pathname === '/api/ops/facilities/inspect' && req.method === 'POST') {
        const { property_id, room_id, category, item_name, result, severity, notes } = await readBody(req);
        if (!property_id || !category || !item_name || !result) {
          return sendJson(res, 400, { error: 'property_id, category, item_name, and result are required' });
        }
        if (denyWrongVilla(property_id)) return;
        const id = `FAC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await withTransaction(async () => {
          if (result === 'FAIL') {
            const prio = severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH';
            await db.prepare(
              `INSERT OR IGNORE INTO Alerts (id, property_id, room_id, category, dedupe_key, description, shortage_or_fault, priority, assigned_to, status, due_date)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'usr-tech', 'Open', date('now'))`
            ).run(`ALT-${crypto.randomUUID().slice(0, 6)}`, property_id, room_id ?? null, category, `facility:${id}`, `${category}: ${item_name} FAILED (${notes || 'Inspection failed'})`, 'FAIL', prio);

            const faultTitle = `${item_name} — Inspection Failure`;
            const existingFault = await db
              .prepare(
                "SELECT id FROM MaintenanceRequests WHERE title = ? AND property_id = ? AND status NOT IN ('Completed', 'Verified') LIMIT 1"
              )
              .get(faultTitle, property_id);
            if (!existingFault) {
              await db.prepare(
                `INSERT INTO MaintenanceRequests (id, property_id, room_id, category, title, priority, status, assigned_to)
                 VALUES (?, ?, ?, ?, ?, ?, 'Assigned', 'usr-tech')`
              ).run(`MNT-${crypto.randomUUID().slice(0, 6)}`, property_id, room_id ?? null, category, faultTitle, prio);
            }

            if (prio === 'CRITICAL' && room_id) {
              await db.prepare("UPDATE Rooms SET maintenance_status = 'Out of Service' WHERE id = ?").run(room_id);
            }
          }
          await logAudit(user.id, 'FACILITY_INSPECT', 'Facility', id, `${category} / ${item_name}: ${result}`);
        });
        return sendJson(res, 201, { ok: true, id });
      }

      // Phase 09: Turnover Inspections & Before/After Comparison
      if (pathname === '/api/ops/inspections' && req.method === 'POST') {
        const { reservation_id, property_id, stage, items } = await readBody(req);
        if (!reservation_id || !property_id || !stage || !Array.isArray(items)) {
          return sendJson(res, 400, { error: 'reservation_id, property_id, stage, and items[] required' });
        }
        if (denyWrongVilla(property_id)) return;
        const id = `INSP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await db.prepare(
          'INSERT INTO TurnoverInspections (id, reservation_id, property_id, stage, items_json, inspector_id) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(id, reservation_id, property_id, stage, JSON.stringify(items), user.id);
        await logAudit(user.id, 'INSPECTION_RECORD', 'TurnoverInspection', id, `${stage} for ${reservation_id}`);
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.startsWith('/api/ops/inspections/compare/') && req.method === 'GET') {
        const reservationId = pathname.split('/').pop();
        const pre = await db
          .prepare("SELECT * FROM TurnoverInspections WHERE reservation_id = ? AND stage = 'pre_arrival' ORDER BY created_at DESC LIMIT 1")
          .get(reservationId);
        const post = await db
          .prepare("SELECT * FROM TurnoverInspections WHERE reservation_id = ? AND stage = 'post_departure' ORDER BY created_at DESC LIMIT 1")
          .get(reservationId);
        if (pre && denyWrongVilla(pre.property_id)) return;
        if (!pre || !post) return sendJson(res, 404, { error: 'Both pre_arrival and post_departure inspections required' });

        const preItems = JSON.parse(pre.items_json);
        const postItems = JSON.parse(post.items_json);
        const postMap = new Map(postItems.map((i) => [i.item, i]));

        const comparisons = preItems.map((b) => {
          const a = postMap.get(b.item) || { qty: 0, condition: 'Missing' };
          return {
            item: b.item,
            before_qty: b.qty,
            after_qty: a.qty,
            qty_diff: a.qty - b.qty,
            before_condition: b.condition,
            after_condition: a.condition,
            condition_changed: b.condition !== a.condition,
          };
        });
        return sendJson(res, 200, { reservationId, comparisons });
      }

      if (pathname === '/api/ops/inspections/ready-gate' && req.method === 'POST') {
        const { property_id } = await readBody(req);
        if (assignedVillaId && property_id !== assignedVillaId) {
          return sendJson(res, 403, { error: 'This villa is not assigned to your account.' });
        }
        const criticalAlerts = (await db
          .prepare("SELECT COUNT(*) as c FROM Alerts WHERE property_id = ? AND priority = 'CRITICAL' AND status != 'Resolved'")
          .get(property_id)).c;
        const outOfService = (await db
          .prepare("SELECT COUNT(*) as c FROM Rooms WHERE property_id = ? AND maintenance_status = 'Out of Service'")
          .get(property_id)).c;
        if (criticalAlerts > 0 || outOfService > 0) {
          return sendJson(res, 409, {
            ready: false,
            error: 'Guest Readiness Gate blocked: unresolved CRITICAL alerts or Out of Service rooms exist',
          });
        }
        return sendJson(res, 200, { ready: true });
      }

      // Phase 10: Suppliers, Purchase Orders & Overdue Maintenance
      if (pathname === '/api/ops/suppliers' && req.method === 'GET') {
        const suppliers = await db.prepare('SELECT * FROM Suppliers ORDER BY name').all();
        return sendJson(res, 200, { suppliers });
      }

      if (pathname === '/api/ops/purchase-orders' && req.method === 'GET') {
        const purchaseOrders = await db
          .prepare(
            `SELECT po.*, s.name AS supplier_name, i.name AS item_name, i.unit AS item_unit
             FROM PurchaseOrders po
             JOIN Suppliers s ON s.id = po.supplier_id
             JOIN InventoryItems i ON i.id = po.item_id
             ${assignedVillaId ? 'WHERE po.property_id = ?' : ''}
             ORDER BY po.created_at DESC`
          )
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        return sendJson(res, 200, { purchaseOrders });
      }

      if (pathname === '/api/ops/suppliers' && req.method === 'POST') {
        const { name, contact_email, category, lead_time_days } = await readBody(req);
        const id = `SUP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await db.prepare('INSERT INTO Suppliers (id, name, contact_email, category, lead_time_days) VALUES (?, ?, ?, ?, ?)').run(
          id, name, contact_email ?? null, category || 'General', Number(lead_time_days || 3)
        );
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname === '/api/ops/purchase-orders' && req.method === 'POST') {
        const { supplier_id, item_id, property_id, quantity, total_cost_gbp, expected_date } = await readBody(req);
        if (denyWrongVilla(property_id || undefined)) return;
        const id = `PO-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await db.prepare(
          "INSERT INTO PurchaseOrders (id, supplier_id, item_id, property_id, quantity, total_cost_gbp, status, expected_date) VALUES (?, ?, ?, ?, ?, ?, 'Ordered', ?)"
        ).run(id, supplier_id, item_id, assignedVillaId || property_id || null, Number(quantity), Number(total_cost_gbp || 0), expected_date ?? null);
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.startsWith('/api/ops/purchase-orders/') && req.method === 'PATCH') {
        const poId = pathname.split('/').pop();
        const { status } = await readBody(req);
        const existingPo = await db.prepare('SELECT * FROM PurchaseOrders WHERE id = ?').get(poId);
        if (!existingPo) return sendJson(res, 404, { error: 'Purchase order not found' });
        if (denyWrongVilla(existingPo.property_id || undefined)) return;
        await withTransaction(async () => {
          const po = await db.prepare('SELECT * FROM PurchaseOrders WHERE id = ?').get(poId);
          if (!po) throw new Error('NOT_FOUND');
          await db.prepare('UPDATE PurchaseOrders SET status = ? WHERE id = ?').run(status, poId);
          if (status === 'Delayed') {
            const item = await db.prepare('SELECT name FROM InventoryItems WHERE id = ?').get(po.item_id);
            const itemLabel = item ? `${item.name} × ${po.quantity}` : `${po.quantity} units`;
            await db.prepare(
              `INSERT OR IGNORE INTO Alerts (id, property_id, category, dedupe_key, description, shortage_or_fault, priority, assigned_to, status, due_date)
               VALUES (?, 'VILLA-01', 'Procurement', ?, ?, 'Delayed Delivery', 'HIGH', 'usr-inv', 'Open', date('now'))`
            ).run(`ALT-${crypto.randomUUID().slice(0, 6)}`, `po-delay:${poId}`, `Purchase Order ${poId} (${itemLabel}) delivery delayed`);
          } else if (status === 'Delivered') {
            await db.prepare(
              "UPDATE InventoryStock SET quantity_available = quantity_available + ?, updated_at = datetime('now') WHERE item_id = ? AND location_id = 'LOC-WAREHOUSE'"
            ).run(po.quantity, po.item_id);
          }
        });
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/ops/maintenance/check-overdue' && req.method === 'POST') {
        const overdue = await db
          .prepare(`SELECT * FROM MaintenanceRequests WHERE status != 'Verified' AND due_date IS NOT NULL AND due_date < date('now') ${assignedVillaId ? 'AND property_id = ?' : ''}`)
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        for (const m of overdue) {
          await db.prepare(
            `INSERT OR IGNORE INTO Alerts (id, property_id, room_id, category, dedupe_key, description, shortage_or_fault, priority, assigned_to, status, due_date)
             VALUES (?, ?, ?, 'Overdue Maintenance', ?, ?, 'Overdue', 'URGENT', 'usr-tech', 'Open', date('now'))`
          ).run(`ALT-${crypto.randomUUID().slice(0, 6)}`, m.property_id, m.room_id, `overdue-mnt:${m.id}`, `Overdue maintenance: ${m.title}`);
        }
        return sendJson(res, 200, { overdueCount: overdue.length });
      }

      if (pathname === '/api/ops/conversations' && req.method === 'GET') {
        const conversations = await db
          .prepare(
            `SELECT c.*, p.name AS property_name,
                    (SELECT COUNT(*) FROM Messages m WHERE m.conversation_id = c.id) AS message_count,
                    (SELECT MAX(m.created_at) FROM Messages m WHERE m.conversation_id = c.id) AS last_message_at
             FROM Conversations c
             LEFT JOIN Properties p ON p.id = c.property_id
             ${assignedVillaId ? 'WHERE c.property_id = ?' : ''}
             ORDER BY c.created_at ASC`
          )
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        return sendJson(res, 200, { conversations });
      }

      if (pathname.startsWith('/api/ops/conversations/') && pathname.endsWith('/messages') && req.method === 'GET') {
        const conversationId = pathname.split('/')[4];
        const conversation = await db.prepare('SELECT * FROM Conversations WHERE id = ?').get(conversationId);
        if (!conversation) return sendJson(res, 404, { error: 'Conversation not found' });
        if (denyWrongVilla(conversation.property_id || undefined)) return;
        const messages = await db
          .prepare(
            `SELECT m.*, u.full_name as sender_name, u.department
             FROM Messages m
             JOIN Users u ON u.id = m.sender_id
             WHERE m.conversation_id = ?
             ORDER BY m.created_at ASC`
          )
          .all(conversationId);
        return sendJson(res, 200, { messages });
      }

      if (pathname.startsWith('/api/ops/conversations/') && pathname.endsWith('/messages') && req.method === 'POST') {
        const conversationId = pathname.split('/')[4];
        const { body } = await readBody(req);
        if (!body || !String(body).trim()) return sendJson(res, 400, { error: 'Message body required' });
        const conversation = await db.prepare('SELECT * FROM Conversations WHERE id = ?').get(conversationId);
        if (!conversation) return sendJson(res, 404, { error: 'Conversation not found' });
        if (denyWrongVilla(conversation.property_id || undefined)) return;
        const id = `MSG-${crypto.randomUUID().slice(0, 8)}`;
        await db.prepare('INSERT INTO Messages (id, conversation_id, sender_id, body) VALUES (?, ?, ?, ?)').run(
          id,
          conversationId,
          user.id,
          String(body).trim()
        );
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname === '/api/ops/finance' && req.method === 'GET') {
        const bookings = await db
          .prepare(
            `SELECT r.id, r.property_id, p.name AS property_name, g.full_name AS guest_name, g.email AS guest_email,
                    r.check_in, r.check_out, r.guests_count, r.total_gbp, r.paid_gbp, r.source, r.status, r.created_at
             FROM Reservations r
             JOIN Properties p ON p.id = r.property_id
             JOIN Guests g ON g.id = r.guest_id
             ${assignedVillaId ? 'WHERE r.property_id = ?' : ''}
             ORDER BY r.check_in DESC`
          )
          .all(...(assignedVillaId ? [assignedVillaId] : []));
        const active = bookings.filter((b) => b.status !== 'Cancelled');
        const totals = {
          grossBookedGbp: active.reduce((s, b) => s + Number(b.total_gbp || 0), 0),
          collectedGbp: bookings.reduce((s, b) => s + Number(b.paid_gbp || 0), 0),
          cancelledBookings: bookings.filter((b) => b.status === 'Cancelled').length,
        };
        totals.outstandingGbp = active.reduce(
          (s, b) => s + Math.max(0, Number(b.total_gbp || 0) - Number(b.paid_gbp || 0)),
          0
        );
        const byPropertyMap = new Map();
        for (const b of bookings) {
          const entry = byPropertyMap.get(b.property_id) ?? {
            property_id: b.property_id,
            property_name: b.property_name,
            bookings: 0,
            revenueGbp: 0,
            collectedGbp: 0,
          };
          entry.bookings += 1;
          if (b.status !== 'Cancelled') entry.revenueGbp += Number(b.total_gbp || 0);
          entry.collectedGbp += Number(b.paid_gbp || 0);
          byPropertyMap.set(b.property_id, entry);
        }
        const bySourceMap = new Map();
        for (const b of active) {
          const entry = bySourceMap.get(b.source) ?? { source: b.source, bookings: 0, revenueGbp: 0 };
          entry.bookings += 1;
          entry.revenueGbp += Number(b.total_gbp || 0);
          bySourceMap.set(b.source, entry);
        }
        const membershipPayments = isSuperAccount
          ? await db
              .prepare(
                `SELECT mp.id, mp.membership_id, m.id AS reference, m.tier AS tier_id, mp.guest_email,
                        u.full_name AS guest_name, mp.amount_gbp, mp.card_brand, mp.card_last4,
                        mp.status AS payment_status, mp.paid_at, m.status AS membership_status,
                        m.starts_at AS period_start, m.expires_at AS period_end
                 FROM MembershipPayments mp
                 JOIN Memberships m ON m.id = mp.membership_id
                 LEFT JOIN Users u ON u.email = mp.guest_email
                 ORDER BY mp.paid_at DESC`
              )
              .all()
          : [];
        const membershipTotals = {
          collectedGbp: membershipPayments
            .filter((p) => p.payment_status === 'Paid')
            .reduce((s, p) => s + Number(p.amount_gbp || 0), 0),
          activeMembers: isSuperAccount
            ? (await db.prepare("SELECT COUNT(*) AS c FROM Memberships WHERE status = 'Active'").get()).c
            : 0,
          paymentsCount: membershipPayments.length,
        };
        return sendJson(res, 200, {
          totals,
          byProperty: [...byPropertyMap.values()].sort((a, b) => b.revenueGbp - a.revenueGbp),
          bySource: [...bySourceMap.values()],
          bookings,
          membershipPayments,
          membershipTotals,
        });
      }

      if (pathname.startsWith('/api/ops/reservations/') && pathname.endsWith('/payment') && req.method === 'PATCH') {
        const resId = pathname.split('/')[4];
        const { paid_gbp } = await readBody(req);
        const amount = Number(paid_gbp);
        if (!Number.isFinite(amount) || amount < 0) {
          return sendJson(res, 400, { error: 'Paid amount must be 0 or more' });
        }
        const existing = await db.prepare('SELECT * FROM Reservations WHERE id = ?').get(resId);
        if (!existing) return sendJson(res, 404, { error: 'Booking not found' });
        if (denyWrongVilla(existing.property_id)) return;
        await db.prepare('UPDATE Reservations SET paid_gbp = ? WHERE id = ?').run(amount, resId);
        await logAudit(user.id, 'PAYMENT_RECORD', 'Reservation', resId, `Paid GBP ${amount} recorded`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/ops/reservations/') && pathname.endsWith('/audit') && req.method === 'GET') {
        const resId = pathname.split('/')[4];
        const reservation = await db.prepare('SELECT * FROM Reservations WHERE id = ?').get(resId);
        if (!reservation) return sendJson(res, 404, { error: 'Booking not found' });
        if (denyWrongVilla(reservation.property_id)) return;
        const audits = await db
          .prepare(
            `SELECT a.*, u.full_name AS user_name
             FROM AuditLogs a
             LEFT JOIN Users u ON u.id = a.user_id
             WHERE a.entity_id = ?
             ORDER BY a.created_at ASC`
          )
          .all(resId);
        return sendJson(res, 200, { audits });
      }

      if (pathname === '/api/ops/reports/export' && req.method === 'GET') {
        const kind = url.searchParams.get('kind') || 'bookings';
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const toCsv = (header, rows) =>
          [header, ...rows].map((row) => row.map(esc).join(',')).join('\n');
        let csv = null;
        let filename = `aureva-${kind}-report.csv`;
        if (kind === 'bookings') {
          const rawRows = await db
            .prepare(
              `SELECT r.id, p.name AS property_name, g.full_name AS guest_name, g.email AS guest_email,
                      r.check_in, r.check_out, r.guests_count, r.total_gbp, r.paid_gbp, r.source, r.status
               FROM Reservations r JOIN Properties p ON p.id = r.property_id JOIN Guests g ON g.id = r.guest_id
               ${assignedVillaId ? 'WHERE r.property_id = ?' : ''}
               ORDER BY r.check_in DESC`
            )
            .all(...(assignedVillaId ? [assignedVillaId] : []));
          const rows = rawRows.map((r) => [r.id, r.property_name, r.guest_name, r.guest_email, r.check_in, r.check_out, r.guests_count, r.total_gbp, r.paid_gbp, r.source, r.status]);
          csv = toCsv(['ID', 'Property', 'Guest', 'Guest Email', 'Check-In', 'Check-Out', 'Guests', 'Total GBP', 'Paid GBP', 'Source', 'Status'], rows);
        } else if (kind === 'maintenance') {
          const rawRows = await db
            .prepare(
              `SELECT m.id, p.name AS property_name, r.name AS room_name, m.title, m.category, m.priority, m.status, u.full_name AS assignee_name, m.estimated_cost_gbp, m.due_date, m.created_at
               FROM MaintenanceRequests m JOIN Properties p ON p.id = m.property_id
               LEFT JOIN Rooms r ON r.id = m.room_id LEFT JOIN Users u ON u.id = m.assigned_to
               ${assignedVillaId ? 'WHERE m.property_id = ?' : ''}
               ORDER BY m.created_at DESC`
            )
            .all(...(assignedVillaId ? [assignedVillaId] : []));
          const rows = rawRows.map((m) => [m.id, m.property_name, m.room_name || '', m.title, m.category, m.priority, m.status, m.assignee_name || '', m.estimated_cost_gbp, m.due_date || '', m.created_at]);
          csv = toCsv(['ID', 'Property', 'Room', 'Title', 'Category', 'Priority', 'Status', 'Assignee', 'Est Cost GBP', 'Due Date', 'Created'], rows);
        } else if (kind === 'housekeeping') {
          const rawRows = await db
            .prepare(
              `SELECT h.id, p.name AS property_name, r.name AS room_name, h.task_type, h.status, u.full_name AS assignee_name, h.checklist_completed, h.due_date
               FROM HousekeepingTasks h JOIN Properties p ON p.id = h.property_id
               JOIN Rooms r ON r.id = h.room_id LEFT JOIN Users u ON u.id = h.assigned_to
               ${assignedVillaId ? 'WHERE h.property_id = ?' : ''}
               ORDER BY h.created_at DESC`
            )
            .all(...(assignedVillaId ? [assignedVillaId] : []));
          const rows = rawRows.map((h) => [h.id, h.property_name, h.room_name, h.task_type, h.status, h.assignee_name || '', h.checklist_completed, h.due_date || '']);
          csv = toCsv(['ID', 'Property', 'Room', 'Task Type', 'Status', 'Assignee', 'Checklist Completed', 'Due Date'], rows);
        } else if (kind === 'laundry') {
          const rawRows = await db
            .prepare(
              `SELECT l.id, p.name AS property_name, i.name AS item_name, l.quantity, l.stage, l.updated_at
               FROM LaundryRecords l JOIN Properties p ON p.id = l.property_id JOIN InventoryItems i ON i.id = l.item_id
               ${assignedVillaId ? 'WHERE l.property_id = ?' : ''}
               ORDER BY l.updated_at DESC`
            )
            .all(...(assignedVillaId ? [assignedVillaId] : []));
          const rows = rawRows.map((l) => [l.id, l.property_name, l.item_name, l.quantity, l.stage, l.updated_at]);
          csv = toCsv(['ID', 'Property', 'Item', 'Quantity', 'Stage', 'Updated'], rows);
        } else if (kind === 'inventory') {
          const rawRows = await db
            .prepare(
              `SELECT i.sku, i.name AS item_name, c.name AS category_name, loc.name AS location_name, loc.location_type,
                      s.quantity_available, s.quantity_dirty, s.quantity_damaged
               FROM InventoryStock s
               JOIN InventoryItems i ON i.id = s.item_id
               JOIN InventoryCategories c ON c.id = i.category_id
               JOIN InventoryLocations loc ON loc.id = s.location_id
               ${assignedVillaId ? 'WHERE loc.property_id = ?' : ''}
               ORDER BY i.name, loc.name`
            )
            .all(...(assignedVillaId ? [assignedVillaId] : []));
          const rows = rawRows.map((s) => [s.sku, s.item_name, s.category_name, s.location_name, s.location_type, s.quantity_available, s.quantity_dirty, s.quantity_damaged]);
          csv = toCsv(['SKU', 'Item', 'Category', 'Location', 'Location Type', 'Available', 'Dirty', 'Damaged'], rows);
        }
        if (!csv) return sendJson(res, 400, { error: 'Unknown report kind' });
        res.writeHead(200, {
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Access-Control-Allow-Origin': '*',
        });
        return res.end(csv);
      }

      // ================= SUPER ADMIN =================
      if (pathname === '/api/super/dashboard' && req.method === 'GET') {
        await activateDueHousekeepingTasks();
        const totalProperties = (await db.prepare('SELECT COUNT(*) as c FROM Properties').get()).c;
        const unresolvedAlerts = (await db.prepare("SELECT COUNT(*) as c FROM Alerts WHERE status != 'Resolved'").get()).c;
        const properties = await db
          .prepare(
            `SELECT p.*, u.full_name as manager_name, u.email as manager_email
             FROM Properties p
             LEFT JOIN Users u ON u.id = p.manager_id
             ORDER BY p.id`
          )
          .all();
        const alerts = await db
          .prepare(
            `SELECT a.*, p.name as property_name, r.name as room_name, u.full_name as assigned_name
             FROM Alerts a
             JOIN Properties p ON p.id = a.property_id
             LEFT JOIN Rooms r ON r.id = a.room_id
             LEFT JOIN Users u ON u.id = a.assigned_to
             ORDER BY a.created_at DESC`
          )
          .all();
        const staff = await db
          .prepare(
            `SELECT u.id, u.email, u.full_name, u.department, u.is_active, r.name as role_name, r.scope
             FROM Users u
             JOIN UserRoles ur ON ur.user_id = u.id
             JOIN Roles r ON r.id = ur.role_id`
          )
          .all();
        const auditLogs = await db
          .prepare(
            `SELECT l.*, u.full_name, p.name AS villa_name FROM AuditLogs l LEFT JOIN Users u ON u.id = l.user_id LEFT JOIN Properties p ON p.id = l.villa_id ORDER BY l.created_at DESC LIMIT 100`
          )
          .all();

        const totalBookings = (await db.prepare('SELECT COUNT(*) as c FROM Reservations').get()).c;
        const upcomingBookings = (await db
          .prepare("SELECT COUNT(*) as c FROM Reservations WHERE check_in >= date('now') AND status != 'Cancelled'")
          .get()).c;

        const pendingHousekeeping = (await db.prepare("SELECT COUNT(*) as c FROM HousekeepingTasks WHERE status != 'Room Ready'").get()).c;
        const laundryActive = (await db.prepare("SELECT COUNT(*) as c FROM LaundryRecords WHERE stage != 'Ready'").get()).c;
        const housekeepingTasks = await db
          .prepare(
            `SELECT t.*, p.name as property_name, rm.name as room_name, u.full_name as assigned_name
             FROM HousekeepingTasks t
             JOIN Properties p ON p.id = t.property_id
             LEFT JOIN Rooms rm ON rm.id = t.room_id
             LEFT JOIN Users u ON u.id = t.assigned_to
             WHERE t.status != 'Room Ready'
             ORDER BY t.due_date ASC, t.created_at DESC
             LIMIT 12`
          )
          .all();
        const laundryRecords = await db
          .prepare(
            `SELECT l.*, p.name as property_name, i.name as item_name
             FROM LaundryRecords l
             JOIN Properties p ON p.id = l.property_id
             JOIN InventoryItems i ON i.id = l.item_id
             WHERE l.stage != 'Ready'
             ORDER BY l.updated_at DESC
             LIMIT 8`
          )
          .all();

        return sendJson(res, 200, {
          kpis: { totalProperties, unresolvedAlerts, staffCount: staff.length, totalBookings, upcomingBookings, pendingHousekeeping, laundryActive },
          properties,
          alerts,
          staff,
          auditLogs,
          housekeepingTasks,
          laundryRecords,
        });
      }

      if (pathname.startsWith('/api/super/properties/') && req.method === 'GET') {
        const propId = pathname.split('/').pop();
        const property = await db
          .prepare(
            `SELECT p.*, u.full_name AS manager_name, u.email AS manager_email
             FROM Properties p LEFT JOIN Users u ON u.id = p.manager_id
             WHERE p.id = ?`
          )
          .get(propId);
        if (!property) return sendJson(res, 404, { error: 'Property not found' });
        const rooms = await db.prepare('SELECT * FROM Rooms WHERE property_id = ? ORDER BY id').all(propId);
        const bookings = await db
          .prepare(
            `SELECT r.*, g.full_name AS guest_name, g.email AS guest_email
             FROM Reservations r
             JOIN Guests g ON g.id = r.guest_id
             WHERE r.property_id = ?
             ORDER BY r.check_in DESC`
          )
          .all(propId);
        const alerts = await db
          .prepare(
            `SELECT a.*, rm.name AS room_name, u.full_name AS assigned_name
             FROM Alerts a
             LEFT JOIN Rooms rm ON rm.id = a.room_id
             LEFT JOIN Users u ON u.id = a.assigned_to
             WHERE a.property_id = ?
             ORDER BY CASE a.priority WHEN 'CRITICAL' THEN 0 WHEN 'URGENT' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, a.created_at DESC`
          )
          .all(propId);
        await activateDueHousekeepingTasks();
        const housekeepingTasks = await db
          .prepare(
            `SELECT t.*, rm.name AS room_name, u.full_name AS assigned_name
             FROM HousekeepingTasks t
             LEFT JOIN Rooms rm ON rm.id = t.room_id
             LEFT JOIN Users u ON u.id = t.assigned_to
             WHERE t.property_id = ?
             ORDER BY t.due_date ASC, t.created_at DESC`
          )
          .all(propId);
        const laundryRecords = await db
          .prepare(
            `SELECT l.*, i.name AS item_name
             FROM LaundryRecords l
             JOIN InventoryItems i ON i.id = l.item_id
             WHERE l.property_id = ?
             ORDER BY l.updated_at DESC`
          )
          .all(propId);
        const maintenanceRequests = await db
          .prepare(
            `SELECT m.*, rm.name AS room_name, u.full_name AS assigned_name
             FROM MaintenanceRequests m
             LEFT JOIN Rooms rm ON rm.id = m.room_id
             LEFT JOIN Users u ON u.id = m.assigned_to
             WHERE m.property_id = ?
             ORDER BY m.created_at DESC`
          )
          .all(propId);
        const today = new Date().toISOString().slice(0, 10);
        const stats = {
          totalBookings: bookings.length,
          upcomingBookings: bookings.filter((b) => b.status !== 'Cancelled' && b.check_in >= today).length,
          totalRevenueGbp: bookings
            .filter((b) => b.status !== 'Cancelled')
            .reduce((sum, b) => sum + Number(b.total_gbp || 0), 0),
          openAlerts: alerts.filter((a) => a.status !== 'Resolved').length,
          roomsReady: rooms.filter((r) => r.cleaning_status === 'Room Ready').length,
        };
        return sendJson(res, 200, { property, rooms, bookings, alerts, housekeepingTasks, laundryRecords, maintenanceRequests, stats });
      }

      if (pathname === '/api/super/properties' && req.method === 'POST') {
        const { name, address, region, property_type, bedrooms, max_guests, nightly_rate_gbp } = await readBody(req);
        if (!name || !address || !region) {
          return sendJson(res, 400, { error: 'name, address, and region are required' });
        }
        const id = `VILLA-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        await db.prepare(
          `INSERT INTO Properties (id, slug, name, address, region, property_type, manager_id, bedrooms, max_guests, nightly_rate_gbp, status)
           VALUES (?, ?, ?, ?, ?, ?, 'usr-ops', ?, ?, ?, 'Available')`
        ).run(id, `${slug}-${id.toLowerCase()}`, name, address, region, property_type || 'Country Estate', Number(bedrooms || 4), Number(max_guests || 8), Number(nightly_rate_gbp || 2000));
        await logAudit(user.id, 'PROPERTY_CREATE', 'Property', id, `Created ${name}`);
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.startsWith('/api/super/properties/') && req.method === 'PATCH') {
        const propId = pathname.split('/').pop();
        const { nightly_rate_gbp, status, is_published } = await readBody(req);
        await db.prepare(
          "UPDATE Properties SET nightly_rate_gbp = COALESCE(?, nightly_rate_gbp), status = COALESCE(?, status), is_published = COALESCE(?, is_published), updated_at = datetime('now') WHERE id = ?"
        ).run(nightly_rate_gbp ?? null, status ?? null, is_published ?? null, propId);
        await logAudit(user.id, 'PROPERTY_UPDATE', 'Property', propId, `Updated property ${propId}`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/super/reservations' && req.method === 'GET') {
        const reservations = await db
          .prepare(
            `SELECT r.*, p.name as property_name, g.full_name as guest_name, g.email as guest_email, rm.name as room_name
             FROM Reservations r
             JOIN Properties p ON p.id = r.property_id
             JOIN Guests g ON g.id = r.guest_id
             LEFT JOIN Rooms rm ON rm.id = r.room_id
             ORDER BY r.check_in DESC`
          )
          .all();
        return sendJson(res, 200, { reservations });
      }

      if (pathname === '/api/super/reservations' && req.method === 'POST') {
        const {
          property_id,
          guest_name,
          guest_email,
          check_in,
          check_out,
          check_in_time,
          check_out_time,
          guests_count,
          total_gbp,
          source,
          room_id,
        } = await readBody(req);
        const cleanInTime = check_in_time ? String(check_in_time).trim() : '15:00';
        const cleanOutTime = check_out_time ? String(check_out_time).trim() : '11:00';
        if (!/^\d{2}:\d{2}$/.test(cleanInTime) || !/^\d{2}:\d{2}$/.test(cleanOutTime)) {
          return sendJson(res, 400, { error: 'Invalid check-in/check-out time (use HH:MM)' });
        }
        if (!property_id || !guest_name || !guest_email || !check_in || !check_out) {
          return sendJson(res, 400, { error: 'Missing required reservation fields' });
        }
        const nights = Math.round((new Date(check_out) - new Date(check_in)) / 86400000);
        if (!Number.isFinite(nights) || nights < 1) {
          return sendJson(res, 400, { error: 'Check-out must be after check-in' });
        }
        if (source && !['Direct', 'OTA'].includes(source)) {
          return sendJson(res, 400, { error: 'Source must be Direct or OTA' });
        }
        let cleanRoomId = null;
        if (room_id) {
          const roomRow = await db.prepare('SELECT * FROM Rooms WHERE id = ?').get(String(room_id));
          if (!roomRow || roomRow.property_id !== property_id) {
            return sendJson(res, 400, { error: 'Invalid room for this villa' });
          }
          cleanRoomId = roomRow.id;
        }
        const created = await withTransaction(async () => {
          const overlap = await db
            .prepare(
              `SELECT id FROM Reservations
               WHERE property_id = ? AND status != 'Cancelled'
                 AND check_in < ? AND check_out > ?`
            )
            .get(property_id, check_out, check_in);
          if (overlap) {
            throw new Error('DOUBLE_BOOKING');
          }
          let guest = await db.prepare('SELECT id FROM Guests WHERE email = ?').get(guest_email);
          if (!guest) {
            const guestId = `GST-${crypto.randomUUID().slice(0, 8)}`;
            await db.prepare('INSERT INTO Guests (id, full_name, email) VALUES (?, ?, ?)').run(
              guestId,
              guest_name,
              guest_email
            );
            guest = { id: guestId };
          }
          const resId = `RES-${crypto.randomUUID().slice(0, 8)}`;
          await db.prepare(
            `INSERT INTO Reservations (id, property_id, guest_id, room_id, check_in, check_out, check_in_time, check_out_time, guests_count, total_gbp, source, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed')`
          ).run(resId, property_id, guest.id, cleanRoomId, check_in, check_out, cleanInTime, cleanOutTime, Number(guests_count || 2), Number(total_gbp || 0), source || 'Direct');
          await createArrivalPreparationTask(property_id, check_in, cleanInTime);
          await logAudit(user.id, 'RESERVATION_CREATE', 'Reservation', resId, `${property_id} (${check_in} to ${check_out})`);
          return resId;
        });
        return sendJson(res, 201, { ok: true, id: created });
      }

      if (pathname.startsWith('/api/super/reservations/') && req.method === 'PATCH') {
        const resId = pathname.split('/').pop();
        const {
          status,
          property_id,
          guest_name,
          guest_email,
          check_in,
          check_out,
          check_in_time,
          check_out_time,
          guests_count,
          total_gbp,
          source,
        } = await readBody(req);
        if (check_in_time !== undefined && String(check_in_time).trim() && !/^\d{2}:\d{2}$/.test(String(check_in_time).trim())) {
          return sendJson(res, 400, { error: 'Invalid check-in time (use HH:MM)' });
        }
        if (check_out_time !== undefined && String(check_out_time).trim() && !/^\d{2}:\d{2}$/.test(String(check_out_time).trim())) {
          return sendJson(res, 400, { error: 'Invalid check-out time (use HH:MM)' });
        }
        if (
          status !== undefined &&
          !['Pending', 'Confirmed', 'Checked-In', 'Checked-Out', 'Cancelled'].includes(status)
        ) {
          return sendJson(res, 400, { error: 'Invalid reservation status' });
        }
        if (source !== undefined && !['Direct', 'OTA'].includes(source)) {
          return sendJson(res, 400, { error: 'Source must be Direct or OTA' });
        }
        await withTransaction(async () => {
          const existing = await db.prepare('SELECT * FROM Reservations WHERE id = ?').get(resId);
          if (!existing) throw new Error('NOT_FOUND');
          const effProperty = property_id ?? existing.property_id;
          const effIn = check_in ?? existing.check_in;
          const effOut = check_out ?? existing.check_out;
          const nights = Math.round((new Date(effOut) - new Date(effIn)) / 86400000);
          if (!Number.isFinite(nights) || nights < 1) throw new Error('INVALID_DATES');
          const effStatus = status ?? existing.status;
          if (effStatus !== 'Cancelled') {
            const overlap = await db
              .prepare(
                `SELECT id FROM Reservations
                 WHERE property_id = ? AND status != 'Cancelled' AND id != ?
                   AND check_in < ? AND check_out > ?`
              )
              .get(effProperty, resId, effOut, effIn);
            if (overlap) throw new Error('DOUBLE_BOOKING');
          }
          let effGuestId = existing.guest_id;
          if (guest_email !== undefined || guest_name !== undefined) {
            const currentGuest = await db.prepare('SELECT * FROM Guests WHERE id = ?').get(existing.guest_id);
            const targetEmail = (
              guest_email !== undefined ? String(guest_email).trim().toLowerCase() : currentGuest?.email
            ) || null;
            let guest = targetEmail ? await db.prepare('SELECT * FROM Guests WHERE email = ?').get(targetEmail) : null;
            if (!guest && targetEmail) {
              const guestId = `GST-${crypto.randomUUID().slice(0, 8)}`;
              await db.prepare('INSERT INTO Guests (id, full_name, email) VALUES (?, ?, ?)').run(
                guestId,
                guest_name ? String(guest_name).trim() : currentGuest?.full_name || 'Guest',
                targetEmail
              );
              guest = { id: guestId };
            } else if (guest && guest_name !== undefined && String(guest_name).trim()) {
              await db.prepare('UPDATE Guests SET full_name = ? WHERE id = ?').run(String(guest_name).trim(), guest.id);
            }
            if (guest) effGuestId = guest.id;
          }
          await db.prepare(
            `UPDATE Reservations
             SET property_id = ?, guest_id = ?, check_in = ?, check_out = ?, check_in_time = COALESCE(?, check_in_time), check_out_time = COALESCE(?, check_out_time), guests_count = ?, total_gbp = ?, source = ?, status = ?
             WHERE id = ?`
          ).run(
            effProperty,
            effGuestId,
            effIn,
            effOut,
            check_in_time !== undefined ? String(check_in_time).trim() || null : null,
            check_out_time !== undefined ? String(check_out_time).trim() || null : null,
            Number(guests_count ?? existing.guests_count),
            Number(total_gbp ?? existing.total_gbp),
            source ?? existing.source,
            effStatus,
            resId
          );
          if (effStatus === 'Checked-Out' && existing.status !== 'Checked-Out') {
            await createCheckoutTurnoverTask(effProperty, effOut, check_out_time ?? existing.check_out_time ?? '11:00');
          }
          await logAudit(user.id, 'RESERVATION_STATUS', 'Reservation', resId, `Updated -> ${effStatus} (${effIn} to ${effOut})`);
        });
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/super/reservations/') && req.method === 'DELETE') {
        const resId = pathname.split('/').pop();
        const existing = await db.prepare('SELECT * FROM Reservations WHERE id = ?').get(resId);
        if (!existing) return sendJson(res, 404, { error: 'Booking not found' });
        await db.prepare('DELETE FROM Reservations WHERE id = ?').run(resId);
        await logAudit(user.id, 'RESERVATION_DELETE', 'Reservation', resId, `Deleted ${existing.check_in} to ${existing.check_out}`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/super/cms' && req.method === 'GET') {
        const pages = await db.prepare('SELECT * FROM CMSPages ORDER BY updated_at DESC').all();
        return sendJson(res, 200, { pages });
      }

      if (pathname === '/api/super/cms' && req.method === 'POST') {
        const { slug, title, content_json, status } = await readBody(req);
        if (!slug || !title) return sendJson(res, 400, { error: 'slug and title required' });
        const id = `CMS-${crypto.randomUUID().slice(0, 8)}`;
        await db.prepare(
          `INSERT INTO CMSPages (id, slug, title, content_json, status)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(slug) DO UPDATE SET title = excluded.title, content_json = excluded.content_json, status = excluded.status, updated_at = datetime('now')`
        ).run(id, slug, title, JSON.stringify(content_json ?? {}), status === 'published' ? 'published' : 'draft');
        await logAudit(user.id, 'CMS_UPDATE', 'CMSPage', slug, `Saved ${slug} (${status || 'draft'})`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/super/analytics' && req.method === 'GET') {
        const bookings = await db
          .prepare(
            `SELECT r.check_in, r.total_gbp, r.source, r.status, r.property_id, p.name AS property_name
             FROM Reservations r JOIN Properties p ON p.id = r.property_id`
          )
          .all();
        const active = bookings.filter((b) => b.status !== 'Cancelled');
        const totalRevenue = active.reduce((s, b) => s + Number(b.total_gbp || 0), 0);
        const now = new Date();
        const revenueByMonth = [];
        for (let i = 5; i >= 0; i -= 1) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const revenue = active
            .filter((b) => String(b.check_in || '').startsWith(monthKey))
            .reduce((s, b) => s + Number(b.total_gbp || 0), 0);
          revenueByMonth.push({ month: monthKey, revenueGbp: revenue });
        }
        const bySourceMap = new Map();
        for (const b of active) {
          const e = bySourceMap.get(b.source) ?? { source: b.source, bookings: 0, revenueGbp: 0 };
          e.bookings += 1;
          e.revenueGbp += Number(b.total_gbp || 0);
          bySourceMap.set(b.source, e);
        }
        const byPropertyMap = new Map();
        for (const b of bookings) {
          const e = byPropertyMap.get(b.property_id) ?? {
            property_id: b.property_id,
            property_name: b.property_name,
            bookings: 0,
            revenueGbp: 0,
            upcoming: 0,
          };
          e.bookings += 1;
          if (b.status !== 'Cancelled') e.revenueGbp += Number(b.total_gbp || 0);
          if (b.status !== 'Cancelled' && String(b.check_in) >= new Date().toISOString().slice(0, 10)) {
            e.upcoming += 1;
          }
          byPropertyMap.set(b.property_id, e);
        }
        const byStatusMap = new Map();
        for (const b of bookings) byStatusMap.set(b.status, (byStatusMap.get(b.status) ?? 0) + 1);
        return sendJson(res, 200, {
          totals: {
            totalRevenueGbp: totalRevenue,
            totalBookings: bookings.length,
            activeBookings: active.length,
            cancelledBookings: bookings.length - active.length,
            averageBookingValueGbp: active.length ? Math.round(totalRevenue / active.length) : 0,
            cancellationRatePct: bookings.length
              ? Math.round(((bookings.length - active.length) / bookings.length) * 100)
              : 0,
          },
          revenueByMonth,
          bySource: [...bySourceMap.values()],
          byProperty: [...byPropertyMap.values()].sort((a, b) => b.revenueGbp - a.revenueGbp),
          byStatus: [...byStatusMap.entries()].map(([status, count]) => ({ status, count })),
        });
      }

      if (pathname === '/api/super/permissions' && req.method === 'GET') {
        await ensurePermissionsSeeded();
        const roles = await db.prepare('SELECT * FROM Roles ORDER BY scope, name').all();
        const permissions = await db.prepare('SELECT * FROM Permissions ORDER BY module, action').all();
        const rolePermissions = await db.prepare('SELECT role_id, permission_id FROM RolePermissions').all();
        return sendJson(res, 200, { roles, permissions, rolePermissions });
      }

      if (pathname === '/api/super/roles' && req.method === 'GET') {
        const roles = await db.prepare('SELECT * FROM Roles ORDER BY scope, name').all();
        return sendJson(res, 200, { roles });
      }

      if (pathname === '/api/super/users' && req.method === 'GET') {
        const rows = await db
          .prepare(
            `SELECT u.id, u.email, u.full_name, u.department, u.mobile, u.is_active, u.villa_id, p.name AS villa_name, u.created_at,
                    GROUP_CONCAT(r.id) AS role_ids, GROUP_CONCAT(r.name) AS role_names, GROUP_CONCAT(r.scope) AS role_scopes
             FROM Users u
             LEFT JOIN UserRoles ur ON ur.user_id = u.id
             LEFT JOIN Roles r ON r.id = ur.role_id
             LEFT JOIN Properties p ON p.id = u.villa_id
             GROUP BY u.id
             ORDER BY u.full_name`
          )
          .all();
        const users = rows.map((r) => ({
          ...r,
          role_ids: r.role_ids ? r.role_ids.split(',') : [],
          role_names: r.role_names ? r.role_names.split(',') : [],
          role_scopes: r.role_scopes ? r.role_scopes.split(',') : [],
        }));
        return sendJson(res, 200, { users });
      }

      if (pathname === '/api/super/users' && req.method === 'POST') {
        const { full_name, email, password, department, mobile, role_id, villa_id, villa_ids } = await readBody(req);
        if (mobile !== undefined && String(mobile).trim() && !/^[+0-9][0-9\s\-()]{6,19}$/.test(String(mobile).trim())) {
          return sendJson(res, 400, { error: 'Enter a valid mobile number' });
        }
        const cleanName = String(full_name || '').trim();
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPassword = String(password || '');
        if (!cleanName || !cleanEmail || cleanPassword.length < 8) {
          return sendJson(res, 400, {
            error: 'Full name, email and a password of at least 8 characters are required',
          });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return sendJson(res, 400, { error: 'Please enter a valid email address' });
        }
        if (await db.prepare('SELECT id FROM Users WHERE email = ?').get(cleanEmail)) {
          return sendJson(res, 409, { error: 'An account with this email already exists' });
        }
        const roleRow = role_id ? await db.prepare('SELECT * FROM Roles WHERE id = ?').get(role_id) : null;
        if (role_id && !roleRow) {
          return sendJson(res, 400, { error: 'Invalid role' });
        }
        let cleanVillaIds = Array.isArray(villa_ids)
          ? [...new Set(villa_ids.map((v) => String(v).trim()).filter(Boolean))]
          : villa_id
            ? [String(villa_id).trim()]
            : [];
        for (const vid of cleanVillaIds) {
          if (!await db.prepare('SELECT id FROM Properties WHERE id = ?').get(vid)) {
            return sendJson(res, 400, { error: 'Invalid villa' });
          }
        }
        if (roleRow?.scope === 'operations' && cleanVillaIds.length === 0) {
          return sendJson(res, 400, { error: 'Select the assigned villa for this Operations account' });
        }
        if (roleRow?.scope === 'super') cleanVillaIds = [];
        let cleanVillaId = cleanVillaIds[0] || null;
        const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
        await withTransaction(async () => {
          await db.prepare('INSERT INTO Users (id, email, password_hash, full_name, department, mobile, villa_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)').run(
            id,
            cleanEmail,
            hashPassword(cleanPassword),
            cleanName,
            String(department || '').trim() || 'Guest',
            mobile !== undefined ? String(mobile).trim() || null : null,
            cleanVillaId
          );
          if (role_id) {
            await db.prepare('INSERT INTO UserRoles (user_id, role_id) VALUES (?, ?)').run(id, role_id);
          }
          for (const vid of cleanVillaIds) {
            await db.prepare('INSERT OR IGNORE INTO UserVillaAssignments (user_id, villa_id) VALUES (?, ?)').run(id, vid);
          }
        });
        await logAudit(user.id, 'USER_CREATE', 'User', id, `Created ${cleanEmail}`);
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.startsWith('/api/super/users/') && req.method === 'PATCH') {
        const targetId = pathname.split('/').pop();
        const { full_name, email, department, mobile, is_active, password, role_id, villa_id, villa_ids } = await readBody(req);
        if (mobile !== undefined && String(mobile).trim() && !/^[+0-9][0-9\s\-()]{6,19}$/.test(String(mobile).trim())) {
          return sendJson(res, 400, { error: 'Enter a valid mobile number' });
        }
        const existing = await db.prepare('SELECT * FROM Users WHERE id = ?').get(targetId);
        if (!existing) return sendJson(res, 404, { error: 'User not found' });
        if (is_active !== undefined && targetId === user.id && !is_active) {
          return sendJson(res, 400, { error: 'You cannot deactivate your own account' });
        }
        let cleanEmail = existing.email;
        if (email !== undefined) {
          cleanEmail = String(email).trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return sendJson(res, 400, { error: 'Please enter a valid email address' });
          }
          if (await db.prepare('SELECT id FROM Users WHERE email = ? AND id != ?').get(cleanEmail, targetId)) {
            return sendJson(res, 409, { error: 'An account with this email already exists' });
          }
        }
        if (password !== undefined && String(password).length > 0 && String(password).length < 8) {
          return sendJson(res, 400, { error: 'Password must be at least 8 characters' });
        }
        if (role_id !== undefined && role_id !== null && !await db.prepare('SELECT id FROM Roles WHERE id = ?').get(role_id)) {
          return sendJson(res, 400, { error: 'Invalid role' });
        }
        let cleanVillaId = villa_id !== undefined ? (villa_id ? String(villa_id).trim() : null) : existing.villa_id || null;
        if (cleanVillaId && !await db.prepare('SELECT id FROM Properties WHERE id = ?').get(cleanVillaId)) {
          return sendJson(res, 400, { error: 'Invalid villa' });
        }
        let cleanVillaIds = null;
        if (Array.isArray(villa_ids)) {
          cleanVillaIds = [...new Set(villa_ids.map((v) => String(v).trim()).filter(Boolean))];
          for (const vid of cleanVillaIds) {
            if (!await db.prepare('SELECT id FROM Properties WHERE id = ?').get(vid)) {
              return sendJson(res, 400, { error: 'Invalid villa' });
            }
          }
          cleanVillaId = cleanVillaIds[0] || null;
        }
        let effectiveScope = null;
        if (role_id !== undefined) {
          effectiveScope = role_id ? (await db.prepare('SELECT scope FROM Roles WHERE id = ?').get(role_id))?.scope || null : null;
        } else {
          effectiveScope =
            (await db
              .prepare('SELECT r.scope FROM Roles r JOIN UserRoles ur ON ur.role_id = r.id WHERE ur.user_id = ? LIMIT 1')
              .get(targetId))?.scope || null;
        }
        if (effectiveScope === 'operations' && !cleanVillaId) {
          return sendJson(res, 400, { error: 'Operations accounts must have an assigned villa' });
        }
        if (effectiveScope === 'super') {
          cleanVillaId = null;
          cleanVillaIds = [];
        }
        await withTransaction(async () => {
          await db.prepare(
            `UPDATE Users
             SET full_name = COALESCE(?, full_name), email = ?, department = COALESCE(?, department),
                 mobile = COALESCE(?, mobile), villa_id = ?,
                 is_active = COALESCE(?, is_active), password_hash = COALESCE(?, password_hash)
             WHERE id = ?`
          ).run(
            full_name !== undefined ? String(full_name).trim() || null : null,
            cleanEmail,
            department !== undefined ? String(department).trim() || null : null,
            mobile !== undefined ? String(mobile).trim() || null : null,
            cleanVillaId,
            is_active === undefined ? null : is_active ? 1 : 0,
            password ? hashPassword(String(password)) : null,
            targetId
          );
          if (role_id !== undefined) {
            await db.prepare('DELETE FROM UserRoles WHERE user_id = ?').run(targetId);
            if (role_id) {
              await db.prepare('INSERT INTO UserRoles (user_id, role_id) VALUES (?, ?)').run(targetId, role_id);
            }
          }
          // Keep the join table (read by the ops guard) in sync with villa_id.
          // Unchanged primary villa leaves existing multi-villa pairs intact.
          if (effectiveScope === 'super') {
            await db.prepare('DELETE FROM UserVillaAssignments WHERE user_id = ?').run(targetId);
          } else if (cleanVillaIds) {
            await db.prepare('DELETE FROM UserVillaAssignments WHERE user_id = ?').run(targetId);
            for (const vid of cleanVillaIds) {
              await db.prepare('INSERT OR IGNORE INTO UserVillaAssignments (user_id, villa_id) VALUES (?, ?)').run(targetId, vid);
            }
          } else if (villa_id !== undefined && cleanVillaId !== (existing.villa_id || null)) {
            await db.prepare('DELETE FROM UserVillaAssignments WHERE user_id = ?').run(targetId);
            if (cleanVillaId) {
              await db.prepare('INSERT OR IGNORE INTO UserVillaAssignments (user_id, villa_id) VALUES (?, ?)').run(targetId, cleanVillaId);
            }
          }
        });
        await logAudit(user.id, 'USER_UPDATE', 'User', targetId, `Updated ${cleanEmail}`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/super/users/') && req.method === 'DELETE') {
        const targetId = pathname.split('/').pop();
        const existing = await db.prepare('SELECT * FROM Users WHERE id = ?').get(targetId);
        if (!existing) return sendJson(res, 404, { error: 'User not found' });
        if (targetId === user.id) {
          return sendJson(res, 400, { error: 'You cannot delete your own account' });
        }
        const isSuperTarget =
          (await db
            .prepare(
              `SELECT COUNT(*) AS c FROM UserRoles ur JOIN Roles r ON r.id = ur.role_id
               WHERE ur.user_id = ? AND r.scope = 'super'`
            )
            .get(targetId)).c > 0;
        if (isSuperTarget) {
          const superCount = (await db
            .prepare(
              `SELECT COUNT(DISTINCT ur.user_id) AS c FROM UserRoles ur JOIN Roles r ON r.id = ur.role_id
               WHERE r.scope = 'super'`
            )
            .get()).c;
          if (superCount <= 1) {
            return sendJson(res, 400, { error: 'Cannot delete the last Super Administrator account' });
          }
        }
        // Guest accounts with booking history are protected — deactivate instead.
        const linkedGuest = await db.prepare('SELECT id FROM Guests WHERE email = ?').get(existing.email);
        if (linkedGuest) {
          const bookingCount = (await db.prepare('SELECT COUNT(*) AS c FROM Reservations WHERE guest_id = ?').get(linkedGuest.id)).c;
          if (bookingCount > 0) {
            return sendJson(res, 409, {
              error: 'This guest has booking history — deactivate the account instead of deleting so past stays are preserved.',
            });
          }
        }
        // Users with open assigned work are protected — reassign or deactivate instead.
        let openAssigned = 0;
        for (const sql of [
          "SELECT COUNT(*) AS c FROM HousekeepingTasks WHERE assigned_to = ? AND status != 'Room Ready'",
          "SELECT COUNT(*) AS c FROM MaintenanceRequests WHERE assigned_to = ? AND status NOT IN ('Completed', 'Verified')",
          "SELECT COUNT(*) AS c FROM Alerts WHERE assigned_to = ? AND status != 'Resolved'",
          "SELECT COUNT(*) AS c FROM Tasks WHERE assigned_to = ? AND status IN ('Pending', 'In Progress')",
        ]) {
          openAssigned += (await db.prepare(sql).get(targetId)).c;
        }
        if (openAssigned > 0) {
          return sendJson(res, 409, {
            error: 'This user still has open assigned work — reassign it or deactivate the account instead of deleting.',
          });
        }
        try {
          await withTransaction(async () => {
            await db.prepare('UPDATE Properties SET manager_id = NULL WHERE manager_id = ?').run(targetId);
            await db.prepare('UPDATE HousekeepingTasks SET assigned_to = NULL WHERE assigned_to = ?').run(targetId);
            await db.prepare('UPDATE MaintenanceRequests SET assigned_to = NULL WHERE assigned_to = ?').run(targetId);
            await db.prepare('UPDATE Alerts SET assigned_to = NULL WHERE assigned_to = ?').run(targetId);
            await db.prepare('UPDATE Tasks SET assigned_to = NULL WHERE assigned_to = ?').run(targetId);
            await db.prepare('UPDATE TurnoverInspections SET inspector_id = ? WHERE inspector_id = ?').run(user.id, targetId);
            await db.prepare('UPDATE AuditLogs SET user_id = NULL WHERE user_id = ?').run(targetId);
            await db.prepare('DELETE FROM Messages WHERE sender_id = ?').run(targetId);
            if (linkedGuest) {
              await db.prepare('DELETE FROM Reviews WHERE guest_id = ?').run(linkedGuest.id);
              await db.prepare('DELETE FROM Guests WHERE id = ?').run(linkedGuest.id);
            }
            await db.prepare('DELETE FROM UserRoles WHERE user_id = ?').run(targetId);
            await db.prepare('DELETE FROM Users WHERE id = ?').run(targetId);
          });
        } catch {
          return sendJson(res, 409, {
            error: 'This user is linked to existing records and cannot be deleted — deactivate the account instead.',
          });
        }
        await logAudit(user.id, 'USER_DELETE', 'User', targetId, `Deleted ${existing.email}`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/super/staff/') && pathname.endsWith('/status') && req.method === 'PATCH') {
        const targetId = pathname.split('/')[4];
        const { is_active } = await readBody(req);
        await db.prepare('UPDATE Users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, targetId);
        await logAudit(user.id, 'STAFF_STATUS', 'User', targetId, `is_active -> ${is_active ? 1 : 0}`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/super/staff/') && pathname.endsWith('/role') && req.method === 'PATCH') {
        const targetId = pathname.split('/')[4];
        const { role_id } = await readBody(req);
        await withTransaction(async () => {
          await db.prepare('DELETE FROM UserRoles WHERE user_id = ?').run(targetId);
          await db.prepare('INSERT INTO UserRoles (user_id, role_id) VALUES (?, ?)').run(targetId, role_id);
        });
        await logAudit(user.id, 'ROLE_CHANGE', 'User', targetId, `Assigned role ${role_id}`);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/super/reports/export' && req.method === 'GET') {
        const props = await db.prepare('SELECT id, name, region, bedrooms, max_guests, nightly_rate_gbp, status FROM Properties ORDER BY id').all();
        const header = 'ID,Name,Region,Bedrooms,MaxGuests,NightlyRateGBP,Status';
        const rows = props.map((p) => `${p.id},"${p.name}","${p.region}",${p.bedrooms},${p.max_guests},${p.nightly_rate_gbp},${p.status}`);
        res.writeHead(200, {
          'Content-Type': 'text/csv',
          'Content-Disposition': 'attachment; filename="aureva-portfolio-report.csv"',
          'Access-Control-Allow-Origin': '*',
        });
        return res.end([header, ...rows].join('\n'));
      }
    }

    return sendJson(res, 404, { error: 'Endpoint not found' });
  } catch (err) {
    if (err instanceof Error && err.message === 'INSUFFICIENT_STOCK') {
      return sendJson(res, 409, { error: 'Insufficient available stock for atomic transfer' });
    }
    if (err instanceof Error && err.message === 'DOUBLE_BOOKING') {
      return sendJson(res, 409, { error: 'Double booking prevented: property already reserved for these dates' });
    }
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      return sendJson(res, 404, { error: 'Resource not found' });
    }
    if (err instanceof Error && err.message === 'INVALID_DATES') {
      return sendJson(res, 400, { error: 'Check-out must be after check-in' });
    }
    return sendJson(res, 500, { error: err instanceof Error ? err.message : 'Internal server error' });
  }
});

server.listen(PORT, () => {
  console.log(`AUREVA Dual Admin API running on http://localhost:${PORT}`);
});
