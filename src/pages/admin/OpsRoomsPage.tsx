import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { adminApi, getAdminToken, hasAdminPermission, type AdminUser } from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
import { useActiveVilla } from '@/hooks/useActiveVilla';
import { formatDateDdMmYyyy } from '@/utils/date';

type OpsPropertiesData = Awaited<ReturnType<typeof adminApi.getOpsProperties>>;
type OpsRoom = OpsPropertiesData['rooms'][number];
type OpsProperty = OpsPropertiesData['properties'][number];

const CLEANING_STATUSES = [
  'Pending',
  'Assigned',
  'Cleaning Started',
  'Cleaning Completed',
  'Inspection Pending',
  'Inspection Failed',
  'Approved',
  'Room Ready',
];
const INVENTORY_STATUSES = ['Healthy', 'Low', 'Critical'];
const MAINTENANCE_STATUSES = ['Healthy', 'Minor Fault', 'Under Maintenance', 'Out of Service'];

const selectClass =
  'rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1.5 text-xs text-[#241B13]';
const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';

export function OpsRoomsPage() {
  const navigate = useNavigate();
  const { villaName } = useActiveVilla();
  const [searchParams] = useSearchParams();
  const [properties, setProperties] = useState<OpsProperty[]>([]);
  const [rooms, setRooms] = useState<OpsRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [propertyFilter, setPropertyFilter] = useState('All');
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [draft, setDraft] = useState({
    property_id: '',
    name: '',
    room_type: '',
    max_occupancy: '2',
    cleaning_status: 'Room Ready',
  });
  const [addError, setAddError] = useState<string | null>(null);
  const [actingRoomId, setActingRoomId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [roomDraft, setRoomDraft] = useState({ name: '', room_type: '', max_occupancy: '2' });
  const [roomEditError, setRoomEditError] = useState<string | null>(null);
  const [confirmingDeleteRoomId, setConfirmingDeleteRoomId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);

  const canCreateRooms = hasAdminPermission(currentUser, 'rooms', 'create');
  const canEditRooms = hasAdminPermission(currentUser, 'rooms', 'edit');
  const canDeleteRooms = hasAdminPermission(currentUser, 'rooms', 'delete');

  const loadRooms = useCallback(async () => {
    const res = await adminApi.getOpsProperties();
    setProperties(res.properties);
    // Kitchen spaces are not managed as rooms on this page.
    setRooms(res.rooms.filter((room) => !/kitchen/i.test(room.name) && !/kitchen/i.test(room.room_type)));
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
          await loadRooms();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load rooms.');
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
  }, [loadRooms, navigate]);

  useEffect(() => {
    if (searchParams.get('action') === 'new-room') setShowAddRoom(true);
  }, [searchParams]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filteredRooms = rooms.filter(
      (room) =>
        (propertyFilter === 'All' || room.property_id === propertyFilter) &&
        (!q || room.name.toLowerCase().includes(q) || room.room_type.toLowerCase().includes(q))
    );
    return properties
      .filter((property) => property.name.toLowerCase() === villaName.toLowerCase())
      .map((property) => ({
        property,
        rooms: filteredRooms.filter((room) => room.property_id === property.id),
      }))
      .filter((group) => group.rooms.length > 0);
  }, [properties, rooms, search, propertyFilter, villaName]);

  const handleRoomStatus = async (
    room: OpsRoom,
    field: 'cleaning_status' | 'inventory_status' | 'maintenance_status',
    value: string
  ) => {
    setActingRoomId(room.id);
    try {
      await adminApi.updateOpsRoom(room.id, { [field]: value });
      setBanner(`Room ${room.name} updated: ${field.replace('_', ' ')} → ${value}.`);
      setError(null);
      await loadRooms();
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update room status.');
    } finally {
      setActingRoomId(null);
    }
  };

  const startEditRoom = (room: OpsRoom) => {
    setEditingRoomId(room.id);
    setConfirmingDeleteRoomId(null);
    setRoomEditError(null);
    setRoomDraft({ name: room.name, room_type: room.room_type, max_occupancy: String(room.max_occupancy) });
  };

  const handleSaveRoom = async () => {
    if (!editingRoomId) return;
    if (!roomDraft.name.trim() || !roomDraft.room_type.trim()) {
      setRoomEditError('Room name and room type are required.');
      return;
    }
    const occupancy = Number(roomDraft.max_occupancy);
    if (!Number.isInteger(occupancy) || occupancy < 1) {
      setRoomEditError('Max occupancy must be 1 or more.');
      return;
    }
    try {
      await adminApi.updateOpsRoom(editingRoomId, {
        name: roomDraft.name.trim(),
        room_type: roomDraft.room_type.trim(),
        max_occupancy: occupancy,
      });
      setBanner(`Room updated: ${roomDraft.name.trim()}.`);
      setError(null);
      setEditingRoomId(null);
      setRoomEditError(null);
      await loadRooms();
    } catch (err) {
      setRoomEditError(err instanceof Error ? err.message : 'Failed to update room.');
    }
  };

  const handleDeleteRoom = async (room: OpsRoom) => {
    setActingRoomId(room.id);
    try {
      await adminApi.deleteOpsRoom(room.id);
      setConfirmingDeleteRoomId(null);
      setDeleteError(null);
      if (editingRoomId === room.id) setEditingRoomId(null);
      setBanner(`Room deleted: ${room.name}.`);
      setError(null);
      await loadRooms();
    } catch (err) {
      setDeleteError({ id: room.id, message: err instanceof Error ? err.message : 'Failed to delete room.' });
    } finally {
      setActingRoomId(null);
    }
  };

  const handleCreateRoom = async () => {
    if (!draft.property_id) {
      setAddError('Select a property.');
      return;
    }
    if (!draft.name.trim() || !draft.room_type.trim()) {
      setAddError('Room name and room type are required.');
      return;
    }
    const occupancy = Number(draft.max_occupancy);
    if (!Number.isInteger(occupancy) || occupancy < 1) {
      setAddError('Max occupancy must be 1 or more.');
      return;
    }
    try {
      await adminApi.createOpsRoom({
        property_id: draft.property_id,
        name: draft.name.trim(),
        room_type: draft.room_type.trim(),
        max_occupancy: occupancy,
        cleaning_status: draft.cleaning_status,
      });
      setDraft({ property_id: '', name: '', room_type: '', max_occupancy: '2', cleaning_status: 'Room Ready' });
      setAddError(null);
      setShowAddRoom(false);
      await loadRooms();
      setBanner(`Room added: ${draft.name.trim()}.`);
      setError(null);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to create room.');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Rooms — Operations" description="Villa rooms and their live status" />
        Loading rooms…
      </div>
    );
  }

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Rooms — Operations" description="Villa rooms and their live status" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadRooms().catch(() => {})}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            {canCreateRooms && (
              <button
                type="button"
                onClick={() => {
                  setShowAddRoom((v) => !v);
                  setAddError(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Room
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

        {editingRoomId && (
          <div className="rounded-xl border border-[#C8792C]/50 bg-[#FAF6EE] p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-[#9A5A17]">Editing Room {editingRoomId}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className={fieldLabelClass}>
                Room Name
                <input type="text" value={roomDraft.name} onChange={(e) => setRoomDraft((d) => ({ ...d, name: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Room Type
                <input type="text" value={roomDraft.room_type} onChange={(e) => setRoomDraft((d) => ({ ...d, room_type: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Max Occupancy
                <input type="number" min={1} value={roomDraft.max_occupancy} onChange={(e) => setRoomDraft((d) => ({ ...d, max_occupancy: e.target.value }))} className={fieldInputClass} />
              </label>
            </div>
            {roomEditError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                {roomEditError}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={handleSaveRoom} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">
                Save Room
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingRoomId(null);
                  setRoomEditError(null);
                }}
                className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {showAddRoom && canCreateRooms && (
          <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className={fieldLabelClass}>
                Property
                <select
                  value={draft.property_id}
                  onChange={(e) => setDraft((d) => ({ ...d, property_id: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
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
                Room Name
                <input
                  type="text"
                  autoFocus
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="e.g. Room 03 — Sea View"
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Room Type
                <input
                  type="text"
                  value={draft.room_type}
                  onChange={(e) => setDraft((d) => ({ ...d, room_type: e.target.value }))}
                  placeholder="Master Bedroom / Guest Suite…"
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Max Occupancy
                <input
                  type="number"
                  min={1}
                  value={draft.max_occupancy}
                  onChange={(e) => setDraft((d) => ({ ...d, max_occupancy: e.target.value }))}
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Cleaning Status
                <select
                  value={draft.cleaning_status}
                  onChange={(e) => setDraft((d) => ({ ...d, cleaning_status: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                >
                  {CLEANING_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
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
                onClick={handleCreateRoom}
                className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
              >
                Create Room
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddRoom(false);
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
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search room or type..."
              className="w-full rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] py-2 pr-3 pl-9 text-xs text-[#241B13]"
            />
          </div>
          <select
            value={propertyFilter}
            onChange={(e) => setPropertyFilter(e.target.value)}
            aria-label="Filter by villa"
            className="rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#241B13]"
          >
            <option value="All">All Villas</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {grouped.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-[#EAE0D0] bg-[#FFFFFF] px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#241B13]">No rooms match</p>
            <p className="mt-1 text-xs text-[#5B4632]">Try a different search or villa filter, or add a room.</p>
          </section>
        ) : (
          grouped.map(({ property, rooms: propertyRooms }) => (
            <section key={property.id} className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-editorial text-2xl text-[#241B13]">{property.name}</h2>
                <p className="text-xs text-[#5B4632]">
                  {property.region} · {propertyRooms.length} room(s)
                </p>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                      <th className="py-3 pr-4">Room</th>
                      <th className="py-3 pr-4">Cleaning</th>
                      <th className="py-3 pr-4">Inventory</th>
                      <th className="py-3 pr-4">Maintenance</th>
                      <th className="py-3 pr-4">Next Arrival</th>
                      <th className="py-3 pr-4">Last Inspection</th>
                      <th className="py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE0D0]/60">
                    {propertyRooms.map((room) => (
                      <tr key={room.id} className="hover:bg-[#FAF6EE]/60">
                        <td className="py-3 pr-4">
                          <p className="font-medium text-[#241B13]">{room.name}</p>
                          <p className="text-xs text-[#5B4632]">{room.room_type}</p>
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            value={room.cleaning_status}
                            disabled={actingRoomId === room.id || !canEditRooms}
                            onChange={(e) => handleRoomStatus(room, 'cleaning_status', e.target.value)}
                            aria-label={`Cleaning status for ${room.name}`}
                            className={selectClass}
                          >
                            {CLEANING_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            value={room.inventory_status}
                            disabled={actingRoomId === room.id || !canEditRooms}
                            onChange={(e) => handleRoomStatus(room, 'inventory_status', e.target.value)}
                            aria-label={`Inventory status for ${room.name}`}
                            className={selectClass}
                          >
                            {INVENTORY_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            value={room.maintenance_status}
                            disabled={actingRoomId === room.id || !canEditRooms}
                            onChange={(e) => handleRoomStatus(room, 'maintenance_status', e.target.value)}
                            aria-label={`Maintenance status for ${room.name}`}
                            className={selectClass}
                          >
                            {MAINTENANCE_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 pr-4 text-[#5B4632]">{formatDateDdMmYyyy(room.next_guest_arrival)}</td>
                        <td className="py-3 pr-4 text-[#5B4632]">{formatDateDdMmYyyy(room.last_inspection)}</td>
                        <td className="py-3">
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            {canEditRooms && confirmingDeleteRoomId !== room.id && (
                              <button
                                type="button"
                                onClick={() => startEditRoom(room)}
                                className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                              >
                                Edit
                              </button>
                            )}
                            {canDeleteRooms &&
                              (confirmingDeleteRoomId === room.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={actingRoomId === room.id}
                                    onClick={() => handleDeleteRoom(room)}
                                    className="rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white disabled:opacity-50"
                                  >
                                    Yes, Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                        setConfirmingDeleteRoomId(null);
                                        setDeleteError(null);
                                      }}
                                    className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                  >
                                    Keep
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError(null);
                                    setConfirmingDeleteRoomId(room.id);
                                    setEditingRoomId((cur) => (cur === room.id ? null : cur));
                                  }}
                                  aria-label={`Delete room ${room.name}`}
                                  title="Delete room"
                                  className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:border-red-700"
                                >
                                  Delete
                                </button>
                              ))}
                          </div>
                        {deleteError?.id === room.id && (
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
            </section>
          ))
        )}
      </div>
    </div>
  );
}
