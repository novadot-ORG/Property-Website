import { API_BASE_URL as API_BASE } from './client';

function activeTokenKey(): string {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin/operations')) {
    return 'aureva_ops_token';
  }
  return 'aureva_super_token';
}

export function getAdminToken(): string | null {
  return localStorage.getItem(activeTokenKey());
}

const ACTIVE_VILLA_KEY = 'aureva_active_villa_id';
const ASSIGNED_VILLA_IDS_KEY = 'aureva_assigned_villa_ids';

export function setAdminToken(token: string | null) {
  const key = activeTokenKey();
  if (token) localStorage.setItem(key, token);
  else {
    localStorage.removeItem(key);
    // Never leak one user's workspace villa into the next user's session.
    localStorage.removeItem(ACTIVE_VILLA_KEY);
    localStorage.removeItem(ASSIGNED_VILLA_IDS_KEY);
  }
}

function cachedAssignedVillaIds(): string[] | null {
  try {
    const raw = localStorage.getItem(ASSIGNED_VILLA_IDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : null;
  } catch {
    return null;
  }
}

/**
 * Keep the active-villa workspace consistent with the signed-in account:
 * cache the account's assigned villas and heal a stale stored villa (left
 * over from a previous user's session) back to the first assigned villa.
 */
function syncVillaScopeCache(user: { roles?: Array<{ scope?: string }>; assignedVillas?: Array<{ id: string }> } | null | undefined) {
  if (typeof window === 'undefined' || !user) return;
  const isSuper = (user.roles ?? []).some((r) => r.scope === 'super');
  const assigned = (user.assignedVillas ?? []).map((v) => v.id).filter(Boolean);
  if (isSuper || assigned.length === 0) {
    localStorage.removeItem(ASSIGNED_VILLA_IDS_KEY);
    return;
  }
  localStorage.setItem(ASSIGNED_VILLA_IDS_KEY, JSON.stringify(assigned));
  const stored = localStorage.getItem(ACTIVE_VILLA_KEY);
  if (!stored || !assigned.includes(stored)) {
    localStorage.setItem(ACTIVE_VILLA_KEY, assigned[0]!);
  }
}

function withOpsVillaScope(path: string, method?: string): string {
  if (
    typeof window === 'undefined' ||
    !window.location.pathname.startsWith('/admin/operations') ||
    !path.startsWith('/ops/') ||
    (method && method !== 'GET') ||
    path.includes('property_id=')
  ) {
    return path;
  }
  const candidate =
    new URLSearchParams(window.location.search).get('villa') ||
    window.localStorage.getItem(ACTIVE_VILLA_KEY) ||
    '';
  const assigned = cachedAssignedVillaIds();
  let villaId = candidate;
  if (assigned && assigned.length > 0) {
    // Ignore stale/unassigned candidates (previous session or hand-edited URL).
    villaId = assigned.includes(candidate) ? candidate : assigned[0]!;
  }
  if (!villaId) return path;
  return `${path}${path.includes('?') ? '&' : '?'}property_id=${encodeURIComponent(villaId)}`;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAdminToken();
  const scopedPath = withOpsVillaScope(path, options.method);
  const res = await fetch(`${API_BASE}${scopedPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  department: string;
  mobile?: string | null;
  villa_id?: string | null;
  villa_ids?: string[];
  villa_name?: string | null;
  assignedVillas?: Array<{ id: string; name: string; region?: string }>;
  roles: Array<{ id: string; name: string; scope: 'operations' | 'super' }>;
  permissions?: Array<{ module: string; action: string }>;
}

export function hasAdminPermission(user: AdminUser | null | undefined, module: string, action: string): boolean {
  if (!user) return false;
  if (user.roles.some((r) => r.scope === 'super')) return true;
  return (user.permissions ?? []).some((p) => p.module === module && p.action === action);
}

export const adminApi = {
  login: async (email: string, password: string) => {
    const res = await request<{ token: string; user: AdminUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    syncVillaScopeCache(res.user);
    return res;
  },
  logout: () => request<{ ok: true }>('/auth/logout', { method: 'POST', keepalive: true }),
  me: async () => {
    const res = await request<{ user: AdminUser }>('/auth/me');
    syncVillaScopeCache(res.user);
    return res;
  },

  // Operations Admin
  getOpsReservations: (propertyId?: string) =>
    request<{ reservations: SuperReservation[] }>(
      `/ops/reservations${propertyId ? `?property_id=${encodeURIComponent(propertyId)}` : ''}`
    ),
  updateOpsReservationStatus: (id: string, status: string) =>
    request<{ ok: true }>(`/ops/reservations/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getOpsReservationAudit: (id: string) => request<{ audits: OpsAuditEntry[] }>(`/ops/reservations/${id}/audit`),
  getOpsGuests: () => request<{ guests: OpsGuest[] }>('/ops/guests'),
  updateOpsGuest: (
    id: string,
    payload: { full_name?: string; email?: string; phone?: string | null; preferences?: string | null }
  ) =>
    request<{ ok: true }>(`/ops/guests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteOpsGuest: (id: string) => request<{ ok: true }>(`/ops/guests/${id}`, { method: 'DELETE' }),
  deleteOpsRoom: (id: string) => request<{ ok: true }>(`/ops/rooms/${id}`, { method: 'DELETE' }),
  createOpsHousekeeping: (payload: {
    property_id: string;
    room_id: string;
    task_type?: string;
    assigned_to?: string | null;
    due_date?: string | null;
    status?: string;
  }) =>
    request<{ ok: true; id: string }>('/ops/housekeeping', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteOpsHousekeeping: (id: string) => request<{ ok: true }>(`/ops/housekeeping/${id}`, { method: 'DELETE' }),
  deleteMaintenance: (id: string) => request<{ ok: true }>(`/ops/maintenance/${id}`, { method: 'DELETE' }),
  deleteLaundry: (id: string) => request<{ ok: true }>(`/ops/laundry/${id}`, { method: 'DELETE' }),
  deleteAsset: (id: string) => request<{ ok: true }>(`/ops/assets/${id}`, { method: 'DELETE' }),
  deleteAlert: (id: string) => request<{ ok: true }>(`/ops/alerts/${id}`, { method: 'DELETE' }),
  deleteTask: (id: string) => request<{ ok: true }>(`/ops/tasks/${id}`, { method: 'DELETE' }),
  updateSuperAlert: (id: string, payload: { status?: string; priority?: string; assigned_to?: string | null }) =>
    request<{ ok: true }>(`/super/alerts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteSuperAlert: (id: string) => request<{ ok: true }>(`/super/alerts/${id}`, { method: 'DELETE' }),
  deleteSuperCms: (id: string) => request<{ ok: true }>(`/super/cms/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deleteSuperProperty: (id: string) => request<{ ok: true }>(`/super/properties/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createSuperProperty: (payload: {
    name: string;
    address: string;
    region: string;
    property_type?: string;
    bedrooms?: number;
    max_guests?: number;
    nightly_rate_gbp?: number;
    manager_id?: string | null;
    cleaning_fee_gbp?: number;
    minimum_nights?: number;
    status?: string;
    thumbnail?: string | null;
    description?: string | null;
    is_published?: boolean;
  }) =>
    request<{ ok: true; id: string }>('/super/properties', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOpsFinance: () => request<OpsFinanceData>('/ops/finance'),
  recordOpsPayment: (id: string, paidGbp: number) =>
    request<{ ok: true }>(`/ops/reservations/${id}/payment`, {
      method: 'PATCH',
      body: JSON.stringify({ paid_gbp: paidGbp }),
    }),
  getSuperAnalytics: () => request<SuperAnalyticsData>('/super/analytics'),
  getSuperPermissions: () => request<SuperPermissionsData>('/super/permissions'),
  getSuperCms: () => request<{ pages: SuperCmsPage[] }>('/super/cms'),
  saveSuperCms: (payload: { slug: string; title: string; content_json: unknown; status: string }) =>
    request<{ ok: true }>('/super/cms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMyProfile: (payload: {
    full_name?: string;
    email?: string;
    mobile?: string;
    department?: string;
    current_password?: string;
    new_password?: string;
  }) =>
    request<{ ok: true; user: AdminUser & { mobile?: string | null } }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getOpsStaff: () => request<{ staff: SuperUser[] }>('/ops/staff'),
  createOpsRoom: (payload: {
    property_id: string;
    name: string;
    room_type: string;
    max_occupancy?: number;
    cleaning_status?: string;
  }) =>
    request<{ ok: true; id: string }>('/ops/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateOpsRoom: (
    id: string,
    payload: {
      cleaning_status?: string;
      inventory_status?: string;
      maintenance_status?: string;
      name?: string;
      room_type?: string;
      max_occupancy?: number;
    }
  ) =>
    request<{ ok: true }>(`/ops/rooms/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  createOpsMaintenance: (payload: {
    property_id: string;
    room_id?: string | null;
    category?: string;
    title: string;
    description?: string;
    priority?: string;
    assigned_to?: string | null;
    estimated_cost_gbp?: number;
    due_date?: string | null;
  }) =>
    request<{ ok: true; id: string }>('/ops/maintenance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOpsDashboard: () =>
    request<{
      kpis: Record<string, number>;
      shortages: Array<{
        room_id: string;
        room_name: string;
        property_name: string;
        item_id: string;
        item_name: string;
        required_quantity: number;
        available_clean: number;
        shortage: number;
      }>;
    }>('/ops/dashboard'),
  getOpsInventory: () =>
    request<{
      stock: Array<{
        id: string;
        item_id: string;
        location_id: string;
        sku: string;
        item_name: string;
        unit: string;
        category_name: string;
        location_name: string;
        location_type: string;
        quantity_available: number;
        quantity_dirty: number;
        quantity_damaged: number;
      }>;
    }>('/ops/inventory'),
  transferStock: (payload: {
    itemId: string;
    fromLocationId: string;
    toLocationId: string;
    quantity: number;
  }) =>
    request<{ ok: true; txId: string }>('/ops/inventory/transfer', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOpsAlerts: () =>
    request<{
      alerts: Array<{
        id: string;
        property_id: string;
        room_id?: string | null;
        assigned_to?: string | null;
        property_name: string;
        room_name: string | null;
        category: string;
        description: string;
        expected_value: string | null;
        actual_value: string | null;
        shortage_or_fault: string | null;
        priority: 'CRITICAL' | 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW';
        assigned_name: string | null;
        status: 'Open' | 'Acknowledged' | 'In Progress' | 'Resolved';
      }>;
    }>('/ops/alerts'),
  updateAlertStatus: (id: string, status: string | { status?: string; priority?: string; assigned_to?: string | null }) =>
    request<{ ok: true }>(`/ops/alerts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(typeof status === 'string' ? { status } : status),
    }),
  getOpsAssets: () =>
    request<{
      assets: Array<{
        id: string;
        property_id: string;
        room_id?: string | null;
        serial_number?: string | null;
        property_name: string;
        room_name: string | null;
        name: string;
        brand: string;
        model: string;
        status: string;
      }>;
    }>('/ops/assets'),
  updateAssetStatus: (id: string, status: string) =>
    request<{ ok: true }>(`/ops/assets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  updateAsset: (
    id: string,
    payload: {
      name?: string;
      brand?: string;
      model?: string;
      serial_number?: string | null;
      room_id?: string | null;
      property_id?: string;
      status?: string;
    }
  ) =>
    request<{ ok: true }>(`/ops/assets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getOpsProperties: () =>
    request<{
      properties: Array<{
        id: string;
        name: string;
        address: string;
        region: string;
        bedrooms: number;
        max_guests: number;
        status: string;
      }>;
      rooms: Array<{
        id: string;
        property_id: string;
        name: string;
        room_type: string;
        max_occupancy: number;
        cleaning_status: string;
        inventory_status: string;
        maintenance_status: string;
        next_guest_arrival: string | null;
        last_inspection: string | null;
      }>;
    }>('/ops/properties'),
  getOpsHousekeeping: () =>
    request<{
      tasks: Array<{
        id: string;
        property_id: string;
        room_id: string;
        assigned_to?: string | null;
        property_name: string;
        room_name: string;
        task_type: string;
        status: string;
        assignee_name: string | null;
        checklist_completed: number;
        inspection_status?: string | null;
        inspection_notes?: string | null;
        due_date: string | null;
      }>;
    }>('/ops/housekeeping'),
  updateHousekeeping: (
    id: string,
    payload: {
      status?: string;
      checklist_completed?: boolean;
      inspection_status?: string;
      inspection_notes?: string;
      task_type?: string;
      room_id?: string;
      assigned_to?: string | null;
      due_date?: string | null;
    }
  ) =>
    request<{ ok: true }>(`/ops/housekeeping/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getOpsLaundry: () =>
    request<{
      records: Array<{
        id: string;
        property_id: string;
        item_id: string;
        property_name: string;
        item_name: string;
        quantity: number;
        stage: string;
        created_at?: string;
        updated_at?: string;
      }>;
    }>('/ops/laundry'),
  updateLaundry: (
    id: string,
    stageOrPayload: string | { stage?: string; quantity?: number; item_id?: string; property_id?: string }
  ) =>
    request<{ ok: true }>(`/ops/laundry/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(typeof stageOrPayload === 'string' ? { stage: stageOrPayload } : stageOrPayload),
    }),
  createOpsLaundry: (payload: { property_id: string; item_id: string; quantity: number; stage?: string }) =>
    request<{ ok: true; id: string }>('/ops/laundry', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOpsLaundrySummary: () =>
    request<{ cleanUsable: number; dirty: number; processing: number; ready: number; damaged: number; missing: number }>(
      '/ops/laundry/summary'
    ),
  moveStock: (payload: {
    itemId: string;
    locationId: string;
    movementType: 'damage' | 'consume' | 'restock';
    quantity: number;
    notes?: string;
  }) =>
    request<{ ok: true; txId: string }>('/ops/inventory/movement', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setInventoryRequirement: (payload: { roomId: string; itemId: string; requiredQuantity: number }) =>
    request<{ ok: true }>('/ops/inventory/requirements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createOpsAsset: (payload: {
    property_id: string;
    room_id?: string | null;
    name: string;
    brand?: string;
    model?: string;
    serial_number?: string;
    status?: string;
  }) =>
    request<{ ok: true; id: string }>('/ops/assets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOpsSuppliers: () => request<{ suppliers: OpsSupplier[] }>('/ops/suppliers'),
  updateOpsSupplier: (
    id: string,
    payload: { name?: string; contact_email?: string | null; category?: string; lead_time_days?: number }
  ) =>
    request<{ ok: true }>(`/ops/suppliers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteOpsSupplier: (id: string) => request<{ ok: true }>(`/ops/suppliers/${id}`, { method: 'DELETE' }),
  createOpsSupplier: (payload: { name: string; contact_email?: string; category?: string; lead_time_days?: number }) =>
    request<{ ok: true; id: string }>('/ops/suppliers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOpsPurchaseOrders: () =>
    request<{ purchaseOrders: OpsPurchaseOrder[] }>('/ops/purchase-orders'),
  createOpsPurchaseOrder: (payload: {
    supplier_id: string;
    item_id: string;
    quantity: number;
    total_cost_gbp?: number;
    expected_date?: string | null;
  }) =>
    request<{ ok: true; id: string }>('/ops/purchase-orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateOpsPurchaseOrder: (
    id: string,
    statusOrPayload:
      | string
      | {
          status?: string;
          supplier_id?: string;
          item_id?: string;
          quantity?: number;
          total_cost_gbp?: number;
          expected_date?: string | null;
          property_id?: string | null;
        }
  ) =>
    request<{ ok: true }>(`/ops/purchase-orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(typeof statusOrPayload === 'string' ? { status: statusOrPayload } : statusOrPayload),
    }),
  deleteOpsPurchaseOrder: (id: string) => request<{ ok: true }>(`/ops/purchase-orders/${id}`, { method: 'DELETE' }),
  getOpsMaintenance: () =>
    request<{
      requests: Array<{
        id: string;
        property_id: string;
        room_id?: string | null;
        assigned_to?: string | null;
        property_name: string;
        room_name: string | null;
        category: string;
        title: string;
        priority: string;
        status: string;
        assignee_name: string | null;
        description?: string | null;
        estimated_cost_gbp?: number;
        due_date?: string | null;
      }>;
    }>('/ops/maintenance'),
  updateMaintenance: (
    id: string,
    statusOrPayload:
      | string
      | {
          status?: string;
          title?: string;
          description?: string | null;
          category?: string;
          priority?: string;
          assigned_to?: string | null;
          estimated_cost_gbp?: number;
          due_date?: string | null;
          room_id?: string | null;
          property_id?: string;
        }
  ) =>
    request<{ ok: true }>(`/ops/maintenance/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(typeof statusOrPayload === 'string' ? { status: statusOrPayload } : statusOrPayload),
    }),
  getOpsTasks: () =>
    request<{
      tasks: Array<{
        id: string;
        property_name: string;
        room_name: string | null;
        category: string;
        description: string;
        priority: string;
        status: string;
        assignee_name: string | null;
      }>;
    }>('/ops/tasks'),
  updateTask: (
    id: string,
    statusOrPayload:
      | string
      | {
          status?: string;
          category?: string;
          description?: string;
          priority?: string;
          assigned_to?: string | null;
          due_date?: string | null;
          room_id?: string | null;
          property_id?: string;
        }
  ) =>
    request<{ ok: true }>(`/ops/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(typeof statusOrPayload === 'string' ? { status: statusOrPayload } : statusOrPayload),
    }),
  getOpsConversations: () => request<{ conversations: OpsConversation[] }>('/ops/conversations'),
  getMessages: (conversationId: string) =>
    request<{
      messages: Array<{
        id: string;
        conversation_id: string;
        sender_id: string;
        sender_name: string;
        department: string;
        body: string;
        created_at: string;
      }>;
    }>(`/ops/conversations/${conversationId}/messages`),
  sendMessage: (conversationId: string, body: string) =>
    request<{ ok: true; id: string }>(`/ops/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  // Super Admin
  getSuperDashboard: () =>
    request<{
      kpis: {
        totalProperties: number;
        unresolvedAlerts: number;
        staffCount: number;
        totalBookings: number;
        upcomingBookings: number;
        pendingHousekeeping: number;
        laundryActive: number;
      };
      properties: Array<{
        id: string;
        name: string;
        region: string;
        nightly_rate_gbp: number;
        status: string;
        is_published: number;
        manager_name: string | null;
        manager_email: string | null;
      }>;
      alerts: Array<{
        id: string;
        property_name: string;
        room_name: string | null;
        category: string;
        description: string;
        shortage_or_fault: string | null;
        assigned_name: string | null;
        priority: string;
        status: string;
      }>;
      staff: Array<{
        id: string;
        email: string;
        full_name: string;
        department: string;
        role_name: string;
        scope: string;
      }>;
      auditLogs: Array<{
        id: string;
        full_name: string | null;
        action: string;
        entity_type: string;
        entity_id: string | null;
        details: string;
        villa_id: string | null;
        villa_name: string | null;
        previous_value: string | null;
        new_value: string | null;
        created_at: string;
      }>;
      housekeepingTasks: Array<{
        id: string;
        property_name: string;
        room_name: string | null;
        task_type: string;
        status: string;
        assigned_name: string | null;
        checklist_completed: number;
        inspection_status?: string | null;
        inspection_notes?: string | null;
        due_date: string | null;
        created_at?: string;
      }>;
      laundryRecords: Array<{
        id: string;
        property_name: string;
        item_name: string;
        quantity: number;
        stage: string;
        updated_at?: string;
      }>;
    }>('/super/dashboard'),
  updateSuperProperty: (
    id: string,
    payload: {
      name?: string;
      address?: string;
      region?: string;
      property_type?: string;
      bedrooms?: number;
      max_guests?: number;
      nightly_rate_gbp?: number;
      manager_id?: string | null;
      cleaning_fee_gbp?: number;
      minimum_nights?: number;
      status?: string;
      thumbnail?: string | null;
      description?: string | null;
      is_published?: boolean | number;
    }
  ) =>
    request<{ ok: true }>(`/super/properties/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Super Admin — Users maintenance
  getSuperUsers: () =>
    request<{ users: SuperUser[] }>('/super/users'),
  createSuperUser: (payload: {
    full_name: string;
    email: string;
    password: string;
    department?: string;
    mobile?: string;
    role_id?: string;
    villa_id?: string | null;
  }) =>
    request<{ ok: true; id: string }>('/super/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSuperUser: (
    id: string,
    payload: {
      full_name?: string;
      email?: string;
      department?: string;
      mobile?: string;
      is_active?: boolean;
      password?: string;
      role_id?: string | null;
      villa_id?: string | null;
    }
  ) =>
    request<{ ok: true }>(`/super/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteSuperUser: (id: string) =>
    request<{ ok: true }>(`/super/users/${id}`, {
      method: 'DELETE',
    }),
  getSuperRoles: () => request<{ roles: SuperRole[] }>('/super/roles'),

  // Super Admin — Bookings maintenance
  getSuperReservations: () => request<{ reservations: SuperReservation[] }>('/super/reservations'),
  createSuperReservation: (payload: {
    property_id: string;
    guest_name: string;
    guest_email: string;
    check_in: string;
    check_out: string;
    check_in_time?: string;
    check_out_time?: string;
    guests_count: number;
    total_gbp: number;
    source: string;
  }) =>
    request<{ ok: true; id: string }>('/super/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSuperReservation: (
    id: string,
    payload: {
      property_id?: string;
      guest_name?: string;
      guest_email?: string;
      check_in?: string;
      check_out?: string;
      check_in_time?: string;
      check_out_time?: string;
      guests_count?: number;
      total_gbp?: number;
      source?: string;
      status?: string;
    }
  ) =>
    request<{ ok: true }>(`/super/reservations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteSuperReservation: (id: string) =>
    request<{ ok: true }>(`/super/reservations/${id}`, { method: 'DELETE' }),
  getSuperProperty: (id: string) =>
    request<SuperPropertyDetail>(`/super/properties/${encodeURIComponent(id)}`),
};

export interface OpsFinanceData {
  totals: {
    grossBookedGbp: number;
    collectedGbp: number;
    outstandingGbp: number;
    cancelledBookings: number;
  };
  byProperty: Array<{
    property_id: string;
    property_name: string;
    bookings: number;
    revenueGbp: number;
    collectedGbp: number;
  }>;
  bySource: Array<{ source: string; bookings: number; revenueGbp: number }>;
  bookings: SuperReservation[];
  membershipPayments?: Array<{
    id: string;
    membership_id: string;
    reference: string;
    tier_id: string;
    guest_email: string;
    guest_name: string | null;
    amount_gbp: number;
    card_brand: string | null;
    card_last4: string | null;
    payment_status: string;
    paid_at: string;
    membership_status: string;
    period_start: string | null;
    period_end: string | null;
  }>;
  membershipTotals?: {
    collectedGbp: number;
    activeMembers: number;
    paymentsCount: number;
  };
}

export interface SuperAnalyticsData {
  totals: {
    totalRevenueGbp: number;
    totalBookings: number;
    activeBookings: number;
    cancelledBookings: number;
    averageBookingValueGbp: number;
    cancellationRatePct: number;
  };
  revenueByMonth: Array<{ month: string; revenueGbp: number }>;
  bySource: Array<{ source: string; bookings: number; revenueGbp: number }>;
  byProperty: Array<{
    property_id: string;
    property_name: string;
    bookings: number;
    revenueGbp: number;
    upcoming: number;
  }>;
  byStatus: Array<{ status: string; count: number }>;
}

export interface SuperPermissionsData {
  roles: SuperRole[];
  permissions: Array<{ id: string; module: string; action: string }>;
  rolePermissions: Array<{ role_id: string; permission_id: string }>;
}

export interface SuperCmsPage {
  id: string;
  slug: string;
  title: string;
  content_json: string;
  status: string;
  updated_at?: string;
}

export interface OpsConversation {
  id: string;
  title: string;
  type: string;
  property_id: string | null;
  property_name: string | null;
  message_count: number;
  last_message_at: string | null;
  created_at?: string;
}

export type OpsReportKind = 'bookings' | 'maintenance' | 'housekeeping' | 'laundry' | 'inventory';

/** Download a CSV report (authenticated fetch → blob → anchor download). */
export async function downloadOpsReport(kind: OpsReportKind): Promise<void> {
  const token = getAdminToken();
  const res = await fetch(`${API_BASE}/ops/reports/export?kind=${kind}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Report failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `aureva-${kind}-report.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export interface SuperUser {
  id: string;
  email: string;
  full_name: string;
  department: string | null;
  mobile: string | null;
  villa_id: string | null;
  villa_name: string | null;
  is_active: number;
  created_at: string;
  role_ids: string[];
  role_names: string[];
  role_scopes: string[];
}

export interface SuperRole {
  id: string;
  name: string;
  scope: string;
  description: string | null;
}

export interface OpsSupplier {
  id: string;
  name: string;
  contact_email: string | null;
  category: string;
  lead_time_days: number;
}

export interface OpsPurchaseOrder {
  id: string;
  supplier_id: string;
  supplier_name: string;
  item_id: string;
  property_id?: string | null;
  item_name: string;
  item_unit?: string;
  quantity: number;
  total_cost_gbp: number;
  status: string;
  expected_date: string | null;
  created_at?: string;
}

export interface OpsGuest {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  preferences: string | null;
  created_at: string;
  booking_count: number;
  total_spent_gbp: number;
  last_check_in: string | null;
}

export interface SuperRoom {
  id: string;
  property_id: string;
  name: string;
  room_type: string;
  max_occupancy: number;
  cleaning_status: string;
  inventory_status: string;
  maintenance_status: string;
  last_inspection: string | null;
  next_guest_arrival: string | null;
}

export interface SuperPropertyAlert {
  id: string;
  property_id: string;
  room_id: string | null;
  room_name: string | null;
  category: string;
  description: string;
  shortage_or_fault: string | null;
  priority: string;
  assigned_name: string | null;
  status: string;
  created_at?: string;
  due_date?: string | null;
}

export interface SuperHousekeepingTask {
  id: string;
  property_id: string;
  room_id: string;
  room_name: string | null;
  task_type: string;
  status: string;
  assigned_name: string | null;
  checklist_completed: number;
  inspection_status?: string | null;
  inspection_notes?: string | null;
  due_date: string | null;
  created_at?: string;
}

export interface SuperPropertyDetail {
  property: {
    id: string;
    slug: string;
    name: string;
    address: string;
    region: string;
    property_type: string;
    manager_id: string | null;
    manager_name: string | null;
    manager_email: string | null;
    bedrooms: number;
    max_guests: number;
    nightly_rate_gbp: number;
    cleaning_fee_gbp?: number;
    minimum_nights?: number;
    status: string;
    thumbnail: string | null;
    description: string | null;
    is_published: number;
    updated_at?: string;
  };
  rooms: SuperRoom[];
  bookings: SuperReservation[];
  alerts: SuperPropertyAlert[];
  housekeepingTasks: SuperHousekeepingTask[];
  laundryRecords: Array<{
    id: string;
    item_name: string;
    quantity: number;
    stage: string;
    updated_at?: string;
  }>;
  maintenanceRequests?: Array<{
    id: string;
    property_id: string;
    room_id: string | null;
    room_name: string | null;
    title: string;
    category: string | null;
    priority: string;
    assigned_to: string | null;
    assigned_name: string | null;
    estimated_cost_gbp: number;
    due_date: string | null;
    status: string;
    created_at: string;
  }>;
  stats: {
    totalBookings: number;
    upcomingBookings: number;
    totalRevenueGbp: number;
    openAlerts: number;
    roomsReady: number;
  };
}

export interface OpsAuditEntry {
  id: string;
  user_id: string | null;
  user_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string | null;
  villa_id: string | null;
  previous_value: string | null;
  new_value: string | null;
  created_at: string;
}

export interface SuperReservation {
  id: string;
  property_id: string;
  guest_id: string;
  room_id?: string | null;
  room_name?: string | null;
  check_in: string;
  check_out: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  guests_count: number;
  total_gbp: number;
  paid_gbp?: number;
  source: string;
  status: string;
  created_at?: string;
  property_name: string;
  guest_name: string;
  guest_email: string;
}
