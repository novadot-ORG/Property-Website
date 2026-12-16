import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, RefreshCw, Search } from 'lucide-react';
import {
  adminApi,
  getAdminToken,
  hasAdminPermission,
  type AdminUser,
  type OpsGuest,
  type SuperReservation,
} from '@/services/api/admin.api';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy } from '@/utils/date';
import { PageHead } from '@/components/common/PageHead';
import { useActiveVilla } from '@/hooks/useActiveVilla';

const BOOKING_STATUS_CLASSES: Record<string, string> = {
  Confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  'Checked-In': 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]',
  'Checked-Out': 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]',
  Cancelled: 'border-red-200 bg-red-50 text-red-700',
};

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';

function nightsBetween(from: string, to: string): number {
  const n = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function OpsGuestsPage() {
  const navigate = useNavigate();
  const { villaName } = useActiveVilla();
  const [guests, setGuests] = useState<OpsGuest[]>([]);
  const [bookings, setBookings] = useState<SuperReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [expandedGuestId, setExpandedGuestId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [guestDraft, setGuestDraft] = useState({ full_name: '', email: '', phone: '', preferences: '' });
  const [guestEditError, setGuestEditError] = useState<string | null>(null);
  const [confirmingDeleteGuestId, setConfirmingDeleteGuestId] = useState<string | null>(null);
  const [actingGuestId, setActingGuestId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);

  const canEditGuests = hasAdminPermission(currentUser, 'guests', 'edit');
  const canDeleteGuests = hasAdminPermission(currentUser, 'guests', 'delete');

  const loadData = useCallback(async () => {
    const [guestsRes, bookingsRes] = await Promise.all([adminApi.getOpsGuests(), adminApi.getOpsReservations()]);
    setGuests(guestsRes.guests);
    setBookings(bookingsRes.reservations);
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
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load guests.');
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

  const villaBookings = useMemo(
    () => bookings.filter((b) => b.property_name.toLowerCase() === villaName.toLowerCase()),
    [bookings, villaName]
  );

  const bookingsByEmail = useMemo(() => {
    const map = new Map<string, SuperReservation[]>();
    for (const booking of villaBookings) {
      const key = booking.guest_email.trim().toLowerCase();
      const existing = map.get(key) ?? [];
      existing.push(booking);
      map.set(key, existing);
    }
    return map;
  }, [villaBookings]);

  const villaGuests = useMemo(
    () => guests.filter((g) => bookingsByEmail.has(g.email.trim().toLowerCase())),
    [guests, bookingsByEmail]
  );

  const filteredGuests = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return villaGuests;
    return villaGuests.filter(
      (g) =>
        g.full_name.toLowerCase().includes(q) ||
        g.email.toLowerCase().includes(q) ||
        (g.phone ?? '').toLowerCase().includes(q)
    );
  }, [villaGuests, search]);

  const startEditGuest = (guest: OpsGuest) => {
    setEditingGuestId(guest.id);
    setConfirmingDeleteGuestId(null);
    setGuestEditError(null);
    setGuestDraft({
      full_name: guest.full_name,
      email: guest.email,
      phone: guest.phone ?? '',
      preferences: guest.preferences ?? '',
    });
  };

  const handleSaveGuest = async () => {
    if (!editingGuestId) return;
    if (!guestDraft.full_name.trim() || !guestDraft.email.trim()) {
      setGuestEditError('Full name and email are required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestDraft.email.trim())) {
      setGuestEditError('Please enter a valid email address.');
      return;
    }
    try {
      await adminApi.updateOpsGuest(editingGuestId, {
        full_name: guestDraft.full_name.trim(),
        email: guestDraft.email.trim(),
        phone: guestDraft.phone.trim() || null,
        preferences: guestDraft.preferences.trim() || null,
      });
      setBanner(`Guest updated: ${guestDraft.full_name.trim()}.`);
      setError(null);
      setEditingGuestId(null);
      setGuestEditError(null);
      await loadData();
    } catch (err) {
      setGuestEditError(err instanceof Error ? err.message : 'Failed to update guest.');
    }
  };

  const handleDeleteGuest = async (guest: OpsGuest) => {
    setActingGuestId(guest.id);
    try {
      await adminApi.deleteOpsGuest(guest.id);
      setConfirmingDeleteGuestId(null);
      setDeleteError(null);
      if (editingGuestId === guest.id) setEditingGuestId(null);
      setBanner(`Guest deleted: ${guest.full_name} (${guest.email}).`);
      setError(null);
      await loadData();
    } catch (err) {
      setDeleteError({ id: guest.id, message: err instanceof Error ? err.message : 'Failed to delete guest.' });
    } finally {
      setActingGuestId(null);
    }
  };

  const totalSpent = guests.reduce((sum, g) => sum + Number(g.total_spent_gbp || 0), 0);
  const guestsWithBookings = guests.filter((g) => g.booking_count > 0).length;

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Guests — Operations" description="Guest records and booking history" />
        Loading guests…
      </div>
    );
  }

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Guests — Operations" description="Guest records and booking history" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#5B4632]">
            {guests.length} guest record(s) · {guestsWithBookings} with bookings · {formatCurrencyGbp(totalSpent)}{' '}
            total stay value
          </p>
          <button
            type="button"
            onClick={() => loadData().catch(() => {})}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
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

        {editingGuestId && (
          <div className="rounded-xl border border-[#C8792C]/50 bg-[#FAF6EE] p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-[#9A5A17]">Editing Guest {editingGuestId}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className={fieldLabelClass}>
                Full Name
                <input type="text" value={guestDraft.full_name} onChange={(e) => setGuestDraft((d) => ({ ...d, full_name: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Email
                <input type="email" value={guestDraft.email} onChange={(e) => setGuestDraft((d) => ({ ...d, email: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Phone
                <input type="tel" value={guestDraft.phone} onChange={(e) => setGuestDraft((d) => ({ ...d, phone: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Preferences
                <input type="text" value={guestDraft.preferences} onChange={(e) => setGuestDraft((d) => ({ ...d, preferences: e.target.value }))} className={fieldInputClass} />
              </label>
            </div>
            {guestEditError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                {guestEditError}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={handleSaveGuest} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">
                Save Guest
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingGuestId(null);
                  setGuestEditError(null);
                }}
                className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search guest name, email, phone..."
            className="w-full rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] py-2 pr-3 pl-9 text-xs text-[#241B13]"
          />
        </div>

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          {filteredGuests.length === 0 ? (
            <p className="text-xs text-[#5B4632]">
              {guests.length === 0
                ? 'No guest records yet. Guests are created automatically when a booking is made.'
                : 'No guests match your search.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Guest</th>
                    <th className="py-3 pr-4">Joined</th>
                    <th className="py-3 pr-4">Bookings</th>
                    <th className="py-3 pr-4">Total Spent</th>
                    <th className="py-3 pr-4">Last Stay</th>
                    <th className="py-3 pr-4">Preferences</th>
                    <th className="py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {filteredGuests.map((guest) => {
                    const expanded = expandedGuestId === guest.id;
                    const guestBookings = bookingsByEmail.get(guest.email.trim().toLowerCase()) ?? [];
                    return (
                      <Fragment key={guest.id}>
                        <tr className="hover:bg-[#FAF6EE]/60">
                          <td className="py-3 pr-4">
                            <p className="font-medium text-[#241B13]">{guest.full_name}</p>
                            <p className="text-xs text-[#5B4632]">
                              {guest.email}
                              {guest.phone ? ` · ${guest.phone}` : ''}
                            </p>
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap text-[#5B4632]">
                            {formatDateDdMmYyyy(guest.created_at)}
                          </td>
                          <td className="py-3 pr-4 text-[#5B4632]">{guest.booking_count}</td>
                          <td className="py-3 pr-4 font-medium whitespace-nowrap text-[#241B13]">
                            {formatCurrencyGbp(Number(guest.total_spent_gbp || 0))}
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap text-[#5B4632]">
                            {formatDateDdMmYyyy(guest.last_check_in)}
                          </td>
                          <td className="max-w-48 truncate py-3 pr-4 text-xs text-[#5B4632]" title={guest.preferences ?? ''}>
                            {guest.preferences || '—'}
                          </td>
                          <td className="py-3">
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setExpandedGuestId(expanded ? null : guest.id)}
                                aria-expanded={expanded}
                                aria-label={`${expanded ? 'Hide' : 'Show'} bookings for ${guest.full_name}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                              >
                                Bookings
                                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                              </button>
                              {canEditGuests && confirmingDeleteGuestId !== guest.id && (
                                <button
                                  type="button"
                                  onClick={() => startEditGuest(guest)}
                                  className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                >
                                  Edit
                                </button>
                              )}
                              {canDeleteGuests &&
                                (confirmingDeleteGuestId === guest.id ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={actingGuestId === guest.id}
                                      onClick={() => handleDeleteGuest(guest)}
                                      className="rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white disabled:opacity-50"
                                    >
                                      Yes, Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmingDeleteGuestId(null);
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
                                      setConfirmingDeleteGuestId(guest.id);
                                      setEditingGuestId((cur) => (cur === guest.id ? null : cur));
                                    }}
                                    aria-label={`Delete guest ${guest.full_name}`}
                                    title="Delete guest"
                                    className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:border-red-700"
                                  >
                                    Delete
                                  </button>
                                ))}
                            </div>
                            {deleteError?.id === guest.id && (
                              <p role="alert" className="mt-1 max-w-[240px] text-[10px] font-medium text-red-700">
                                {deleteError.message}
                              </p>
                            )}
                          </td>
                        </tr>
                        {expanded && (
                          <tr>
                            <td colSpan={7} className="bg-[#FAF6EE] px-4 py-3">
                              {guestBookings.length === 0 ? (
                                <p className="text-xs text-[#5B4632]">No bookings for this guest yet.</p>
                              ) : (
                                <div className="space-y-2">
                                  {guestBookings.map((b) => (
                                    <div
                                      key={b.id}
                                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EAE0D0] bg-white px-3 py-2"
                                    >
                                      <span className="text-xs text-[#241B13]">
                                        <span className="font-mono text-[#5B4632]">{b.id}</span> ·{' '}
                                        <strong className="font-medium">{b.property_name}</strong> · {formatDateDdMmYyyy(b.check_in)} ({b.check_in_time || '15:00'}) →{' '}
                                        {formatDateDdMmYyyy(b.check_out)} ({b.check_out_time || '11:00'}) ({nightsBetween(b.check_in, b.check_out)} night(s)) ·{' '}
                                        {b.guests_count} guest(s)
                                      </span>
                                      <span className="flex items-center gap-3">
                                        <span
                                          className={`inline-block rounded-full border px-2 py-0.5 text-[9px] font-medium uppercase tracking-wider ${
                                            BOOKING_STATUS_CLASSES[b.status] ??
                                            'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]'
                                          }`}
                                        >
                                          {b.status}
                                        </span>
                                        <span className="text-xs font-medium text-[#241B13]">
                                          {formatCurrencyGbp(b.total_gbp)}
                                        </span>
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
