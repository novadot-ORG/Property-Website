PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS Roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK (scope IN ('operations', 'super')),
  description TEXT
);

CREATE TABLE IF NOT EXISTS Permissions (
  id TEXT PRIMARY KEY,
  module TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('view', 'create', 'edit', 'delete', 'approve', 'assign', 'export', 'manage_settings')),
  UNIQUE(module, action)
);

CREATE TABLE IF NOT EXISTS RolePermissions (
  role_id TEXT NOT NULL REFERENCES Roles(id) ON DELETE CASCADE,
  permission_id TEXT NOT NULL REFERENCES Permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS Users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  department TEXT,
  mobile TEXT,
  villa_id TEXT REFERENCES Properties(id),
  reset_token TEXT,
  reset_expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS RevokedTokens (
  jti TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS UserRoles (
  user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES Roles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS UserVillaAssignments (
  user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
  villa_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, villa_id)
);

CREATE TABLE IF NOT EXISTS Properties (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  region TEXT NOT NULL,
  property_type TEXT NOT NULL,
  manager_id TEXT REFERENCES Users(id),
  bedrooms INTEGER NOT NULL,
  max_guests INTEGER NOT NULL,
  nightly_rate_gbp REAL NOT NULL,
  cleaning_fee_gbp REAL NOT NULL DEFAULT 340,
  minimum_nights INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Occupied', 'Maintenance', 'Blocked')),
  thumbnail TEXT,
  description TEXT,
  is_published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Rooms (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  room_type TEXT NOT NULL,
  max_occupancy INTEGER NOT NULL DEFAULT 2,
  cleaning_status TEXT NOT NULL DEFAULT 'Room Ready' CHECK (cleaning_status IN ('Pending', 'Assigned', 'Cleaning Started', 'Cleaning Completed', 'Inspection Pending', 'Inspection Failed', 'Approved', 'Room Ready')),
  inventory_status TEXT NOT NULL DEFAULT 'Healthy' CHECK (inventory_status IN ('Healthy', 'Low', 'Critical')),
  maintenance_status TEXT NOT NULL DEFAULT 'Healthy' CHECK (maintenance_status IN ('Healthy', 'Minor Fault', 'Under Maintenance', 'Out of Service')),
  last_inspection TEXT,
  next_guest_arrival TEXT
);

CREATE TABLE IF NOT EXISTS InventoryCategories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS InventoryLocations (
  id TEXT PRIMARY KEY,
  location_type TEXT NOT NULL CHECK (location_type IN ('warehouse', 'property_storage', 'room', 'laundry', 'damaged')),
  property_id TEXT REFERENCES Properties(id) ON DELETE CASCADE,
  room_id TEXT REFERENCES Rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS InventoryItems (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES InventoryCategories(id),
  unit TEXT NOT NULL DEFAULT 'pcs',
  min_threshold INTEGER NOT NULL DEFAULT 5
);

CREATE TABLE IF NOT EXISTS InventoryStock (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES InventoryItems(id) ON DELETE CASCADE,
  location_id TEXT NOT NULL REFERENCES InventoryLocations(id) ON DELETE CASCADE,
  quantity_available INTEGER NOT NULL DEFAULT 0 CHECK (quantity_available >= 0),
  quantity_allocated INTEGER NOT NULL DEFAULT 0 CHECK (quantity_allocated >= 0),
  quantity_damaged INTEGER NOT NULL DEFAULT 0 CHECK (quantity_damaged >= 0),
  quantity_dirty INTEGER NOT NULL DEFAULT 0 CHECK (quantity_dirty >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  responsible_user_id TEXT REFERENCES Users(id),
  UNIQUE(item_id, location_id)
);

CREATE TABLE IF NOT EXISTS RoomInventoryRequirements (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES Rooms(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES InventoryItems(id) ON DELETE CASCADE,
  required_quantity INTEGER NOT NULL CHECK (required_quantity >= 0),
  UNIQUE(room_id, item_id)
);

CREATE TABLE IF NOT EXISTS StockTransactions (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES InventoryItems(id),
  from_location_id TEXT REFERENCES InventoryLocations(id),
  to_location_id TEXT REFERENCES InventoryLocations(id),
  quantity INTEGER NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('transfer', 'restock', 'consume', 'damage', 'laundry_out', 'laundry_in')),
  performed_by TEXT NOT NULL REFERENCES Users(id),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Assets (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  room_id TEXT REFERENCES Rooms(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  brand TEXT,
  model TEXT,
  serial_number TEXT,
  purchase_date TEXT,
  warranty_expiry TEXT,
  status TEXT NOT NULL DEFAULT 'WORKING' CHECK (status IN ('WORKING', 'NEEDS INSPECTION', 'MINOR FAULT', 'UNDER MAINTENANCE', 'NOT WORKING', 'REPLACEMENT REQUIRED')),
  last_inspection TEXT,
  next_inspection TEXT
);

CREATE TABLE IF NOT EXISTS MaintenanceRequests (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  room_id TEXT REFERENCES Rooms(id) ON DELETE SET NULL,
  asset_id TEXT REFERENCES Assets(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  priority TEXT NOT NULL DEFAULT 'HIGH' CHECK (priority IN ('CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'LOW')),
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Assigned', 'In Progress', 'Completed', 'Verified')),
  assigned_to TEXT REFERENCES Users(id),
  estimated_cost_gbp REAL DEFAULT 0,
  due_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS HousekeepingTasks (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL REFERENCES Rooms(id) ON DELETE CASCADE,
  task_type TEXT NOT NULL DEFAULT 'Checkout Turnover',
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Assigned', 'Cleaning Started', 'Cleaning Completed', 'Inspection Pending', 'Inspection Failed', 'Approved', 'Room Ready')),
  assigned_to TEXT REFERENCES Users(id),
  checklist_completed INTEGER NOT NULL DEFAULT 0,
  inspection_status TEXT CHECK (inspection_status IN ('All Good', 'Attention Needed', 'Not OK')),
  inspection_notes TEXT,
  due_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS LaundryRecords (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES InventoryItems(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  stage TEXT NOT NULL CHECK (stage IN ('Dirty', 'Washing', 'Drying', 'Ironing', 'Ready', 'Damaged', 'Missing')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Alerts (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  room_id TEXT REFERENCES Rooms(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  dedupe_key TEXT UNIQUE,
  description TEXT NOT NULL,
  expected_value TEXT,
  actual_value TEXT,
  shortage_or_fault TEXT,
  priority TEXT NOT NULL CHECK (priority IN ('CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'LOW')),
  assigned_to TEXT REFERENCES Users(id),
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Acknowledged', 'In Progress', 'Resolved')),
  due_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Tasks (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  room_id TEXT REFERENCES Rooms(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'LOW')),
  assigned_to TEXT REFERENCES Users(id),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Completed', 'Overdue')),
  due_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('direct', 'property', 'department', 'task')),
  property_id TEXT REFERENCES Properties(id) ON DELETE CASCADE,
  task_id TEXT REFERENCES Tasks(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES Conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES Users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Guests (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  preferences TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Reservations (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL REFERENCES Guests(id),
  room_id TEXT REFERENCES Rooms(id),
  check_in TEXT NOT NULL,
  check_out TEXT NOT NULL,
  check_in_time TEXT,
  check_out_time TEXT,
  guests_count INTEGER NOT NULL,
  adults_count INTEGER,
  children_count INTEGER,
  special_requests TEXT,
  discount_pct REAL NOT NULL DEFAULT 0,
  discount_amount_gbp REAL NOT NULL DEFAULT 0,
  cleaning_fee_gbp REAL NOT NULL DEFAULT 0,
  concierge_fee_gbp REAL NOT NULL DEFAULT 0,
  total_gbp REAL NOT NULL,
  paid_gbp REAL NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'Direct' CHECK (source IN ('Direct', 'OTA')),
  status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Pending', 'Confirmed', 'Checked-In', 'Checked-Out', 'Cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Reviews (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  guest_id TEXT REFERENCES Guests(id) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  guest_email TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_guest_property ON Reviews(property_id, guest_email);

CREATE TABLE IF NOT EXISTS CMSPages (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  content_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS AuditLogs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES Users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT,
  villa_id TEXT REFERENCES Properties(id),
  previous_value TEXT,
  new_value TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS TurnoverInspections (
  id TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL,
  property_id TEXT NOT NULL REFERENCES Properties(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('pre_arrival', 'during_stay', 'post_departure')),
  items_json TEXT NOT NULL,
  inspector_id TEXT NOT NULL REFERENCES Users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact_email TEXT,
  category TEXT NOT NULL,
  lead_time_days INTEGER NOT NULL DEFAULT 3
);

CREATE TABLE IF NOT EXISTS PurchaseOrders (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL REFERENCES Suppliers(id),
  item_id TEXT NOT NULL REFERENCES InventoryItems(id),
  property_id TEXT REFERENCES Properties(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  total_cost_gbp REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Ordered' CHECK (status IN ('Requested', 'Approved', 'Ordered', 'Delayed', 'Delivered')),
  expected_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS Memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES Users(id),
  email TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('Seasonal Retreat', 'Private Estate', 'Founding Member')),
  annual_fee_gbp REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending Review' CHECK (status IN ('Pending Review', 'Active', 'Expired', 'Cancelled', 'Inactive')),
  preferred_region TEXT,
  annual_credit_total_gbp REAL NOT NULL DEFAULT 0,
  annual_credit_remaining_gbp REAL NOT NULL DEFAULT 0,
  starts_at TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS MembershipCreditLedger (
  id TEXT PRIMARY KEY,
  membership_id TEXT NOT NULL REFERENCES Memberships(id) ON DELETE CASCADE,
  reservation_id TEXT,
  entry_type TEXT,
  amount_gbp REAL NOT NULL DEFAULT 0,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS MembershipBenefitFulfilments (
  id TEXT PRIMARY KEY,
  membership_id TEXT NOT NULL REFERENCES Memberships(id) ON DELETE CASCADE,
  reservation_id TEXT,
  property_id TEXT REFERENCES Properties(id),
  guest_email TEXT,
  benefit_key TEXT,
  benefit_label TEXT,
  team TEXT,
  status TEXT,
  notes TEXT,
  scheduled_for TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS MembershipPayments (
  id TEXT PRIMARY KEY,
  membership_id TEXT NOT NULL REFERENCES Memberships(id) ON DELETE CASCADE,
  guest_email TEXT NOT NULL,
  amount_gbp REAL NOT NULL,
  card_brand TEXT,
  card_last4 TEXT,
  status TEXT NOT NULL DEFAULT 'Paid' CHECK (status IN ('Paid', 'Failed', 'Pending')),
  paid_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_memberships_email ON Memberships(email);
CREATE INDEX IF NOT EXISTS idx_membership_payments_membership ON MembershipPayments(membership_id);
CREATE INDEX IF NOT EXISTS idx_rooms_property ON Rooms(property_id);
CREATE INDEX IF NOT EXISTS idx_stock_location ON InventoryStock(location_id);
CREATE INDEX IF NOT EXISTS idx_alerts_status_priority ON Alerts(status, priority);
CREATE INDEX IF NOT EXISTS idx_reservations_dates ON Reservations(property_id, check_in, check_out);
