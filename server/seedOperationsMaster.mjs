export const MASTER_VILLAS = [
  { id: 'VILLA-01', slug: 'ashbourne-manor-cotswolds', name: 'Ashbourne Manor', location: 'Burford, Oxfordshire', region: 'Cotswolds', category: 'Country Estate', bedrooms: 6, max_guests: 12, price_per_night: 2850, status: 'Occupied' },
  { id: 'VILLA-02', slug: 'penryn-cliff-house-cornwall', name: 'Penryn Cliff House', location: 'St Mawes, Cornwall', region: 'Cornwall', category: 'Coastal Sanctuary', bedrooms: 5, max_guests: 10, price_per_night: 2400, status: 'Available' },
  { id: 'VILLA-03', slug: 'glenmore-lodge-highlands', name: 'Glenmore Lodge', location: 'Aviemore, Inverness-shire', region: 'Scottish Highlands', category: 'Mountain Lodge', bedrooms: 5, max_guests: 10, price_per_night: 2150, status: 'Available' },
  { id: 'VILLA-04', slug: 'windermere-pavilion-cumbria', name: 'Windermere Pavilion', location: 'Bowness-on-Windermere, Cumbria', region: 'Lake District', category: 'Architectural Villa', bedrooms: 5, max_guests: 10, price_per_night: 2250, status: 'Occupied' },
  { id: 'VILLA-05', slug: 'holmbury-estate-surrey', name: 'Holmbury Estate', location: 'Holmbury St Mary, Surrey', region: 'Surrey Hills', category: 'Country Estate', bedrooms: 6, max_guests: 12, price_per_night: 2650, status: 'Available' },
  { id: 'VILLA-06', slug: 'mount-street-residence-london', name: 'Mount Street Residence', location: 'Mayfair, London', region: 'London', category: 'Urban Residence', bedrooms: 4, max_guests: 8, price_per_night: 2950, status: 'Occupied' },
  { id: 'VILLA-07', slug: 'bibury-mill-house-cotswolds', name: 'Bibury Mill House', location: 'Bibury, Gloucestershire', region: 'Cotswolds', category: 'Historic Mill', bedrooms: 5, max_guests: 10, price_per_night: 2350, status: 'Available' },
  { id: 'VILLA-08', slug: 'snowshill-grange-cotswolds', name: 'Snowshill Grange', location: 'Snowshill, Gloucestershire', region: 'Cotswolds', category: 'Country Estate', bedrooms: 6, max_guests: 12, price_per_night: 2550, status: 'Available' },
  { id: 'VILLA-09', slug: 'stow-limestone-barn-cotswolds', name: 'Stow Limestone Barn', location: 'Stow-on-the-Wold, Gloucestershire', region: 'Cotswolds', category: 'Converted Barn', bedrooms: 4, max_guests: 8, price_per_night: 1950, status: 'Available' },
  { id: 'VILLA-10', slug: 'zennor-headland-villa-cornwall', name: 'Zennor Headland Villa', location: 'Zennor, Cornwall', region: 'Cornwall', category: 'Coastal Sanctuary', bedrooms: 4, max_guests: 8, price_per_night: 2100, status: 'Occupied' },
  { id: 'VILLA-11', slug: 'fowey-estuary-house-cornwall', name: 'Fowey Estuary House', location: 'Fowey, Cornwall', region: 'Cornwall', category: 'Coastal Sanctuary', bedrooms: 5, max_guests: 10, price_per_night: 2200, status: 'Available' },
  { id: 'VILLA-12', slug: 'loch-rannoch-house-highlands', name: 'Loch Rannoch House', location: 'Kinloch Rannoch, Perthshire', region: 'Scottish Highlands', category: 'Lochside Retreat', bedrooms: 5, max_guests: 10, price_per_night: 2050, status: 'Occupied' },
  { id: 'VILLA-13', slug: 'cairngorm-pine-sanctuary', name: 'Cairngorm Pine Sanctuary', location: 'Braemar, Aberdeenshire', region: 'Scottish Highlands', category: 'Mountain Lodge', bedrooms: 4, max_guests: 8, price_per_night: 1980, status: 'Available' },
  { id: 'VILLA-14', slug: 'ullswater-fell-house-cumbria', name: 'Ullswater Fell House', location: 'Pooley Bridge, Cumbria', region: 'Lake District', category: 'Country Estate', bedrooms: 5, max_guests: 10, price_per_night: 2300, status: 'Available' },
  { id: 'VILLA-15', slug: 'coniston-slate-manor-cumbria', name: 'Coniston Slate Manor', location: 'Coniston, Cumbria', region: 'Lake District', category: 'Country Estate', bedrooms: 6, max_guests: 12, price_per_night: 2450, status: 'Occupied' },
  { id: 'VILLA-16', slug: 'leith-hill-orangery-surrey', name: 'Leith Hill Orangery', location: 'Dorking, Surrey', region: 'Surrey Hills', category: 'Architectural Villa', bedrooms: 4, max_guests: 8, price_per_night: 2150, status: 'Available' },
  { id: 'VILLA-17', slug: 'bamburgh-coastal-keep', name: 'Bamburgh Coastal Keep', location: 'Bamburgh, Northumberland', region: 'Northumberland', category: 'Coastal Sanctuary', bedrooms: 5, max_guests: 10, price_per_night: 2400, status: 'Available' },
  { id: 'VILLA-18', slug: 'spacious-luxury-home-leicester', name: 'Spacious Luxury Home — Leicester', location: 'Stoneygate, Leicester', region: 'East Midlands', category: 'Urban Residence', bedrooms: 5, max_guests: 10, price_per_night: 1850, status: 'Available' },
];

