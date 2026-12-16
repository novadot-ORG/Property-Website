import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, Check, ChevronDown, Crown, LogOut, Pencil, X } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import {
  MEMBERSHIP_TIERS,
  membershipFromApi,
  type GuestMembershipRecord,
} from '@/constants/membership';
import { PageHead } from '@/components/common/PageHead';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy } from '@/utils/date';
import {
  authApi,
  clearGuestSession,
  getGuestBookings,
  getGuestMembership,
  getGuestProfile,
  getGuestSession,
  updateGuestProfile,
  type GuestBooking,
  type GuestProfileResponse,
} from '@/services/api/auth.api';

const STATUS_CLASSES: Record<string, string> = {
  Confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  'Checked-In': 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]',
  'Checked-Out': 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]',
  Cancelled: 'border-red-200 bg-red-50 text-red-700',
};

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
}

function nightsBetween(from: string, to: string): number {
  const n = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function errorMessageOf(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  return (err as { message?: string } | null)?.message ?? fallback;
}

export function GuestProfilePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [profile, setProfile] = useState<GuestProfileResponse | null>(null);
  const [bookings, setBookings] = useState<GuestBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editPreferences, setEditPreferences] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [membership, setMembership] = useState<GuestMembershipRecord | null>(null);

  useEffect(() => {
    const session = getGuestSession();
    if (!session) {
      navigate(`${ROUTES.login}?redirect=${encodeURIComponent(ROUTES.guest.profile)}`, { replace: true });
      return;
    }
    let cancelled = false;
    Promise.all([
      getGuestProfile(session.token),
      getGuestBookings(session.token),
      getGuestMembership(session.token).catch(() => null),
    ])
      .then(([profileRes, bookingsRes, membershipRes]) => {
        if (cancelled) return;
        setProfile(profileRes);
        setBookings(bookingsRes.bookings);
        setMembership(membershipRes?.membership ?? membershipFromApi(profileRes.membership ?? null));
      })
      .catch((err) => {
        if (!cancelled) {
          const status = (err as { status?: number } | null)?.status;
          if (status === 401) {
            // Session expired (tokens last 12 hours): clear it and sign in again.
            clearGuestSession();
            navigate(`${ROUTES.login}?redirect=${encodeURIComponent(ROUTES.guest.profile)}`, { replace: true });
            return;
          }
          setError(errorMessageOf(err, 'Unable to load your profile. Please try again.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  useEffect(() => {
    if (!loading && location.hash === '#bookings') {
      document.getElementById('bookings')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [loading, location.hash]);

  useEffect(() => {
    if (!expandedBookingId) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`booking-${expandedBookingId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [expandedBookingId]);

  const handleSignOut = () => {
    void authApi.logout().catch(() => {});
    clearGuestSession();
    navigate(ROUTES.home);
  };

  const startEditing = () => {
    if (!profile) return;
    setEditFullName(profile.user.full_name);
    setEditMobile(profile.user.mobile || profile.guest?.phone || '');
    setEditPreferences(profile.guest?.preferences || '');
    setSaveError(null);
    setSaveSuccess(false);
    setIsEditing(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const session = getGuestSession();
    if (!session) {
      navigate(`${ROUTES.login}?redirect=${encodeURIComponent(ROUTES.guest.profile)}`, { replace: true });
      return;
    }
    const cleanName = editFullName.trim();
    if (cleanName.length < 2) {
      setSaveError('Full name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const res = await updateGuestProfile(session.token, {
        full_name: cleanName,
        mobile: editMobile.trim() || null,
        preferences: editPreferences.trim() || null,
      });
      setProfile((prev) => (prev ? { ...prev, user: res.user, guest: res.guest } : prev));
      setIsEditing(false);
      setSaveSuccess(true);
    } catch (err) {
      setSaveError(errorMessageOf(err, 'Unable to update your profile. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-20 text-center text-sm text-[#5B4632]">
        <PageHead title="My Profile — AUREVA" description="Your AUREVA account details and bookings." noIndex />
        Loading your profile…
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-20">
        <PageHead title="My Profile — AUREVA" description="Your AUREVA account details and bookings." noIndex />
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error ?? 'Unable to load your profile.'}
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 rounded-lg bg-[#241B13] px-4 py-2 text-xs font-medium uppercase tracking-wider text-[#F4D9A0]"
        >
          Try Again
        </button>
      </div>
    );
  }

  const { user, guest, stats } = profile;
  const accountType =
    user.roles.length > 0 ? user.roles.map((r) => r.name).join(', ') : 'Guest account — direct booking member';
  const membershipTierDetails = membership
    ? MEMBERSHIP_TIERS.find((t) => t.id === membership.tierId) ?? null
    : null;

  const detailRows: Array<{ label: string; value: string }> = [
    { label: 'Full Name', value: user.full_name },
    { label: 'Email', value: user.email },
    { label: 'Account Type', value: accountType },
    {
      label: 'Membership',
      value: membership
        ? `${membership.tierId} (${formatCurrencyGbp(membership.annualFeeGbp)} / year · ${membership.status})`
        : 'Standard Guest — No Private Membership',
    },
    { label: 'Department', value: user.department || '—' },
    { label: 'Status', value: user.is_active ? 'Active' : 'Inactive' },
    { label: 'Member Since', value: formatDateDdMmYyyy(user.created_at) },
    { label: 'Mobile Number', value: user.mobile || guest?.phone || 'Not set' },
    { label: 'Stay Preferences', value: guest?.preferences || 'Not set' },
  ];

  return (
    <div className="bg-[#FAF6EE]">
      <PageHead title="My Profile — AUREVA" description="Your AUREVA account details and bookings." noIndex />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
        {/* Account header */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE0D0] bg-white p-6">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#F4D9A0] text-xl font-semibold text-[#241B13]">
              {initialsOf(user.full_name)}
            </span>
            <div>
              <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#9A5A17]">My Profile</p>
              <h1 className="mt-1 font-editorial text-3xl text-[#241B13]">{user.full_name}</h1>
              <p className="text-sm text-[#5B4632]">{user.email}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="rounded-full border border-[#EAE0D0] bg-[#FAF6EE] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#5B4632]">
                  {accountType}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                    user.is_active
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {user.is_active ? 'Active' : 'Inactive'}
                </span>
                {membership && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#D5B77A] bg-[#18271D] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#FBE8AC]">
                    <Crown className="h-3 w-3" aria-hidden="true" />
                    {membership.tierId} · {membership.status}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-white px-4 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-red-300 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </section>

        {/* Stats */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#EAE0D0] bg-white p-5">
            <p className="text-xs uppercase tracking-wider text-[#9A5A17]">Total Bookings</p>
            <p className="mt-2 font-sans text-3xl font-semibold tabular-nums text-[#241B13]">{stats.totalBookings}</p>
          </div>
          <div className="rounded-2xl border border-[#EAE0D0] bg-white p-5">
            <p className="text-xs uppercase tracking-wider text-[#9A5A17]">Upcoming Stays</p>
            <p className="mt-2 font-sans text-3xl font-semibold tabular-nums text-[#241B13]">{stats.upcomingBookings}</p>
          </div>
          <div className="rounded-2xl border border-[#EAE0D0] bg-white p-5">
            <p className="text-xs uppercase tracking-wider text-[#9A5A17]">Total Stay Value</p>
            <p className="mt-2 font-editorial text-3xl text-[#241B13]">
              {formatCurrencyGbp(stats.totalSpentGbp)}
            </p>
          </div>
        </section>

        {/* Account details */}
        <section className="rounded-2xl border border-[#EAE0D0] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-editorial text-2xl text-[#241B13]">Account Details</h2>
            {!isEditing && (
              <button
                type="button"
                onClick={startEditing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-3.5 py-1.5 text-xs font-medium uppercase tracking-wider text-[#241B13] transition-colors hover:border-[#9A5A17] hover:bg-[#F4D9A0]/40"
              >
                <Pencil className="h-3.5 w-3.5 text-[#9A5A17]" aria-hidden="true" />
                Edit Profile
              </button>
            )}
          </div>

          {saveSuccess && !isEditing && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
            >
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              Profile updated successfully.
            </div>
          )}

          {isEditing ? (
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
              {saveError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
                  {saveError}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                  Full Name
                  <input
                    type="text"
                    required
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 text-sm text-[#241B13] focus:border-[#18271D] focus:outline-none"
                  />
                </label>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                  Mobile Number
                  <input
                    type="tel"
                    placeholder="+44 7700 900077"
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 text-sm text-[#241B13] placeholder:text-[#858B78] focus:border-[#18271D] focus:outline-none"
                  />
                </label>
              </div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                Stay Preferences
                <textarea
                  rows={3}
                  placeholder="Dietary requirements, pillow preferences, early check-in, private transfers..."
                  value={editPreferences}
                  onChange={(e) => setEditPreferences(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D8D3C8] bg-white px-3 py-2 text-sm text-[#241B13] placeholder:text-[#858B78] focus:border-[#18271D] focus:outline-none"
                />
              </label>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#18271D] px-5 py-2 text-xs font-semibold uppercase tracking-wider text-[#F5F0E7] hover:bg-[#24382B] disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setIsEditing(false);
                    setSaveError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:bg-[#FAF6EE] disabled:opacity-60"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {detailRows.map((row) => (
                <div key={row.label} className="flex items-baseline justify-between gap-4 border-b border-[#EAE0D0]/60 pb-2">
                  <dt className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">{row.label}</dt>
                  <dd className="text-right text-sm text-[#241B13]">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        {/* Membership */}
        <section className="rounded-2xl border border-[#EAE0D0] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-editorial text-2xl text-[#241B13]">
              <Crown className="h-5 w-5 text-[#9A5A17]" aria-hidden="true" />
              My Membership
            </h2>
            <Link
              to={ROUTES.membership}
              className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-3.5 py-1.5 text-xs font-medium uppercase tracking-wider text-[#241B13] transition-colors hover:border-[#9A5A17] hover:bg-[#F4D9A0]/40"
            >
              {membership ? 'View / Change Plan' : 'Explore Membership'}
            </Link>
          </div>

          {membership ? (
            <div className="mt-4 rounded-xl border border-[#D5B77A]/50 bg-[#FAF6EE] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-editorial text-2xl text-[#171916]">{membership.tierId}</span>
                    <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-900">
                      {membership.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#5B4632]">
                    Reference: <span className="font-mono font-semibold text-[#241B13]">{membership.reference}</span>
                    {membership.periodEnd && (
                      <>
                        {' '}· Valid until{' '}
                        <strong className="font-medium text-[#241B13]">
                          {formatDateDdMmYyyy(membership.periodEnd)}
                        </strong>
                      </>
                    )}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="font-editorial text-2xl font-semibold text-[#171916]">
                    {formatCurrencyGbp(membership.annualFeeGbp)}{' '}
                    <span className="text-xs font-normal text-[#5B4632]">/ year</span>
                  </p>
                  <p className="text-[11px] text-[#5B4632]">
                    {membership.paidAt
                      ? `Paid on ${formatDateDdMmYyyy(membership.paidAt)}`
                      : `Member since ${formatDateDdMmYyyy(membership.createdAt)}`}
                  </p>
                </div>
              </div>

              {membershipTierDetails && (
                <>
                  <div className="mt-4 rounded-xl border border-amber-300 bg-gradient-to-r from-[#FFF6D6] to-[#FDE8B4] px-4 py-3 text-[#241B13] shadow-xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A5A17]">
                      {membershipTierDetails.id} Member Offers
                    </p>
                    <p className="mt-1 text-sm font-medium">
                      {membershipTierDetails.id === 'Seasonal Retreat' && (
                        <>
                          <strong className="font-bold text-[#9A5A17]">5% OFF</strong> member savings on every stay
                        </>
                      )}
                      {membershipTierDetails.id === 'Private Estate' && (
                        <>
                          Under 5 nights <strong className="font-bold text-[#9A5A17]">5% OFF</strong> · 5+ nights{' '}
                          <strong className="font-bold text-[#9A5A17]">10% OFF</strong>
                        </>
                      )}
                      {membershipTierDetails.id === 'Founding Member' && (
                        <>
                          Under 5 nights <strong className="font-bold text-[#9A5A17]">5% OFF</strong> · 5–9 nights{' '}
                          <strong className="font-bold text-[#9A5A17]">10% OFF</strong> · 10+ nights{' '}
                          <strong className="font-bold text-[#9A5A17]">15% OFF</strong>
                        </>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5B4632]">
                      One offer applies per booking — never stacked.
                    </p>
                  </div>
                  <ul className="mt-4 grid gap-2 border-t border-[#EAE0D0] pt-4 sm:grid-cols-2">
                    {membershipTierDetails.benefits.map((benefit) => (
                      <li key={benefit} className="flex items-start gap-2 text-xs text-[#241B13]">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9A5A17]" aria-hidden="true" />
                        <span>{benefit}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-[#EAE0D0] bg-[#FAF6EE] px-5 py-4">
              <div>
                <p className="text-sm font-medium text-[#241B13]">Standard Guest Account (Direct Booking Member)</p>
                <p className="mt-0.5 text-xs text-[#5B4632]">
                  You do not have an active AUREVA Private Membership yet. View tiers, annual pricing, and member
                  savings to apply.
                </p>
              </div>
              <Link
                to={ROUTES.membership}
                className="inline-flex items-center justify-center rounded-lg bg-[#18271D] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#F5F0E7] hover:bg-[#24382B]"
              >
                Explore Membership
              </Link>
            </div>
          )}
        </section>

        {/* Bookings */}
        <section id="bookings" className="scroll-mt-28 rounded-2xl border border-[#EAE0D0] bg-white p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-editorial text-2xl text-[#241B13]">
              <CalendarDays className="h-5 w-5 text-[#9A5A17]" aria-hidden="true" />
              My Bookings ({bookings.length})
            </h2>
            <Link
              to={ROUTES.villas}
              className="rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
            >
              Browse Villas
            </Link>
          </div>

          {bookings.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[#EAE0D0] bg-[#FAF6EE] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[#241B13]">No bookings yet</p>
              <p className="mt-1 text-xs text-[#5B4632]">
                When you request a reservation while signed in, it will appear here.
              </p>
              <Link
                to={ROUTES.villas}
                className="mt-4 inline-block rounded-lg bg-[#A85E1A] px-5 py-2.5 text-xs font-medium uppercase tracking-wider text-white hover:bg-[#5B4632]"
              >
                Explore the Collection
              </Link>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {bookings.map((booking) => {
                const expanded = expandedBookingId === booking.id;
                const nights = nightsBetween(booking.check_in, booking.check_out);
                const detailRowsForBooking: Array<{ label: string; value: string }> = [
                  { label: 'Booking ID', value: booking.id },
                  { label: 'Villa', value: booking.property_name },
                  { label: 'Check-in', value: formatDateDdMmYyyy(booking.check_in) },
                  { label: 'Check-out', value: formatDateDdMmYyyy(booking.check_out) },
                  { label: 'Check-in Time', value: booking.check_in_time || '15:00' },
                  { label: 'Check-out Time', value: booking.check_out_time || '11:00' },
                  { label: 'Nights', value: String(nights) },
                  {
                    label: 'Guests',
                    value:
                      typeof (booking as { adults_count?: number }).adults_count === 'number'
                        ? `${booking.guests_count} (${(booking as { adults_count?: number }).adults_count} Adults, ${(booking as { children_count?: number }).children_count ?? 0} Children)`
                        : `${booking.guests_count} Guests`,
                  },
                  { label: 'Source', value: booking.source },
                  ...(booking.special_requests
                    ? [{ label: 'Concierge Notes', value: booking.special_requests }]
                    : []),
                  ...(booking.discount_pct
                    ? [
                        {
                          label: 'Offer Applied',
                          value: `${booking.discount_pct}% (−${formatCurrencyGbp(booking.discount_amount_gbp ?? 0)})`,
                        },
                      ]
                    : []),
                  { label: 'Status', value: booking.status },
                  { label: 'Total', value: formatCurrencyGbp(booking.total_gbp) },
                  { label: 'Booked On', value: formatDateDdMmYyyy(booking.created_at) },
                ];
                return (
                  <div
                    key={booking.id}
                    id={`booking-${booking.id}`}
                    className="scroll-mt-28 overflow-hidden rounded-xl border border-[#EAE0D0] bg-[#FAF6EE]"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedBookingId(expanded ? null : booking.id)}
                      aria-expanded={expanded}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left"
                    >
                      <span>
                        <span className="block text-sm font-medium text-[#241B13]">{booking.property_name}</span>
                        <span className="block text-xs text-[#5B4632]">
                          {formatDateDdMmYyyy(booking.check_in)} ({booking.check_in_time || '15:00'}) → {formatDateDdMmYyyy(booking.check_out)} ({booking.check_out_time || '11:00'}) · {nights} night(s)
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-[#9A5A17]">
                          Ref {booking.id}
                        </span>
                      </span>
                      <span className="flex items-center gap-3">
                        <span
                          className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                            STATUS_CLASSES[booking.status] ?? 'border-[#EAE0D0] bg-white text-[#5B4632]'
                          }`}
                        >
                          {booking.status}
                        </span>
                        <span className="text-sm font-medium text-[#241B13]">
                          {formatCurrencyGbp(booking.total_gbp)}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-[#5B4632] transition-transform ${expanded ? 'rotate-180' : ''}`}
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                    {expanded && (
                      <dl className="grid gap-x-8 gap-y-2 border-t border-[#EAE0D0] bg-white px-4 py-3 sm:grid-cols-2">
                        {detailRowsForBooking.map((row) => (
                          <div
                            key={row.label}
                            className="flex items-baseline justify-between gap-4 border-b border-[#EAE0D0]/60 pb-1.5"
                          >
                            <dt className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                              {row.label}
                            </dt>
                            <dd className="text-right text-sm text-[#241B13]">{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
