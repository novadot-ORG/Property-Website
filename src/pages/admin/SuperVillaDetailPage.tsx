import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, BedDouble, CalendarDays, ClipboardCheck, Coins, Users } from 'lucide-react';
import { adminApi, getAdminToken, type SuperPropertyDetail, type SuperUser } from '@/services/api/admin.api';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy, formatDateTimeDdMmYyyy } from '@/utils/date';
import { PageHead } from '@/components/common/PageHead';
import { Badge } from '@/components/ui/Badge';

const BOOKING_STATUS_CLASSES: Record<string, string> = {
  Confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  'Checked-In': 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]',
  'Checked-Out': 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]',
  Cancelled: 'border-red-200 bg-red-50 text-red-700',
};

const PROPERTY_STATUSES = ['Available', 'Occupied', 'Maintenance', 'Blocked'] as const;

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';
const fieldSelectClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2 text-sm text-[#241B13]';

function nightsBetween(from: string, to: string): number {
  const n = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function pillClass(value: string, goodValues: string[]): string {
  return goodValues.includes(value)
    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : 'border-amber-200 bg-amber-50 text-amber-800';
}

function SectionCard({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 shadow-[0_8px_24px_-8px_rgba(36,27,19,0.08)]">
      <h2 className="font-editorial text-2xl text-[#241B13]">
        {title}
        {count !== undefined && <span className="text-[#9A5A17]"> ({count})</span>}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function SuperVillaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<SuperPropertyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [managers, setManagers] = useState<SuperUser[]>([]);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [draft, setDraft] = useState({
    name: '',
    address: '',
    region: '',
    property_type: '',
    bedrooms: '0',
    max_guests: '0',
    nightly_rate_gbp: '',
    cleaning_fee_gbp: '',
    minimum_nights: '2',
    status: 'Available',
    manager_id: '',
    thumbnail: '',
    description: '',
    is_published: true,
  });

  const loadDetail = useCallback(async () => {
    if (!id) return;
    const [res, usersRes] = await Promise.all([
      adminApi.getSuperProperty(id),
      adminApi.getSuperUsers().catch(() => ({ users: [] as SuperUser[] })),
    ]);
    setDetail(res);
    setManagers(usersRes.users.filter((u) => u.is_active === 1));
    const p = res.property;
    setDraft({
      name: p.name,
      address: p.address,
      region: p.region,
      property_type: p.property_type,
      bedrooms: String(p.bedrooms),
      max_guests: String(p.max_guests),
      nightly_rate_gbp: String(p.nightly_rate_gbp),
      cleaning_fee_gbp: String(p.cleaning_fee_gbp ?? 340),
      minimum_nights: String(p.minimum_nights ?? 2),
      status: p.status,
      manager_id: p.manager_id ?? '',
      thumbnail: p.thumbnail ?? '',
      description: p.description ?? '',
      is_published: Boolean(p.is_published),
    });
  }, [id]);

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/admin/super', { replace: true });
      return;
    }
    let cancelled = false;
    adminApi
      .me()
      .then(async (res) => {
        const isSuper = res.user.roles.some((r) => r.scope === 'super');
        if (!isSuper) {
          navigate('/admin/super', { replace: true });
          return;
        }
        await loadDetail();
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load villa details.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadDetail, navigate]);

  const handleSaveProperty = async () => {
    if (!id) return;
    if (!draft.name.trim() || !draft.address.trim() || !draft.region.trim()) {
      setBanner(null);
      setError('Name, address and region are required.');
      return;
    }
    const rate = Number(draft.nightly_rate_gbp);
    if (!Number.isFinite(rate) || rate < 0) {
      setBanner(null);
      setError('Enter a valid nightly rate (£).');
      return;
    }
    const bedrooms = Number(draft.bedrooms);
    const maxGuests = Number(draft.max_guests);
    const cleaningFee = Number(draft.cleaning_fee_gbp);
    const minimumNights = Number(draft.minimum_nights);
    if (!Number.isInteger(bedrooms) || bedrooms < 0 || !Number.isInteger(maxGuests) || maxGuests < 1) {
      setBanner(null);
      setError('Enter a valid bedrooms / max guests count.');
      return;
    }
    if (!Number.isFinite(cleaningFee) || cleaningFee < 0 || !Number.isInteger(minimumNights) || minimumNights < 1) {
      setBanner(null);
      setError('Enter a valid cleaning fee (£) and minimum nights (1 or more).');
      return;
    }
    setSaving(true);
    try {
      await adminApi.updateSuperProperty(id, {
        name: draft.name.trim(),
        address: draft.address.trim(),
        region: draft.region.trim(),
        property_type: draft.property_type.trim() || 'Country Estate',
        bedrooms,
        max_guests: maxGuests,
        nightly_rate_gbp: rate,
        cleaning_fee_gbp: cleaningFee,
        minimum_nights: minimumNights,
        status: draft.status,
        manager_id: draft.manager_id || null,
        thumbnail: draft.thumbnail.trim() || null,
        description: draft.description.trim() || null,
        is_published: draft.is_published,
      });
      await loadDetail();
      setError(null);
      setBanner(`Villa updated: ${draft.name.trim()} — ${formatCurrencyGbp(rate)}/night, status ${draft.status}.`);
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update villa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProperty = async () => {
    if (!id) return;
    setDeleting(true);
    try {
      await adminApi.deleteSuperProperty(id);
      navigate('/admin/super?tab=properties', { replace: true });
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to delete villa.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Villa Details — Super Admin" description="AUREVA villa detail" />
        Loading villa details…
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <PageHead title="Villa Details — Super Admin" description="AUREVA villa detail" />
        <Link
          to="/admin/super"
          className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:text-[#241B13]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Super Admin
        </Link>
        <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error ?? 'Villa not found.'}
        </div>
      </div>
    );
  }

  const { property, rooms, bookings, alerts, housekeepingTasks, laundryRecords, maintenanceRequests = [], stats } = detail;

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title={`${property.name} — Super Admin`} description={`All details for ${property.name}`} />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <Link
          to="/admin/super"
          className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:text-[#241B13]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Super Admin
        </Link>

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

        {/* Villa header */}
        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 shadow-[0_8px_24px_-8px_rgba(36,27,19,0.08)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#9A5A17]">
                {property.region} · {property.property_type}
              </p>
              <h1 className="mt-1 font-editorial text-4xl text-[#241B13]">{property.name}</h1>
              <p className="mt-1 text-sm text-[#5B4632]">{property.address}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge tone={property.status === 'Available' ? 'gold' : 'charcoal'}>{property.status}</Badge>
                <span className="rounded-full border border-[#EAE0D0] bg-[#FAF6EE] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#5B4632]">
                  {property.is_published ? 'Published' : 'Not published'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-[#5B4632]">
                  <BedDouble className="h-4 w-4" /> {property.bedrooms} bedrooms
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-[#5B4632]">
                  <Users className="h-4 w-4" /> Up to {property.max_guests} guests
                </span>
              </div>
              {property.description && <p className="mt-3 max-w-2xl text-sm text-[#5B4632]">{property.description}</p>}
            </div>
            <div className="text-right">
              <p className="font-editorial text-3xl text-[#241B13]">
                {formatCurrencyGbp(property.nightly_rate_gbp)}
                <span className="ml-1 font-sans text-xs text-[#5B4632]">/ night</span>
              </p>
              <p className="mt-1 text-xs text-[#5B4632]">
                Manager: <strong className="text-[#241B13]">{property.manager_name || '—'}</strong>
                {property.manager_email && (
                  <>
                    {' '}
                    · {property.manager_email}
                  </>
                )}
              </p>
              <p className="text-xs text-[#5B4632]">Villa ID: {property.id} · Slug: {property.slug}</p>
            </div>
          </div>

          {/* Full villa maintenance */}
          <div className="mt-5 border-t border-[#EAE0D0] pt-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={fieldLabelClass}>
                Name
                <input type="text" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Address
                <input type="text" value={draft.address} onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Region
                <input type="text" value={draft.region} onChange={(e) => setDraft((d) => ({ ...d, region: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Property Type
                <input type="text" value={draft.property_type} onChange={(e) => setDraft((d) => ({ ...d, property_type: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Bedrooms
                <input type="number" min={0} value={draft.bedrooms} onChange={(e) => setDraft((d) => ({ ...d, bedrooms: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Max Guests
                <input type="number" min={1} value={draft.max_guests} onChange={(e) => setDraft((d) => ({ ...d, max_guests: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Nightly Rate (£)
                <input type="number" min={0} step="any" value={draft.nightly_rate_gbp} onChange={(e) => setDraft((d) => ({ ...d, nightly_rate_gbp: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Cleaning Fee (£)
                <input type="number" min={0} step="any" value={draft.cleaning_fee_gbp} onChange={(e) => setDraft((d) => ({ ...d, cleaning_fee_gbp: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Minimum Nights
                <input type="number" min={1} value={draft.minimum_nights} onChange={(e) => setDraft((d) => ({ ...d, minimum_nights: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Status
                <select value={draft.status} onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))} className={fieldSelectClass}>
                  {PROPERTY_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Manager
                <select value={draft.manager_id} onChange={(e) => setDraft((d) => ({ ...d, manager_id: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Unassigned</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>{m.full_name} ({m.email})</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Thumbnail URL
                <input type="text" value={draft.thumbnail} onChange={(e) => setDraft((d) => ({ ...d, thumbnail: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass + ' sm:col-span-2 lg:col-span-3'}>
                Description
                <input type="text" value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#5B4632]">
                <input
                  type="checkbox"
                  checked={draft.is_published}
                  onChange={(e) => setDraft((d) => ({ ...d, is_published: e.target.checked }))}
                  className="h-4 w-4 accent-[#5B4632]"
                />
                Published on website
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveProperty}
                disabled={saving}
                className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Villa'}
              </button>
              {confirmingDelete ? (
                <>
                  <span className="text-xs font-medium text-red-700">Delete this villa permanently?</span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteProperty}
                    className="rounded-lg bg-red-700 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-white disabled:opacity-50"
                  >
                    {deleting ? 'Deleting…' : 'Yes, Delete Villa'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                  >
                    Keep Villa
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="rounded-lg border border-red-200 bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-red-700 hover:border-red-700"
                >
                  Delete Villa
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] text-[#5B4632]">
              Deleting a villa permanently removes it and its rooms, bookings and operational records. Audit history is preserved (detached).
            </p>
          </div>
        </section>

        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: 'Total Bookings', value: String(stats.totalBookings), icon: CalendarDays },
            { label: 'Upcoming Stays', value: String(stats.upcomingBookings), icon: CalendarDays },
            { label: 'Booking Revenue', value: formatCurrencyGbp(stats.totalRevenueGbp), icon: Coins },
            { label: 'Open Alerts', value: String(stats.openAlerts), icon: AlertTriangle },
            {
              label: 'Rooms Ready',
              value: `${stats.roomsReady} / ${rooms.length}`,
              icon: ClipboardCheck,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wider text-[#9A5A17]">{card.label}</p>
                  <Icon className="h-4 w-4 text-[#9A5A17]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-sans text-2xl font-semibold tabular-nums text-[#241B13]">{card.value}</p>
              </div>
            );
          })}
        </div>

        {/* Rooms */}
        <SectionCard title="Rooms" count={rooms.length}>
          {rooms.length === 0 ? (
            <p className="text-xs text-[#5B4632]">No rooms recorded for this villa.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Room</th>
                    <th className="py-3 pr-4">Type</th>
                    <th className="py-3 pr-4">Cleaning</th>
                    <th className="py-3 pr-4">Inventory</th>
                    <th className="py-3 pr-4">Maintenance</th>
                    <th className="py-3 pr-4">Next Arrival</th>
                    <th className="py-3">Last Inspection</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {rooms.map((room) => (
                    <tr key={room.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4 font-medium text-[#241B13]">{room.name}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{room.room_type}</td>
                      <td className="py-3 pr-4">
                        <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${pillClass(room.cleaning_status, ['Room Ready', 'Approved'])}`}>
                          {room.cleaning_status}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${pillClass(room.inventory_status, ['Healthy'])}`}>
                          {room.inventory_status}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${pillClass(room.maintenance_status, ['Healthy'])}`}>
                          {room.maintenance_status}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{formatDateDdMmYyyy(room.next_guest_arrival)}</td>
                      <td className="py-3 text-[#5B4632]">{formatDateDdMmYyyy(room.last_inspection)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {/* Bookings */}
        <SectionCard title="Bookings" count={bookings.length}>
          {bookings.length === 0 ? (
            <p className="text-xs text-[#5B4632]">No bookings recorded for this villa yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Booking</th>
                    <th className="py-3 pr-4">Guest</th>
                    <th className="py-3 pr-4">Dates</th>
                    <th className="py-3 pr-4">Guests</th>
                    <th className="py-3 pr-4">Source</th>
                    <th className="py-3 pr-4">Total</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {bookings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4 font-mono text-xs text-[#5B4632]">{b.id}</td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{b.guest_name}</p>
                        <p className="text-xs text-[#5B4632]">{b.guest_email}</p>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-[#5B4632]">
                        {formatDateDdMmYyyy(b.check_in)} ({b.check_in_time || '15:00'}) → {formatDateDdMmYyyy(b.check_out)} ({b.check_out_time || '11:00'})
                        <span className="block text-[11px]">{nightsBetween(b.check_in, b.check_out)} night(s)</span>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{b.guests_count}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{b.source}</td>
                      <td className="whitespace-nowrap py-3 pr-4 font-medium text-[#241B13]">
                        {formatCurrencyGbp(b.total_gbp)}
                      </td>
                      <td className="py-3">
                        <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${BOOKING_STATUS_CLASSES[b.status] ?? 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]'}`}>
                          {b.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {/* Alerts */}
        <SectionCard title="Operational Alerts" count={alerts.length}>
          {alerts.length === 0 ? (
            <p className="text-xs text-emerald-800">No alerts for this villa — all clear.</p>
          ) : (
            <div className="space-y-3">
              {alerts.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={a.priority === 'CRITICAL' || a.priority === 'URGENT' ? 'gold' : 'charcoal'}>
                        {a.priority}
                      </Badge>
                      <span className="text-xs font-semibold text-[#241B13]">
                        {a.category}
                        {a.room_name ? ` · ${a.room_name}` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[#241B13]">
                      {a.description}
                      {a.shortage_or_fault ? ` (${a.shortage_or_fault})` : ''}
                    </p>
                    {a.assigned_name && <p className="text-xs text-[#5B4632]">Assigned to: {a.assigned_name}</p>}
                  </div>
                  <span className="text-xs font-medium uppercase tracking-wider text-[#5B4632]">{a.status}</span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        {/* Housekeeping */}
        <SectionCard title="Housekeeping Tasks" count={housekeepingTasks.length}>
          {housekeepingTasks.length === 0 ? (
            <p className="text-xs text-[#5B4632]">No housekeeping tasks recorded for this villa.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Task</th>
                    <th className="py-3 pr-4">Room</th>
                    <th className="py-3 pr-4">Assigned To</th>
                    <th className="py-3 pr-4">Due</th>
                    <th className="py-3 pr-4">Checklist</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {housekeepingTasks.map((task) => (
                    <tr key={task.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4 font-medium text-[#241B13]">{task.task_type}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{task.room_name || '—'}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{task.assigned_name || 'Unassigned'}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{formatDateTimeDdMmYyyy(task.due_date)}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{task.checklist_completed} done</td>
                      <td className="py-3">
                        <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${pillClass(task.status, ['Room Ready', 'Approved'])}`}>
                          {task.status}
                        </span>
                        {task.inspection_status && (
                          <span className="mt-1 block text-[11px] font-medium text-[#5B4632]">
                            Inspection: {task.inspection_status}
                            {task.inspection_notes ? ` — ${task.inspection_notes}` : ''}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {/* Maintenance Requests */}
        <SectionCard title="Maintenance Requests" count={maintenanceRequests.length}>
          {maintenanceRequests.length === 0 ? (
            <p className="text-xs text-[#5B4632]">No maintenance requests recorded for this villa.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Request</th>
                    <th className="py-3 pr-4">Room</th>
                    <th className="py-3 pr-4">Priority</th>
                    <th className="py-3 pr-4">Assigned To</th>
                    <th className="py-3 pr-4">Est. Cost</th>
                    <th className="py-3 pr-4">Due</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {maintenanceRequests.map((m) => (
                    <tr key={m.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{m.title}</p>
                        <p className="text-[11px] text-[#5B4632]">
                          {m.category || 'General'} · {m.id}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{m.room_name || '—'}</td>
                      <td className="py-3 pr-4">
                        <span className="inline-block rounded-md bg-[#241B13] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-white">
                          {m.priority}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{m.assigned_name || 'Unassigned'}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{formatCurrencyGbp(m.estimated_cost_gbp || 0)}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{m.due_date ? formatDateDdMmYyyy(m.due_date) : '—'}</td>
                      <td className="py-3">
                        <span
                          className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${pillClass(
                            m.status,
                            ['Completed', 'Verified']
                          )}`}
                        >
                          {m.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {/* Laundry */}
        <SectionCard title="Laundry Records" count={laundryRecords.length}>
          {laundryRecords.length === 0 ? (
            <p className="text-xs text-[#5B4632]">No laundry records for this villa.</p>
          ) : (
            <div className="space-y-2.5">
              {laundryRecords.map((record) => (
                <div key={record.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#241B13]">
                      {record.item_name} × {record.quantity}
                    </p>
                    <p className="truncate text-xs text-[#5B4632]">
                      {record.updated_at ? formatDateTimeDdMmYyyy(record.updated_at) : '—'}
                    </p>
                  </div>
                  <Badge tone="charcoal">{record.stage}</Badge>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <p className="text-xs text-[#5B4632]">
          Manage this villa&apos;s details, rate and status here; bookings can be created and edited from the{' '}
          <Link to="/admin/super" className="font-medium text-[#171916] underline">
            Super Admin Bookings tab
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