export const MASTER_OPS_ADMINS = [
  { id: 'usr-ops-1', email: 'ops1@aureva.co.uk', name: 'Arthur Pendelton', villas: ['VILLA-01', 'VILLA-02'] },
  { id: 'usr-ops-2', email: 'ops2@aureva.co.uk', name: 'Clara Higgins', villas: ['VILLA-03', 'VILLA-04'] },
  { id: 'usr-ops-3', email: 'ops3@aureva.co.uk', name: 'Hannah Mercer', villas: ['VILLA-05', 'VILLA-06'] },
  { id: 'usr-ops-4', email: 'ops4@aureva.co.uk', name: 'Liam Vance', villas: ['VILLA-07', 'VILLA-08'] },
  { id: 'usr-ops-5', email: 'ops5@aureva.co.uk', name: 'Oliver Bennett', villas: ['VILLA-09', 'VILLA-10'] },
  { id: 'usr-ops-6', email: 'ops6@aureva.co.uk', name: 'Eleanor Shaw', villas: ['VILLA-11', 'VILLA-12'] },
  { id: 'usr-ops-7', email: 'ops7@aureva.co.uk', name: 'Julian Brooks', villas: ['VILLA-13', 'VILLA-14'] },
  { id: 'usr-ops-8', email: 'ops8@aureva.co.uk', name: 'Beatrice Hayes', villas: ['VILLA-15', 'VILLA-16'] },
  { id: 'usr-ops-9', email: 'ops9@aureva.co.uk', name: 'Sebastian Cole', villas: ['VILLA-17', 'VILLA-18'] },
];

