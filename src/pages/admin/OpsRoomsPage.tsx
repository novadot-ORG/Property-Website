import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BedDouble, Plus, RefreshCw, Search } from 'lucide-react';
import { adminApi, getAdminToken } from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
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
      .map((property) => ({
        property,
        rooms: filteredRooms.filter((room) => room.property_id === property.id),
      }))
      .filter((group) => group.rooms.length > 0);
  }, [properties, rooms, search, propertyFilter]);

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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE0D0] pb-5">
          <div>
            <p className="flex items-center gap-2 text-xs font-medium tracking-[0.18em] uppercase text-[#9A5A17]">
              <BedDouble className="h-4 w-4" aria-hidden="true" /> Operations Admin
            </p>
            <h1 className="mt-1 font-editorial text-3xl text-[#241B13]">Villa Rooms</h1>
            <p className="mt-1 text-xs text-[#5B4632]">
              Live cleaning, inventory and maintenance status per room — changes save immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadRooms().catch(() => {})}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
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

        {showAddRoom && (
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
                      <th className="py-3">Last Inspection</th>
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
                            disabled={actingRoomId === room.id}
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
                            disabled={actingRoomId === room.id}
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
                            disabled={actingRoomId === room.id}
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
                        <td className="py-3 text-[#5B4632]">{formatDateDdMmYyyy(room.last_inspection)}</td>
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
