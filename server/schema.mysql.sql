SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS Roles (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  scope VARCHAR(32) NOT NULL CHECK (scope IN ('operations', 'super')),
  description TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Permissions (
  id VARCHAR(64) PRIMARY KEY,
  module VARCHAR(64) NOT NULL,
  action VARCHAR(32) NOT NULL CHECK (action IN ('view', 'create', 'edit', 'delete', 'approve', 'assign', 'export', 'manage_settings')),
  UNIQUE KEY uq_perm_mod_act (module, action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS RolePermissions (
  role_id VARCHAR(64) NOT NULL,
  permission_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES Roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES Permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Users (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(191) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(191) NOT NULL,
  department VARCHAR(120),
  mobile VARCHAR(64),
  villa_id VARCHAR(64),
  reset_token VARCHAR(191),
  reset_expires_at VARCHAR(64),
  is_active INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_villa FOREIGN KEY (villa_id) REFERENCES Properties(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS RevokedTokens (
  jti VARCHAR(191) PRIMARY KEY,
  expires_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS UserRoles (
  user_id VARCHAR(64) NOT NULL,
  role_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_ur_user FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ur_role FOREIGN KEY (role_id) REFERENCES Roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS UserVillaAssignments (
  user_id VARCHAR(64) NOT NULL,
  villa_id VARCHAR(64) NOT NULL,
  assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, villa_id),
  CONSTRAINT fk_uva_user FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
  CONSTRAINT fk_uva_villa FOREIGN KEY (villa_id) REFERENCES Properties(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Properties (
  id VARCHAR(64) PRIMARY KEY,
  slug VARCHAR(191) NOT NULL UNIQUE,
  name VARCHAR(191) NOT NULL,
  address VARCHAR(255) NOT NULL,
  region VARCHAR(120) NOT NULL,
  property_type VARCHAR(120) NOT NULL,
  manager_id VARCHAR(64),
  bedrooms INT NOT NULL,
  max_guests INT NOT NULL,
  nightly_rate_gbp DOUBLE NOT NULL,
  cleaning_fee_gbp DOUBLE NOT NULL DEFAULT 340,
  minimum_nights INT NOT NULL DEFAULT 2,
  status VARCHAR(32) NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Occupied', 'Maintenance', 'Blocked')),
  thumbnail TEXT,
  description TEXT,
  is_published INT NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prop_mgr FOREIGN KEY (manager_id) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Rooms (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  name VARCHAR(191) NOT NULL,
  room_type VARCHAR(120) NOT NULL,
  max_occupancy INT NOT NULL DEFAULT 2,
  cleaning_status VARCHAR(64) NOT NULL DEFAULT 'Room Ready' CHECK (cleaning_status IN ('Pending', 'Assigned', 'Cleaning Started', 'Cleaning Completed', 'Inspection Pending', 'Inspection Failed', 'Approved', 'Room Ready')),
  inventory_status VARCHAR(32) NOT NULL DEFAULT 'Healthy' CHECK (inventory_status IN ('Healthy', 'Low', 'Critical')),
  maintenance_status VARCHAR(64) NOT NULL DEFAULT 'Healthy' CHECK (maintenance_status IN ('Healthy', 'Minor Fault', 'Under Maintenance', 'Out of Service')),
  last_inspection VARCHAR(64),
  next_guest_arrival VARCHAR(64),
  INDEX idx_rooms_property (property_id),
  CONSTRAINT fk_rooms_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS InventoryCategories (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS InventoryLocations (
  id VARCHAR(64) PRIMARY KEY,
  location_type VARCHAR(32) NOT NULL CHECK (location_type IN ('warehouse', 'property_storage', 'room', 'laundry', 'damaged')),
  property_id VARCHAR(64),
  room_id VARCHAR(64),
  name VARCHAR(191) NOT NULL,
  CONSTRAINT fk_invloc_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_invloc_room FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS InventoryItems (
  id VARCHAR(64) PRIMARY KEY,
  sku VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(191) NOT NULL,
  category_id VARCHAR(64) NOT NULL,
  unit VARCHAR(32) NOT NULL DEFAULT 'pcs',
  min_threshold INT NOT NULL DEFAULT 5,
  CONSTRAINT fk_invitem_cat FOREIGN KEY (category_id) REFERENCES InventoryCategories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS InventoryStock (
  id VARCHAR(64) PRIMARY KEY,
  item_id VARCHAR(64) NOT NULL,
  location_id VARCHAR(64) NOT NULL,
  quantity_available INT NOT NULL DEFAULT 0 CHECK (quantity_available >= 0),
  quantity_allocated INT NOT NULL DEFAULT 0 CHECK (quantity_allocated >= 0),
  quantity_damaged INT NOT NULL DEFAULT 0 CHECK (quantity_damaged >= 0),
  quantity_dirty INT NOT NULL DEFAULT 0 CHECK (quantity_dirty >= 0),
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responsible_user_id VARCHAR(64),
  UNIQUE KEY uq_stock_item_loc (item_id, location_id),
  INDEX idx_stock_location (location_id),
  CONSTRAINT fk_stock_item FOREIGN KEY (item_id) REFERENCES InventoryItems(id) ON DELETE CASCADE,
  CONSTRAINT fk_stock_loc FOREIGN KEY (location_id) REFERENCES InventoryLocations(id) ON DELETE CASCADE,
  CONSTRAINT fk_stock_user FOREIGN KEY (responsible_user_id) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS RoomInventoryRequirements (
  id VARCHAR(64) PRIMARY KEY,
  room_id VARCHAR(64) NOT NULL,
  item_id VARCHAR(64) NOT NULL,
  required_quantity INT NOT NULL CHECK (required_quantity >= 0),
  UNIQUE KEY uq_req_room_item (room_id, item_id),
  CONSTRAINT fk_req_room FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_req_item FOREIGN KEY (item_id) REFERENCES InventoryItems(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS StockTransactions (
  id VARCHAR(64) PRIMARY KEY,
  item_id VARCHAR(64) NOT NULL,
  from_location_id VARCHAR(64),
  to_location_id VARCHAR(64),
  quantity INT NOT NULL,
  transaction_type VARCHAR(32) NOT NULL CHECK (transaction_type IN ('transfer', 'restock', 'consume', 'damage', 'laundry_out', 'laundry_in')),
  performed_by VARCHAR(64) NOT NULL,
  notes TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_stx_item FOREIGN KEY (item_id) REFERENCES InventoryItems(id),
  CONSTRAINT fk_stx_from FOREIGN KEY (from_location_id) REFERENCES InventoryLocations(id),
  CONSTRAINT fk_stx_to FOREIGN KEY (to_location_id) REFERENCES InventoryLocations(id),
  CONSTRAINT fk_stx_user FOREIGN KEY (performed_by) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Assets (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  room_id VARCHAR(64),
  name VARCHAR(191) NOT NULL,
  brand VARCHAR(120),
  model VARCHAR(120),
  serial_number VARCHAR(120),
  purchase_date VARCHAR(64),
  warranty_expiry VARCHAR(64),
  status VARCHAR(64) NOT NULL DEFAULT 'WORKING' CHECK (status IN ('WORKING', 'NEEDS INSPECTION', 'MINOR FAULT', 'UNDER MAINTENANCE', 'NOT WORKING', 'REPLACEMENT REQUIRED')),
  last_inspection VARCHAR(64),
  next_inspection VARCHAR(64),
  CONSTRAINT fk_assets_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_assets_room FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS MaintenanceRequests (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  room_id VARCHAR(64),
  asset_id VARCHAR(64),
  category VARCHAR(120) NOT NULL,
  title VARCHAR(191) NOT NULL,
  description TEXT,
  priority VARCHAR(32) NOT NULL DEFAULT 'HIGH' CHECK (priority IN ('CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'LOW')),
  status VARCHAR(32) NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Assigned', 'In Progress', 'Completed', 'Verified')),
  assigned_to VARCHAR(64),
  estimated_cost_gbp DOUBLE DEFAULT 0,
  due_date VARCHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mnt_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_mnt_room FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE SET NULL,
  CONSTRAINT fk_mnt_asset FOREIGN KEY (asset_id) REFERENCES Assets(id) ON DELETE SET NULL,
  CONSTRAINT fk_mnt_user FOREIGN KEY (assigned_to) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS HousekeepingTasks (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  room_id VARCHAR(64) NOT NULL,
  task_type VARCHAR(120) NOT NULL DEFAULT 'Checkout Turnover',
  status VARCHAR(64) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Assigned', 'Cleaning Started', 'Cleaning Completed', 'Inspection Pending', 'Inspection Failed', 'Approved', 'Room Ready')),
  assigned_to VARCHAR(64),
  checklist_completed INT NOT NULL DEFAULT 0,
  inspection_status VARCHAR(64) CHECK (inspection_status IN ('All Good', 'Attention Needed', 'Not OK')),
  inspection_notes TEXT,
  due_date VARCHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_hk_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_hk_room FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_hk_user FOREIGN KEY (assigned_to) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS LaundryRecords (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  item_id VARCHAR(64) NOT NULL,
  quantity INT NOT NULL CHECK (quantity >= 0),
  stage VARCHAR(32) NOT NULL CHECK (stage IN ('Dirty', 'Washing', 'Drying', 'Ironing', 'Ready', 'Damaged', 'Missing')),
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_lnd_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_lnd_item FOREIGN KEY (item_id) REFERENCES InventoryItems(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Alerts (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  room_id VARCHAR(64),
  category VARCHAR(120) NOT NULL,
  dedupe_key VARCHAR(191) UNIQUE,
  description TEXT NOT NULL,
  expected_value VARCHAR(191),
  actual_value VARCHAR(191),
  shortage_or_fault VARCHAR(191),
  priority VARCHAR(32) NOT NULL CHECK (priority IN ('CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'LOW')),
  assigned_to VARCHAR(64),
  status VARCHAR(32) NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Acknowledged', 'In Progress', 'Resolved')),
  due_date VARCHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_alerts_status_priority (status, priority),
  CONSTRAINT fk_alt_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_alt_room FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE SET NULL,
  CONSTRAINT fk_alt_user FOREIGN KEY (assigned_to) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Tasks (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  room_id VARCHAR(64),
  category VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  priority VARCHAR(32) NOT NULL CHECK (priority IN ('CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'LOW')),
  assigned_to VARCHAR(64),
  status VARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Completed', 'Overdue')),
  due_date VARCHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tsk_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_tsk_room FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE SET NULL,
  CONSTRAINT fk_tsk_user FOREIGN KEY (assigned_to) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Conversations (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(191) NOT NULL,
  type VARCHAR(32) NOT NULL CHECK (type IN ('direct', 'property', 'department', 'task')),
  property_id VARCHAR(64),
  task_id VARCHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_conv_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_conv_task FOREIGN KEY (task_id) REFERENCES Tasks(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Messages (
  id VARCHAR(64) PRIMARY KEY,
  conversation_id VARCHAR(64) NOT NULL,
  sender_id VARCHAR(64) NOT NULL,
  body TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_msg_conv FOREIGN KEY (conversation_id) REFERENCES Conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_msg_user FOREIGN KEY (sender_id) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Guests (
  id VARCHAR(64) PRIMARY KEY,
  full_name VARCHAR(191) NOT NULL,
  email VARCHAR(191) NOT NULL UNIQUE,
  phone VARCHAR(64),
  preferences TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Reservations (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  guest_id VARCHAR(64) NOT NULL,
  room_id VARCHAR(64),
  check_in VARCHAR(64) NOT NULL,
  check_out VARCHAR(64) NOT NULL,
  check_in_time VARCHAR(32),
  check_out_time VARCHAR(32),
  guests_count INT NOT NULL,
  adults_count INT,
  children_count INT,
  special_requests TEXT,
  discount_pct DOUBLE NOT NULL DEFAULT 0,
  discount_amount_gbp DOUBLE NOT NULL DEFAULT 0,
  cleaning_fee_gbp DOUBLE NOT NULL DEFAULT 0,
  concierge_fee_gbp DOUBLE NOT NULL DEFAULT 0,
  total_gbp DOUBLE NOT NULL,
  paid_gbp DOUBLE NOT NULL DEFAULT 0,
  source VARCHAR(32) NOT NULL DEFAULT 'Direct' CHECK (source IN ('Direct', 'OTA')),
  status VARCHAR(32) NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Pending', 'Confirmed', 'Checked-In', 'Checked-Out', 'Cancelled')),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reservations_dates (property_id, check_in, check_out),
  CONSTRAINT fk_res_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_res_guest FOREIGN KEY (guest_id) REFERENCES Guests(id),
  CONSTRAINT fk_res_room FOREIGN KEY (room_id) REFERENCES Rooms(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Reviews (
  id VARCHAR(64) PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  guest_id VARCHAR(64),
  guest_name VARCHAR(191) NOT NULL,
  guest_email VARCHAR(191) NOT NULL,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title VARCHAR(191),
  body TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at VARCHAR(64),
  UNIQUE KEY idx_reviews_guest_property (property_id, guest_email),
  CONSTRAINT fk_rev_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_rev_guest FOREIGN KEY (guest_id) REFERENCES Guests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS CMSPages (
  id VARCHAR(64) PRIMARY KEY,
  slug VARCHAR(191) NOT NULL UNIQUE,
  title VARCHAR(191) NOT NULL,
  content_json LONGTEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS AuditLogs (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64),
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(120) NOT NULL,
  entity_id VARCHAR(120),
  details TEXT,
  villa_id VARCHAR(64),
  previous_value TEXT,
  new_value TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_aud_user FOREIGN KEY (user_id) REFERENCES Users(id),
  CONSTRAINT fk_aud_villa FOREIGN KEY (villa_id) REFERENCES Properties(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS TurnoverInspections (
  id VARCHAR(64) PRIMARY KEY,
  reservation_id VARCHAR(64) NOT NULL,
  property_id VARCHAR(64) NOT NULL,
  stage VARCHAR(32) NOT NULL CHECK (stage IN ('pre_arrival', 'during_stay', 'post_departure')),
  items_json LONGTEXT NOT NULL,
  inspector_id VARCHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_insp_prop FOREIGN KEY (property_id) REFERENCES Properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_insp_user FOREIGN KEY (inspector_id) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Suppliers (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(191) NOT NULL,
  contact_email VARCHAR(191),
  category VARCHAR(120) NOT NULL,
  lead_time_days INT NOT NULL DEFAULT 3
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS PurchaseOrders (
  id VARCHAR(64) PRIMARY KEY,
  supplier_id VARCHAR(64) NOT NULL,
  item_id VARCHAR(64) NOT NULL,
  property_id VARCHAR(64),
  quantity INT NOT NULL CHECK (quantity > 0),
  total_cost_gbp DOUBLE NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'Ordered' CHECK (status IN ('Requested', 'Approved', 'Ordered', 'Delayed', 'Delivered')),
  expected_date VARCHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_po_sup FOREIGN KEY (supplier_id) REFERENCES Suppliers(id),
  CONSTRAINT fk_po_item FOREIGN KEY (item_id) REFERENCES InventoryItems(id),
  CONSTRAINT fk_po_prop FOREIGN KEY (property_id) REFERENCES Properties(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Memberships (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64),
  email VARCHAR(191) NOT NULL,
  tier VARCHAR(64) NOT NULL CHECK (tier IN ('Seasonal Retreat', 'Private Estate', 'Founding Member')),
  annual_fee_gbp DOUBLE NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Pending Review' CHECK (status IN ('Pending Review', 'Active', 'Expired', 'Cancelled', 'Inactive')),
  preferred_region VARCHAR(120),
  annual_credit_total_gbp DOUBLE NOT NULL DEFAULT 0,
  annual_credit_remaining_gbp DOUBLE NOT NULL DEFAULT 0,
  starts_at VARCHAR(64),
  expires_at VARCHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_memberships_email (email),
  CONSTRAINT fk_mem_user FOREIGN KEY (user_id) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS MembershipCreditLedger (
  id VARCHAR(64) PRIMARY KEY,
  membership_id VARCHAR(64) NOT NULL,
  reservation_id VARCHAR(64),
  entry_type VARCHAR(64),
  amount_gbp DOUBLE NOT NULL DEFAULT 0,
  description TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mcl_mem FOREIGN KEY (membership_id) REFERENCES Memberships(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS MembershipBenefitFulfilments (
  id VARCHAR(64) PRIMARY KEY,
  membership_id VARCHAR(64) NOT NULL,
  reservation_id VARCHAR(64),
  property_id VARCHAR(64),
  guest_email VARCHAR(191),
  benefit_key VARCHAR(120),
  benefit_label VARCHAR(191),
  team VARCHAR(120),
  status VARCHAR(64),
  notes TEXT,
  scheduled_for VARCHAR(64),
  updated_by VARCHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mbf_mem FOREIGN KEY (membership_id) REFERENCES Memberships(id) ON DELETE CASCADE,
  CONSTRAINT fk_mbf_prop FOREIGN KEY (property_id) REFERENCES Properties(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS MembershipPayments (
  id VARCHAR(64) PRIMARY KEY,
  membership_id VARCHAR(64) NOT NULL,
  guest_email VARCHAR(191) NOT NULL,
  amount_gbp DOUBLE NOT NULL,
  card_brand VARCHAR(64),
  card_last4 VARCHAR(16),
  status VARCHAR(32) NOT NULL DEFAULT 'Paid' CHECK (status IN ('Paid', 'Failed', 'Pending')),
  paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_membership_payments_membership (membership_id),
  CONSTRAINT fk_mp_mem FOREIGN KEY (membership_id) REFERENCES Memberships(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
