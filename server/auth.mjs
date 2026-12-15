import crypto from 'node:crypto';
import { db } from './db.mjs';

const JWT_SECRET = process.env.AUREVA_JWT_SECRET || 'aureva-dev-secret-change-in-production';
const revokedTokens = new Set();

export function revokeToken(token) {
  if (token) revokedTokens.add(token);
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
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }));
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || revokedTokens.has(token)) return null;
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
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getUserWithRoles(userId) {
  const user = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.department, u.mobile, u.is_active, u.villa_id, p.name AS villa_name
       FROM Users u LEFT JOIN Properties p ON p.id = u.villa_id
       WHERE u.id = ?`
    )
    .get(userId);
  if (!user || !user.is_active) return null;
  const roles = db
    .prepare(
      `SELECT r.id, r.name, r.scope FROM Roles r
       JOIN UserRoles ur ON ur.role_id = r.id
       WHERE ur.user_id = ?`
    )
    .all(userId);
  const assignedVillas = db
    .prepare(
      `SELECT p.id, p.name, p.region FROM UserVillaAssignments uva
       JOIN Properties p ON p.id = uva.villa_id
       WHERE uva.user_id = ?
       ORDER BY p.id ASC`
    )
    .all(userId);
  return { ...user, roles, assignedVillas };
}

export function authenticateRequest(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const decoded = verifyToken(token);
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
