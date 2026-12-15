import { seedOperationsMaster } from './seedOperationsMaster.mjs';

export async function seedDatabase(db, hashPassword, withTransaction, insertRoles) {
  const existingRoles = await db.prepare('SELECT COUNT(*) as c FROM Roles').get();
  if (!existingRoles.c) {
    await seedDemoData(db, hashPassword, withTransaction, insertRoles);
    await seedOperationsMaster(db, hashPassword);
    await db.exec(`INSERT OR IGNORE INTO UserVillaAssignments (user_id, villa_id)
             SELECT id, villa_id FROM Users WHERE villa_id IS NOT NULL`);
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
  const insertOpsUser = await db.prepare(
    'INSERT OR IGNORE INTO Users (id, email, password_hash, full_name, department, is_active) VALUES (?, ?, ?, ?, ?, 1)'
  );
  const insertOpsRole = db.prepare('INSERT OR IGNORE INTO UserRoles (user_id, role_id) VALUES (?, ?)');
  const opsHash = hashPassword('Operations123!');
  for (const [id, email, name] of opsManagers) {
    insertOpsUser.run(id, email, opsHash, name, 'Operations');
    await insertOpsRole.run(id, 'role-ops-mgr');
  }

  // Login-based villa assignment defaults (Super Admin can reassign anyone in
  // Users & Permissions). Applies only where no assignment exists yet; on a
  // fresh database the seed inserts below set these directly.
  const defaultVillaByUserId = {
    'usr-ops': 'VILLA-01',
    'usr-inv': 'VILLA-11',
    'usr-hk': 'VILLA-01',
    'usr-tech': 'VILLA-02',
    'usr-ops-1': 'VILLA-01',
    'usr-ops-2': 'VILLA-02',
    'usr-ops-3': 'VILLA-03',
    'usr-ops-4': 'VILLA-04',
    'usr-ops-5': 'VILLA-05',
    'usr-ops-6': 'VILLA-06',
    'usr-ops-7': 'VILLA-07',
    'usr-ops-8': 'VILLA-08',
    'usr-ops-9': 'VILLA-09',
  };
  for (const [userId, villaId] of Object.entries(defaultVillaByUserId)) {
    if (await db.prepare('SELECT id FROM Properties WHERE id = ?').get(villaId)) {
      await db.prepare('UPDATE Users SET villa_id = ? WHERE id = ? AND villa_id IS NULL').run(villaId, userId);
    }
  }

  // Ensure realistic unique sample operational data for Bibury Mill House (VILLA-07).
  await db.prepare(
    `INSERT OR IGNORE INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, next_guest_arrival, last_inspection)
     VALUES ('ROOM-07-01', 'VILLA-07', 'Riverfront Master Suite', 'Master Suite', 2, 'Cleaning Started', 'Healthy', 'Healthy', '2026-12-16', '2026-12-14')`
  ).run();
  await db.prepare(
    `INSERT OR IGNORE INTO HousekeepingTasks (id, property_id, room_id, task_type, status, assigned_to, due_date, checklist_completed)
     VALUES ('HK-V7-01', 'VILLA-07', 'ROOM-07-01', 'Turnover Clean', 'Cleaning Started', 'usr-ops-4', '2026-12-16', 0)`
  ).run();
  await db.prepare(
    `INSERT OR IGNORE INTO Alerts (id, property_id, room_id, category, dedupe_key, description, shortage_or_fault, priority, assigned_to, status, due_date)
     VALUES ('ALT-V7-01', 'VILLA-07', 'ROOM-07-01', 'Maintenance', 'v7-cedar-tub', 'Cedar Hot Tub heater temperature check due before arrival', 'Inspection Due', 'MEDIUM', 'usr-ops-4', 'Open', '2026-12-16')`
  ).run();
}

async function seedDemoData(db, hashPassword, withTransaction, insertRoles) {
  await withTransaction(async () => {
    // Fixture users and villas reference each other. Validate both at commit.
    await db.exec('SET FOREIGN_KEY_CHECKS = 0');
    await insertRoles();
    const users = [
      ['usr-ops', 'ops@aureva.co.uk', hashPassword('Operations123!'), 'Arthur Pendelton', 'Operations', 1, 'VILLA-01'],
      ['usr-inv', 'inventory@aureva.co.uk', hashPassword('Operations123!'), 'Clara Higgins', 'Inventory', 1, 'VILLA-11'],
      ['usr-hk', 'housekeeping@aureva.co.uk', hashPassword('Operations123!'), 'Hannah Mercer', 'Housekeeping', 1, 'VILLA-01'],
      ['usr-tech', 'tech@aureva.co.uk', hashPassword('Operations123!'), 'Liam Vance', 'Maintenance', 1, 'VILLA-02'],
      ['usr-super', 'super@aureva.co.uk', hashPassword('SuperAdmin123!'), 'Victoria Sterling', 'Executive', 1, null],
    ];
    const insertUser = await db.prepare(
      'INSERT INTO Users (id, email, password_hash, full_name, department, is_active, villa_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const u of users) insertUser.run(...u);

    const userRoles = [
      ['usr-ops', 'role-ops-mgr'],
      ['usr-inv', 'role-inv-mgr'],
      ['usr-hk', 'role-hk-mgr'],
      ['usr-tech', 'role-mnt-tech'],
      ['usr-super', 'role-super-admin'],
    ];
    const insertUR = db.prepare('INSERT INTO UserRoles (user_id, role_id) VALUES (?, ?)');
    for (const ur of userRoles) await insertUR.run(...ur);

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
    ];
    const insertProp = db.prepare(
      'INSERT INTO Properties (id, slug, name, address, region, property_type, manager_id, bedrooms, max_guests, nightly_rate_gbp, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const v of villas) {
      await insertProp.run(v[0], v[1], v[2], v[3], v[4], v[5], 'usr-ops', v[6], v[7], v[8], v[9]);
    }

    // Rooms for Ashbourne Manor & key properties
    await db.prepare(
      'INSERT INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, last_inspection, next_guest_arrival) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run('ROOM-01', 'VILLA-01', 'Master Bedroom (Room 01)', 'Master Suite', 2, 'Inspection Pending', 'Critical', 'Healthy', '2026-12-08', '2026-12-10');
    await db.prepare(
      'INSERT INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, last_inspection, next_guest_arrival) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run('ROOM-02', 'VILLA-01', 'Main Kitchen', 'Kitchen', 6, 'Room Ready', 'Healthy', 'Minor Fault', '2026-12-09', '2026-12-10');
    await db.prepare(
      'INSERT INTO Rooms (id, property_id, name, room_type, max_occupancy, cleaning_status, inventory_status, maintenance_status, last_inspection, next_guest_arrival) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run('ROOM-03', 'VILLA-02', 'Ocean Suite', 'Master Suite', 2, 'Room Ready', 'Healthy', 'Healthy', '2026-12-09', '2026-12-10');

    // Inventory Categories & Locations
    const categories = ['LINEN', 'GUEST AMENITIES', 'CLEANING', 'KITCHEN', 'APPLIANCES', 'FURNITURE'];
    for (const c of categories) {
      await db.prepare('INSERT INTO InventoryCategories (id, name) VALUES (?, ?)').run(`CAT-${c.replace(/\s+/g, '-')}`, c);
    }

    await db.prepare('INSERT INTO InventoryLocations (id, location_type, property_id, room_id, name) VALUES (?, ?, ?, ?, ?)').run(
      'LOC-WAREHOUSE', 'warehouse', null, null, 'Central Warehouse (Oxfordshire)'
    );
    await db.prepare('INSERT INTO InventoryLocations (id, location_type, property_id, room_id, name) VALUES (?, ?, ?, ?, ?)').run(
      'LOC-VILLA01-R1', 'room', 'VILLA-01', 'ROOM-01', 'Ashbourne Manor — Room 01'
    );
    await db.prepare('INSERT INTO InventoryLocations (id, location_type, property_id, room_id, name) VALUES (?, ?, ?, ?, ?)').run(
      'LOC-LAUNDRY', 'laundry', 'VILLA-01', null, 'Ashbourne Manor — Laundry Room'
    );

    await db.prepare('INSERT INTO InventoryItems (id, sku, name, category_id, unit, min_threshold) VALUES (?, ?, ?, ?, ?, ?)').run(
      'ITEM-TOWEL-BATH', 'LIN-BT-001', 'Egyptian Cotton Bath Towel', 'CAT-LINEN', 'pcs', 5
    );
    await db.prepare('INSERT INTO InventoryItems (id, sku, name, category_id, unit, min_threshold) VALUES (?, ?, ?, ?, ?, ?)').run(
      'ITEM-SHAMPOO', 'AMN-SH-001', 'Botanical Hair Shampoo (250ml)', 'CAT-GUEST-AMENITIES', 'bottles', 4
    );

    // Stock: Warehouse = 10 clean, Room 01 = 3 clean, Laundry = 10 dirty (excluded from clean!)
    await db.prepare('INSERT INTO InventoryStock (id, item_id, location_id, quantity_available, quantity_dirty, responsible_user_id) VALUES (?, ?, ?, ?, ?, ?)').run(
      'STK-WH-TOWEL', 'ITEM-TOWEL-BATH', 'LOC-WAREHOUSE', 10, 0, 'usr-inv'
    );
    await db.prepare('INSERT INTO InventoryStock (id, item_id, location_id, quantity_available, quantity_dirty, responsible_user_id) VALUES (?, ?, ?, ?, ?, ?)').run(
      'STK-R1-TOWEL', 'ITEM-TOWEL-BATH', 'LOC-VILLA01-R1', 3, 0, 'usr-hk'
    );
    await db.prepare('INSERT INTO InventoryStock (id, item_id, location_id, quantity_available, quantity_dirty, responsible_user_id) VALUES (?, ?, ?, ?, ?, ?)').run(
      'STK-LND-TOWEL', 'ITEM-TOWEL-BATH', 'LOC-LAUNDRY', 0, 10, 'usr-hk'
    );

    // Room 01 requires 5 bath towels -> Shortage = 5 - 3 = 2!
    await db.prepare('INSERT INTO RoomInventoryRequirements (id, room_id, item_id, required_quantity) VALUES (?, ?, ?, ?)').run(
      'REQ-R1-TOWEL', 'ROOM-01', 'ITEM-TOWEL-BATH', 5
    );

    // Assets
    await db.prepare('INSERT INTO Assets (id, property_id, room_id, name, brand, model, status, last_inspection, next_inspection) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      'AST-001', 'VILLA-01', 'ROOM-02', 'Sub-Zero Built-In Refrigerator', 'Sub-Zero', 'PRO3650G', 'WORKING', '2026-12-01', '2027-03-01'
    );

    // Initial Alert for Room 01 towel shortage
    await db.prepare(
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
    await db.prepare('INSERT INTO Conversations (id, title, type, property_id) VALUES (?, ?, ?, ?)').run(
      'CONV-VILLA01', 'Ashbourne Manor — Operations Channel', 'property', 'VILLA-01'
    );
    await db.prepare('INSERT INTO Messages (id, conversation_id, sender_id, body) VALUES (?, ?, ?, ?)').run(
      'MSG-1', 'CONV-VILLA01', 'usr-hk', 'Five towels are required in Room 01. Only three are available.'
    );
  });
}
