import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { adminApi, getAdminToken, hasAdminPermission, type AdminUser, type SuperUser } from '@/services/api/admin.api';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy } from '@/utils/date';
import { PageHead } from '@/components/common/PageHead';
import { DateInput } from '@/components/ui/DateInput';
import { useActiveVilla } from '@/hooks/useActiveVilla';
import { Badge } from '@/components/ui/Badge';

type OpsMaintenanceRequest = Awaited<ReturnType<typeof adminApi.getOpsMaintenance>>['requests'][number];
type OpsProperty = Awaited<ReturnType<typeof adminApi.getOpsProperties>>['properties'][number];
type OpsRoom = Awaited<ReturnType<typeof adminApi.getOpsProperties>>['rooms'][number];

const MAINTENANCE_STATUSES = ['Open', 'Assigned', 'In Progress', 'Completed', 'Verified'];
const PRIORITIES = ['CRITICAL', 'URGENT', 'HIGH', 'MEDIUM', 'LOW'];
const CATEGORIES = ['Plumbing', 'Electrical', 'HVAC', 'Furniture', 'Appliance', 'General', 'Other'];

const PRIORITY_BADGE: Record<string, 'gold' | 'charcoal'> = {
  CRITICAL: 'gold',
  URGENT: 'gold',
};

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';
const fieldSelectClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]';

