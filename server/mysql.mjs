import mysql from 'mysql2/promise';
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync } from 'node:fs';

const production = process.env.NODE_ENV === 'production';
if (production && (!process.env.MYSQL_DATABASE || !process.env.MYSQL_USER || !process.env.MYSQL_PASSWORD ||
    !process.env.MYSQL_SOCKET || process.env.MYSQL_USER === 'root')) {
  throw new Error('Production requires a dedicated MySQL account, database and local socket');
}
if (!production && existsSync('.env')) {
  process.loadEnvFile('.env');
}

const MYSQL_CONFIG = {
  socketPath: process.env.MYSQL_SOCKET,
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'aureva',
  waitForConnections: true,
  connectionLimit: 10,
  multipleStatements: !production,
  dateStrings: ['DATE'],
  timezone: 'Z',
};

let pool = null;
const txStorage = new AsyncLocalStorage();

const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

function normalizeParams(params) {
  return params.map((v) => {
    if (v === undefined) return null;
    if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
      throw new TypeError('Expected a scalar query parameter');
    }
    if (typeof v === 'string' && ISO_DATETIME_RE.test(v)) {
      return v.slice(0, 19).replace('T', ' ');
    }
    return v;
  });
}

export async function getPool() {
  if (pool) return pool;
  if (production) {
    pool = mysql.createPool(MYSQL_CONFIG);
    return pool;
  }
  const { database, ...baseConfig } = MYSQL_CONFIG;
  const initConn = await mysql.createConnection(baseConfig);
  await initConn.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await initConn.end();

  pool = mysql.createPool(MYSQL_CONFIG);
  return pool;
}

export async function exec(sql) {
  const executor = txStorage.getStore() || (await getPool());
  await executor.query(sql);
}

export async function all(sql, params = []) {
  const activeConn = txStorage.getStore();
  const executor = activeConn || (await getPool());
  const [rows] = await executor.query(sql, normalizeParams(params));
  return rows;
}

export async function get(sql, params = []) {
  const rows = await all(sql, params);
  return rows[0] ?? null;
}

export async function run(sql, params = []) {
  const activeConn = txStorage.getStore();
  const executor = activeConn || (await getPool());
  const [result] = await executor.query(sql, normalizeParams(params));
  return result;
}

export async function transaction(fn) {
  const activeConn = txStorage.getStore();
  if (activeConn) {
    return fn(activeConn);
  }
  const p = await getPool();
  const conn = await p.getConnection();
  try {
    await conn.beginTransaction();
    const res = await txStorage.run(conn, () => fn(conn));
    await conn.commit();
    return res;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
