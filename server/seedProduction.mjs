import { VILLAS_DATA } from '../src/data/villas.ts';

// Only initialise an empty database. Later launches must preserve live edits.
export async function seedDatabase(db, _hashPassword, withTransaction, insertRoles) {
  if (await db.prepare('SELECT 1 FROM Roles LIMIT 1').get()) return;

  await withTransaction(async () => {
    await insertRoles();
    const category = db.prepare('INSERT INTO InventoryCategories (id, name) VALUES (?, ?)');
    for (const label of ['LINEN', 'GUEST AMENITIES', 'CLEANING', 'KITCHEN', 'APPLIANCES', 'FURNITURE']) {
      await category.run(`CAT-${label.replaceAll(' ', '-')}`, label);
    }
    await db.exec("INSERT INTO InventoryLocations (id, location_type, name) VALUES ('LOC-WAREHOUSE', 'warehouse', 'Central Warehouse')");
    const addProperty = db.prepare(`
      INSERT INTO Properties
        (id, slug, name, address, region, property_type, bedrooms, max_guests, nightly_rate_gbp, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available')
    `);
    const addRoom = db.prepare(`
      INSERT INTO Rooms (id, property_id, name, room_type)
      VALUES (?, ?, ?, ?)
    `);
    for (const villa of VILLAS_DATA) {
      await addProperty.run(villa.id.toUpperCase(), villa.slug, villa.name, villa.location, villa.region,
        villa.propertyType, villa.bedrooms, villa.maxGuests, villa.nightlyRateGbp);
      for (const room of villa.rooms) {
        await addRoom.run(`${villa.id}-${room.id}`, villa.id.toUpperCase(), room.name, room.floor);
      }
    }
  });
}