export function OpsMaintenancePage() {
  const navigate = useNavigate();
  const { villaName } = useActiveVilla();
  const [searchParams] = useSearchParams();
  const [requests, setRequests] = useState<OpsMaintenanceRequest[]>([]);
  const [properties, setProperties] = useState<OpsProperty[]>([]);
  const [rooms, setRooms] = useState<OpsRoom[]>([]);
  const [staff, setStaff] = useState<SuperUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showAddRequest, setShowAddRequest] = useState(false);
  const [draft, setDraft] = useState({
    property_id: '',
    room_id: '',
    title: '',
    category: 'General',
    description: '',
    priority: 'HIGH',
    assigned_to: '',
    estimated_cost_gbp: '',
    due_date: '',
  });
  const [addError, setAddError] = useState<string | null>(null);
  const [actingRequestId, setActingRequestId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    room_id: '',
    title: '',
    category: 'General',
    description: '',
    priority: 'HIGH',
    status: 'Open',
    assigned_to: '',
    estimated_cost_gbp: '',
    due_date: '',
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmingDeleteRequestId, setConfirmingDeleteRequestId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);

  const canCreateMaintenance = hasAdminPermission(currentUser, 'maintenance', 'create');
  const canEditMaintenance = hasAdminPermission(currentUser, 'maintenance', 'edit');
  const canDeleteMaintenance = hasAdminPermission(currentUser, 'maintenance', 'delete');

  const loadData = useCallback(async () => {
    const [maintRes, propsRes, staffRes] = await Promise.all([
      adminApi.getOpsMaintenance(),
      adminApi.getOpsProperties(),
      adminApi.getOpsStaff(),
    ]);
    setRequests(maintRes.requests);
    setProperties(propsRes.properties);
    setRooms(propsRes.rooms);
    setStaff(staffRes.staff);
  }, []);

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/admin/operations', { replace: true });
      return;
    }
    let cancelled = false;
    adminApi
      .me()
      .then(async (res) => {
        const allowed = res.user.roles.some((r) => r.scope === 'operations' || r.scope === 'super');
        if (!allowed) {
          navigate('/admin/operations', { replace: true });
          return;
        }
        if (!cancelled) setCurrentUser(res.user);
        try {
          await loadData();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load maintenance requests.');
        }
      })
      .catch(() => {
        if (!cancelled) navigate('/admin/operations', { replace: true });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadData, navigate]);

  useEffect(() => {
    if (searchParams.get('action') === 'new-request') setShowAddRequest(true);
  }, [searchParams]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter(
      (r) =>
        r.property_name.toLowerCase() === villaName.toLowerCase() &&
        (statusFilter === 'All' || r.status === statusFilter) &&
        (!q ||
          r.title.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.property_name.toLowerCase().includes(q) ||
          (r.room_name ?? '').toLowerCase().includes(q) ||
          (r.assignee_name ?? '').toLowerCase().includes(q))
    );
  }, [requests, search, statusFilter, villaName]);

  const openCount = requests.filter((r) => r.status !== 'Verified').length;
  const roomsForDraftProperty = rooms.filter((room) => room.property_id === draft.property_id);

  const handleStatusChange = async (request: OpsMaintenanceRequest, nextStatus: string) => {
    setActingRequestId(request.id);
    try {
      await adminApi.updateMaintenance(request.id, nextStatus);
      setBanner(`Maintenance request updated: ${request.title} → ${nextStatus}.`);
      setError(null);
      await loadData();
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update maintenance request.');
    } finally {
      setActingRequestId(null);
    }
  };

  const editingRequest = requests.find((r) => r.id === editingRequestId) ?? null;
  const roomsForEditRequest = editingRequest ? rooms.filter((room) => room.property_id === editingRequest.property_id) : [];

  const startEditRequest = (request: OpsMaintenanceRequest) => {
    setEditingRequestId(request.id);
    setConfirmingDeleteRequestId(null);
    setEditError(null);
    setEditDraft({
      room_id: request.room_id ?? '',
      title: request.title,
      category: request.category,
      description: request.description ?? '',
      priority: request.priority,
      status: request.status,
      assigned_to: request.assigned_to ?? '',
      estimated_cost_gbp: String(request.estimated_cost_gbp ?? 0),
      due_date: request.due_date ? request.due_date.slice(0, 10) : '',
    });
  };

  const handleSaveRequestEdit = async () => {
    if (!editingRequestId) return;
    if (!editDraft.title.trim()) {
      setEditError('Title is required.');
      return;
    }
    const cost = editDraft.estimated_cost_gbp.trim() === '' ? 0 : Number(editDraft.estimated_cost_gbp);
    if (!Number.isFinite(cost) || cost < 0) {
      setEditError('Enter a valid estimated cost (£).');
      return;
    }
    try {
      await adminApi.updateMaintenance(editingRequestId, {
        title: editDraft.title.trim(),
        description: editDraft.description.trim() || null,
        category: editDraft.category,
        priority: editDraft.priority,
        status: editDraft.status,
        room_id: editDraft.room_id || null,
        assigned_to: editDraft.assigned_to || null,
        estimated_cost_gbp: cost,
        due_date: editDraft.due_date || null,
      });
      setBanner(`Maintenance request updated: ${editDraft.title.trim()}.`);
      setError(null);
      setEditingRequestId(null);
      setEditError(null);
      await loadData();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update maintenance request.');
    }
  };

  const handleDeleteRequest = async (request: OpsMaintenanceRequest) => {
    setActingRequestId(request.id);
    try {
      await adminApi.deleteMaintenance(request.id);
      setConfirmingDeleteRequestId(null);
      setDeleteError(null);
      if (editingRequestId === request.id) setEditingRequestId(null);
      setBanner(`Maintenance request deleted: ${request.title}.`);
      setError(null);
      await loadData();
    } catch (err) {
      setDeleteError({ id: request.id, message: err instanceof Error ? err.message : 'Failed to delete maintenance request.' });
    } finally {
      setActingRequestId(null);
    }
  };

  const handleCreateRequest = async () => {
    if (!draft.property_id) {
      setAddError('Select a property.');
      return;
    }
    if (!draft.title.trim()) {
      setAddError('Title is required.');
      return;
    }
    const cost = draft.estimated_cost_gbp.trim() === '' ? 0 : Number(draft.estimated_cost_gbp);
    if (!Number.isFinite(cost) || cost < 0) {
      setAddError('Enter a valid estimated cost (£).');
      return;
    }
    try {
      await adminApi.createOpsMaintenance({
        property_id: draft.property_id,
        room_id: draft.room_id || null,
        category: draft.category,
        title: draft.title.trim(),
        description: draft.description.trim() || undefined,
        priority: draft.priority,
        assigned_to: draft.assigned_to || null,
        estimated_cost_gbp: cost,
        due_date: draft.due_date || null,
      });
      setDraft({
        property_id: '',
        room_id: '',
        title: '',
        category: 'General',
        description: '',
        priority: 'HIGH',
        assigned_to: '',
        estimated_cost_gbp: '',
        due_date: '',
      });
      setAddError(null);
      setShowAddRequest(false);
      await loadData();
      setBanner(`Maintenance request created: ${draft.title.trim()}.`);
      setError(null);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to create maintenance request.');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Maintenance — Operations" description="Maintenance requests across all villas" />
        Loading maintenance requests…
      </div>
    );
  }

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Maintenance — Operations" description="Maintenance requests across all villas" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#5B4632]">{openCount} open request(s) across all villas.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadData().catch(() => {})}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            {canCreateMaintenance && (
              <button
                type="button"
                onClick={() => {
                  setShowAddRequest((v) => !v);
                  setAddError(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
              >
                <Plus className="h-3.5 w-3.5" /> New Request
              </button>
            )}
          </div>
        </div>

        {banner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {banner}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {editingRequestId && editingRequest && (
          <div className="rounded-xl border border-[#C8792C]/50 bg-[#FAF6EE] p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-[#9A5A17]">
              Editing Request {editingRequestId} · {editingRequest.property_name}
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={fieldLabelClass}>
                Room (optional)
                <select value={editDraft.room_id} onChange={(e) => setEditDraft((d) => ({ ...d, room_id: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Whole villa</option>
                  {roomsForEditRequest.map((room) => (
                    <option key={room.id} value={room.id}>{room.name}</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Title
                <input type="text" value={editDraft.title} onChange={(e) => setEditDraft((d) => ({ ...d, title: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Category
                <select value={editDraft.category} onChange={(e) => setEditDraft((d) => ({ ...d, category: e.target.value }))} className={fieldSelectClass}>
                  {CATEGORIES.map((c) => (<option key={c} value={c}>{c}</option>))}
                </select>
              </label>
              <label className={fieldLabelClass + ' sm:col-span-2'}>
                Description
                <input type="text" value={editDraft.description} onChange={(e) => setEditDraft((d) => ({ ...d, description: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Priority
                <select value={editDraft.priority} onChange={(e) => setEditDraft((d) => ({ ...d, priority: e.target.value }))} className={fieldSelectClass}>
                  {PRIORITIES.map((p) => (<option key={p} value={p}>{p}</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Status
                <select value={editDraft.status} onChange={(e) => setEditDraft((d) => ({ ...d, status: e.target.value }))} className={fieldSelectClass}>
                  {MAINTENANCE_STATUSES.map((s) => (<option key={s} value={s}>{s}</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Assigned To
                <select value={editDraft.assigned_to} onChange={(e) => setEditDraft((d) => ({ ...d, assigned_to: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Unassigned</option>
                  {staff.filter((s) => s.is_active === 1).map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name} ({s.department || 'Staff'})</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Estimated Cost (£)
                <input type="number" min={0} step="any" value={editDraft.estimated_cost_gbp} onChange={(e) => setEditDraft((d) => ({ ...d, estimated_cost_gbp: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Due Date
                <DateInput id="maintenance-edit-due-date" value={editDraft.due_date} onChange={(iso) => setEditDraft((d) => ({ ...d, due_date: iso }))} className={fieldInputClass} />
              </label>
            </div>
            {editError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{editError}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={handleSaveRequestEdit} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">Save Request</button>
              <button type="button" onClick={() => { setEditingRequestId(null); setEditError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
            </div>
          </div>
        )}

        {showAddRequest && canCreateMaintenance && (
          <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={fieldLabelClass}>
                Property
                <select
                  value={draft.property_id}
                  onChange={(e) => setDraft((d) => ({ ...d, property_id: e.target.value, room_id: '' }))}
                  className={fieldSelectClass}
                >
                  <option value="">Select property</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Room (optional)
                <select
                  value={draft.room_id}
                  onChange={(e) => setDraft((d) => ({ ...d, room_id: e.target.value }))}
                  disabled={!draft.property_id}
                  className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13] disabled:opacity-60"
                >
                  <option value="">Whole villa</option>
                  {roomsForDraftProperty.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Title
                <input
                  type="text"
                  autoFocus
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  placeholder="e.g. Leak in ensuite shower"
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Category
                <select
                  value={draft.category}
                  onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                  className={fieldSelectClass}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass + ' sm:col-span-2'}>
                Description
                <input
                  type="text"
                  value={draft.description}
                  onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                  placeholder="What needs fixing?"
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Priority
                <select
                  value={draft.priority}
                  onChange={(e) => setDraft((d) => ({ ...d, priority: e.target.value }))}
                  className={fieldSelectClass}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Assigned To
                <select
                  value={draft.assigned_to}
                  onChange={(e) => setDraft((d) => ({ ...d, assigned_to: e.target.value }))}
                  className={fieldSelectClass}
                >
                  <option value="">Unassigned</option>
                  {staff
                    .filter((s) => s.is_active === 1)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.department || 'Staff'})
                      </option>
                    ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Estimated Cost (£)
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={draft.estimated_cost_gbp}
                  onChange={(e) => setDraft((d) => ({ ...d, estimated_cost_gbp: e.target.value }))}
                  placeholder="0"
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Due Date
                <DateInput
                  id="maintenance-due-date"
                  value={draft.due_date}
                  onChange={(iso) => setDraft((d) => ({ ...d, due_date: iso }))}
                  className={fieldInputClass}
                />
              </label>
            </div>
            {addError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                {addError}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={handleCreateRequest}
                className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
              >
                Create Request
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddRequest(false);
                  setAddError(null);
                }}
                className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, villa, assignee..."
              className="w-full rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] py-2 pr-3 pl-9 text-xs text-[#241B13]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#241B13]"
          >
            <option value="All">All Statuses</option>
            {MAINTENANCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          {filteredRequests.length === 0 ? (
            <p className="text-xs text-[#5B4632]">
              {requests.length === 0
                ? 'No maintenance requests yet. Use “+ New Request” to log one.'
                : 'No requests match your filters.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Request</th>
                    <th className="py-3 pr-4">Villa · Room</th>
                    <th className="py-3 pr-4">Priority</th>
                    <th className="py-3 pr-4">Assigned To</th>
                    <th className="py-3 pr-4">Est. Cost</th>
                    <th className="py-3 pr-4">Due</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {filteredRequests.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="max-w-xs py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{r.title}</p>
                        <p className="text-xs text-[#5B4632]">
                          {r.category} · {r.id}
                          {r.description ? ` — ${r.description}` : ''}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">
                        {r.property_name}
                        {r.room_name ? ` · ${r.room_name}` : ''}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge tone={PRIORITY_BADGE[r.priority] ?? 'charcoal'}>{r.priority}</Badge>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{r.assignee_name || 'Unassigned'}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-[#5B4632]">
                        {formatCurrencyGbp(Number(r.estimated_cost_gbp ?? 0))}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-[#5B4632]">{formatDateDdMmYyyy(r.due_date)}</td>
                      <td className="whitespace-nowrap py-3 pr-4">
                        <select
                          value={r.status}
                          disabled={actingRequestId === r.id || !canEditMaintenance}
                          onChange={(e) => handleStatusChange(r, e.target.value)}
                          aria-label={`Status for ${r.title}`}
                          className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1.5 text-xs text-[#241B13]"
                        >
                          {MAINTENANCE_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          {canEditMaintenance && confirmingDeleteRequestId !== r.id && (
                            <button type="button" onClick={() => startEditRequest(r)} className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">
                              Edit
                            </button>
                          )}
                          {canDeleteMaintenance &&
                            (confirmingDeleteRequestId === r.id ? (
                              <>
                                <button type="button" disabled={actingRequestId === r.id} onClick={() => handleDeleteRequest(r)} className="rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white disabled:opacity-50">
                                  Yes, Delete
                                </button>
                                <button type="button" onClick={() => {
                                        setConfirmingDeleteRequestId(null);
                                        setDeleteError(null);
                                      }} className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">
                                  Keep
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setConfirmingDeleteRequestId(r.id);
                                  setEditingRequestId((cur) => (cur === r.id ? null : cur));
                                }}
                                aria-label={`Delete maintenance request ${r.title}`}
                                title="Delete request"
                                className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:border-red-700"
                              >
                                Delete
                              </button>
                            ))}
                        </div>
                      {deleteError?.id === r.id && (
                        <p role="alert" className="mt-1 max-w-[240px] text-[10px] font-medium text-red-700">
                          {deleteError.message}
                        </p>
                      )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
