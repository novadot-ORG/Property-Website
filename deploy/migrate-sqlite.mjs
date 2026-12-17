// Run once against an offline SQLite backup and an empty, provisioned MySQL schema.
// Keep foreign keys enabled. Verify every original field before committing.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import mysql from 'mysql2/promise';

const { MYSQL_SOCKET, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD } = process.env;
if (!process.argv[2] || !MYSQL_SOCKET || !MYSQL_DATABASE || !MYSQL_USER || !MYSQL_PASSWORD) {
  throw new Error('Provide an SQLite snapshot path and explicit MySQL connection settings');
}

const source = new DatabaseSync(process.argv[2], { readOnly: true });
if (source.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
    source.prepare('PRAGMA foreign_key_check').get()) {
  throw new Error('Invalid SQLite snapshot');
}
const schema = readFileSync(new URL('../server/schema.mysql.sql', import.meta.url), 'utf8');
const tables = [...schema.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map((match) => match[1]);
// Assignments reference properties, which in turn reference users.
tables.push(tables.splice(tables.indexOf('UserVillaAssignments'), 1)[0]);
const sourceTables = source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
  .all().map((row) => row.name);
if (sourceTables.some((table) => !tables.includes(table)) || !sourceTables.includes('Users')) {
  throw new Error('Unexpected SQLite schema');
}

const target = await mysql.createConnection({
  socketPath: MYSQL_SOCKET, database: MYSQL_DATABASE, user: MYSQL_USER, password: MYSQL_PASSWORD,
  dateStrings: true, rowsAsArray: true,
});
function sortedRows(rows) {
  return rows.map((row) => JSON.stringify(row)).sort();
}
let current;
try {
  await target.beginTransaction();
  for (current of tables) {
    const [existing] = await target.query('SELECT 1 FROM ?? LIMIT 1', [current]);
    if (existing.length) throw new Error('Target must be empty');
  }
  const assignments = [];
  const counts = {};
  for (current of tables) {
    if (!sourceTables.includes(current)) continue;
    const rows = source.prepare(`SELECT * FROM "${current}"`).all();
    if (!rows.length) continue;
    const fields = Object.keys(rows[0]);
    for (const row of rows) {
      if (current === 'Users' && row.villa_id != null) {
        assignments.push([row.villa_id, row.id]);
        row.villa_id = null;
      }
      await target.query('INSERT INTO ?? (??) VALUES (?)', [current, fields, Object.values(row)]);
    }
    counts[current] = rows.length;
  }
  for (const pair of assignments) {
    await target.execute('UPDATE Users SET villa_id = ? WHERE id = ?', pair);
  }
  for (current of Object.keys(counts)) {
    const original = source.prepare(`SELECT * FROM "${current}"`).all();
    const [copied] = await target.query('SELECT ?? FROM ??', [Object.keys(original[0]), current]);
    const expected = sortedRows(original.map(Object.values));
    if (copied.length !== expected.length || sortedRows(copied).some((row, i) => row !== expected[i])) {
      throw new Error('Row comparison failed');
    }
  }
  await target.commit();
  console.log('Verified and committed', counts);
} catch (error) {
  await target.rollback();
  // Never expose row values, credentials or expanded queries in service logs.
  console.error('Migration rolled back', current, error.code || error.message);
  process.exitCode = 1;
} finally {
  source.close();
  await target.end();
}
