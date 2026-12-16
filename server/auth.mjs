import crypto from 'node:crypto';
import { db } from './db.mjs';

if (process.env.NODE_ENV === 'production' && (process.env.AUREVA_JWT_SECRET?.length ?? 0) < 32) {
  throw new Error('AUREVA_JWT_SECRET is required in production (minimum 32 characters)');
}
const JWT_SECRET = process.env.AUREVA_JWT_SECRET || crypto.randomBytes(32);


export async function revokeToken(token) {
  const session = await verifyToken(token);
  if (!session) return;
  await db.exec('DELETE FROM RevokedTokens WHERE expires_at <= UNIX_TIMESTAMP()');
  await db.prepare('INSERT OR IGNORE INTO RevokedTokens (jti, expires_at) VALUES (?, ?)').run(session.jti, session.exp);
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signToken(payload, expiresInSeconds = 60 * 60 * 12) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({ ...payload, jti: crypto.randomUUID(), iat: now, exp: now + expiresInSeconds }));
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

export async function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    if (!parsed.jti || !Number.isFinite(parsed.exp) || parsed.exp <= Math.floor(Date.now() / 1000)) return null;
    if (await db.prepare('SELECT 1 FROM RevokedTokens WHERE jti = ?').get(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getUserWithRoles(userId) {
  const user = await db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.department, u.mobile, u.is_active, u.villa_id, p.name AS villa_name
       FROM Users u LEFT JOIN Properties p ON p.id = u.villa_id
       WHERE u.id = ?`
    )
    .get(userId);
  if (!user || !user.is_active) return null;
  const roles = await db
    .prepare(
      `SELECT r.id, r.name, r.scope FROM Roles r
       JOIN UserRoles ur ON ur.role_id = r.id
       WHERE ur.user_id = ?`
    )
    .all(userId);
  const assignedVillas = await db
    .prepare(
      `SELECT p.id, p.name, p.region FROM UserVillaAssignments uva
       JOIN Properties p ON p.id = uva.villa_id
       WHERE uva.user_id = ?
       ORDER BY p.id ASC`
    )
    .all(userId);
  const permissions = await db
    .prepare(
      `SELECT DISTINCT p.module, p.action FROM Permissions p
       JOIN RolePermissions rp ON rp.permission_id = p.id
       JOIN UserRoles ur ON ur.role_id = rp.role_id
       WHERE ur.user_id = ?`
    )
    .all(userId);
  return { ...user, roles, assignedVillas, permissions };
}

export async function authenticateRequest(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const decoded = await verifyToken(token);
  if (!decoded?.sub) return null;
  return getUserWithRoles(decoded.sub);
}

export function hasScope(user, requiredScope) {
  if (!user?.roles) return false;
  if (requiredScope === 'operations') {
    return user.roles.some((r) => r.scope === 'operations' || r.scope === 'super');
  }
  if (requiredScope === 'super') {
    return user.roles.some((r) => r.scope === 'super');
  }
  return false;
}

export function can(user, module, action) {
  if (!user?.roles) return false;
  if (hasScope(user, 'super')) return true;
  const permissions = Array.isArray(user.permissions) ? user.permissions : [];
  return permissions.some((p) => p.module === module && p.action === action);
}

export function canAccessVilla(user, villaId) {
  if (!user || !villaId) return false;
  if (hasScope(user, 'super')) return true;
  return Array.isArray(user.assignedVillas) && user.assignedVillas.some((v) => v.id === villaId);
}

export function resolveAuthorizedVillaId(user, requestedVillaId) {
  if (requestedVillaId) {
    if (!canAccessVilla(user, requestedVillaId)) {
      return { authorized: false, villaId: null };
    }
    return { authorized: true, villaId: requestedVillaId };
  }
  const fallback = user?.assignedVillas?.[0]?.id ?? user?.villa_id ?? null;
  return { authorized: Boolean(fallback), villaId: fallback };
}
