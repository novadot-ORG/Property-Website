import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { differenceInCalendarDays } from 'date-fns';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import type { Villa } from '@/types/property';
import { ROUTES } from '@/constants/routes';
import { formatCurrencyGbp } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { TimeInput } from '@/components/ui/TimeInput';
import {
  clearGuestSession,
  createGuestBooking,
  getBookingQuote,
  getGuestMembership,
  getGuestSession,
  getPublicAvailability,
  isGuestSignedIn,
  type BookedRange,
} from '@/services/api/auth.api';
import {
  computeBookingPricingLocal,
  type BookingPricing,
  type MembershipTierId,
} from '@/constants/membership';

interface PendingBooking {
  villaId: string;
  checkIn: string;
  checkOut: string;
  checkInTime?: string;
  checkOutTime?: string;
  adults: number;
  children: number;
  specialRequests: string;
}

const PENDING_BOOKING_KEY = 'aureva_pending_booking';

function readPendingBooking(villaId: string): PendingBooking | null {
  try {
    const raw = sessionStorage.getItem(PENDING_BOOKING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingBooking;
    return parsed && parsed.villaId === villaId ? parsed : null;
  } catch {
    return null;
  }
}

function savePendingBooking(pending: PendingBooking) {
  try {
    sessionStorage.setItem(PENDING_BOOKING_KEY, JSON.stringify(pending));
  } catch {
    // ignore storage errors
  }
}

function todayIsoLocal(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${mm}-${dd}`;
}

function minusOneDayIso(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  date.setDate(date.getDate() - 1);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  date.setDate(date.getDate() + days);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

function clearPendingBooking() {
  try {
    sessionStorage.removeItem(PENDING_BOOKING_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface StickyBookingPanelProps {
  villa: Villa;
  initialCheckIn?: string;
  initialCheckOut?: string;
}

export function StickyBookingPanel({
  villa,
  initialCheckIn = '',
  initialCheckOut = '',
}: StickyBookingPanelProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingBooking] = useState(() => readPendingBooking(villa.id));
  const signedIn = isGuestSignedIn();
  const todayIso = todayIsoLocal();
  const [checkIn, setCheckIn] = useState(initialCheckIn || pendingBooking?.checkIn || '');
  const [checkOut, setCheckOut] = useState(initialCheckOut || pendingBooking?.checkOut || '');
  const [checkInTime, setCheckInTime] = useState(pendingBooking?.checkInTime || '');
  const [checkOutTime, setCheckOutTime] = useState(pendingBooking?.checkOutTime || '');
  const [adults, setAdults] = useState(pendingBooking?.adults || 2);
  const [children, setChildren] = useState(pendingBooking?.children ?? 0);
  const [specialRequests, setSpecialRequests] = useState(pendingBooking?.specialRequests ?? '');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submittedPricing, setSubmittedPricing] = useState<BookingPricing | null>(null);
  const [submittedStatus, setSubmittedStatus] = useState<string>('Confirmed');
  const [membershipTierId, setMembershipTierId] = useState<MembershipTierId | null>(null);
  const [serverPricing, setServerPricing] = useState<BookingPricing | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [bookedStays, setBookedStays] = useState<BookedRange[]>([]);

  useEffect(() => {
    let cancelled = false;
    getPublicAvailability(villa.id)
      .then((res) => {
        if (!cancelled) setBookedStays(res.booked);
      })
      .catch(() => {
        // Availability is best-effort here; the server still prevents double booking on submit.
      });
    return () => {
      cancelled = true;
    };
  }, [villa.id]);

  // Live membership tier (drives the real-time offer in the panel).
  useEffect(() => {
    const loadMembership = () => {
      const session = getGuestSession();
      if (!session) {
        setMembershipTierId(null);
        return;
      }
      getGuestMembership(session.token)
        .then((res) =>
          setMembershipTierId(res.membership?.status === 'Active' ? res.membership.tierId : null)
        )
        .catch(() => setMembershipTierId(null));
    };
    loadMembership();
    window.addEventListener('aureva-guest-session-changed', loadMembership);
    return () => window.removeEventListener('aureva-guest-session-changed', loadMembership);
  }, []);

  // Authoritative server quote, refreshed live as dates/membership change.
  useEffect(() => {
    if (!checkIn || !checkOut) {
      setServerPricing(null);
      return;
    }
    const diff = differenceInCalendarDays(new Date(checkOut), new Date(checkIn));
    if (diff <= 0) {
      setServerPricing(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      getBookingQuote(getGuestSession()?.token ?? null, {
        property_id: villa.id,
        check_in: checkIn,
        check_out: checkOut,
      })
        .then((pricing) => {
          if (!cancelled) setServerPricing(pricing);
        })
        .catch(() => {
          if (!cancelled) setServerPricing(null);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [checkIn, checkOut, villa.id, membershipTierId]);

  const handleCheckInChange = (iso: string) => {
    setCheckIn(iso);
    if (iso && checkOut) {
      const minCheckOut = addDaysIso(iso, villa.minimumNights);
      if (checkOut < minCheckOut) setCheckOut(minCheckOut);
    }
  };

  // Days that cannot be selected: every night of an existing stay (check-out day is free for the next guest).
  const disabledRanges = useMemo(
    () => bookedStays.map((b) => ({ from: b.check_in, to: minusOneDayIso(b.check_out) })),
    [bookedStays]
  );

  const hasDateOverlap = Boolean(
    checkIn &&
    checkOut &&
    bookedStays.some((b) => checkIn < b.check_out && checkOut > b.check_in)
  );

  const nights = useMemo(() => {
    if (!checkIn || !checkOut) return villa.minimumNights;
    const diff = differenceInCalendarDays(new Date(checkOut), new Date(checkIn));
    return diff > 0 ? diff : 0;
  }, [checkIn, checkOut, villa.minimumNights]);

  const localPricing = computeBookingPricingLocal({
    nightlyRateGbp: villa.nightlyRateGbp,
    cleaningFeeGbp: villa.cleaningFeeGbp,
    minimumNights: villa.minimumNights,
    maxGuests: villa.maxGuests,
    nights,
    tierId: membershipTierId,
  });
  const pricing =
    serverPricing && serverPricing.nights === nights ? serverPricing : localPricing;
  const accommodationTotal = pricing.accommodationGbp;
  const discountPct = pricing.discountPct;
  const discountAmount = pricing.discountAmountGbp;
  const originalGrandTotal = accommodationTotal + pricing.cleaningFeeGbp;
  const grandTotal = Math.max(0, originalGrandTotal - discountAmount);
  const minCheckOutIso = checkIn ? addDaysIso(checkIn, villa.minimumNights) : todayIso;

  const handleCopyRef = async () => {
    if (!submittedRef) return;
    try {
      await navigator.clipboard.writeText(submittedRef);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      setCopiedRef(false);
    }
  };

  const handleRequestBooking = async () => {
    setValidationError(null);
    if (!isGuestSignedIn()) {
      savePendingBooking({
        villaId: villa.id,
        checkIn,
        checkOut,
        checkInTime,
        checkOutTime,
        adults,
        children,
        specialRequests,
      });
      const redirect = encodeURIComponent(location.pathname);
      navigate(`${ROUTES.login}?redirect=${redirect}&reason=booking`, {
        state: { from: location.pathname },
      });
      return;
    }
    if (!checkIn || !checkOut) {
      setValidationError('Please select both arrival and departure dates.');
      return;
    }
    if (adults < 1) {
      setValidationError('Please select the number of adults.');
      return;
    }
    if (nights < villa.minimumNights) {
      setValidationError(`Minimum stay for ${villa.name} is ${villa.minimumNights} nights.`);
      return;
    }
    if (hasDateOverlap) {
      setValidationError('Selected dates overlap an existing booking — please choose different dates.');
      return;
    }
    const session = getGuestSession();
    if (!session) return;
    setSubmitting(true);
    try {
      const created = await createGuestBooking(session.token, {
        property_id: villa.id,
        check_in: checkIn,
        check_out: checkOut,
        check_in_time: checkInTime,
        check_out_time: checkOutTime,
        guests_count: adults + children,
        adults_count: adults,
        children_count: children,
        special_requests: specialRequests.trim() || undefined,
      });
      clearPendingBooking();
      setSubmittedPricing(created.pricing ?? null);
      setSubmittedStatus(created.status || 'Confirmed');
      if (created.check_in_time) setCheckInTime(created.check_in_time);
      if (created.check_out_time) setCheckOutTime(created.check_out_time);
      setSubmittedRef(created.id);
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 401) {
        // Session expired: keep the entered dates and send the guest to sign in again.
        savePendingBooking({
          villaId: villa.id,
          checkIn,
          checkOut,
          checkInTime,
          checkOutTime,
          adults,
          children,
          specialRequests,
        });
        clearGuestSession();
        navigate(`${ROUTES.login}?redirect=${encodeURIComponent(location.pathname)}&reason=booking`, {
          state: { from: location.pathname },
        });
        return;
      }
      setValidationError(
        err instanceof Error
          ? err.message
          : ((err as { message?: string } | null)?.message ??
            'Booking could not be completed. The villa may already be reserved for these dates — please try different dates.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside className="border border-[#E7E3DA] bg-[#FFFFFF] p-5 [scrollbar-width:thin] lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
      <div className="flex items-baseline justify-between border-b border-[#E7E3DA] pb-3">
        <div>
          <span className="font-sans text-2xl font-semibold text-[#171916]">
            {formatCurrencyGbp(pricing.nightlyRateGbp)}
          </span>
          <span className="ml-1 text-xs text-[#858B78]">/ night</span>
        </div>
        <span className="text-xs font-medium tracking-[0.08em] uppercase text-[#858B78]">
          Min. {villa.minimumNights} nights
        </span>
      </div>

      {submittedRef ? (
        <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
              <Check className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-sans text-base font-semibold text-[#171916]">Reservation Confirmed</h3>
              <p className="truncate text-xs text-emerald-800">Your stay at {villa.name} is booked.</p>
            </div>
            <span className="shrink-0 rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-emerald-800">
              {submittedStatus}
            </span>
          </div>

          <dl className="mt-4 space-y-2 rounded-lg bg-white/80 p-3 text-sm sm:p-3.5">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[11px] uppercase tracking-wider text-[#5B4632]">Booking Reference</dt>
              <dd className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-semibold text-[#171916]">{submittedRef}</span>
                <button
                  type="button"
                  onClick={handleCopyRef}
                  aria-label="Copy booking reference"
                  title="Copy booking reference"
                  className="rounded p-1 text-[#5B4632] hover:bg-[#FAF6EE] hover:text-[#241B13]"
                >
                  {copiedRef ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
                {copiedRef && <span className="text-[10px] font-medium text-emerald-700">Copied</span>}
              </dd>
            </div>
            {[
              { label: 'Check-in', value: checkIn.split('-').reverse().join('/') },
              { label: 'Check-out', value: checkOut.split('-').reverse().join('/') },
              { label: 'Nights', value: `${nights} night(s)` },
              { label: 'Check-in Time', value: checkInTime || '15:00' },
              { label: 'Check-out Time', value: checkOutTime || '11:00' },
              ...((submittedPricing?.discountAmountGbp ?? 0) > 0
                ? [
                    {
                      label: 'Offer Applied',
                      value: `${submittedPricing!.discountLabel} (−${formatCurrencyGbp(submittedPricing!.discountAmountGbp)})`,
                    },
                  ]
                : []),
              {
                label: 'Guests',
                value: `${adults} Adult(s)${children > 0 ? ` · ${children} Child(ren)` : ''}`,
              },
            ].map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-3">
                <dt className="text-[11px] uppercase tracking-wider text-[#5B4632]">{row.label}</dt>
                <dd className="text-right font-medium text-[#171916]">{row.value}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-3 border-t border-[#E7E3DA] pt-2">
              <dt className="text-[11px] uppercase tracking-wider text-[#5B4632]">Estimated Total</dt>
              <dd className="font-sans text-base font-semibold text-[#171916]">
                {formatCurrencyGbp(submittedPricing?.totalGbp ?? grandTotal)}
              </dd>
            </div>
          </dl>

          <p className="mt-3 text-xs leading-relaxed text-[#343832]">
            No payment has been charged yet — our concierge desk will contact you to arrange payment.
          </p>

          <div className="mt-4 space-y-2">
            <Link
              to={`${ROUTES.guest.profile}#bookings`}
              className="flex w-full items-center justify-center rounded-lg bg-[#241B13] px-4 py-3 text-xs font-medium uppercase tracking-[0.14em] text-[#F4D9A0] transition-colors hover:bg-[#5B4632]"
            >
              View My Bookings
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="booking-checkin"
                className="mb-1 block text-[11px] font-medium tracking-[0.1em] uppercase text-[#343832]"
              >
                Check In
              </label>
              <DateInput
                id="booking-checkin"
                value={checkIn}
                min={todayIso}
                onChange={handleCheckInChange}
                disabledRanges={disabledRanges}
                className="bg-[#FAF6EE]/40 py-2"
              />
            </div>
            <div>
              <label
                htmlFor="booking-checkout"
                className="mb-1 block text-[11px] font-medium tracking-[0.1em] uppercase text-[#343832]"
              >
                Check Out
              </label>
              <DateInput
                id="booking-checkout"
                value={checkOut}
                min={minCheckOutIso > todayIso ? minCheckOutIso : todayIso}
                disabledRanges={disabledRanges}
                onChange={setCheckOut}
                className="bg-[#FAF6EE]/40 py-2"
              />
            </div>
          </div>

          {hasDateOverlap && (
            <p role="alert" className="text-xs font-medium text-red-700">
              These dates overlap an existing booking — please choose different dates.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="booking-checkin-time"
                className="mb-1 block text-[11px] font-medium tracking-[0.1em] uppercase text-[#343832]"
              >
                Check-in Time
              </label>
              <TimeInput
                id="booking-checkin-time"
                value={checkInTime}
                onChange={setCheckInTime}
              />
            </div>
            <div>
              <label
                htmlFor="booking-checkout-time"
                className="mb-1 block text-[11px] font-medium tracking-[0.1em] uppercase text-[#343832]"
              >
                Check-out Time
              </label>
              <TimeInput
                id="booking-checkout-time"
                value={checkOutTime}
                onChange={setCheckOutTime}
                align="right"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="booking-adults"
                className="mb-1 block text-[11px] font-medium tracking-[0.1em] uppercase text-[#5B4632]"
              >
                Adults
              </label>
              <select
                id="booking-adults"
                value={adults}
                onChange={(e) => {
                  const nextAdults = Number(e.target.value);
                  setAdults(nextAdults);
                  if (nextAdults + children > villa.maxGuests) {
                    setChildren(Math.max(0, villa.maxGuests - nextAdults));
                  }
                }}
                className="w-full border border-[#EAE0D0] bg-[#FAF6EE]/40 px-3 py-2 text-sm text-[#241B13]"
              >
                <option value={0}>Select Adults</option>
                {Array.from({ length: villa.maxGuests }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'Adult' : 'Adults'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="booking-children"
                className="mb-1 block text-[11px] font-medium tracking-[0.1em] uppercase text-[#5B4632]"
              >
                Children
              </label>
              <select
                id="booking-children"
                value={children}
                onChange={(e) => setChildren(Number(e.target.value))}
                className="w-full border border-[#EAE0D0] bg-[#FAF6EE]/40 px-3 py-2 text-sm text-[#241B13]"
              >
                {Array.from(
                  { length: Math.max(1, villa.maxGuests - adults + 1) },
                  (_, i) => i
                ).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'Child' : 'Children'}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-[11px] text-[#5B4632]">
            Party size: {adults + children} of max {villa.maxGuests}
          </p>

          <div>
            <label
              htmlFor="booking-notes"
              className="mb-1 block text-[11px] font-medium tracking-[0.1em] uppercase text-[#343832]"
            >
              Concierge Notes (Optional)
            </label>
            <textarea
              id="booking-notes"
              rows={2}
              value={specialRequests}
              onChange={(e) => setSpecialRequests(e.target.value)}
              placeholder="Private chef, helicopter transfer, or arrival preferences..."
              className="w-full border border-[#E7E3DA] bg-[#F7F5EF]/40 px-3 py-2 text-sm text-[#171916] placeholder:text-[#858B78]"
            />
          </div>

          {validationError && (
            <p role="alert" className="text-xs text-red-700">
              {validationError}
            </p>
          )}

          {membershipTierId ? (
            <div className="rounded-xl border border-amber-300 bg-gradient-to-r from-[#FFF6D6] to-[#FDE8B4] px-3.5 py-2.5 text-[#241B13] shadow-xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A5A17]">
                {membershipTierId} Member Offers
              </p>
              <div className="mt-1 space-y-0.5 text-xs font-medium sm:text-sm">
                {membershipTierId === 'Seasonal Retreat' && (
                  <p>
                    <strong className="font-bold text-[#9A5A17]">5% OFF</strong> member savings on every stay
                  </p>
                )}
                {membershipTierId === 'Private Estate' && (
                  <>
                    <p>
                      Under 5 nights <strong className="font-bold text-[#9A5A17]">5% OFF</strong>
                    </p>
                    <p>
                      5+ nights <strong className="font-bold text-[#9A5A17]">10% OFF</strong>
                    </p>
                  </>
                )}
                {membershipTierId === 'Founding Member' && (
                  <>
                    <p>
                      Under 5 nights <strong className="font-bold text-[#9A5A17]">5% OFF</strong> · 5–9 nights{' '}
                      <strong className="font-bold text-[#9A5A17]">10% OFF</strong>
                    </p>
                    <p>
                      10+ nights <strong className="font-bold text-[#9A5A17]">15% OFF</strong>
                    </p>
                  </>
                )}
                <p className="text-[11px] font-normal text-[#5B4632]">
                  One offer applies per booking — never stacked.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-300 bg-gradient-to-r from-[#FFF6D6] to-[#FDE8B4] px-3.5 py-2.5 text-[#241B13] shadow-xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A5A17]">
                Membership Offers
              </p>
              <p className="mt-1 text-xs font-medium sm:text-sm">
                Members save <strong className="font-bold text-[#9A5A17]">5%–15% OFF</strong> on stays
              </p>
              <p className="mt-0.5 text-[11px] text-[#5B4632]">
                One offer applies per booking — never stacked.{' '}
                <Link to={ROUTES.membership} className="font-semibold text-[#9A5A17] underline">
                  Explore Membership
                </Link>
              </p>
            </div>
          )}

          {nights > 0 && (
            <div className="space-y-1.5 border-t border-[#E7E3DA] pt-3 text-sm text-[#343832]">
              <div className="flex items-baseline justify-between gap-3">
                <span>
                  {formatCurrencyGbp(pricing.nightlyRateGbp)} × {nights} nights
                </span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{formatCurrencyGbp(accommodationTotal)}</span>
              </div>
              {discountPct > 0 && (
                <div className="flex items-baseline justify-between gap-3 font-medium text-emerald-800">
                  <span className="min-w-0">{pricing.discountLabel}</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">−{formatCurrencyGbp(discountAmount)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3">
                <span>Estate preparation &amp; linen</span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{formatCurrencyGbp(pricing.cleaningFeeGbp)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-3 border-t border-[#E7E3DA] pt-2 font-medium text-[#171916]">
                <span>Estimated Total</span>
                <span className="shrink-0 whitespace-nowrap font-sans text-xl font-semibold tabular-nums">
                  {discountPct > 0 && (
                    <span className="mr-2 text-sm font-normal text-[#77644F] line-through">
                      {formatCurrencyGbp(originalGrandTotal)}
                    </span>
                  )}
                  {formatCurrencyGbp(grandTotal)}
                </span>
              </div>
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            className="w-full bg-gradient-to-br from-[#243B2C] via-[#18271D] to-[#0F1912] font-semibold text-[#FBE8AC] shadow-[0_14px_32px_-10px_rgba(24,39,29,0.6),inset_0_1px_0_rgba(255,255,255,0.18)] ring-1 ring-[#D5B77A]/50 backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:from-[#2C4736] hover:via-[#1E3125] hover:to-[#132017] hover:text-[#FFF3C4]"
            onClick={handleRequestBooking}
            isLoading={submitting}
          >
            Book Now
          </Button>

          {!signedIn && (
            <p className="text-center text-xs text-[#5B4632]">
              Sign in required to book.{' '}
              <Link
                to={`${ROUTES.login}?redirect=${encodeURIComponent(location.pathname)}&reason=booking`}
                className="font-medium text-[#171916] underline"
              >
                Sign in first
              </Link>{' '}
              — your dates will be kept.
            </p>
          )}

          <p className="flex items-center justify-center gap-1.5 text-xs text-[#858B78]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#C6A46A]" aria-hidden="true" />
            Direct booking rate — zero OTA commission
          </p>
        </div>
      )}
    </aside>
  );
}