const FICTIONAL_GUESTS = [
  ['GUEST-01', 'Alistair Montgomery', 'alistair.montgomery@example.test', '+44 7700 900101', 'Fictional demo guest: prefers hypoallergenic pillows'],
  ['GUEST-02', 'Genevieve Sinclair', 'genevieve.sinclair@example.test', '+44 7700 900102', 'Fictional demo guest: early check-in requested'],
  ['GUEST-03', 'Rory MacLeod', 'rory.macleod@example.test', '+44 7700 900103', 'Fictional demo guest: whisky tasting setup'],
  ['GUEST-04', 'Imogen Thornton', 'imogen.thornton@example.test', '+44 7700 900104', 'Fictional demo guest: lake boat charter'],
  ['GUEST-05', 'Damian Sterling', 'damian.sterling@example.test', '+44 7700 900105', 'Fictional demo guest: private chef dinner'],
  ['GUEST-06', 'Celeste Beaumont', 'celeste.beaumont@example.test', '+44 7700 900106', 'Fictional demo guest: airport chauffeur'],
  ['GUEST-07', 'Tobias Finch', 'tobias.finch@example.test', '+44 7700 900107', 'Fictional demo guest: riverside picnic hamper'],
  ['GUEST-08', 'Helena Ashworth', 'helena.ashworth@example.test', '+44 7700 900108', 'Fictional demo guest: extra cot in suite 2'],
  ['GUEST-09', 'MarcusWhitaker', 'marcus.whitaker@example.test', '+44 7700 900109', 'Fictional demo guest: EV charger access'],
  ['GUEST-10', 'Freya Lindqvist', 'freya.lindqvist@example.test', '+44 7700 900110', 'Fictional demo guest: coastal walking map'],
  ['GUEST-11', 'Nathaniel Cross', 'nathaniel.cross@example.test', '+44 7700 900111', 'Fictional demo guest: kayak rental'],
  ['GUEST-12', 'rosalind.hart', 'rosalind.hart@example.test', '+44 7700 900112', 'Fictional demo guest: fireplace logs stocked'],
  ['GUEST-13', 'Callum Fraser', 'callum.fraser@example.test', '+44 7700 900113', 'Fictional demo guest: guided highland hike'],
  ['GUEST-14', 'Serena Vance', 'serena.vance@example.test', '+44 7700 900114', 'Fictional demo guest: spa therapist booking'],
  ['GUEST-15', 'Gideon Blackwood', 'gideon.blackwood@example.test', '+44 7700 900115', 'Fictional demo guest: gluten-free welcome basket'],
  ['GUEST-16', 'Arabella Kensington', 'arabella.kensington@example.test', '+44 7700 900116', 'Fictional demo guest: conservatory tea service'],
  ['GUEST-17', 'Declan OConnor', 'declan.oconnor@example.test', '+44 7700 900117', 'Fictional demo guest: dog-friendly bedding'],
  ['GUEST-18', 'Nadia Al-Mansoor', 'nadia.almansoor@example.test', '+44 7700 900118', 'Fictional demo guest: late checkout 13:00'],
];

