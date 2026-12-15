import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { adminApi, getAdminToken, type OpsAuditEntry, type SuperReservation } from '@/services/api/admin.api';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy, formatDateTimeDdMmYyyy } from '@/utils/date';
import { PageHead } from '@/components/common/PageHead';
import { useActiveVilla } from '@/hooks/useActiveVilla';

const BOOKING_STATUS_CLASSES: Record<string, string> = {
  Confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  'Checked-In': 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]',
  'Checked-Out': 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]',
  Cancelled: 'border-red-200 bg-red-50 text-red-700',
};

const STATUS_OPTIONS = ['All', 'Pending', 'Confirmed', 'Checked-In', 'Checked-Out', 'Cancelled'];

const ACTIVE_STATUSES = ['Pending', 'Confirmed', 'Checked-In'];

function nightsBetween(from: string, to: string): number {
  const n = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

interface BookingGroup {
  id: string;
  title: string;
  bookings: SuperReservation[];
}

export function OpsBookingsPage() {
  const navigate = useNavigate();
  const { villaName } = useActiveVilla();
  const [bookings, setBookings] = useState<SuperReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [actingBookingId, setActingBookingId] = useState<string | null>(null);
  const [confirmingCancelId, setConfirmingCancelId] = useState<string | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [historyByBooking, setHistoryByBooking] = useState<Record<string, OpsAuditEntry[]>>({});
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    const res = await adminApi.getOpsReservations();
    setBookings(res.reservations);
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
          await loadBookings();
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Unable to load bookings.');
          }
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
  }, [loadBookings, navigate]);

  const todayIso = new Date().toISOString().slice(0, 10);

  const groups = useMemo<BookingGroup[]>(() => {
    const q = search.trim().toLowerCase();
    const filtered = bookings.filter(
      (b) =>
        b.property_name.toLowerCase() === villaName.toLowerCase() &&
        (statusFilter === 'All' || b.status === statusFilter) &&
        (!q ||
          b.id.toLowerCase().includes(q) ||
          b.guest_name.toLowerCase().includes(q) ||
          b.guest_email.toLowerCase().includes(q) ||
          b.property_name.toLowerCase().includes(q))
    );
    const isActive = (b: SuperReservation) => ACTIVE_STATUSES.includes(b.status);
    return [
      {
        id: 'arriving-today',
        title: 'Arriving Today',
        bookings: filtered.filter((b) => isActive(b) && b.check_in === todayIso),
      },
      {
        id: 'in-house',
        title: 'In-House Now',
        bookings: filtered.filter((b) => isActive(b) && b.check_in < todayIso && b.check_out > todayIso),
      },
      {
        id: 'departing-today',
        title: 'Departing Today',
        bookings: filtered.filter((b) => isActive(b) && b.check_out === todayIso),
      },
      {
        id: 'upcoming',
        title: 'Upcoming',
        bookings: filtered.filter((b) => isActive(b) && b.check_in > todayIso),
      },
      {
        id: 'previous',
        title: 'Completed & Cancelled',
        bookings: filtered.filter(
          (b) =>
            b.status === 'Cancelled' ||
            b.status === 'Checked-Out' ||
            (isActive(b) && b.check_out < todayIso) ||
            (!isActive(b) && b.check_out <= todayIso)
        ),
      },
    ];
  }, [bookings, search, statusFilter, todayIso, villaName]);

  const handleStatus = async (booking: SuperReservation, nextStatus: string) => {
    setActingBookingId(booking.id);
    try {
      await adminApi.updateOpsReservationStatus(booking.id, nextStatus);
      setConfirmingCancelId(null);
      setBanner(
        nextStatus === 'Checked-Out'
          ? `Booking ${booking.id} checked out — villa work pack auto-assigned to start 1 hour after checkout (linen strip & clothes wash, essential-kit change, cleaning, final inspection). Track it live in Housekeeping.`
          : `Booking ${booking.id} marked ${nextStatus}.`
      );
      setError(null);
      await loadBookings();
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update booking status.');
    } finally {
      setActingBookingId(null);
    }
  };

  const toggleHistory = async (bookingId: string) => {
    if (expandedHistoryId === bookingId) {
      setExpandedHistoryId(null);
      return;
    }
    setExpandedHistoryId(bookingId);
    if (historyByBooking[bookingId]) return;
    setLoadingHistoryId(bookingId);
    try {
      const res = await adminApi.getOpsReservationAudit(bookingId);
      setHistoryByBooking((prev) => ({ ...prev, [bookingId]: res.audits }));
    } catch {
      setHistoryByBooking((prev) => ({ ...prev, [bookingId]: [] }));
    } finally {
      setLoadingHistoryId(null);
    }
  };

  const renderBookingRow = (b: SuperReservation) => (
    <Fragment key={b.id}>
    <tr className={`hover:bg-[#FAF6EE]/60 ${b.status === 'Cancelled' ? 'opacity-60' : ''}`}>
      <td className="py-3 pr-4 font-mono text-xs text-[#5B4632]">{b.id}</td>
      <td className="py-3 pr-4">
        <p className="font-medium text-[#241B13]">{b.guest_name}</p>
        <p className="text-xs text-[#5B4632]">{b.guest_email}</p>
      </td>
      <td className="py-3 pr-4 text-[#5B4632]">
        {b.property_name}
        {b.room_name && <span className="block text-[11px]">{b.room_name}</span>}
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
      <td className="py-3 pr-4">
        <span
          className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
            BOOKING_STATUS_CLASSES[b.status] ?? 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]'
          }`}
        >
          {b.status}
        </span>
      </td>
      <td className="py-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loadingHistoryId === b.id}
            onClick={() => toggleHistory(b.id)}
            aria-expanded={expandedHistoryId === b.id}
            className="whitespace-nowrap rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632] disabled:opacity-50"
          >
            {expandedHistoryId === b.id ? 'Hide History' : 'History'}
          </button>
          {(b.status === 'Confirmed' || b.status === 'Pending') && (
            <button
              type="button"
              disabled={actingBookingId === b.id}
              onClick={() => handleStatus(b, 'Checked-In')}
              className="whitespace-nowrap rounded-lg bg-emerald-700 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Check In
            </button>
          )}
          {(b.status === 'Checked-In' || b.status === 'Confirmed') && (
            <button
              type="button"
              disabled={actingBookingId === b.id}
              onClick={() => handleStatus(b, 'Checked-Out')}
              className="whitespace-nowrap rounded-lg bg-[#241B13] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
            >
              Check Out
            </button>
          )}
          {b.status !== 'Cancelled' && b.status !== 'Checked-Out' &&
            (confirmingCancelId === b.id ? (
              <>
                <span className="whitespace-nowrap text-[10px] font-medium uppercase tracking-wider text-red-700">
                  Cancel?
                </span>
                <button
                  type="button"
                  disabled={actingBookingId === b.id}
                  onClick={() => handleStatus(b, 'Cancelled')}
                  className="whitespace-nowrap rounded-lg bg-red-700 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-red-800 disabled:opacity-50"
                >
                  Yes, Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingCancelId(null)}
                  className="whitespace-nowrap rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                >
                  Keep
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingCancelId(b.id)}
                className="whitespace-nowrap rounded-lg border border-red-300 bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:bg-red-50"
              >
                Cancel
              </button>
            ))}
        </div>
      </td>
    </tr>
    {expandedHistoryId === b.id && (
      <tr>
        <td colSpan={9} className="bg-[#FAF6EE] px-4 py-4">
          {loadingHistoryId === b.id ? (
            <p className="text-xs text-[#5B4632]">Loading booking history…</p>
          ) : historyByBooking[b.id]?.length ? (
            <ol className="space-y-2">
              {(historyByBooking[b.id] ?? []).map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
                  <span className="whitespace-nowrap font-mono text-[#5B4632]">{formatDateTimeDdMmYyyy(entry.created_at)}</span>
                  <span className="font-semibold uppercase tracking-wider text-[#241B13]">
                    {entry.action.replaceAll('_', ' ')}
                  </span>
                  <span className="text-[#5B4632]">{entry.details}</span>
                  {(entry.previous_value || entry.new_value) && (
                    <span className="text-[#9A5A17]">
                      {entry.previous_value || '—'} → {entry.new_value || '—'}
                    </span>
                  )}
                  {entry.user_name && <span className="text-[#5B4632]">by {entry.user_name}</span>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-[#5B4632]">No audit history recorded yet for this booking.</p>
          )}
        </td>
      </tr>
    )}
    </Fragment>
  );

  const renderGroup = (group: BookingGroup) =>
    group.bookings.length === 0 ? null : (
      <section key={group.id} className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
        <h2 className="font-editorial text-2xl text-[#241B13]">
          {group.title} <span className="text-[#9A5A17]">({group.bookings.length})</span>
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                <th className="py-3 pr-4">Booking</th>
                <th className="py-3 pr-4">Guest</th>
                <th className="py-3 pr-4">Villa</th>
                <th className="py-3 pr-4">Dates</th>
                <th className="py-3 pr-4">Guests</th>
                <th className="py-3 pr-4">Source</th>
                <th className="py-3 pr-4">Total</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D0]/60">{group.bookings.map(renderBookingRow)}</tbody>
          </table>
        </div>
      </section>
    );

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Reservations — Operations" description="Guest bookings and arrivals board" />
        Loading reservations…
      </div>
    );
  }

  const visibleGroups = groups.filter((g) => g.bookings.length > 0);

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Reservations — Operations" description="Guest bookings and arrivals board" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        {banner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {banner}{' '}
            {banner.includes('checked out') && (
              <Link to="/admin/operations/housekeeping" className="font-semibold underline underline-offset-2 hover:text-emerald-950">
                Track in Housekeeping
              </Link>
            )}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search guest, villa, booking ID..."
              className="w-full rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] py-2 pr-3 pl-9 text-xs text-[#241B13]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#241B13]"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Statuses' : s}
              </option>
            ))}
          </select>
        </div>

        {visibleGroups.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-[#EAE0D0] bg-[#FFFFFF] px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#241B13]">No bookings match</p>
            <p className="mt-1 text-xs text-[#5B4632]">Try a different search or status filter.</p>
          </section>
        ) : (
          visibleGroups.map(renderGroup)
        )}
      </div>
    </div>
  );
}
