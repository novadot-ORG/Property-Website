import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { seedOperationsMaster } from './seedOperationsMaster.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.AUREVA_DB_PATH || path.join(__dirname, 'aureva.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

export const db = new DatabaseSync(DB_PATH);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  return keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived);
}

export function withTransaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function initDatabase() {
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schema);

  const userColumns = db.prepare('PRAGMA table_info(Users)').all().map((c) => c.name);
  if (!userColumns.includes('mobile')) {
    db.exec('ALTER TABLE Users ADD COLUMN mobile TEXT');
  }
  if (!userColumns.includes('villa_id')) {
    db.exec('ALTER TABLE Users ADD COLUMN villa_id TEXT REFERENCES Properties(id)');
  }
  if (!userColumns.includes('reset_token')) {
    db.exec('ALTER TABLE Users ADD COLUMN reset_token TEXT');
  }
  if (!userColumns.includes('reset_expires_at')) {
    db.exec('ALTER TABLE Users ADD COLUMN reset_expires_at TEXT');
  }
  const reservationColumns = db.prepare('PRAGMA table_info(Reservations)').all().map((c) => c.name);
  if (!reservationColumns.includes('check_in_time')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN check_in_time TEXT');
  }
  if (!reservationColumns.includes('check_out_time')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN check_out_time TEXT');
  }
  if (!reservationColumns.includes('adults_count')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN adults_count INTEGER');
  }
  if (!reservationColumns.includes('children_count')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN children_count INTEGER');
  }
  if (!reservationColumns.includes('room_id')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN room_id TEXT REFERENCES Rooms(id)');
  }
  const auditColumns = db.prepare('PRAGMA table_info(AuditLogs)').all().map((c) => c.name);
  for (const [column, definition] of [
    ['villa_id', 'TEXT REFERENCES Properties(id)'],
    ['previous_value', 'TEXT'],
    ['new_value', 'TEXT'],
  ]) {
    if (!auditColumns.includes(column)) {
      db.exec(`ALTER TABLE AuditLogs ADD COLUMN ${column} ${definition}`);
    }
  }
  const housekeepingColumns = db.prepare('PRAGMA table_info(HousekeepingTasks)').all().map((c) => c.name);
  if (!housekeepingColumns.includes('inspection_status')) {
    db.exec('ALTER TABLE HousekeepingTasks ADD COLUMN inspection_status TEXT');
  }
  const purchaseOrderColumns = db.prepare('PRAGMA table_info(PurchaseOrders)').all().map((c) => c.name);
  if (!purchaseOrderColumns.includes('property_id')) {
    db.exec('ALTER TABLE PurchaseOrders ADD COLUMN property_id TEXT REFERENCES Properties(id)');
  }
  const propertyColumns = db.prepare('PRAGMA table_info(Properties)').all().map((c) => c.name);
  const propertyPricingJustAdded = !propertyColumns.includes('cleaning_fee_gbp');
  if (!propertyColumns.includes('cleaning_fee_gbp')) {
    db.exec('ALTER TABLE Properties ADD COLUMN cleaning_fee_gbp REAL NOT NULL DEFAULT 340');
  }
  if (!propertyColumns.includes('minimum_nights')) {
    db.exec('ALTER TABLE Properties ADD COLUMN minimum_nights INTEGER NOT NULL DEFAULT 2');
  }
  if (propertyPricingJustAdded) {
    // One-time backfill from the public villa catalogue (cleaning fee per villa).
    const cleaningFeeByPropertyId = {
      'VILLA-01': 380, 'VILLA-02': 340, 'VILLA-03': 420, 'VILLA-04': 290,
      'VILLA-05': 350, 'VILLA-06': 390, 'VILLA-07': 320, 'VILLA-08': 360,
      'VILLA-09': 280, 'VILLA-10': 300, 'VILLA-11': 330, 'VILLA-12': 390,
      'VILLA-13': 350, 'VILLA-14': 310, 'VILLA-15': 340, 'VILLA-16': 320,
      'VILLA-17': 310, 'VILLA-19': 320,
    };
    const updateFee = db.prepare('UPDATE Properties SET cleaning_fee_gbp = ? WHERE id = ?');
    for (const [propertyId, fee] of Object.entries(cleaningFeeByPropertyId)) {
      updateFee.run(fee, propertyId);
    }
  }
  if (!reservationColumns.includes('special_requests')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN special_requests TEXT');
  }
  if (!reservationColumns.includes('discount_pct')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN discount_pct REAL NOT NULL DEFAULT 0');
  }
  if (!reservationColumns.includes('discount_amount_gbp')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN discount_amount_gbp REAL NOT NULL DEFAULT 0');
  }
  if (!reservationColumns.includes('cleaning_fee_gbp')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN cleaning_fee_gbp REAL NOT NULL DEFAULT 0');
  }
  if (!reservationColumns.includes('concierge_fee_gbp')) {
    db.exec('ALTER TABLE Reservations ADD COLUMN concierge_fee_gbp REAL NOT NULL DEFAULT 0');
  }

  // Ensure 9 Operations Manager logins (2 villas per login across all 18 villas) exist.
  const opsManagers = [
    ['usr-ops-1', 'ops1@aureva.co.uk', 'Arthur Pendelton'],
    ['usr-ops-2', 'ops2@aureva.co.uk', 'Clara Higgins'],
    ['usr-ops-3', 'ops3@aureva.co.uk', 'Hannah Mercer'],
    ['usr-ops-4', 'ops4@aureva.co.uk', 'Liam Vance'],
    ['usr-ops-5', 'ops5@aureva.co.uk', 'Oliver Bennett'],
    ['usr-ops-6', 'ops6@aureva.co.uk', 'Eleanor Shaw'],
    ['usr-ops-7', 'ops7@aureva.co.uk', 'Julian Brooks'],
    ['usr-ops-8', 'ops8@aureva.co.uk', 'Beatrice Hayes'],
    ['usr-ops-9', 'ops9@aureva.co.uk', 'Sebastian Cole'],
  ];
  const insertOpsUser = db.prepare(
    'INSERT OR IGNORE INTO Users (id, email, password_hash, full_name, department, is_active) VALUES (?, ?, ?, ?, ?, 1)'
  );
  const insertOpsRole = db.prepare('INSERT OR IGNORE INTO UserRoles (user_id, role_id) VALUES (?, ?)');
  // Fresh databases seed Roles further below; ensure the ops role exists first.
  db.prepare(
    "INSERT OR IGNORE INTO Roles (id, name, scope, description) VALUES ('role-ops-mgr', 'Operations Manager', 'operations', 'Full villa operations oversight')"
  ).run();
  const opsHash = hashPassword('Operations123!');
  for (const [id, email, name] of opsManagers) {
    insertOpsUser.run(id, email, opsHash, name, 'Operations');
    insertOpsRole.run(id, 'role-ops-mgr');
  }

  // Ensure realistic unique sample operational data for Bibury Mill House (VILLA-07).
  // Guarded: on a fresh database the property rows are seeded further below.
  if (db.prepare("SELECT id FROM Properties WHERE id = 'VILLA-07'").get()) {
  db.prepare(
    `INSERT OR IGNORE INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, next_guest_arrival, last_inspection)
     VALUES ('ROOM-07-01', 'VILLA-07', 'Riverfront Master Suite', 'Master Suite', 2, 'Cleaning Started', 'Healthy', 'Healthy', '2026-12-16', '2026-12-14')`
  ).run();
  db.prepare(
    `INSERT OR IGNORE INTO HousekeepingTasks (id, property_id, room_id, task_type, status, assigned_to, due_date, checklist_completed)
     VALUES ('HK-V7-01', 'VILLA-07', 'ROOM-07-01', 'Turnover Clean', 'Cleaning Started', 'usr-ops-4', '2026-12-16', 0)`
  ).run();
  db.prepare(
    `INSERT OR IGNORE INTO Alerts (id, property_id, room_id, category, dedupe_key, description, shortage_or_fault, priority, assigned_to, status, due_date)
     VALUES ('ALT-V7-01', 'VILLA-07', 'ROOM-07-01', 'Maintenance', 'v7-cedar-tub', 'Cedar Hot Tub heater temperature check due before arrival', 'Inspection Due', 'MEDIUM', 'usr-ops-4', 'Open', '2026-12-16')`
  ).run();
  }
  if (!housekeepingColumns.includes('inspection_notes')) {
    db.exec('ALTER TABLE HousekeepingTasks ADD COLUMN inspection_notes TEXT');
  }

  // Seed the base roles/admins/villas only when the usr-super account is absent
  // (the ops-manager role inserted above must not trip this guard on fresh DBs).
  const existingSeedAdmin = db.prepare("SELECT id FROM Users WHERE id = 'usr-super'").get();
  if (existingSeedAdmin) return;

  withTransaction(() => {
    const roles = [
      ['role-ops-mgr', 'Operations Manager', 'operations', 'Full villa operations oversight'],
      ['role-inv-mgr', 'Inventory Manager', 'operations', 'Warehouse, stock transfers & shortages'],
      ['role-hk-mgr', 'Housekeeping Manager', 'operations', 'Housekeeping schedules & room readiness'],
      ['role-hk-staff', 'Housekeeping Staff', 'operations', 'Room cleaning & checklists'],
      ['role-mnt-mgr', 'Maintenance Manager', 'operations', 'Appliances & maintenance dispatch'],
      ['role-mnt-tech', 'Maintenance Technician', 'operations', 'Repairs & asset inspections'],
      ['role-lnd-mgr', 'Laundry Manager', 'operations', 'Linen & laundry lifecycle'],
      ['role-prop-mgr', 'Property Manager', 'operations', 'Property-level operations'],
      ['role-super-admin', 'Super Administrator', 'super', 'Full system, business, CMS & operations access'],
      ['role-owner', 'Business Owner', 'super', 'Executive business & operational visibility'],
      ['role-finance', 'Finance Administrator', 'super', 'Revenue, invoices, refunds & expenses'],
      ['role-web-admin', 'Website Administrator', 'super', 'CMS pages, media & SEO'],
      ['role-res-admin', 'Reservation Administrator', 'super', 'Bookings, calendar & guest CRM'],
    ];
    const insertRole = db.prepare(
      'INSERT OR IGNORE INTO Roles (id, name, scope, description) VALUES (?, ?, ?, ?)'
    );
    for (const r of roles) insertRole.run(...r);

    const users = [
      ['usr-ops', 'ops@aureva.co.uk', hashPassword('Operations123!'), 'Arthur Pendelton', 'Operations', 1, 'VILLA-01'],
      ['usr-inv', 'inventory@aureva.co.uk', hashPassword('Operations123!'), 'Clara Higgins', 'Inventory', 1, 'VILLA-11'],
      ['usr-hk', 'housekeeping@aureva.co.uk', hashPassword('Operations123!'), 'Hannah Mercer', 'Housekeeping', 1, 'VILLA-01'],
      ['usr-tech', 'tech@aureva.co.uk', hashPassword('Operations123!'), 'Liam Vance', 'Maintenance', 1, 'VILLA-02'],
      ['usr-super', 'super@aureva.co.uk', hashPassword('SuperAdmin123!'), 'Victoria Sterling', 'Executive', 1, null],
    ];
    const insertUser = db.prepare(
      'INSERT INTO Users (id, email, password_hash, full_name, department, is_active, villa_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    // villa_id is assigned after the villas below are inserted (circular FK:
    // properties.manager_id references these users).
    for (const u of users) insertUser.run(u[0], u[1], u[2], u[3], u[4], u[5], null);

    const userRoles = [
      ['usr-ops', 'role-ops-mgr'],
      ['usr-inv', 'role-inv-mgr'],
      ['usr-hk', 'role-hk-mgr'],
      ['usr-tech', 'role-mnt-tech'],
      ['usr-super', 'role-super-admin'],
    ];
    const insertUR = db.prepare('INSERT INTO UserRoles (user_id, role_id) VALUES (?, ?)');
    for (const ur of userRoles) insertUR.run(...ur);

    const villas = [
      ['VILLA-01', 'ashbourne-manor-cotswolds', 'Ashbourne Manor', 'Burford, Oxfordshire', 'Cotswolds', 'Country Estate', 6, 12, 2850, 'Occupied'],
      ['VILLA-02', 'penryn-cliff-house-cornwall', 'Penryn Cliff House', 'St Mawes, Cornwall', 'Cornwall', 'Coastal Sanctuary', 5, 10, 2400, 'Available'],
      ['VILLA-03', 'loch-tay-boathouse-highlands', 'Loch Tay Boathouse', 'Kenmore, Perthshire', 'Scottish Highlands', 'Lochside Retreat', 4, 8, 1950, 'Available'],
      ['VILLA-04', 'windermere-glass-pavilion', 'Windermere Glass Pavilion', 'Bowness-on-Windermere', 'Lake District', 'Architectural Villa', 5, 10, 2200, 'Available'],
      ['VILLA-05', 'aldeburgh-salt-marsh-house', 'Aldeburgh Salt Marsh House', 'Aldeburgh, Suffolk', 'Suffolk Coast', 'Coastal Sanctuary', 4, 8, 2300, 'Available'],
      ['VILLA-06', 'bath-crescent-townhouse', 'Bath Crescent Townhouse', 'Royal Crescent, Bath', 'Somerset', 'Georgian Townhouse', 4, 8, 2100, 'Available'],
      ['VILLA-07', 'holker-limestone-grange', 'Holker Limestone Grange', 'Cartmel, Cumbria', 'Lake District', 'Country Estate', 6, 12, 2600, 'Maintenance'],
      ['VILLA-08', 'dartmoor-granite-hall', 'Dartmoor Granite Hall', 'Chagford, Devon', 'Devon', 'Country Estate', 5, 10, 2500, 'Available'],
      ['VILLA-09', 'yorkshire-dales-abbey-house', 'Yorkshire Dales Abbey House', 'Grassington, North Yorkshire', 'Yorkshire Dales', 'Country Estate', 6, 12, 2450, 'Available'],
      ['VILLA-10', 'st-ives-horizon-villa', 'St Ives Horizon Villa', 'Carbis Bay, Cornwall', 'Cornwall', 'Coastal Sanctuary', 4, 8, 2100, 'Available'],
      ['VILLA-11', 'cotswold-water-mill', 'Cotswold Water Mill', 'Bibury, Gloucestershire', 'Cotswolds', 'Historic Mill', 4, 8, 1900, 'Available'],
      ['VILLA-12', 'kensington-mews-residence', 'Kensington Mews Residence', 'South Kensington, London', 'London', 'Urban Residence', 4, 8, 2400, 'Occupied'],
      ['VILLA-13', 'northumberland-coastal-fort', 'Northumberland Coastal Fort', 'Bamburgh, Northumberland', 'Northumberland', 'Coastal Sanctuary', 5, 10, 2350, 'Available'],
      ['VILLA-14', 'snowdonia-slate-lodge', 'Snowdonia Slate Lodge', 'Beddgelert, Gwynedd', 'Snowdonia', 'Mountain Lodge', 5, 10, 2050, 'Available'],
      ['VILLA-15', 'new-forest-canopy-house', 'New Forest Canopy House', 'Brockenhurst, Hampshire', 'New Forest', 'Architectural Villa', 4, 8, 1980, 'Available'],
      ['VILLA-16', 'pembrokeshire-headland-villa', 'Pembrokeshire Headland Villa', 'St Davids, Pembrokeshire', 'Pembrokeshire', 'Coastal Sanctuary', 4, 8, 1890, 'Available'],
      ['VILLA-17', 'kent-orchard-oast-house', 'Kent Orchard Oast House', 'Sissinghurst, Kent', 'Kent', 'Country Estate', 5, 10, 2150, 'Available'],
      ['VILLA-19', 'peak-district-stone-manor', 'Peak District Stone Manor', 'Bakewell, Derbyshire', 'Peak District', 'Country Estate', 6, 12, 2550, 'Available'],
    ];
    const insertProp = db.prepare(
      'INSERT INTO Properties (id, slug, name, address, region, property_type, manager_id, bedrooms, max_guests, nightly_rate_gbp, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const v of villas) {
      insertProp.run(v[0], v[1], v[2], v[3], v[4], v[5], 'usr-ops', v[6], v[7], v[8], v[9]);
    }
    for (const u of users) {
      if (u[6]) db.prepare('UPDATE Users SET villa_id = ? WHERE id = ?').run(u[6], u[0]);
    }

    // Rooms for Ashbourne Manor & key properties
    db.prepare(
      'INSERT INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, last_inspection, next_guest_arrival) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run('ROOM-01', 'VILLA-01', 'Master Bedroom (Room 01)', 'Master Suite', 2, 'Inspection Pending', 'Critical', 'Healthy', '2026-12-08', '2026-12-10');
    db.prepare(
      'INSERT INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, last_inspection, next_guest_arrival) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run('ROOM-02', 'VILLA-01', 'Main Kitchen', 'Kitchen', 6, 'Room Ready', 'Healthy', 'Minor Fault', '2026-12-09', '2026-12-10');
    db.prepare(
      'INSERT INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, last_inspection, next_guest_arrival) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run('ROOM-03', 'VILLA-02', 'Ocean Suite', 'Master Suite', 2, 'Room Ready', 'Healthy', 'Healthy', '2026-12-09', '2026-12-10');

    // Inventory Categories & Locations
    const categories = ['LINEN', 'GUEST AMENITIES', 'CLEANING', 'KITCHEN', 'APPLIANCES', 'FURNITURE'];
    for (const c of categories) {
      db.prepare('INSERT INTO InventoryCategories (id, name) VALUES (?, ?)').run(`CAT-${c.replace(/\s+/g, '-')}`, c);
    }

    db.prepare('INSERT INTO InventoryLocations (id, location_type, property_id, room_id, name) VALUES (?, ?, ?, ?, ?)').run(
      'LOC-WAREHOUSE', 'warehouse', null, null, 'Central Warehouse (Oxfordshire)'
    );
    db.prepare('INSERT INTO InventoryLocations (id, location_type, property_id, room_id, name) VALUES (?, ?, ?, ?, ?)').run(
      'LOC-VILLA01-R1', 'room', 'VILLA-01', 'ROOM-01', 'Ashbourne Manor — Room 01'
    );
    db.prepare('INSERT INTO InventoryLocations (id, location_type, property_id, room_id, name) VALUES (?, ?, ?, ?, ?)').run(
      'LOC-LAUNDRY', 'laundry', 'VILLA-01', null, 'Ashbourne Manor — Laundry Room'
    );

    db.prepare('INSERT INTO InventoryItems (id, sku, name, category_id, unit, min_threshold) VALUES (?, ?, ?, ?, ?, ?)').run(
      'ITEM-TOWEL-BATH', 'LIN-BT-001', 'Egyptian Cotton Bath Towel', 'CAT-LINEN', 'pcs', 5
    );
    db.prepare('INSERT INTO InventoryItems (id, sku, name, category_id, unit, min_threshold) VALUES (?, ?, ?, ?, ?, ?)').run(
      'ITEM-SHAMPOO', 'AMN-SH-001', 'Botanical Hair Shampoo (250ml)', 'CAT-GUEST-AMENITIES', 'bottles', 4
    );

    // Stock: Warehouse = 10 clean, Room 01 = 3 clean, Laundry = 10 dirty (excluded from clean!)
    db.prepare('INSERT INTO InventoryStock (id, item_id, location_id, quantity_available, quantity_dirty, responsible_user_id) VALUES (?, ?, ?, ?, ?, ?)').run(
      'STK-WH-TOWEL', 'ITEM-TOWEL-BATH', 'LOC-WAREHOUSE', 10, 0, 'usr-inv'
    );
    db.prepare('INSERT INTO InventoryStock (id, item_id, location_id, quantity_available, quantity_dirty, responsible_user_id) VALUES (?, ?, ?, ?, ?, ?)').run(
      'STK-R1-TOWEL', 'ITEM-TOWEL-BATH', 'LOC-VILLA01-R1', 3, 0, 'usr-hk'
    );
    db.prepare('INSERT INTO InventoryStock (id, item_id, location_id, quantity_available, quantity_dirty, responsible_user_id) VALUES (?, ?, ?, ?, ?, ?)').run(
      'STK-LND-TOWEL', 'ITEM-TOWEL-BATH', 'LOC-LAUNDRY', 0, 10, 'usr-hk'
    );

    // Room 01 requires 5 bath towels -> Shortage = 5 - 3 = 2!
    db.prepare('INSERT INTO RoomInventoryRequirements (id, room_id, item_id, required_quantity) VALUES (?, ?, ?, ?)').run(
      'REQ-R1-TOWEL', 'ROOM-01', 'ITEM-TOWEL-BATH', 5
    );

    // Assets
    db.prepare('INSERT INTO Assets (id, property_id, room_id, name, brand, model, status, last_inspection, next_inspection) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      'AST-001', 'VILLA-01', 'ROOM-02', 'Sub-Zero Built-In Refrigerator', 'Sub-Zero', 'PRO3650G', 'WORKING', '2026-12-01', '2027-03-01'
    );

    // Initial Alert for Room 01 towel shortage
    db.prepare(
      'INSERT INTO Alerts (id, property_id, room_id, category, dedupe_key, description, expected_value, actual_value, shortage_or_fault, priority, assigned_to, status, due_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      'ALT-1001',
      'VILLA-01',
      'ROOM-01',
      'Inventory Shortage',
      'shortage:ROOM-01:ITEM-TOWEL-BATH',
      'Egyptian Cotton Bath Towel shortage in Master Bedroom (Room 01)',
      '5',
      '3',
      'Shortage of 2',
      'URGENT',
      'usr-inv',
      'Open',
      '2026-12-09'
    );

    // Conversation & initial messages
    db.prepare('INSERT INTO Conversations (id, title, type, property_id) VALUES (?, ?, ?, ?)').run(
      'CONV-VILLA01', 'Ashbourne Manor — Operations Channel', 'property', 'VILLA-01'
    );
    db.prepare('INSERT INTO Messages (id, conversation_id, sender_id, body) VALUES (?, ?, ?, ?)').run(
      'MSG-1', 'CONV-VILLA01', 'usr-hk', 'Five towels are required in Room 01. Only three are available.'
    );
  });


  // Login-based villa assignment defaults (Super Admin can reassign anyone in
  // Users & Permissions). Runs after the seed block above so the seeded demo
  // logins exist; sets both Users.villa_id and the UserVillaAssignments join
  // used by the ops authorization guard. No-op where assignments already exist.
  const defaultVillaByUserId = {
    'usr-ops': 'VILLA-01',
    'usr-inv': 'VILLA-11',
    'usr-hk': 'VILLA-01',
    'usr-tech': 'VILLA-02',
    'usr-ops-1': 'VILLA-01',
    'usr-ops-2': 'VILLA-03',
    'usr-ops-3': 'VILLA-05',
    'usr-ops-4': 'VILLA-07',
    'usr-ops-5': 'VILLA-09',
    'usr-ops-6': 'VILLA-11',
    'usr-ops-7': 'VILLA-13',
    'usr-ops-8': 'VILLA-15',
    'usr-ops-9': 'VILLA-17',
  };
  for (const [userId, villaId] of Object.entries(defaultVillaByUserId)) {
    const propertyExists = db.prepare('SELECT id FROM Properties WHERE id = ?').get(villaId);
    const userExists = db.prepare('SELECT id FROM Users WHERE id = ?').get(userId);
    if (propertyExists && userExists) {
      db.prepare('UPDATE Users SET villa_id = ? WHERE id = ? AND villa_id IS NULL').run(villaId, userId);
      db.prepare('INSERT OR IGNORE INTO UserVillaAssignments (user_id, villa_id) VALUES (?, ?)').run(userId, villaId);
    }
  }

  seedOperationsMaster(db, hashPassword);
}