export async function seedOperationsMaster(db, hashPassword) {
  // 1. Upsert all 18 Master Villas
  const upsertVilla = await db.prepare(`
    INSERT INTO Properties (id, slug, name, address, region, property_type, bedrooms, max_guests, nightly_rate_gbp, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      address = excluded.address,
      region = excluded.region,
      property_type = excluded.property_type,
      bedrooms = excluded.bedrooms,
      max_guests = excluded.max_guests,
      nightly_rate_gbp = excluded.nightly_rate_gbp
  `);

  for (const v of MASTER_VILLAS) {
    upsertVilla.run(v.id, v.slug, v.name, v.location, v.region, v.category, v.bedrooms, v.max_guests, v.price_per_night, v.status);
  }

  // 2. Ensure 'operations' role exists
  const opsRole = await db.prepare(`SELECT id FROM Roles WHERE scope = 'operations' LIMIT 1`).get();
  const opsRoleId = opsRole?.id ?? 'role-operations';

  // 3. Upsert all 9 Operations Admin accounts + UserRoles + UserVillaAssignments
  const upsertUser = await db.prepare(`
    INSERT INTO Users (id, email, password_hash, full_name, department, is_active, villa_id)
    VALUES (?, ?, ?, ?, 'Operations', 1, ?)
    ON CONFLICT(id) DO UPDATE SET
      email = excluded.email,
      password_hash = excluded.password_hash,
      full_name = excluded.full_name,
      department = 'Operations',
      is_active = 1,
      villa_id = excluded.villa_id
  `);
  const insertUserRole = db.prepare(`INSERT OR IGNORE INTO UserRoles (user_id, role_id) VALUES (?, ?)`);
  const clearAssignments = db.prepare(`DELETE FROM UserVillaAssignments WHERE user_id = ?`);
  const insertAssignment = db.prepare(`INSERT OR IGNORE INTO UserVillaAssignments (user_id, villa_id) VALUES (?, ?)`);

  const passwordHash = hashPassword('Operations123!');

  for (const admin of MASTER_OPS_ADMINS) {
    upsertUser.run(admin.id, admin.email, passwordHash, admin.name, admin.villas[0]);
    await insertUserRole.run(admin.id, opsRoleId);
    await clearAssignments.run(admin.id);
    for (const villaId of admin.villas) {
      await insertAssignment.run(admin.id, villaId);
    }
  }

  // 4. Seed 18 unique fictional guests, 18 bookings, and per-villa operational records
  const insertGuest = db.prepare(`
    INSERT OR IGNORE INTO Guests (id, full_name, email, phone, preferences)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertRoom = db.prepare(`
    INSERT OR IGNORE INTO Rooms (id, property_id, name, room_type, cleaning_status)
    VALUES (?, ?, ?, 'Master Suite', 'Room Ready')
  `);
  const insertBooking = db.prepare(`
    INSERT OR IGNORE INTO Reservations (id, property_id, guest_id, room_id, check_in, check_out, guests_count, total_gbp, paid_gbp, status, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Direct')
  `);
  const insertHK = db.prepare(`
    INSERT OR IGNORE INTO HousekeepingTasks (id, property_id, room_id, task_type, status, assigned_to, due_date)
    VALUES (?, ?, ?, 'Turnover Clean', 'Pending', ?, ?)
  `);
  const insertMaint = db.prepare(`
    INSERT OR IGNORE INTO MaintenanceRequests (id, property_id, room_id, title, category, priority, status, assigned_to, estimated_cost_gbp)
    VALUES (?, ?, ?, ?, 'General', 'MEDIUM', 'Open', ?, 180)
  `);
  const firstItemId = (await db.prepare(`SELECT id FROM InventoryItems LIMIT 1`).get())?.id ?? null;
  const insertLaundry = db.prepare(`
    INSERT OR IGNORE INTO LaundryRecords (id, property_id, item_id, quantity, stage)
    VALUES (?, ?, ?, 6, 'Washing')
  `);
  const insertAlert = db.prepare(`
    INSERT OR IGNORE INTO Alerts (id, property_id, room_id, category, dedupe_key, description, priority, assigned_to, status, due_date)
    VALUES (?, ?, ?, 'Housekeeping', ?, ?, 'MEDIUM', ?, 'Open', ?)
  `);
  const insertConv = db.prepare(`
    INSERT OR IGNORE INTO Conversations (id, title, type, property_id)
    VALUES (?, ?, 'property', ?)
  `);

  for (let i = 0; i < MASTER_VILLAS.length; i++) {
    const villa = MASTER_VILLAS[i];
    const num = String(i + 1).padStart(2, '0');
    const guest = FICTIONAL_GUESTS[i];
    const admin = MASTER_OPS_ADMINS[Math.floor(i / 2)];
    const roomId = `ROOM-${num}-01`;
    const checkIn = `2026-12-${String(14 + (i % 10)).padStart(2, '0')}`;
    const checkOut = `2026-12-${String(18 + (i % 10)).padStart(2, '0')}`;
    const nights = 4;
    const totalGbp = villa.price_per_night * nights;
    const status = i % 3 === 0 ? 'Checked-In' : 'Confirmed';

    await insertGuest.run(guest[0], guest[1], guest[2], guest[3], guest[4]);
    await insertRoom.run(roomId, villa.id, `${villa.name} — Master Suite`);
    await insertBooking.run(
      `RES-VILLA-${num}`,
      villa.id,
      guest[0],
      roomId,
      checkIn,
      checkOut,
      2 + (i % 4),
      totalGbp,
      status === 'Checked-In' ? totalGbp : Math.round(totalGbp * 0.5),
      status
    );
    await insertHK.run(`HK-V${num}-01`, villa.id, roomId, admin.id, checkIn);
    await insertMaint.run(`MNT-V${num}-01`, villa.id, roomId, `${villa.name} — Pre-arrival heating & lighting check`, admin.id);
    if (firstItemId) {
      await insertLaundry.run(`LND-V${num}-01`, villa.id, firstItemId);
    }
    await insertAlert.run(`ALT-V${num}-01`, villa.id, roomId, `HK-V${num}-01`, `${villa.name} — Turnover inspection due`, admin.id, checkIn);
    await insertConv.run(`CONV-V${num}-01`, `${villa.name} — Operations Channel`, villa.id);
  }
}
